import { describe, expect, it } from "vitest";
import { evaluateAssessment, type EvaluateInput } from "./evaluate";
import type { GradedQuestion } from "./scoring";
import { weightedScore } from "./scoring";
import { predictionError, updateSigma } from "./sigma";
import { WEIGHT_DEFAULTS } from "../domain";

// 기대값은 모두 CLAUDE.md §3.4·§3.6 공식으로 손으로 계산한 값이다 (구현을 베끼지 않음).

const q = (
  questionNum: number,
  section: GradedQuestion["section"],
  nodeId: string,
  difficulty: GradedQuestion["difficulty"],
  status: GradedQuestion["status"],
  domain: GradedQuestion["domain"] = "ALGEBRA",
): GradedQuestion => ({ questionNum, section, nodeId, domain, difficulty, status });

const coldSigmas = {
  wConceptAlgebra: 0.8,
  wConceptGeometry: 0.8,
  wConceptStatistics: 0.8,
  wSpeed: 0.8,
  wCareless: 0.8,
  wStamina: 0.8,
};
const zeroStreaks = { wConceptAlgebra: 0, wConceptGeometry: 0, wConceptStatistics: 0, wSpeed: 0, wCareless: 0, wStamina: 0 };

/**
 * 기준 시험: 복습 2문항(R, 중) + 현 진도 8문항(T: 하2·중4·상2). 버퍼 구간 없음 (2026-12-15 결정)
 *  1 R 중 O | 2 R 중 X | 3 T 하 O | 4 T 하 O | 5 T 중 O | 6 T 중 X | 7 T 중 C | 8 T 중 O | 9 T 상 T | 10 T 상 O
 * 시험 총 배점 = 1.5×2 + 1×2 + 1.5×4 + 2.2×2 = 15.4
 * 원 점수 획득 = 1.5 + 1 + 1 + 1.5 + 1.5 + 2.2 = 8.7  → 8.7/15.4 = 0.564935…
 */
const baseQuestions: GradedQuestion[] = [
  q(1, "REVIEW", "R", "MID", "CORRECT"),
  q(2, "REVIEW", "R", "MID", "WRONG"),
  q(3, "CURRENT", "T", "LOW", "CORRECT"),
  q(4, "CURRENT", "T", "LOW", "CORRECT"),
  q(5, "CURRENT", "T", "MID", "CORRECT"),
  q(6, "CURRENT", "T", "MID", "WRONG"),
  q(7, "CURRENT", "T", "MID", "CALC_ERROR"),
  q(8, "CURRENT", "T", "MID", "CORRECT"),
  q(9, "CURRENT", "T", "HIGH", "TIME_OUT"),
  q(10, "CURRENT", "T", "HIGH", "CORRECT"),
];

const baseInput = (over: Partial<EvaluateInput> = {}): EvaluateInput => ({
  questions: baseQuestions,
  checkedPrereqNodeIds: [],
  weights: { ...WEIGHT_DEFAULTS },
  sigmas: { ...coldSigmas },
  streaks: { ...zeroStreaks },
  masteries: {},
  ...over,
});

describe("weightedScore (난이도 배점 하 1.0 / 중 1.5 / 상 2.2)", () => {
  it("정답 배점 합 ÷ 전체 배점 합", () => {
    expect(weightedScore([q(1, "CURRENT", "T", "LOW", "CORRECT"), q(2, "CURRENT", "T", "HIGH", "WRONG")])).toBeCloseTo(1 / 3.2, 10);
  });
  it("TIME_OUT·CALC_ERROR도 0점", () => {
    expect(weightedScore([q(1, "CURRENT", "T", "MID", "TIME_OUT"), q(2, "CURRENT", "T", "MID", "CALC_ERROR")])).toBe(0);
  });
});

describe("updateSigma (안정화·급변 감지)", () => {
  it("오차 < 0.20 → sigma × 0.85, 연속 이탈 초기화", () => {
    expect(updateSigma(0.8, 1, 0.1)).toEqual({ sigma: 0.68, streak: 0, shock: false });
  });
  it("하한 0.15", () => {
    expect(updateSigma(0.16, 0, 0).sigma).toBe(0.15);
  });
  it("오차 ≥ 0.20 1회로는 오르지 않는다", () => {
    expect(updateSigma(0.3, 0, 0.25)).toEqual({ sigma: 0.3, streak: 1, shock: false });
  });
  it("2회 연속 이탈 → sigma 0.60 재상승, 횟수 초기화", () => {
    expect(updateSigma(0.3, 1, 0.25)).toEqual({ sigma: 0.6, streak: 0, shock: true });
  });
  it("이미 0.60보다 크면 낮추지 않는다", () => {
    expect(updateSigma(0.8, 1, 0.3)).toEqual({ sigma: 0.8, streak: 0, shock: true });
  });
  it("정확히 0.20 (부동소수 0.7−0.5)은 이탈로 본다", () => {
    expect(predictionError(0.7, 0.5)).toBe(0.2);
    expect(updateSigma(0.5, 0, predictionError(0.7, 0.5)).streak).toBe(1);
  });
});

describe("evaluateAssessment — 기본 시험 (역전파 없음)", () => {
  const r = evaluateAssessment(baseInput());

  it("핵심 가중 성취도 = 8.7/15.4", () => {
    expect(r.coreWeightedScore).toBeCloseTo(8.7 / 15.4, 10);
    expect(r.rawCoreWeightedScore).toBeCloseTo(8.7 / 15.4, 10);
  });

  it("대수 개념력: α=0.4 → 0.6×0.5 + 0.4×0.564935 = 0.525974, 오차 0.065 → sigma 0.68", () => {
    expect(r.weights.wConceptAlgebra).toBeCloseTo(0.525974026, 8);
    expect(r.sigmas.wConceptAlgebra).toBeCloseTo(0.68, 10);
  });

  it("다른 영역 개념력은 그대로 (영역 분리)", () => {
    expect(r.weights.wConceptGeometry).toBe(0.5);
    expect(r.sigmas.wConceptGeometry).toBe(0.8);
    expect(r.changes.wConceptGeometry).toBeUndefined();
  });

  it("속도: 관측 1 − 1/10 = 0.9 → 0.66, 오차 0.4 → 연속 이탈 1, sigma 유지", () => {
    expect(r.weights.wSpeed).toBeCloseTo(0.66, 10);
    expect(r.sigmas.wSpeed).toBe(0.8);
    expect(r.streaks.wSpeed).toBe(1);
  });

  it("실수: 관측 C/(O+C) = 1/7 → 0.6×0.3 + 0.4/7 = 0.237143, sigma 0.68", () => {
    expect(r.weights.wCareless).toBeCloseTo(0.18 + 0.4 / 7, 10);
    expect(r.sigmas.wCareless).toBeCloseTo(0.68, 10);
  });

  it("지구력: 현 진도(3~10번)만 반으로 — 전반 3~6번 3.5/5 = 0.7, 후반 7~10번 3.7/7.4 = 0.5, 관측 = 0.5/0.7 = 0.714286 → 0.585714", () => {
    const observed = 0.5 / 0.7;
    expect(r.changes.wStamina?.observed).toBeCloseTo(observed, 10);
    expect(r.weights.wStamina).toBeCloseTo(0.3 + 0.4 * observed, 10);
  });

  it("버퍼·w_stretch 관련 결과는 없다 (8대 가중치)", () => {
    expect(r.weights).not.toHaveProperty("wStretch");
    expect(r).not.toHaveProperty("bufferScore");
    expect(Object.keys(r.changes).sort()).toEqual(["wCareless", "wConceptAlgebra", "wSpeed", "wStamina"]);
  });

  it("목표 성취도·최대 체류 한도는 바뀌지 않는다", () => {
    expect(r.weights.targetMastery).toBe(0.75);
    expect(r.weights.maxRetryLimit).toBe(2);
  });

  it("단원 숙련도: R 관측 1.5/3 = 0.5 → 0.5, T 관측 7.2/12.4 → 0.3 + 0.4×0.580645 = 0.532258", () => {
    const byNode = Object.fromEntries(r.masteryChanges.map((m) => [m.nodeId, m]));
    expect(byNode.R.after).toBeCloseTo(0.5, 10);
    expect(byNode.T.after).toBeCloseTo(0.3 + (0.4 * 7.2) / 12.4, 10);
    expect(r.backprop.applied).toBe(false);
    expect(r.weaknessNodeIds).toEqual([]);
  });
});

describe("evaluateAssessment — 역전파 70:30", () => {
  const r = evaluateAssessment(baseInput({ checkedPrereqNodeIds: ["P1", "P2"], masteries: { P1: 0.6 } }));

  it("현 진도 X(6번, 중 1.5)만 70% 복원: (8.7 + 1.05)/15.4 = 0.633117 (복습 X·C·T는 보정 없음)", () => {
    expect(r.coreWeightedScore).toBeCloseTo(9.75 / 15.4, 10);
    expect(r.rawCoreWeightedScore).toBeCloseTo(8.7 / 15.4, 10);
  });

  it("개념력은 보정 성취도로: 0.3 + 0.4×0.633117 = 0.553247", () => {
    expect(r.weights.wConceptAlgebra).toBeCloseTo(0.3 + (0.4 * 9.75) / 15.4, 10);
  });

  it("공통 가중치는 원 점수로 (지구력 동일)", () => {
    expect(r.changes.wStamina?.observed).toBeCloseTo(0.5 / 0.7, 10);
  });

  it("전이량 1.05/15.4 = 0.068182를 2개 선수 단원에 균등 차감 (각 0.034091)", () => {
    expect(r.backprop.transferredShare).toBeCloseTo(1.05 / 15.4, 10);
    expect(r.backprop.perNodeDeduction).toBeCloseTo(1.05 / 15.4 / 2, 10);
    const byNode = Object.fromEntries(r.masteryChanges.map((m) => [m.nodeId, m]));
    expect(byNode.P1.after).toBeCloseTo(0.6 - 1.05 / 15.4 / 2, 10);
    expect(byNode.P2.before).toBe(0.5);
    expect(byNode.P2.after).toBeCloseTo(0.5 - 1.05 / 15.4 / 2, 10);
    expect(byNode.P2.observed).toBeNull();
  });

  it("현 단원 숙련도는 보정 관측값 8.25/12.4로", () => {
    const t = r.masteryChanges.find((m) => m.nodeId === "T")!;
    expect(t.after).toBeCloseTo(0.3 + (0.4 * 8.25) / 12.4, 10);
  });

  it("체크된 선수 단원은 WeaknessQueue 대상", () => {
    expect(r.weaknessNodeIds).toEqual(["P1", "P2"]);
  });
});

describe("evaluateAssessment — 복합 시험 영역 분리·경계", () => {
  it("복습이 기하 단원이면 기하 개념력은 복습 문항만으로, 대수는 현 진도만으로", () => {
    const questions = [
      q(1, "REVIEW", "G", "MID", "CORRECT", "GEOMETRY"),
      q(2, "REVIEW", "G", "MID", "WRONG", "GEOMETRY"),
      q(3, "CURRENT", "T", "LOW", "CORRECT"),
      q(4, "CURRENT", "T", "HIGH", "WRONG"),
    ];
    const r = evaluateAssessment(baseInput({ questions }));
    expect(r.coreScoreByDomain.GEOMETRY).toBeCloseTo(0.5, 10);
    expect(r.coreScoreByDomain.ALGEBRA).toBeCloseTo(1 / 3.2, 10);
    expect(r.weights.wConceptGeometry).toBeCloseTo(0.5, 10);
    expect(r.weights.wConceptAlgebra).toBeCloseTo(0.3 + 0.4 / 3.2, 10);
    expect(r.weights.wConceptStatistics).toBe(0.5);
  });

  it("개념력 하한 0.1 클램핑: 0.12 → 0.6×0.12 = 0.072 → 0.1", () => {
    const questions = [q(1, "CURRENT", "T", "MID", "WRONG"), q(2, "CURRENT", "T", "MID", "WRONG")];
    const r = evaluateAssessment(baseInput({ questions, weights: { ...WEIGHT_DEFAULTS, wConceptAlgebra: 0.12 } }));
    expect(r.weights.wConceptAlgebra).toBe(0.1);
  });

  it("정답·계산실수가 없으면 실수 지수 미갱신, 전반부 0점이면 지구력 미갱신", () => {
    const questions = [q(1, "CURRENT", "T", "MID", "WRONG"), q(2, "CURRENT", "T", "MID", "WRONG")];
    const r = evaluateAssessment(baseInput({ questions }));
    expect(r.weights.wCareless).toBe(0.3);
    expect(r.changes.wCareless?.observed).toBeNull();
    expect(r.weights.wStamina).toBe(0.5);
    expect(r.sigmas.wStamina).toBe(0.8);
  });

  it("문항이 없으면 오류", () => {
    expect(() => evaluateAssessment(baseInput({ questions: [] }))).toThrow();
  });
});

describe("evaluateAssessment — 검증관 지적 보강 테스트", () => {
  it("채점 흐름에서 2회 연속 이탈: 속도 연속 1회·sigma 0.3 → 오차 0.4 → sigma 0.6, α는 갱신 전 0.3으로 0.85×0.5+0.15×0.9 = 0.56", () => {
    const r = evaluateAssessment(baseInput({ sigmas: { ...coldSigmas, wSpeed: 0.3 }, streaks: { ...zeroStreaks, wSpeed: 1 } }));
    expect(r.changes.wSpeed?.shock).toBe(true);
    expect(r.sigmas.wSpeed).toBe(0.6);
    expect(r.streaks.wSpeed).toBe(0);
    expect(r.weights.wSpeed).toBeCloseTo(0.56, 10);
  });

  it("단원 숙련도 α는 그 영역 개념력 sigma(갱신 전 0.3 → α 0.15)를 쓴다", () => {
    const r = evaluateAssessment(baseInput({ sigmas: { ...coldSigmas, wConceptAlgebra: 0.3 } }));
    const t = r.masteryChanges.find((m) => m.nodeId === "T")!;
    expect(t.after).toBeCloseTo(0.85 * 0.5 + (0.15 * 7.2) / 12.4, 10);
  });

  it("체크한 선수 단원이 시험에도 나오면 EMA 먼저, 차감은 그 다음: 0.6×0.8+0.4×0.5 = 0.68 → −1.05/15.4", () => {
    const r = evaluateAssessment(baseInput({ checkedPrereqNodeIds: ["R"], masteries: { R: 0.8 } }));
    const rr = r.masteryChanges.find((m) => m.nodeId === "R")!;
    expect(rr.before).toBe(0.8);
    expect(rr.observed).toBeCloseTo(0.5, 10);
    expect(rr.after).toBeCloseTo(0.68 - 1.05 / 15.4, 10);
  });

  it("같은 선수 단원을 중복 체크해도 1개로 센다", () => {
    const r = evaluateAssessment(baseInput({ checkedPrereqNodeIds: ["P1", "P1"] }));
    expect(r.weaknessNodeIds).toEqual(["P1"]);
    expect(r.backprop.perNodeDeduction).toBeCloseTo(1.05 / 15.4, 10);
  });

  it("지구력 관측값 상한 1: 전반 0.5, 후반 1.0 → min(1, 2) = 1 → 0.7", () => {
    const questions = [q(1, "CURRENT", "T", "MID", "CORRECT"), q(2, "CURRENT", "T", "MID", "WRONG"), q(3, "CURRENT", "T", "MID", "CORRECT"), q(4, "CURRENT", "T", "MID", "CORRECT")];
    const r = evaluateAssessment(baseInput({ questions }));
    expect(r.changes.wStamina?.observed).toBe(1);
    expect(r.weights.wStamina).toBeCloseTo(0.7, 10);
  });

  it("현 진도 문항이 홀수(5)면 전반부 ⌊5/2⌋=2문항: 전반 1.0, 후반 1/3 → 관측 1/3", () => {
    const questions = [
      q(1, "CURRENT", "T", "LOW", "CORRECT"),
      q(2, "CURRENT", "T", "LOW", "CORRECT"),
      q(3, "CURRENT", "T", "LOW", "CORRECT"),
      q(4, "CURRENT", "T", "LOW", "WRONG"),
      q(5, "CURRENT", "T", "LOW", "WRONG"),
    ];
    const r = evaluateAssessment(baseInput({ questions }));
    expect(r.changes.wStamina?.observed).toBeCloseTo(1 / 3, 10);
  });

  it("지구력은 복습 문항을 보지 않는다: 복습이 전부 X여도 현 진도 하 O·O·X·X → 전반 1, 후반 0 → 관측 0", () => {
    const questions = [
      q(1, "REVIEW", "R", "MID", "WRONG"),
      q(2, "REVIEW", "R", "MID", "WRONG"),
      q(3, "CURRENT", "T", "LOW", "CORRECT"),
      q(4, "CURRENT", "T", "LOW", "CORRECT"),
      q(5, "CURRENT", "T", "LOW", "WRONG"),
      q(6, "CURRENT", "T", "LOW", "WRONG"),
    ];
    const r = evaluateAssessment(baseInput({ questions }));
    expect(r.changes.wStamina?.observed).toBe(0);
    expect(r.weights.wStamina).toBeCloseTo(0.3, 10);
  });

  it("현 진도가 정확히 2문항이면 갱신: 중 O·O → 관측 1 → 0.7, 오차 0.5 → 연속 이탈 1", () => {
    const questions = [q(1, "REVIEW", "R", "MID", "WRONG"), q(2, "CURRENT", "T", "MID", "CORRECT"), q(3, "CURRENT", "T", "MID", "CORRECT")];
    const r = evaluateAssessment(baseInput({ questions }));
    expect(r.changes.wStamina?.observed).toBe(1);
    expect(r.weights.wStamina).toBeCloseTo(0.7, 10);
    expect(r.streaks.wStamina).toBe(1);
  });

  it("현 진도가 1문항뿐이면 지구력 미갱신 (복습이 많아도)", () => {
    const questions = [q(1, "REVIEW", "R", "MID", "CORRECT"), q(2, "REVIEW", "R", "MID", "WRONG"), q(3, "CURRENT", "T", "MID", "CORRECT")];
    const r = evaluateAssessment(baseInput({ questions }));
    expect(r.changes.wStamina?.observed).toBeNull();
    expect(r.weights.wStamina).toBe(0.5);
    expect(r.sigmas.wStamina).toBe(0.8);
  });

  it("복습 구간 TIME_OUT도 속도에서 감점 (버퍼 면제 폐지): 복습 T 1 + 현 진도 O 1 → 관측 1 − 1/2 = 0.5", () => {
    const questions = [q(1, "REVIEW", "R", "MID", "TIME_OUT"), q(2, "CURRENT", "T", "MID", "CORRECT")];
    const r = evaluateAssessment(baseInput({ questions }));
    expect(r.changes.wSpeed?.observed).toBe(0.5);
    expect(r.weights.wSpeed).toBeCloseTo(0.5, 10);
  });

  it("속도 하한 0.1: 기존 0.12, 전부 TIME_OUT → 0.072 → 0.1", () => {
    const questions = [q(1, "CURRENT", "T", "MID", "TIME_OUT"), q(2, "CURRENT", "T", "MID", "TIME_OUT")];
    const r = evaluateAssessment(baseInput({ questions, weights: { ...WEIGHT_DEFAULTS, wSpeed: 0.12 } }));
    expect(r.weights.wSpeed).toBe(0.1);
  });

  it("체크했지만 현 진도 X가 없으면 전이량 0, 숙련도 그대로, 약점 대기열 등록은 한다", () => {
    const questions = [q(1, "CURRENT", "T", "MID", "CORRECT"), q(2, "CURRENT", "T", "MID", "TIME_OUT")];
    const r = evaluateAssessment(baseInput({ questions, checkedPrereqNodeIds: ["P1"] }));
    expect(r.backprop.transferredShare).toBe(0);
    const p1 = r.masteryChanges.find((m) => m.nodeId === "P1")!;
    expect(p1.after).toBe(0.5);
    expect(r.weaknessNodeIds).toEqual(["P1"]);
  });
});

describe("난이도 5단계 배점 (2026-12-15 결정: 하 1.0 / 중하 1.25 / 중 1.5 / 상 2.2 / 최상 3.0)", () => {
  it("5문항 중 중하·최상 정답, 나머지 X → (1.25 + 3.0) / (1.0 + 1.25 + 1.5 + 2.2 + 3.0) = 4.25 / 8.95 = 0.474860", () => {
    const qs: GradedQuestion[] = [
      q(1, "CURRENT", "A", "LOW", "WRONG"),
      q(2, "CURRENT", "A", "MID_LOW", "CORRECT"),
      q(3, "CURRENT", "A", "MID", "WRONG"),
      q(4, "CURRENT", "A", "HIGH", "WRONG"),
      q(5, "CURRENT", "A", "TOP", "CORRECT"),
    ];
    expect(weightedScore(qs)).toBeCloseTo(4.25 / 8.95, 9);
  });
  it("역전파 보정: 현 진도 최상 X는 3.0 × 0.7 = 2.1을 돌려받는다 → 중하 정답 1.25 + 2.1 = 3.35 / 4.25", () => {
    const qs: GradedQuestion[] = [q(1, "CURRENT", "A", "MID_LOW", "CORRECT"), q(2, "CURRENT", "A", "TOP", "WRONG")];
    expect(weightedScore(qs, true)).toBeCloseTo(3.35 / 4.25, 9);
  });
  it("복습 구간 최상 X는 역전파 보정을 받지 않고, 현 진도 중하 T·최상 C도 0점 → 1.0 / (3.0 + 1.25 + 3.0 + 1.0)", () => {
    const qs: GradedQuestion[] = [
      q(1, "REVIEW", "A", "TOP", "WRONG"),
      q(2, "CURRENT", "A", "MID_LOW", "TIME_OUT"),
      q(3, "CURRENT", "A", "TOP", "CALC_ERROR"),
      q(4, "CURRENT", "A", "LOW", "CORRECT"),
    ];
    expect(weightedScore(qs, true)).toBeCloseTo(1 / 8.25, 9);
  });
});
