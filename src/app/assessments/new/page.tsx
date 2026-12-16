import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getAssessmentSetup, getCurriculumOptions, getLatestGraded } from "@/lib/queries";
import { AssessmentCreateForm, type EngineInputs } from "./assessment-create-form";
import { DOMAINS, DifficultySchema, QuestionStatusSchema, type Domain } from "@/lib/domain";
import { highReviewUnits } from "@/lib/engine/prescribe";

export default function NewAssessmentPage(props: PageProps<"/assessments/new">) {
  return (
    <div className="mx-auto max-w-4xl">
      <Suspense fallback={<p className="text-sm text-slate-500">불러오는 중…</p>}>
        <Setup searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function Setup({ searchParams }: { searchParams: PageProps<"/assessments/new">["searchParams"] }) {
  const { studentId } = await searchParams;
  if (typeof studentId !== "string") notFound();
  const [student, options] = await Promise.all([getAssessmentSetup(studentId), getCurriculumOptions()]);
  if (!student) notFound();

  // §3.3·§3.7 엔진 입력: 영역별 k_unit·가중치, 결손 선수 단원(HIGH) 보강, 그 영역 가장 최근 시험의 오답 (처방전과 같은 규칙)
  const NODE_KEY = { ALGEBRA: "algebraNode", GEOMETRY: "geometryNode", STATISTICS: "statisticsNode" } as const;
  const CONCEPT = { ALGEBRA: "wConceptAlgebra", GEOMETRY: "wConceptGeometry", STATISTICS: "wConceptStatistics" } as const;
  // 오답지: 그 영역에서 가장 최근에 채점한 시험의 문항 (다른 영역 오답은 넣지 않는다, §3.1)
  const latest = await Promise.all(DOMAINS.map((d) => getLatestGraded(student.id, d)));
  const previousOf = (d: Domain) =>
    (latest[DOMAINS.indexOf(d)]?.questions ?? []).map((q) => ({
      questionNum: q.questionNum,
      nodeId: q.nodeId,
      difficulty: DifficultySchema.parse(q.difficulty),
      status: QuestionStatusSchema.parse(q.status),
    }));
  const engine: Partial<Record<Domain, EngineInputs>> = {};
  for (const d of DOMAINS) {
    const node = student[NODE_KEY[d]];
    if (!node) continue;
    engine[d] = {
      kUnit: node.timeMultiplier,
      wSpeed: student.wSpeed,
      wConcept: student[CONCEPT[d]],
      wStamina: student.wStamina,
      highUnits: highReviewUnits({
        testNode: { id: node.id, domain: d, orderIndex: node.orderIndex },
        weakness: student.weaknessQueue.map((w) => ({ nodeId: w.nodeId, priority: w.priority === "HIGH" ? "HIGH" : "NORMAL", domain: w.node.domain, orderIndex: w.node.orderIndex })),
      }),
      previous: previousOf(d),
    };
  }

  return (
    <>
      <Link href={`/students/${student.id}`} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" aria-hidden /> {student.name} 프로필
      </Link>
      <h1 className="mt-2 text-2xl font-bold text-slate-900">시험 만들기</h1>
      <p className="mt-1 text-sm text-slate-500">
        수식 엔진(§3.3)이 학생 가중치와 본 시험 풀이 시간으로 계산한 추천 구성이 미리 채워집니다. 그 영역 지난 시험의 X·T·C가 있으면 수업 앞 15분은 오답 복습 시간입니다. 매쓰플랫에서 실제로 출제한 대로 고쳐도 됩니다. 모든 문항은 O(정답)로 만들어지고, 채점 화면에서 틀린 문항만 바꾸면 됩니다.
      </p>
      <div className="mt-6">
        <AssessmentCreateForm student={student} options={options} engine={engine} />
      </div>
    </>
  );
}
