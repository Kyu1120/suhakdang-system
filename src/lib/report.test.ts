import { describe, expect, it } from "vitest";
import { buildUnitReports, formatMinutes, summarize, toPoints, type ReportTest } from "./report";

const A = { id: "a", unitName: "제곱근의 뜻", gradeLevel: "중3-1" };
const B = { id: "b", unitName: "근호 계산", gradeLevel: "중3-1" };
const P = { id: "p", unitName: "유리수", gradeLevel: "중2-1" };
const G = { id: "g", unitName: "삼각형", gradeLevel: "중2-2" };

function t(id: string, day: number, over: Partial<ReportTest>): ReportTest {
  return {
    id,
    gradedAt: new Date(2026, 11, day, 16),
    trackDomain: "ALGEBRA",
    decision: "REMEDIATE",
    targetNode: A,
    score: 0.5,
    conceptBefore: 0.5,
    conceptAfter: 0.5,
    actualMinutes: 170,
    allocatedMinutes: 180,
    counts: { correct: 20, wrong: 5, timeOut: 3, calcError: 2 },
    ...over,
  };
}

describe("buildUnitReports", () => {
  it("보충 → 하향 복습 → 정상 진급을 한 단원으로 묶고, 진행 중 단원은 뺀다", () => {
    const units = buildUnitReports([
      // 순서를 섞어도 채점 시각 순으로 처리한다
      t("t3", 9, { decision: "ADVANCE", score: 0.82, conceptBefore: 0.48, conceptAfter: 0.61, actualMinutes: null }),
      t("t1", 2, { score: 0.4, conceptBefore: 0.42, conceptAfter: 0.41 }),
      t("t2", 4, { decision: "DOWNGRADE", targetNode: P, score: 0.3, conceptBefore: 0.41, conceptAfter: 0.38 }),
      t("t4", 11, { targetNode: B, score: 0.55 }),
    ]);
    expect(units).toHaveLength(1);
    const u = units[0];
    expect(u.node).toEqual(A);
    expect(u.decision).toBe("ADVANCE");
    expect(u.startedAt).toEqual(new Date(2026, 11, 2, 16));
    expect(u.finishedAt).toEqual(new Date(2026, 11, 9, 16));
    expect(u.conceptBefore).toBe(0.42);
    expect(u.conceptAfter).toBe(0.61);
    expect(u.tests.map((x) => [x.id, x.side])).toEqual([["t1", false], ["t2", true], ["t3", false]]);
    // 시험 3개 × 30문항
    expect(u.questions).toBe(90);
    expect(u.counts).toEqual({ correct: 60, wrong: 15, timeOut: 9, calcError: 6 });
    // 170 + 170 + (실제 소요 없음 → 시험 시간 180)
    expect(u.minutes).toBe(520);
    expect(u.estimatedTests).toBe(1);
  });

  it("영역 트랙은 따로 묶는다 (대수 진행 중에 기하 단원이 끝나도 섞이지 않는다)", () => {
    const units = buildUnitReports([
      t("a1", 1, {}),
      t("g1", 2, { trackDomain: "GEOMETRY", targetNode: G, decision: "CONDITIONAL", conceptBefore: 0.6, conceptAfter: 0.58 }),
      t("a2", 3, { decision: "ADVANCE", conceptAfter: 0.7 }),
      t("a3", 5, { targetNode: B, decision: "ADVANCE", conceptBefore: 0.7, conceptAfter: 0.74 }),
    ]);
    expect(units.map((u) => [u.domain, u.node.unitName, u.tests.length, u.conceptBefore, u.conceptAfter])).toEqual([
      ["GEOMETRY", "삼각형", 1, 0.6, 0.58],
      ["ALGEBRA", "제곱근의 뜻", 2, 0.5, 0.7],
      ["ALGEBRA", "근호 계산", 1, 0.7, 0.74],
    ]);
  });

  it("개념력 기록이 없는 시험은 건너뛰고 앞뒤에서 가장 가까운 값을 쓴다", () => {
    const [u] = buildUnitReports([
      t("x1", 1, { conceptBefore: null, conceptAfter: null }),
      t("x2", 2, { conceptBefore: 0.45 }),
      t("x3", 3, { decision: "ADVANCE", conceptAfter: null }),
    ]);
    expect(u.conceptBefore).toBe(0.45);
    expect(u.conceptAfter).toBe(0.5);
  });

  it("진급이 하나도 없으면 빈 목록", () => {
    expect(buildUnitReports([t("x", 1, {})])).toEqual([]);
  });
});

describe("요약·표시", () => {
  it("summarize는 단원들을 합친다", () => {
    const units = buildUnitReports([t("a", 1, { decision: "ADVANCE" }), t("b", 2, { targetNode: B, decision: "ADVANCE", actualMinutes: 90 })]);
    expect(summarize(units)).toEqual({ units: 2, tests: 2, questions: 60, counts: { correct: 40, wrong: 10, timeOut: 6, calcError: 4 }, minutes: 260 });
  });

  it("100점 환산과 시간 표시", () => {
    expect(toPoints(0.614)).toBe(61);
    expect(toPoints(0.616)).toBe(62);
    expect(formatMinutes(45)).toBe("45분");
    expect(formatMinutes(120)).toBe("2시간");
    expect(formatMinutes(205)).toBe("3시간 25분");
  });
});
