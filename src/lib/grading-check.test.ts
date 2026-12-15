import { describe, expect, it } from "vitest";
import { gradingWarnings } from "./grading-check";

const q = (section: "REVIEW" | "CURRENT" | "BUFFER", status: "CORRECT" | "WRONG" | "TIME_OUT" | "CALC_ERROR") => ({ section, status });
const base = { coreScore: 0.7, conceptWeight: 0.6, checkedCount: 0, allocatedMinutes: 180, actualMinutes: null, questions: [q("CURRENT", "WRONG"), q("CURRENT", "CORRECT")] };

describe("채점 이상 입력 경고", () => {
  it("정상 입력이면 경고 없음 (차이 0.10)", () => {
    expect(gradingWarnings(base)).toEqual([]);
  });
  it("성취도 차이: 0.30 정확히는 경고, 0.29는 아님", () => {
    expect(gradingWarnings({ ...base, coreScore: 0.9 })).toHaveLength(1);
    expect(gradingWarnings({ ...base, coreScore: 0.89 })).toHaveLength(0);
    expect(gradingWarnings({ ...base, coreScore: 0.3 })[0]).toContain("30%p");
    expect(gradingWarnings({ ...base, coreScore: 0.31 })).toHaveLength(0);
  });
  it("결손 체크 + 현 진도 X 없음 → 경고 (복습 X는 세지 않음)", () => {
    const w = gradingWarnings({ ...base, checkedCount: 1, questions: [q("REVIEW", "WRONG"), q("CURRENT", "TIME_OUT")] });
    expect(w.some((x) => x.includes("역전파"))).toBe(true);
    expect(gradingWarnings({ ...base, checkedCount: 1 }).some((x) => x.includes("역전파"))).toBe(false);
  });
  it("실제 소요: 180분 기준 90분·270분은 경고, 91·269분은 아님", () => {
    expect(gradingWarnings({ ...base, actualMinutes: 90 })).toHaveLength(1);
    expect(gradingWarnings({ ...base, actualMinutes: 270 })).toHaveLength(1);
    expect(gradingWarnings({ ...base, actualMinutes: 91 })).toHaveLength(0);
    expect(gradingWarnings({ ...base, actualMinutes: 269 })).toHaveLength(0);
  });
  it("전부 O(버퍼 포함)면 경고", () => {
    expect(gradingWarnings({ ...base, coreScore: 0.6, questions: [q("CURRENT", "CORRECT"), q("BUFFER", "CORRECT")] }).some((x) => x.includes("모든 문항"))).toBe(true);
  });
});

describe("채점 경고 보강", () => {
  it("결손 체크 0개면 현 진도 X가 없어도 역전파 경고 없음", () => {
    expect(gradingWarnings({ ...base, questions: [q("CURRENT", "CORRECT"), q("CURRENT", "TIME_OUT")] }).some((x) => x.includes("역전파"))).toBe(false);
  });
  it("현 진도에 C·T만 있으면 X로 세지 않음 → 체크 시 경고", () => {
    expect(gradingWarnings({ ...base, checkedCount: 1, questions: [q("CURRENT", "CALC_ERROR"), q("CURRENT", "TIME_OUT")] }).some((x) => x.includes("역전파"))).toBe(true);
  });
  it("실제 소요 미입력(null)·시험 시간 0이면 시간 경고 없음", () => {
    expect(gradingWarnings({ ...base, actualMinutes: null })).toHaveLength(0);
    expect(gradingWarnings({ ...base, allocatedMinutes: 0, actualMinutes: 10 })).toHaveLength(0);
  });
});
