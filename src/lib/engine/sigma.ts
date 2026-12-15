import { SIGMA_BOUNDS } from "../domain";

/** 예측 오차 기준 (CLAUDE.md §3.4·§3.6: 절대값 0.20) */
export const SHOCK_ERROR_THRESHOLD = 0.2;
/** 안정화 감쇠율 */
export const SIGMA_DECAY = 0.85;
/** 급변 시 재상승 값 */
export const SIGMA_SHOCK = 0.6;
/** 급변으로 판정하는 연속 이탈 횟수 */
export const SHOCK_STREAK_TRIGGER = 2;

const [SIGMA_MIN, SIGMA_MAX] = SIGMA_BOUNDS;

/** 부동소수 오차로 0.2가 0.19999…로 계산되는 것을 막기 위해 1e-9 단위로 정리한다. */
export function predictionError(observed: number, predicted: number) {
  return Math.round(Math.abs(observed - predicted) * 1e9) / 1e9;
}

export type SigmaUpdate = { sigma: number; streak: number; shock: boolean };

/**
 * sigma 안정화 / 급변 감지 (CLAUDE.md §3.6)
 * - 오차 < 0.20 → sigma = max(0.15, sigma × 0.85), 연속 이탈 0
 * - 오차 ≥ 0.20 → 연속 이탈 +1, 2회 연속이면 sigma = max(sigma, 0.60) 후 연속 이탈 0
 */
export function updateSigma(sigma: number, streak: number, error: number): SigmaUpdate {
  if (error < SHOCK_ERROR_THRESHOLD) {
    return { sigma: clampSigma(Math.max(SIGMA_MIN, sigma * SIGMA_DECAY)), streak: 0, shock: false };
  }
  const next = streak + 1;
  if (next >= SHOCK_STREAK_TRIGGER) {
    return { sigma: clampSigma(Math.max(sigma, SIGMA_SHOCK)), streak: 0, shock: true };
  }
  return { sigma, streak: next, shock: false };
}

export function clampSigma(sigma: number) {
  return Math.min(SIGMA_MAX, Math.max(SIGMA_MIN, sigma));
}

/** α = 0.5 × sigma (CLAUDE.md §3.4) */
export function alphaOf(sigma: number) {
  return 0.5 * sigma;
}

/** New = (1 − α)·Old + α·관측값 */
export function ema(old: number, observed: number, alpha: number) {
  return (1 - alpha) * old + alpha * observed;
}
