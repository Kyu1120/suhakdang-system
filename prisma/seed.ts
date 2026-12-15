import { PrismaClient } from "@prisma/client";
import { DomainSchema, type Domain } from "../src/lib/domain";
import { CURRICULUM, EXCLUDED_STANDARDS } from "./seed-data/curriculum";

const prisma = new PrismaClient();

/** 2022 개정 교육과정 [중학교 1∼3학년] 공식 성취기준 코드 전체 (영역별 개수: 수와 연산 10, 변화와 관계 22, 도형과 측정 19, 자료와 가능성 9) */
const OFFICIAL_STANDARDS = (
  [
    ["01", 10],
    ["02", 22],
    ["03", 19],
    ["04", 9],
  ] as const
).flatMap(([area, n]) => Array.from({ length: n }, (_, i) => `9수${area}-${String(i + 1).padStart(2, "0")}`));

/** 시드 데이터 무결성 검사: code 중복, domain 값, 선수 단원 존재 및 순서(앞 단원만 참조) */
function validate() {
  const seen = new Map<string, number>();
  CURRICULUM.forEach((node, i) => {
    DomainSchema.parse(node.domain);
    if (seen.has(node.code)) throw new Error(`중복 code: ${node.code}`);
    if (node.timeMultiplier <= 0) throw new Error(`timeMultiplier 오류: ${node.code}`);
    for (const p of node.prereqs) {
      const idx = seen.get(p);
      if (idx === undefined) throw new Error(`${node.code}의 선수 단원 ${p}가 없거나 뒤에 정의됨`);
    }
    for (const s of node.standards) {
      if (!OFFICIAL_STANDARDS.includes(s)) throw new Error(`${node.code}의 성취기준 코드 ${s}가 공식 목록에 없음`);
    }
    seen.set(node.code, i);
  });

  // 공식 성취기준이 빠짐없이 어느 소단원엔가 연결되었는지 확인
  const covered = new Set(CURRICULUM.flatMap((n) => n.standards));
  const missing = OFFICIAL_STANDARDS.filter((s) => !covered.has(s) && !EXCLUDED_STANDARDS.includes(s));
  if (missing.length) throw new Error(`소단원에 연결되지 않은 공식 성취기준: ${missing.join(", ")}`);
}

async function main() {
  validate();

  // 재시드 시 @@unique([domain, orderIndex]) 충돌을 피하기 위해 기존 순서를 임시 음수로 비운다.
  const existing = await prisma.curriculumNode.findMany({ select: { id: true } });
  await prisma.$transaction(
    existing.map((n, i) =>
      prisma.curriculumNode.update({ where: { id: n.id }, data: { orderIndex: -1 - i } }),
    ),
  );

  // 1) 단원 upsert (영역별 orderIndex 자동 부여)
  const counters: Record<Domain, number> = { ALGEBRA: 0, GEOMETRY: 0, STATISTICS: 0 };
  const idByCode = new Map<string, string>();

  for (const node of CURRICULUM) {
    const orderIndex = ++counters[node.domain];
    const data = {
      domain: node.domain,
      gradeLevel: node.gradeLevel,
      chapterName: node.chapterName,
      unitName: node.unitName,
      orderIndex,
      timeMultiplier: node.timeMultiplier,
      rootCauseLabel: node.rootCauseLabel,
      achievementStandards: JSON.stringify(node.standards),
    };
    const saved = await prisma.curriculumNode.upsert({
      where: { code: node.code },
      create: { code: node.code, ...data },
      update: data,
    });
    idByCode.set(node.code, saved.id);
  }

  // 2) 선수 단원 연결 (set으로 덮어써서 재실행해도 동일 결과)
  for (const node of CURRICULUM) {
    await prisma.curriculumNode.update({
      where: { code: node.code },
      data: {
        prerequisites: { set: node.prereqs.map((code) => ({ id: idByCode.get(code)! })) },
      },
    });
  }

  // 시드 목록에서 빠진 옛 단원: 학생 기록이 전혀 참조하지 않으면 삭제하고, 참조 중이면 남겨 두고 경고한다.
  const stale = await prisma.curriculumNode.findMany({
    where: { code: { notIn: CURRICULUM.map((n) => n.code) } },
    select: {
      id: true,
      code: true,
      _count: {
        select: {
          algebraStudents: true,
          geometryStudents: true,
          statisticsStudents: true,
          masteries: true,
          assessments: true,
          questionResults: true,
          weaknessEntries: true,
        },
      },
    },
  });
  const unused = stale.filter((n) => Object.values(n._count).every((c) => c === 0));
  const inUse = stale.filter((n) => !unused.includes(n));
  if (unused.length) {
    await prisma.curriculumNode.deleteMany({ where: { id: { in: unused.map((n) => n.id) } } });
    console.log(`🗑  시드에서 빠진 미사용 단원 ${unused.length}개 삭제:`, unused.map((n) => n.code));
  }
  if (inUse.length) {
    console.warn(`⚠ 시드에서 빠졌지만 학생 기록이 참조 중인 단원 ${inUse.length}개 (orderIndex 음수로 남음):`, inUse.map((n) => n.code));
  }

  console.log(
    `✅ 교육과정 시드 완료: 총 ${CURRICULUM.length}개 소단원 ` +
      `(대수 ${counters.ALGEBRA} / 기하 ${counters.GEOMETRY} / 통계 ${counters.STATISTICS})`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
