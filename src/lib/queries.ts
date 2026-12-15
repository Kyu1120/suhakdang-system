import { connection } from "next/server";
import { prisma } from "./prisma";
import { DOMAINS, type Domain } from "./domain";

// 서버 컴포넌트 전용 DB 조회. cacheComponents 환경이므로 요청 시점에 실행되도록 connection()을 먼저 호출하고,
// 호출하는 컴포넌트는 <Suspense> 안에서 렌더링한다.

export type CurriculumOption = {
  id: string;
  code: string;
  gradeLevel: string;
  chapterName: string;
  unitName: string;
  orderIndex: number;
};

/** 영역별 진도 단원 목록 (orderIndex 순) */
export async function getCurriculumOptions(): Promise<Record<Domain, CurriculumOption[]>> {
  await connection();
  const nodes = await prisma.curriculumNode.findMany({
    where: { orderIndex: { gt: 0 } }, // 시드에서 빠졌지만 기록 때문에 남은 단원(음수)은 제외
    orderBy: [{ domain: "asc" }, { orderIndex: "asc" }],
    select: { id: true, code: true, domain: true, gradeLevel: true, chapterName: true, unitName: true, orderIndex: true },
  });
  const grouped = Object.fromEntries(DOMAINS.map((d) => [d, [] as CurriculumOption[]])) as Record<Domain, CurriculumOption[]>;
  for (const { domain, ...rest } of nodes) grouped[domain as Domain]?.push(rest);
  return grouped;
}

const progressNodeSelect = {
  id: true,
  code: true,
  gradeLevel: true,
  chapterName: true,
  unitName: true,
  orderIndex: true,
} as const;

export async function getStudents() {
  await connection();
  return prisma.student.findMany({
    orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
    include: {
      algebraNode: { select: progressNodeSelect },
      geometryNode: { select: progressNodeSelect },
      statisticsNode: { select: progressNodeSelect },
    },
  });
}

export async function getStudentProfile(id: string) {
  await connection();
  const student = await prisma.student.findUnique({
    where: { id },
    include: {
      algebraNode: { select: { ...progressNodeSelect, prerequisites: { select: { code: true, unitName: true } } } },
      geometryNode: { select: { ...progressNodeSelect, prerequisites: { select: { code: true, unitName: true } } } },
      statisticsNode: { select: { ...progressNodeSelect, prerequisites: { select: { code: true, unitName: true } } } },
      assessments: {
        orderBy: { createdAt: "desc" },
        take: 10,
        include: { targetNode: { select: { gradeLevel: true, unitName: true } } },
      },
      nodeMasteries: {
        orderBy: { lastTestedAt: "desc" },
        include: { node: { select: { code: true, domain: true, gradeLevel: true, unitName: true } } },
      },
      weightAdjustments: { orderBy: { createdAt: "desc" }, take: 10 },
      weaknessQueue: {
        where: { resolved: false },
        orderBy: [{ priority: "asc" }, { queuedAt: "asc" }, { createdAt: "asc" }], // "HIGH" < "NORMAL" 알파벳 순 = HIGH 먼저, 같은 우선순위는 복습 차례 순
        include: { node: { select: { domain: true, gradeLevel: true, unitName: true } } },
      },
    },
  });
  if (!student) return null;

  // 영역별 트랙 길이와 '다음 소단원'
  const trackTotals = await prisma.curriculumNode.groupBy({
    by: ["domain"],
    where: { orderIndex: { gt: 0 } },
    _count: true,
  });
  const totalOf = (d: Domain) => trackTotals.find((t) => t.domain === d)?._count ?? 0;

  const nextOf = async (d: Domain, orderIndex?: number) =>
    orderIndex === undefined
      ? null
      : prisma.curriculumNode.findFirst({
          where: { domain: d, orderIndex: { gt: orderIndex } },
          orderBy: { orderIndex: "asc" },
          select: { gradeLevel: true, unitName: true },
        });

  const [nextAlgebra, nextGeometry, nextStatistics] = await Promise.all([
    nextOf("ALGEBRA", student.algebraNode?.orderIndex),
    nextOf("GEOMETRY", student.geometryNode?.orderIndex),
    nextOf("STATISTICS", student.statisticsNode?.orderIndex),
  ]);

  return {
    student,
    tracks: {
      ALGEBRA: { node: student.algebraNode, retryCount: student.algebraRetryCount, total: totalOf("ALGEBRA"), next: nextAlgebra },
      GEOMETRY: { node: student.geometryNode, retryCount: student.geometryRetryCount, total: totalOf("GEOMETRY"), next: nextGeometry },
      STATISTICS: { node: student.statisticsNode, retryCount: student.statisticsRetryCount, total: totalOf("STATISTICS"), next: nextStatistics },
    } satisfies Record<Domain, unknown>,
  };
}

export type StudentProfile = NonNullable<Awaited<ReturnType<typeof getStudentProfile>>>;

/** DB에 JSON 문자열로 저장된 태그 배열을 안전하게 읽는다. */
export function parseTags(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((t): t is string => typeof t === "string") : [];
  } catch {
    return [];
  }
}

/** 시험 만들기 화면: 학생 현재 진도 + 미해결 약점 대기열 */
export async function getAssessmentSetup(studentId: string) {
  await connection();
  return prisma.student.findUnique({
    where: { id: studentId },
    select: {
      id: true,
      name: true,
      grade: true,
      wConceptAlgebra: true,
      wConceptGeometry: true,
      wConceptStatistics: true,
      wSpeed: true,
      wStamina: true,
      classMinutes: true,
      algebraNode: { select: { ...progressNodeSelect, timeMultiplier: true } },
      geometryNode: { select: { ...progressNodeSelect, timeMultiplier: true } },
      statisticsNode: { select: { ...progressNodeSelect, timeMultiplier: true } },
      weaknessQueue: {
        where: { resolved: false },
        orderBy: [{ priority: "asc" }, { queuedAt: "asc" }, { createdAt: "asc" }],
        select: { nodeId: true, priority: true, node: { select: { domain: true, orderIndex: true } } },
      },
    },
  });
}

/** 오답지 복습용: 그 영역에서 가장 최근에 채점한 시험의 문항 (2026-12-15 결정: 같은 영역 시험만, §3.1) */
export async function getLatestGradedQuestions(studentId: string, domain: string) {
  const a = await prisma.assessment.findFirst({
    where: { studentId, domain, status: { not: "PRESCRIBED" } },
    orderBy: { gradedAt: "desc" },
    select: { questions: { select: { questionNum: true, nodeId: true, difficulty: true, status: true } } },
  });
  return a?.questions ?? [];
}

/** 채점 화면: 시험 + 문항 + 현 진도 단원의 선수 단원(결손 체크박스) */
export async function getAssessmentForGrading(id: string) {
  await connection();
  return prisma.assessment.findUnique({
    where: { id },
    include: {
      student: { select: { id: true, name: true, grade: true, wConceptAlgebra: true, wConceptGeometry: true, wConceptStatistics: true } },
      targetNode: {
        select: {
          gradeLevel: true,
          chapterName: true,
          unitName: true,
          prerequisites: { select: { id: true, unitName: true, gradeLevel: true, rootCauseLabel: true }, orderBy: { orderIndex: "asc" } },
        },
      },
      questions: {
        orderBy: { questionNum: "asc" },
        include: { node: { select: { unitName: true, gradeLevel: true, domain: true } } },
      },
    },
  });
}

/** 채점 결과 + 처방전 승인 화면 */
export async function getAssessmentResult(id: string) {
  await connection();
  return prisma.assessment.findUnique({
    where: { id },
    include: {
      student: { select: { id: true, name: true, grade: true } },
      targetNode: { select: { gradeLevel: true, unitName: true } },
      feedbacks: { orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
}

/** 처방전 확정 후 만들어진 다음 시험 (같은 학생, 이 시험 채점 뒤 생성된 첫 시험) */
export async function getFollowingAssessment(studentId: string, after: Date) {
  await connection();
  return prisma.assessment.findFirst({
    where: { studentId, createdAt: { gt: after }, aiPrescriptionJson: { not: null }, approvalStatus: { in: ["APPROVED", "MODIFIED"] } },
    orderBy: { createdAt: "asc" },
    select: { id: true, status: true },
  });
}

/** 메인 대시보드: 재원생별 진도 + 승인 대기 처방전 + 준비된 다음 시험 */
export async function getDashboard() {
  await connection();
  return prisma.student.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
    include: {
      algebraNode: { select: progressNodeSelect },
      geometryNode: { select: progressNodeSelect },
      statisticsNode: { select: progressNodeSelect },
      assessments: {
        where: { OR: [{ status: "PRESCRIBED" }, { status: "GRADED", approvalStatus: "PENDING" }] },
        orderBy: { createdAt: "desc" },
        include: { targetNode: { select: { gradeLevel: true, unitName: true } } },
      },
    },
  });
}
