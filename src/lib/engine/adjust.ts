import { SIGMA_KEY_OF, WEIGHT_BOUNDS, type LearnedWeightKey, type WeightKey } from "../domain";
import { SIGMA_SHOCK, clampSigma } from "./sigma";

export type AdjustInput = {
  weights: Record<WeightKey, number>;
  sigmas: Record<LearnedWeightKey, number>;
  /** 선생님이 새로 넣은 값 (바꾸지 않은 키는 생략하거나 같은 값) */
  requested: Partial<Record<WeightKey, number>>;
};

export type AdjustChange = {
  key: WeightKey;
  before: number;
  after: number;
  /** 학습 가중치만: 보정값은 시험으로 확인되지 않았으므로 sigma를 0.60 이상으로 올린다 */
  sigmaBefore: number | null;
  sigmaAfter: number | null;
};

/** 보정 화면은 소수 셋째 자리까지 보여 주므로, 그 반올림 안의 차이(≤ 0.0005)는 바꾸지 않은 것으로 본다 */
export const ADJUST_DISPLAY_EPSILON = 0.0005;

const isLearned = (k: WeightKey): k is LearnedWeightKey => k in SIGMA_KEY_OF;

/**
 * 선생님 가중치 직접 보정 (2026-12-15 원장님 결정).
 * - 값은 §3.2 범위로 클램핑, max_retry_limit는 정수로 반올림
 * - 학습 가중치는 sigma = max(sigma, 0.60), 연속 이탈 횟수 0 (급변 때와 같은 재상승)
 * - 값이 그대로인 키는 바꾸지 않는다
 */
export function adjustWeights(i: AdjustInput): AdjustChange[] {
  const out: AdjustChange[] = [];
  for (const [k, v] of Object.entries(i.requested) as [WeightKey, number][]) {
    if (v === undefined || !Number.isFinite(v)) continue;
    const [min, max] = WEIGHT_BOUNDS[k];
    const raw = k === "maxRetryLimit" ? Math.round(v) : v;
    const after = Math.min(max, Math.max(min, raw));
    const before = i.weights[k];
    // 입력 그대로(클램핑 전)가 표시값 반올림 범위 안이면 손대지 않은 칸이다
    if (k !== "maxRetryLimit" && Math.abs(v - before) <= ADJUST_DISPLAY_EPSILON + 1e-9) continue;
    if (Math.abs(after - before) < 1e-9) continue;
    const sigmaBefore = isLearned(k) ? i.sigmas[k] : null;
    out.push({ key: k, before, after, sigmaBefore, sigmaAfter: sigmaBefore === null ? null : clampSigma(Math.max(sigmaBefore, SIGMA_SHOCK)) });
  }
  return out;
}
