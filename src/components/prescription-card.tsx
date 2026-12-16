import { AlertTriangle, Bot, Calculator, MessageSquareQuote, Presentation } from "lucide-react";
import { DIFFICULTIES, DIFFICULTY_LABEL, DOMAIN_LABEL } from "@/lib/domain";
import { DECISION_LABEL, FOCUS_LABEL } from "@/lib/prescription-labels";
import { WRONG_MODE_LABEL, type Prescription } from "@/lib/prescription";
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

/** 난이도별 문항 수를 "하 1 · 중하 2 · 중 2"처럼 (0인 난이도는 뺀다) */
export function formatMix(m: Prescription["plan"]["current"]) {
  return DIFFICULTIES.filter((d) => m[d] > 0)
    .map((d) => `${DIFFICULTY_LABEL[d]} ${m[d]}`)
    .join(" · ");
}

const nums = (xs: number[]) => xs.map((n) => `${n}번`).join(", ");

const STATUS_SHORT = { CORRECT: "O", WRONG: "X", TIME_OUT: "T", CALC_ERROR: "C" } as const;

/**
 * 매쓰플랫 출제 세팅 (2026-12-16 결정): 수업 앞 오답 복습(오답 학습지) → 본 시험(① 결손 보강 → ② 현 진도 병합).
 * 2026-12-16 이전 처방전은 시험 안 오답지(WRONG 줄)와 숙제(homework)를 그대로 보여 준다.
 */
export function PlanSummary({ rx }: { rx: Prescription }) {
  const p = rx.plan;
  const range = (start: number, count: number) => (count === 0 ? "" : count === 1 ? `${start}번` : `${start}~${start + count - 1}번`);
  // buildQuestions와 같은 순서로 번호를 매긴다: 보강 줄 순서 → 현 진도
  const counts = p.review.map((r) => DIFFICULTIES.reduce((s, d) => s + r.mix[d], 0));
  const rows = p.review.map((r, i) => ({ ...r, n: counts[i], start: 1 + counts.slice(0, i).reduce((s, x) => s + x, 0) }));
  const high = rows.filter((r) => r.source === "HIGH");
  const wrong = rows.filter((r) => r.source === "WRONG");
  const t = rx.transition.testTargetNode;
  const hw = p.homework;
  const retryCount = (k: keyof typeof STATUS_SHORT) => p.retry.filter((q) => q.status === k).length;
  return (
    <div className="space-y-3">
      {p.retry.length > 0 && (
        <div className="rounded-lg bg-amber-50 p-4 text-sm ring-1 ring-amber-200">
          <p className="font-semibold text-amber-900">
            [수업 앞 오답 복습 {p.reviewMinutes}분]
            <span className="ml-2 font-normal text-amber-800">매쓰플랫 오답 학습지 · {WRONG_MODE_LABEL[p.wrongMode]} · {p.retry.length}문항</span>
          </p>
          <p className="mt-1 text-amber-900">
            지난 시험 {nums(p.retry.map((q) => q.questionNum))}{" "}
            <span className="text-xs text-amber-700">
              (
              {(["WRONG", "TIME_OUT", "CALC_ERROR"] as const)
                .filter((k) => retryCount(k) > 0)
                .map((k) => `${STATUS_SHORT[k]} ${retryCount(k)}`)
                .join(" · ")}
              )
            </span>
          </p>
          <p className="mt-1 text-xs text-amber-700">복습 시간에 다시 틀리거나 못 푼 문항은 채점 때 표시하면 숙제가 됩니다. 가중치에는 반영하지 않습니다.</p>
        </div>
      )}
      <div className="rounded-lg bg-slate-50 p-4 text-sm ring-1 ring-slate-200">
        <p className="font-semibold text-slate-900">
          [본 시험 {p.nCore}문항 / 풀이 {p.minutes}분]
          <span className="ml-2 font-normal text-slate-500">
            {p.nReview > 0 ? `${wrong.length > 0 ? "복습" : "결손 보강"} ${p.nReview} + ` : ""}현 진도 {p.nCurrent} · 문항당 예상 {Math.round(p.tExpected)}초
          </span>
        </p>
        <ol className="mt-2 space-y-2 text-slate-700">
          {high.length > 0 && (
            <li>
              <span className="font-medium text-slate-900">결손 선수 단원 보강</span>{" "}
              <span className="text-xs text-slate-500">({range(high[0].start, high.reduce((s, r) => s + r.n, 0))}, 난이도 &apos;중&apos;)</span>
              <div className="mt-0.5">
                {high.map((r) => (
                  <span key={r.nodeId} className="mr-3 inline-block">
                    [{r.gradeLevel} {r.unitName}] <span className="text-xs font-semibold text-red-600">HIGH</span> {r.n}문제
                  </span>
                ))}
              </div>
            </li>
          )}
          {wrong.length > 0 && (
            <li>
              <span className="font-medium text-slate-900">지난 시험 오답 학습지 · {WRONG_MODE_LABEL[p.wrongMode]}</span>{" "}
              <span className="text-xs text-slate-500">({range(wrong[0].start, wrong.length)})</span>
              <div className="mt-0.5">지난 시험 {nums(wrong.flatMap((r) => r.questionNums))}</div>
            </li>
          )}
          <li>
            <span className="font-medium text-slate-900">현 진도 학습지</span> <span className="text-xs text-slate-500">({range(p.nReview + 1, p.nCurrent)})</span>
            <div className="mt-0.5">
              [{t.gradeLevel} {t.unitName}] 매쓰플랫 난이도 <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-xs font-semibold text-indigo-800">{DIFFICULTY_LABEL[p.button]}</span> 선택 ·{" "}
              {p.nCurrent}문제 <span className="text-xs text-slate-500">(예상 구성 {formatMix(p.current) || "없음"})</span>
            </div>
          </li>
        </ol>
        {p.nReview > 0 && <p className="mt-2 text-xs text-slate-500">매쓰플랫에서 위 순서대로 학습지를 병합하면 번호가 채점 화면과 맞습니다.</p>}
        {hw && (hw.timeOut.length > 0 || hw.calcError.length > 0 || hw.overflowWrong.length > 0) && (
          <div className="mt-3 rounded-md bg-white px-3 py-2 text-xs text-slate-600 ring-1 ring-slate-200">
            <span className="font-semibold text-slate-800">숙제 (지난 시험)</span>
            {hw.timeOut.length > 0 && <span className="ml-2">시간부족 {nums(hw.timeOut)}</span>}
            {hw.calcError.length > 0 && <span className="ml-2">계산실수 {nums(hw.calcError)}</span>}
            {hw.overflowWrong.length > 0 && <span className="ml-2">시험에 넣지 않은 오답 {nums(hw.overflowWrong)}</span>}
          </div>
        )}
      </div>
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
                AI 조정 제안 · 엔진 값: {DECISION_LABEL[rx.engine.decision]}, {rx.engine.nCore}문항 → 제안: {DECISION_LABEL[rx.decision]}, {rx.plan.nCore}문항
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
              <dt className="text-xs text-slate-500">이번 성취도</dt>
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
