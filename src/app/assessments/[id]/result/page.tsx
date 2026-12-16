import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CheckCircle2, ClipboardCheck, NotebookPen, RefreshCw } from "lucide-react";
import { connection } from "next/server";
import { ensureFreshPrescription } from "@/lib/prescription-status";
import { parseRetrySheet, retryHomework } from "@/lib/retry-sheet";
import { getAssessmentResult, getCurriculumOptions, getFollowingAssessment } from "@/lib/queries";
import { approvalOptions, loadContext, parsePrescription } from "@/lib/prescription";
import { parseSnapshot } from "@/lib/assessment-input";
import { PrescriptionCard } from "@/components/prescription-card";
import { GradingResult } from "@/components/grading-result";
import { formatDate } from "@/lib/ui";
import { UndoGrading } from "./undo-grading";
import { ApprovalPanel, GenerateOnly } from "./approval-panel";

export default function ResultPage(props: PageProps<"/assessments/[id]/result">) {
  return (
    <Suspense fallback={<p className="text-sm text-slate-500">처방전을 불러오는 중…</p>}>
      <Result params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Result({
  params,
  searchParams,
}: {
  params: PageProps<"/assessments/[id]/result">["params"];
  searchParams: PageProps<"/assessments/[id]/result">["searchParams"];
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  // 낡은 처방(만든 뒤 기준이 바뀐 처방)이면 현재 기준으로 자동으로 다시 만든다 (§3.12, 2026-12-16 결정)
  await connection();
  await ensureFreshPrescription(id);
  const a = await getAssessmentResult(id);
  if (!a) notFound();
  if (a.status === "PRESCRIBED") {
    return (
      <p className="rounded-xl bg-white p-6 text-sm text-slate-600 shadow-sm ring-1 ring-slate-200">
        아직 채점하지 않은 시험입니다.{" "}
        <Link href={`/assessments/${a.id}/grade`} className="font-medium text-indigo-600">
          채점하러 가기
        </Link>
      </p>
    );
  }

  // 채점 뒤 처방전 저장이 실패하면 이 칸에는 이 시험을 출제할 때의 처방(지난 처방)이 남아 있다 → 이번 처방으로 보이지 않게 한다
  const stored = parsePrescription(a.aiPrescriptionJson);
  const rx = stored && a.gradedAt && new Date(stored.generatedAt) >= a.gradedAt ? stored : null;
  const snapshot = parseSnapshot(a.weightSnapshot);
  const pending = a.status === "GRADED" && a.approvalStatus === "PENDING";
  const closed = a.status === "CLOSED";
  const retry = parseRetrySheet(a.retrySheet);
  const homework = retryHomework(retry);

  return (
    <div className="space-y-6">
      <div>
        <Link href={`/students/${a.student.id}`} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
          <ArrowLeft className="size-4" aria-hidden /> {a.student.name} 프로필
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">
          채점 결과 · 처방전 브리핑
          <span className="ml-2 align-middle text-base font-medium text-slate-500">
            {a.student.name} {a.student.grade}
          </span>
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          {a.targetNode.gradeLevel} · {a.targetNode.unitName} · {a.gradedAt ? `${formatDate(a.gradedAt)} 채점` : ""}
        </p>
      </div>

      {pending && rx?.autoRegenerated && (
        <p role="status" className="flex items-start gap-2 rounded-lg bg-sky-50 px-4 py-3 text-sm text-sky-900 ring-1 ring-sky-200">
          <RefreshCw className="mt-0.5 size-4 shrink-0" aria-hidden />
          처방전을 만든 뒤 기준이 바뀌어({rx.autoRegenerated}) 현재 기준으로 자동으로 다시 만들었습니다. 바뀐 내용을 확인한 뒤 승인해 주세요.
        </p>
      )}

      {retry && (
        <section aria-label="오답 복습 결과" className="rounded-xl bg-amber-50 px-5 py-4 text-sm ring-1 ring-amber-200">
          <h2 className="flex items-center gap-1.5 font-semibold text-amber-950">
            <NotebookPen className="size-4" aria-hidden /> 수업 앞 오답 복습 · {retry.items.length}문항 중 다시 틀림 {homework.length}
          </h2>
          <p className="mt-1 text-amber-900">
            {homework.length > 0
              ? `숙제: 지난 시험 ${homework.map((h) => `${h.questionNum}번(${h.unitName})`).join(", ")}`
              : "모두 다시 맞혔습니다. 숙제 없음."}
          </p>
        </section>
      )}

      {query.regenerated === "1" && (
        <p role="status" className="flex items-center gap-2 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800 ring-1 ring-emerald-200">
          <CheckCircle2 className="size-4" aria-hidden /> 처방전을 다시 만들었습니다.
        </p>
      )}

      {closed && (
        <ClosedNotice
          studentId={a.student.id}
          gradedAt={a.gradedAt ?? a.updatedAt}
          approval={a.approvalStatus}
          note={a.teacherOverrideNote}
          confirmedResolve={stored?.confirmedResolve}
        />
      )}

      {rx ? (
        <PrescriptionCard rx={rx} title={closed ? "AI 처방전 (확정 전 제안)" : "AI 수업 처방전"} resolveHeading={closed ? "약점 해소 제안 (확정 결과는 위 안내)" : undefined} />
      ) : (
        a.status === "GRADED" && <GenerateOnly assessmentId={a.id} />
      )}

      {pending && rx && <Approval assessmentId={a.id} rx={rx} />}

      {a.status === "GRADED" && <UndoGrading assessmentId={a.id} />}

      {snapshot && <GradingResult snapshot={snapshot} highlight={false} />}
    </div>
  );
}

async function Approval({ assessmentId, rx }: { assessmentId: string; rx: NonNullable<ReturnType<typeof parsePrescription>> }) {
  const [ctx, options] = await Promise.all([loadContext(assessmentId), getCurriculumOptions()]);
  const { allowed, suggestions } = approvalOptions(ctx);
  return (
    <ApprovalPanel
      assessmentId={assessmentId}
      defaults={{
        decision: rx.decision,
        testTargetNodeId: rx.transition.testTargetNode.id,
        needsConceptExplanation: rx.needsConceptExplanation,
        minutes: rx.plan.minutes,
        classMinutes: ctx.student.classMinutes,
        nCore: rx.plan.nCore,
        resolve: rx.weaknessUpdate.resolve,
        wrongMode: rx.plan.wrongMode,
        reviewMinutes: rx.plan.reviewMinutes,
        // 옛 처방전은 시험 안 오답지(WRONG 줄), 새 처방전은 수업 앞 오답 복습 학습지
        wrongCount: rx.plan.retry.length + rx.plan.review.filter((r) => r.source === "WRONG").length,
      }}
      allowed={allowed}
      suggestions={suggestions}
      options={options}
    />
  );
}

async function ClosedNotice({
  studentId,
  gradedAt,
  approval,
  note,
  confirmedResolve,
}: {
  studentId: string;
  gradedAt: Date;
  approval: string;
  note: string | null;
  /** 이 시험 확정 때 저장한 실제 해소 목록 (이 기능 전에 확정한 시험은 없음) */
  confirmedResolve?: string[];
}) {
  const next = await getFollowingAssessment(studentId, gradedAt);
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-900 ring-1 ring-emerald-200">
      <p className="flex items-center gap-2">
        <CheckCircle2 className="size-4" aria-hidden />
        선생님이 {approval === "MODIFIED" ? "수정해서" : "승인해서"} 확정한 처방전입니다.
        {note && <span className="text-emerald-700">메모: “{note}”</span>}
        {confirmedResolve && <span className="text-emerald-700">약점 해소 확정: {confirmedResolve.length ? confirmedResolve.join(", ") : "없음"}</span>}
      </p>
      {next && next.status === "PRESCRIBED" && (
        <Link href={`/assessments/${next.id}/grade`} className="inline-flex items-center gap-1 font-semibold text-indigo-700 hover:text-indigo-600">
          <ClipboardCheck className="size-4" aria-hidden /> 다음 시험 채점하기
        </Link>
      )}
    </div>
  );
}
