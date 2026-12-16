import { describe, expect, it } from "vitest";
import { triagePrescription, type TriageInput } from "./approval-triage";

const base: TriageInput = {
  decision: "ADVANCE",
  engineDecision: "ADVANCE",
  nCore: 30,
  engineNCore: 30,
  sideTest: false,
  score: 0.82,
  testDomain: "ALGEBRA",
  changes: { wConceptAlgebra: { before: 0.7, shock: false }, wSpeed: { before: 0.6, shock: false } },
  actualMinutes: 150,
  allocatedMinutes: 165,
  autoRegenerated: null,
};
const t = (o: Partial<TriageInput>) => triagePrescription({ ...base, ...o });

describe("예외만 직접 보는 승인 (2026-12-16 결정)", () => {
  it("정상 진급·엔진과 같음·성취도 차이 12%p·급변 없음·소요 91% → 무난", () => {
    expect(t({})).toEqual({ routine: true, reasons: [] });
  });
  it("보충·하향 복습·조건부 진급은 예외, 하향 복습 시험 뒤 현 진도 복귀(보충)는 무난", () => {
    expect(t({ decision: "REMEDIATE", engineDecision: "REMEDIATE" }).routine).toBe(false);
    expect(t({ decision: "DOWNGRADE", engineDecision: "DOWNGRADE" }).reasons).toEqual(["하향 복습 판정"]);
    expect(t({ decision: "CONDITIONAL", engineDecision: "CONDITIONAL" }).routine).toBe(false);
    expect(t({ decision: "REMEDIATE", engineDecision: "REMEDIATE", sideTest: true }).routine).toBe(true);
  });
  it("AI가 판정이나 문항 수를 엔진과 다르게 제안하면 예외", () => {
    expect(t({ engineDecision: "REMEDIATE" }).reasons).toEqual(["AI가 엔진과 다르게 제안 (판정 보충 → 정상 진급)"]);
    expect(t({ engineNCore: 28 }).reasons).toEqual(["AI가 엔진과 다르게 제안 (문항 수 28 → 30)"]);
  });
  it("성취도와 시험 영역 개념력 차이: 정확히 0.30이면 예외, 0.29면 무난 (다른 영역 개념력은 보지 않음)", () => {
    expect(t({ score: 1.0 }).reasons).toEqual(["성취도 100%가 평소 개념력 70%와 30%p 차이"]);
    expect(t({ score: 0.99 }).routine).toBe(true);
    expect(t({ score: 1.0, testDomain: "GEOMETRY" }).routine).toBe(true);
  });
  it("급변 감지된 가중치가 있으면 예외", () => {
    expect(t({ changes: { ...base.changes, wSpeed: { before: 0.6, shock: true } } }).reasons).toEqual(["급변 감지: 풀이 속도"]);
  });
  it("실제 소요: 시험 시간의 50%(82.5 → 82분)·200%(330분) 경계는 예외, 83분·329분은 무난, 안 적었으면 보지 않음", () => {
    expect(t({ actualMinutes: 82 }).routine).toBe(false);
    expect(t({ actualMinutes: 83 }).routine).toBe(true);
    expect(t({ actualMinutes: 330 }).reasons).toEqual(["실제 소요 330분 (시험 시간 165분)"]);
    expect(t({ actualMinutes: 329 }).routine).toBe(true);
    expect(t({ actualMinutes: 100, allocatedMinutes: 200 }).routine).toBe(false);
    expect(t({ actualMinutes: null }).routine).toBe(true);
  });
  it("자동으로 다시 만든 처방은 한 번 직접 본다, 이유가 여러 개면 모두 적는다", () => {
    expect(t({ autoRegenerated: "가중치 보정" }).reasons).toEqual(["기준이 바뀌어 자동으로 다시 만든 처방: 가중치 보정"]);
    expect(t({ decision: "REMEDIATE", engineDecision: "REMEDIATE", score: 0.3 }).reasons).toHaveLength(2);
  });
});
