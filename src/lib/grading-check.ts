import type { GradedQuestion } from "./engine/scoring";

/** 이상 입력 경고 기준 (2026-12-15 원장님 결정) */
export const SCORE_GAP_WARNING = 0.3;
/** 실제 소요 시간이 시험 시간의 이 배율 밖이면 경고 */
export const MINUTES_RATIO_WARNING: readonly [number, number] = [0.5, 1.5];

export type GradingCheckInput = {
  questions: Pick<GradedQuestion, "section" | "status">[];
  /** 핵심 구간 (보정) 가중 성취도 미리보기 */
  coreScore: number;
  /** 시험 영역의 현재 개념력 */
  conceptWeight: number;
  checkedCount: number;
  allocatedMinutes: number;
  actualMinutes: number | null;
};

/**
 * 채점 제출 전 이상 입력 경고 (막지 않고 다시 보게만 한다).
 * - 핵심 성취도가 시험 영역 개념력과 0.30 이상 차이
 * - 결손 체크했는데 현 진도 X가 없음 (역전파가 옮길 감점이 없음)
 * - 실제 소요 시간이 시험 시간의 50% 이하 또는 150% 이상
 * - 모든 문항이 O (기본값 그대로 제출했을 수 있음)
 */
export function gradingWarnings(i: GradingCheckInput): string[] {
  const out: string[] = [];
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  if (Math.abs(i.coreScore - i.conceptWeight) >= SCORE_GAP_WARNING - 1e-9) {
    out.push(`이번 핵심 성취도 ${pct(i.coreScore)}가 평소 개념력 ${pct(i.conceptWeight)}와 ${Math.round(Math.abs(i.coreScore - i.conceptWeight) * 100)}%p 차이 납니다. 채점이 맞는지 확인해 주세요.`);
  }
  if (i.checkedCount > 0 && !i.questions.some((q) => q.section === "CURRENT" && q.status === "WRONG")) {
    out.push("결손 선수 단원을 체크했지만 현 진도 X(오답)가 없어 역전파로 옮길 감점이 없습니다. 선수 단원은 약점 대기열(HIGH)에만 등록됩니다.");
  }
  if (i.actualMinutes !== null && i.allocatedMinutes > 0) {
    const r = i.actualMinutes / i.allocatedMinutes;
    if (r <= MINUTES_RATIO_WARNING[0] || r >= MINUTES_RATIO_WARNING[1]) {
      out.push(`실제 소요 ${i.actualMinutes}분이 시험 시간 ${i.allocatedMinutes}분과 크게 다릅니다. 숫자를 확인해 주세요.`);
    }
  }
  if (i.questions.length > 0 && i.questions.every((q) => q.status === "CORRECT")) {
    out.push("모든 문항이 O(정답)입니다. 기본값 그대로 제출하는 것은 아닌지 확인해 주세요.");
  }
  return out;
}
