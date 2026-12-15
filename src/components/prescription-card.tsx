import { AlertTriangle, Bot, Calculator, MessageSquareQuote, Presentation } from "lucide-react";
import { DOMAIN_LABEL } from "@/lib/domain";
import { DECISION_LABEL, FOCUS_LABEL } from "@/lib/prescription-labels";
import type { Prescription } from "@/lib/prescription";
import { DOMAIN_STYLE, formatPercent } from "@/lib/ui";

const DECISION_STYLE: Record<Prescription["decision"], string> = {
  ADVANCE: "bg-emerald-100 text-emerald-800",
  CONDITIONAL: "bg-sky-100 text-sky-800",
  REMEDIATE: "bg-amber-100 text-amber-800",
  DOWNGRADE: "bg-red-100 text-red-800",
};

export function DecisionBadge({ decision }: { decision: Prescription["decision"] }) {
  return <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${DECISION_STYLE[decision]}`}>{DECISION_LABEL[decision]}</span>;
}

export function ConceptBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-800">
      <Presentation className="size-3.5" aria-hidden /> 1:1 개념 설명 필요
    </span>
  );
}

/** 매쓰플랫 출제 세팅 요약: [총 N문항 / 제한 M분] */
export function PlanSummary({ rx }: { rx: Prescription }) {
  const p = rx.plan;
  const range = (start: number, count: number) => (count === 0 ? "" : count === 1 ? `${start}번` : `${start}~${start + count - 1}번`);
  const reviewRange = range(1, p.nReview);
  const currentRange = range(p.nReview + 1, p.nCurrent);
  const bufferRange = range(p.nCore + 1, p.nTotal - p.nCore);
  const t = rx.transition.testTargetNode;
  return (
    <div className="rounded-lg bg-slate-50 p-4 text-sm ring-1 ring-slate-200">
      <p className="font-semibold text-slate-900">
        [총 {p.nTotal}문항 / 풀이 {p.minutes}분]
        <span className="ml-2 font-normal text-slate-500">
          핵심 {p.nCore} + 버퍼 {p.nTotal - p.nCore} · 문항당 예상 {Math.round(p.tExpected)}초
        </span>
      </p>
      <ul className="mt-2 space-y-1.5 text-slate-700">
        <li>
          <span className="inline-block w-36 text-slate-500">복습 구간 {reviewRange && `(${reviewRange})`}</span>
          {p.review.length === 0
            ? "없음"
            : p.review.map((r) => (
                <span key={r.nodeId} className="mr-3 inline-block">
                  [{r.gradeLevel} {r.unitName}]{r.priority === "HIGH" && <span className="ml-1 text-xs font-semibold text-red-600">HIGH</span>} 중 {r.mid}
                </span>
              ))}
        </li>
        <li>
          <span className="inline-block w-36 text-slate-500">현 진도 구간 ({currentRange})</span>[{t.gradeLevel} {t.unitName}] 하 {p.current.low} / 중 {p.current.mid} / 상{" "}
          {p.current.high}
        </li>
        <li>
          <span className="inline-block w-36 text-slate-500">버퍼 구간 ({bufferRange})</span>[{t.unitName} 심화] 상 {p.nTotal - p.nCore}
          <span className="ml-1 text-xs text-slate-400">(조기 종료 방지)</span>
        </li>
      </ul>
    </div>
  );
}

/** AI(또는 수식 엔진 폴백) 처방전 전체 카드 */
export function PrescriptionCard({
  rx,
  title = "AI 수업 처방전",
  resolveHeading = "약점 해소 예정 (승인 때 확정)",
}: {
  rx: Prescription;
  title?: string;
  resolveHeading?: string;
}) {
  const adjusted = rx.adjustmentReason !== null;
  const progress = rx.transition.progressNode;
  return (
    <section aria-label={title} className="space-y-4 rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-1 text-base font-semibold text-slate-900">{title}</h2>
        <DecisionBadge decision={rx.decision} />
        {rx.needsConceptExplanation && <ConceptBadge />}
        {rx.source === "AI" ? (
          <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-xs text-indigo-700">
            <Bot className="size-3.5" aria-hidden /> AI ({rx.model})
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
            <Calculator className="size-3.5" aria-hidden /> 수식 엔진 기본 처방
          </span>
        )}
      </div>
      {rx.aiError && (
        <p className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-200">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden /> AI 처방을 받지 못해 수식 엔진 처방으로 대신했습니다: {rx.aiError}
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <h3 className="text-xs font-semibold text-slate-500">진도 판정</h3>
          <p className="mt-1 text-sm text-slate-800">{rx.decisionReason}</p>
          {adjusted && (
            <div className="mt-2 rounded-lg bg-indigo-50 px-3 py-2 text-xs text-indigo-900 ring-1 ring-indigo-200">
              <p className="font-semibold">
                AI 조정 제안 · 엔진 값: {DECISION_LABEL[rx.engine.decision]}, 핵심 {rx.engine.nCore}문항 → 제안: {DECISION_LABEL[rx.decision]}, 핵심 {rx.plan.nCore}문항
              </p>
              <p className="mt-1">{rx.adjustmentReason}</p>
            </div>
          )}
          <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-lg bg-slate-50 px-3 py-2">
              <dt className="text-xs text-slate-500">승인 후 {DOMAIN_LABEL[rx.trackDomain]} 진도</dt>
              <dd className="font-medium text-slate-900">
                <span className={`mr-1 text-xs ${DOMAIN_STYLE[rx.trackDomain].text}`}>{progress.gradeLevel}</span>
                {progress.unitName}
              </dd>
              <dd className="text-xs text-slate-500">보충 횟수 → {rx.transition.retryCountAfter}회</dd>
            </div>
            <div className="rounded-lg bg-slate-50 px-3 py-2">
              <dt className="text-xs text-slate-500">이번 핵심 성취도</dt>
              <dd className="text-lg font-semibold tabular-nums text-slate-900">{formatPercent(rx.score)}</dd>
              {rx.remediationFocus !== "NONE" && <dd className="text-xs text-slate-500">보충 방향: {FOCUS_LABEL[rx.remediationFocus]}</dd>}
            </div>
          </dl>
        </div>
        <div>
          <h3 className="flex items-center gap-1 text-xs font-semibold text-slate-500">
            <MessageSquareQuote className="size-3.5" aria-hidden /> 선생님 수업 개입 가이드
          </h3>
          <p className="mt-1 rounded-lg bg-violet-50 px-3 py-2 text-sm leading-relaxed text-violet-950 ring-1 ring-violet-200">{rx.interventionGuide}</p>
          {rx.explanationPoints.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {rx.explanationPoints.map((p) => (
                <li key={p} className="rounded bg-violet-100 px-2 py-0.5 text-xs text-violet-800">
                  {p}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {rx.weaknessUpdate.resolve.length > 0 && (
        <div>
          <h3 className="mb-1 text-xs font-semibold text-slate-500">{resolveHeading}</h3>
          <ul className="flex flex-wrap gap-1.5">
            {rx.weaknessUpdate.resolve.map((w) => (
              <li key={w.id} className="rounded bg-emerald-50 px-2 py-0.5 text-xs text-emerald-800 ring-1 ring-emerald-200">
                {w.gradeLevel} {w.unitName} · 이번 {Math.round(w.score * 100)}%
              </li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <h3 className="mb-2 text-xs font-semibold text-slate-500">다음 시험 매쓰플랫 출제 세팅</h3>
        <PlanSummary rx={rx} />
      </div>
    </section>
  );
}
