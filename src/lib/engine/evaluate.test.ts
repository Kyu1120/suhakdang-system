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
  wStretch: 0.8,
};
const zeroStreaks = { wConceptAlgebra: 0, wConceptGeometry: 0, wConceptStatistics: 0, wSpeed: 0, wCareless: 0, wStamina: 0, wStretch: 0 };

/**
 * 기준 시험: 복습 2문항(R, 중) + 현 진도 8문항(T: 하2·중4·상2) + 버퍼 5문항(T, 상) 전부 TIME_OUT
 *  1 R 중 O | 2 R 중 X | 3 T 하 O | 4 T 하 O | 5 T 중 O | 6 T 중 X | 7 T 중 C | 8 T 중 O | 9 T 상 T | 10 T 상 O
 * 핵심 총 배점 = 1.5×2 + 1×2 + 1.5×4 + 2.2×2 = 15.4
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
  ...[11, 12, 13, 14, 15].map((n) => q(n, "BUFFER", "T", "HIGH", "TIME_OUT")),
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

  it("지구력: 전반 5/6.5, 후반 3.7/8.9, 관측 = 후반÷전반 = 0.540449 → 0.516180", () => {
    const observed = 3.7 / 8.9 / (5 / 6.5);
    expect(r.changes.wStamina?.observed).toBeCloseTo(observed, 10);
    expect(r.weights.wStamina).toBeCloseTo(0.3 + 0.4 * observed, 10);
  });

  it("버퍼 전부 TIME_OUT → w_stretch 0.2 × 0.95 = 0.19, sigma 유지, 다른 가중치 영향 없음", () => {
    expect(r.weights.wStretch).toBeCloseTo(0.19, 10);
    expect(r.sigmas.wStretch).toBe(0.8);
    expect(r.bufferScore).toBe(0);
  });

  it("버퍼 TIME_OUT은 속도 관측값에 들어가지 않는다", () => {
    expect(r.changes.wSpeed?.observed).toBeCloseTo(0.9, 10);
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
    expect(r.changes.wStamina?.observed).toBeCloseTo(3.7 / 8.9 / (5 / 6.5), 10);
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

describe("evaluateAssessment — 버퍼 w_stretch", () => {
  const withBuffer = (statuses: GradedQuestion["status"][]) =>
    baseQuestions.filter((x) => x.section !== "BUFFER").concat(statuses.map((s, i) => q(11 + i, "BUFFER", "T", "HIGH", s)));

  it("버퍼 2/5 정답 → Buffer_Score 0.4, w_stretch 0.6×0.2 + 0.4×0.4 = 0.28, 오차 0.2 → 연속 이탈 1", () => {
    const r = evaluateAssessment(baseInput({ questions: withBuffer(["CORRECT", "CORRECT", "WRONG", "TIME_OUT", "TIME_OUT"]) }));
    expect(r.bufferScore).toBeCloseTo(0.4, 10);
    expect(r.weights.wStretch).toBeCloseTo(0.28, 10);
    expect(r.streaks.wStretch).toBe(1);
  });

  it("정답이 있어도 상향만: 기존 0.6, Buffer_Score 0.2 → 0.6 유지", () => {
    const r = evaluateAssessment(
      baseInput({ questions: withBuffer(["CORRECT", "WRONG", "WRONG", "TIME_OUT", "TIME_OUT"]), weights: { ...WEIGHT_DEFAULTS, wStretch: 0.6 } }),
    );
    expect(r.weights.wStretch).toBe(0.6);
  });

  it("버퍼 전원 오답이어도 w_careless 등 다른 가중치에 영향 없음 (버퍼 TIME_OUT 경우와 동일)", () => {
    const allWrong = evaluateAssessment(baseInput({ questions: withBuffer(["WRONG", "CALC_ERROR", "WRONG", "WRONG", "CALC_ERROR"]) }));
    const allTimeout = evaluateAssessment(baseInput());
    expect(allWrong.weights.wStretch).toBeCloseTo(0.19, 10);
    expect({ ...allWrong.weights, wStretch: 0 }).toEqual({ ...allTimeout.weights, wStretch: 0 });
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
    expect(r.changes.wStretch?.note).toBe("버퍼 문항 없음");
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

  it("핵심 구간이 비면 오류", () => {
    expect(() => evaluateAssessment(baseInput({ questions: [q(1, "BUFFER", "T", "HIGH", "CORRECT")] }))).toThrow();
  });
});

describe("evaluateAssessment — 검증관 지적 보강 테스트", () => {
  const bufferOf = (status: GradedQuestion["status"]) =>
    baseQuestions.filter((x) => x.section !== "BUFFER").concat([11, 12, 13, 14, 15].map((n) => q(n, "BUFFER", "T", "HIGH", status)));

  it("버퍼 정답도 w_stretch 외에는 아무것도 바꾸지 않는다 (가중치·sigma·연속 이탈·숙련도·핵심 성취도)", () => {
    const allCorrect = evaluateAssessment(baseInput({ questions: bufferOf("CORRECT") }));
    const allTimeout = evaluateAssessment(baseInput({ questions: bufferOf("TIME_OUT") }));
    const strip = <T extends Record<string, unknown>>(o: T) => ({ ...o, wStretch: 0 });
    expect(strip(allCorrect.weights)).toEqual(strip(allTimeout.weights));
    expect(strip(allCorrect.sigmas)).toEqual(strip(allTimeout.sigmas));
    expect(strip(allCorrect.streaks)).toEqual(strip(allTimeout.streaks));
    expect(allCorrect.masteryChanges).toEqual(allTimeout.masteryChanges);
    expect(allCorrect.coreWeightedScore).toBe(allTimeout.coreWeightedScore);
  });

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

  it("버퍼 정답 없음(0.95 감쇠)일 때 w_stretch 연속 이탈 횟수와 sigma는 그대로", () => {
    const r = evaluateAssessment(baseInput({ streaks: { ...zeroStreaks, wStretch: 1 }, sigmas: { ...coldSigmas, wStretch: 0.4 } }));
    expect(r.streaks.wStretch).toBe(1);
    expect(r.sigmas.wStretch).toBe(0.4);
  });

  it("상향만 허용돼 값이 유지돼도 sigma 규칙은 적용: 기존 0.6, Buffer 0.2 → 오차 0.4 → 연속 이탈 1", () => {
    const r = evaluateAssessment(
      baseInput({
        questions: baseQuestions.filter((x) => x.section !== "BUFFER").concat(
          (["CORRECT", "WRONG", "WRONG", "TIME_OUT", "TIME_OUT"] as const).map((s, i) => q(11 + i, "BUFFER", "T", "HIGH", s)),
        ),
        weights: { ...WEIGHT_DEFAULTS, wStretch: 0.6 },
      }),
    );
    expect(r.weights.wStretch).toBe(0.6);
    expect(r.streaks.wStretch).toBe(1);
  });

  it("체크한 선수 단원이 핵심 구간에도 나오면 EMA 먼저, 차감은 그 다음: 0.6×0.8+0.4×0.5 = 0.68 → −1.05/15.4", () => {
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

  it("핵심 문항이 홀수(5)면 전반부 ⌊5/2⌋=2문항: 전반 1.0, 후반 1/3 → 관측 1/3", () => {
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
