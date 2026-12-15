import { describe, expect, it } from "vitest";
import { adjustWeights } from "./adjust";

const weights = {
  wConceptAlgebra: 0.5,
  wConceptGeometry: 0.5,
  wConceptStatistics: 0.5,
  wSpeed: 0.5,
  wCareless: 0.3,
  wStamina: 0.5,
  wStretch: 0.2,
  targetMastery: 0.75,
  maxRetryLimit: 2,
};
const sigmas = { wConceptAlgebra: 0.3, wConceptGeometry: 0.8, wConceptStatistics: 0.8, wSpeed: 0.2, wCareless: 0.8, wStamina: 0.8, wStretch: 0.8 };

describe("가중치 보정 (2026-12-15 결정: sigma 0.60으로 재상승)", () => {
  it("대수 개념력 0.5 → 0.7: sigma 0.30 → 0.60", () => {
    expect(adjustWeights({ weights, sigmas, requested: { wConceptAlgebra: 0.7 } })).toEqual([
      { key: "wConceptAlgebra", before: 0.5, after: 0.7, sigmaBefore: 0.3, sigmaAfter: 0.6 },
    ]);
  });
  it("sigma가 이미 0.80이면 그대로 0.80 (max)", () => {
    expect(adjustWeights({ weights, sigmas, requested: { wStamina: 0.4 } })[0].sigmaAfter).toBe(0.8);
  });
  it("범위 밖은 클램핑: 속도 1.3 → 1.0, 실수 지수 −0.2 → 0.0", () => {
    const r = adjustWeights({ weights, sigmas, requested: { wSpeed: 1.3, wCareless: -0.2 } });
    expect(r.map((c) => [c.key, c.after])).toEqual([
      ["wSpeed", 1],
      ["wCareless", 0],
    ]);
  });
  it("목표 성취도·체류 한도는 sigma 없음, 체류 한도는 정수 반올림(2.6 → 3), 0.5 → 1로 클램핑", () => {
    expect(adjustWeights({ weights, sigmas, requested: { targetMastery: 0.8, maxRetryLimit: 2.6 } })).toEqual([
      { key: "targetMastery", before: 0.75, after: 0.8, sigmaBefore: null, sigmaAfter: null },
      { key: "maxRetryLimit", before: 2, after: 3, sigmaBefore: null, sigmaAfter: null },
    ]);
    expect(adjustWeights({ weights, sigmas, requested: { maxRetryLimit: 0.5 } })[0].after).toBe(1);
  });
  it("값이 같거나 반올림 결과가 같으면 변경 없음 (2.4 → 2)", () => {
    expect(adjustWeights({ weights, sigmas, requested: { wSpeed: 0.5, maxRetryLimit: 2.4 } })).toEqual([]);
  });
});

describe("보정 보강 (표시 반올림·경계)", () => {
  const w2 = { ...weights, wSpeed: 0.98578, wStretch: 0.95749 };
  it("표시값(소수 셋째 자리) 그대로 제출된 칸은 변경 아님: 0.98578 ← 0.986, 0.95749 ← 0.957 / 0.0006 차이는 변경", () => {
    expect(adjustWeights({ weights: w2, sigmas, requested: { wSpeed: 0.986, wStretch: 0.957 } })).toEqual([]);
    expect(adjustWeights({ weights: w2, sigmas, requested: { wSpeed: 0.98638 } }).map((c) => c.key)).toEqual(["wSpeed"]);
  });
  it("버퍼 소화력도 학습 가중치: sigma 0.80 유지, 0.2 → 0.5", () => {
    expect(adjustWeights({ weights, sigmas, requested: { wStretch: 0.5 } })).toEqual([
      { key: "wStretch", before: 0.2, after: 0.5, sigmaBefore: 0.8, sigmaAfter: 0.8 },
    ]);
  });
  it("목표 성취도 클램핑 0.5 → 0.60, 0.99 → 0.95 / 체류 한도 3.6 → 4 → 3 / NaN은 건너뜀", () => {
    expect(adjustWeights({ weights, sigmas, requested: { targetMastery: 0.5 } })[0].after).toBe(0.6);
    expect(adjustWeights({ weights, sigmas, requested: { targetMastery: 0.99 } })[0].after).toBe(0.95);
    expect(adjustWeights({ weights, sigmas, requested: { maxRetryLimit: 3.6 } })[0].after).toBe(3);
    expect(adjustWeights({ weights, sigmas, requested: { wSpeed: Number.NaN } })).toEqual([]);
  });
});
