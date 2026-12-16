import { WEIGHT_META, type Domain, type LearnedWeightKey } from "./domain";
import { CONCEPT_KEY } from "./engine/evaluate";
import { DECISION_LABEL } from "./prescription-labels";
import type { Decision } from "./engine/prescribe";
import { SCORE_GAP_WARNING } from "./grading-check";

/**
 * 예외만 직접 보는 승인 (CLAUDE.md §3.12, 2026-12-16 원장님 결정)
 * 처방전이 아래 중 하나라도 해당하면 '예외'로 보고 선생님이 결과 화면에서 하나씩 확인한다.
 * 나머지(무난한 처방)는 대시보드에서 [선택한 처방 모두 승인]으로 한 번에 확정한다. 확정은 여전히 선생님이 누른다.
 * 1. 진급이 아닌 판정 (보충·하향 복습·조건부 진급). 단, 하향 복습 시험 뒤 현 진도로 돌아가는 보충은 무난으로 본다.
 * 2. AI가 엔진과 다른 판정이나 문항 수를 제안
 * 3. 채점이 예상 밖: 성취도와 채점 직전 시험 영역 개념력 차이 ≥ 0.30, 급변 감지(가중치 불확실성 재상승),
 *    실제 소요가 시험 시간의 절반 이하 또는 2배 이상
 * 4. 기준이 바뀌어 시스템이 자동으로 다시 만든 처방 (내용이 바뀌었을 수 있어 한 번은 직접 본다)
 */

/** 실제 소요 ÷ 시험 시간이 이 범위 밖(끝 포함)이면 예외 */
export const TIME_RATIO_EXCEPTION: readonly [number, number] = [0.5, 2];

export type TriageInput = {
  decision: Decision;
  engineDecision: Decision;
  nCore: number;
  engineNCore: number;
  /** 채점한 시험이 현 진도 단원이 아님 (하향 복습 시험) */
  sideTest: boolean;
  /** 시험 전체 (보정) 가중 성취도 */
  score: number;
  /** 채점한 시험의 영역 */
  testDomain: Domain;
  /** 채점 스냅샷의 가중치 변화 (before·shock) */
  changes: Partial<Record<LearnedWeightKey, { before: number; shock: boolean }>>;
  actualMinutes: number | null;
  allocatedMinutes: number;
  /** 자동으로 다시 만든 이유 (없으면 null) */
  autoRegenerated: string | null;
};

const pct = (v: number) => `${Math.round(v * 100)}%`;
const labelOf = (k: LearnedWeightKey) => WEIGHT_META.find((m) => m.key === k)?.label ?? k;

export function triagePrescription(i: TriageInput): { routine: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const returning = i.sideTest && i.decision === "REMEDIATE";
  if (i.decision !== "ADVANCE" && !returning) reasons.push(`${DECISION_LABEL[i.decision]} 판정`);
  if (i.decision !== i.engineDecision || i.nCore !== i.engineNCore) {
    const parts = [
      i.decision !== i.engineDecision ? `판정 ${DECISION_LABEL[i.engineDecision]} → ${DECISION_LABEL[i.decision]}` : "",
      i.nCore !== i.engineNCore ? `문항 수 ${i.engineNCore} → ${i.nCore}` : "",
    ].filter(Boolean);
    reasons.push(`AI가 엔진과 다르게 제안 (${parts.join(", ")})`);
  }
  const concept = i.changes[CONCEPT_KEY[i.testDomain]];
  if (concept && Math.abs(i.score - concept.before) >= SCORE_GAP_WARNING - 1e-9) {
    reasons.push(`성취도 ${pct(i.score)}가 평소 개념력 ${pct(concept.before)}와 ${Math.round(Math.abs(i.score - concept.before) * 100)}%p 차이`);
  }
  const shocks = (Object.keys(i.changes) as LearnedWeightKey[]).filter((k) => i.changes[k]?.shock);
  if (shocks.length) reasons.push(`급변 감지: ${shocks.map(labelOf).join(", ")}`);
  if (i.actualMinutes !== null && i.allocatedMinutes > 0) {
    const r = i.actualMinutes / i.allocatedMinutes;
    if (r <= TIME_RATIO_EXCEPTION[0] + 1e-9 || r >= TIME_RATIO_EXCEPTION[1] - 1e-9) {
      reasons.push(`실제 소요 ${i.actualMinutes}분 (시험 시간 ${i.allocatedMinutes}분)`);
    }
  }
  if (i.autoRegenerated) reasons.push(`기준이 바뀌어 자동으로 다시 만든 처방: ${i.autoRegenerated}`);
  return { routine: reasons.length === 0, reasons };
}
