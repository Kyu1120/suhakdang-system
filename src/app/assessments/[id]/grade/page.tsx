import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getAssessmentForGrading } from "@/lib/queries";
import { DOMAIN_LABEL, DomainSchema } from "@/lib/domain";
import { CONCEPT_FIELD } from "@/lib/prescription";
import { DOMAIN_STYLE, formatDate } from "@/lib/ui";
import { GradingBoard } from "./grading-board";
import { parseRetrySheet } from "@/lib/retry-sheet";
import { SheetImport } from "./sheet-import";

export default function GradePage(props: PageProps<"/assessments/[id]/grade">) {
  return (
    <Suspense fallback={<p className="text-sm text-slate-500">시험을 불러오는 중…</p>}>
      <Grade params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Grade({
  params,
  searchParams,
}: {
  params: PageProps<"/assessments/[id]/grade">["params"];
  searchParams: PageProps<"/assessments/[id]/grade">["searchParams"];
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const a = await getAssessmentForGrading(id);
  if (!a) notFound();
  const domain = DomainSchema.parse(a.domain);

  return (
    <div>
      <Link href={`/students/${a.student.id}`} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" aria-hidden /> {a.student.name} 프로필
      </Link>
      <header className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            채점 · {a.student.name}
            <span className="ml-2 align-middle text-base font-medium text-slate-500">{a.student.grade}</span>
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500">
            <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ring-1 ${DOMAIN_STYLE[domain].badge}`}>{DOMAIN_LABEL[domain]}</span>
            {a.targetNode.gradeLevel} · {a.targetNode.unitName} · {a.reviewMinutes > 0 && `오답 복습 ${a.reviewMinutes}분 + `}본 시험 {a.allocatedMinutes}분 · {formatDate(a.createdAt)} 생성
          </p>
        </div>
      </header>

      {query.undone === "1" && a.status === "PRESCRIBED" && (
        <p role="status" className="mt-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800 ring-1 ring-emerald-200">
          채점을 취소했습니다. 가중치·숙련도·약점 대기열이 채점 전으로 돌아갔습니다. 다시 채점해 주세요.
        </p>
      )}
      {a.status !== "PRESCRIBED" ? (
        <p className="mt-6 rounded-xl bg-white p-6 text-sm text-slate-600 shadow-sm ring-1 ring-slate-200">
          이미 채점이 끝난 시험입니다 (가중치 중복 반영 방지).{" "}
          <Link href={`/students/${a.student.id}`} className="font-medium text-indigo-600 hover:text-indigo-500">
            프로필에서 결과 보기
          </Link>
        </p>
      ) : (
        <div className="mt-6 space-y-6">
          {query.sheet === "1" && (
            <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800 ring-1 ring-emerald-200">
              매쓰플랫 학습지를 가져왔습니다. 본 시험 {a.coreCount}문항(보강 {a.reviewCount} · 현 진도 {a.currentCount})으로 맞췄습니다.
            </p>
          )}
          <SheetImport assessmentId={a.id} importedTitle={a.sheetImportedAt ? (a.sheetTitle ?? "") : null} />
          <GradingBoard
            key={`${a.coreCount}-${a.sheetImportedAt?.getTime() ?? 0}`}
            assessmentId={a.id}
            questions={a.questions.map((q) => ({
              questionNum: q.questionNum,
              section: q.section,
              difficulty: q.difficulty,
              nodeId: q.nodeId,
              domain: q.node.domain,
              unitName: q.node.unitName,
              typeName: q.typeName,
            }))}
            prerequisites={a.targetNode.prerequisites}
            allocatedMinutes={a.allocatedMinutes}
            conceptWeight={a.student[CONCEPT_FIELD[domain]]}
            retry={parseRetrySheet(a.retrySheet)?.items ?? []}
            reviewMinutes={a.reviewMinutes}
          />
        </div>
      )}
    </div>
  );
}
