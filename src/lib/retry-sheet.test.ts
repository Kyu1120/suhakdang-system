import { describe, expect, it } from "vitest";
import { buildRetrySheet, markRetry, parseRetrySheet, retryHomework } from "./retry-sheet";

const qs = [
  { questionNum: 5, nodeId: "B", unitName: "단원B", difficulty: "HIGH", status: "TIME_OUT" },
  { questionNum: 1, nodeId: "A", unitName: "단원A", difficulty: "MID", status: "CORRECT" },
  { questionNum: 2, nodeId: "A", unitName: "단원A", difficulty: "MID", status: "WRONG" },
  { questionNum: 3, nodeId: "A", unitName: "단원A", difficulty: "LOW", status: "CALC_ERROR" },
];

describe("오답 복습 학습지 (2026-12-16 결정)", () => {
  it("X·T·C만 번호 순, 채점 전에는 again = null", () => {
    const sheet = buildRetrySheet("a1", qs)!;
    expect(sheet.fromAssessmentId).toBe("a1");
    expect(sheet.items.map((it) => [it.questionNum, it.status, it.again])).toEqual([
      [2, "WRONG", null],
      [3, "CALC_ERROR", null],
      [5, "TIME_OUT", null],
    ]);
  });
  it("모두 O면 학습지 없음(null)", () => {
    expect(buildRetrySheet("a1", [qs[1]])).toBeNull();
  });
  it("다시 틀린 번호만 숙제, 저장·읽기 왕복", () => {
    const marked = markRetry(buildRetrySheet("a1", qs)!, [5, 2]);
    const back = parseRetrySheet(JSON.stringify(marked));
    expect(retryHomework(back).map((h) => h.questionNum)).toEqual([2, 5]);
    expect(back!.items.find((it) => it.questionNum === 3)!.again).toBe(false);
  });
  it("읽을 수 없거나 비어 있으면 null", () => {
    expect(parseRetrySheet(null)).toBeNull();
    expect(parseRetrySheet("{")).toBeNull();
    expect(parseRetrySheet(JSON.stringify({ fromAssessmentId: "a", items: [] }))).toBeNull();
    expect(retryHomework(null)).toEqual([]);
  });
});
