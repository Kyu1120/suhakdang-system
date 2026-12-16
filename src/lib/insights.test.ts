import { describe, expect, it } from "vitest";
import { errorStats, overrideStats, promotionFollowUp, scoreAccuracy, timeAccuracy, weightAccuracy, type InsightTest } from "./insights";

function t(id: string, day: number, over: Partial<InsightTest>): InsightTest {
  return {
    id,
    studentId: "s1",
    studentName: "가",
    domain: "ALGEBRA",
    trackDomain: "ALGEBRA",
    gradedAt: new Date(2026, 11, day, 16),
    predicted: 0.5,
    actual: 0.5,
    allocatedMinutes: 180,
    actualMinutes: 180,
    weights: [],
    closed: true,
    modified: false,
    decision: "REMEDIATE",
    engineDecision: "REMEDIATE",
    note: null,
    ...over,
  };
}

const close = (v: number | null) => (v === null ? null : Math.round(v * 1000) / 1000);

describe("errorStats", () => {
  it("평균 절대 오차, 치우침, 0.20 미만 적중률", () => {
    // 차이: +0.1, −0.3, +0.2(경계 → 이탈)
    const s = errorStats([
      { predicted: 0.5, actual: 0.6 },
      { predicted: 0.7, actual: 0.4 },
      { predicted: 0.4, actual: 0.6 },
    ]);
    expect(s.n).toBe(3);
    expect(close(s.mae)).toBe(0.2); // (0.1+0.3+0.2)/3
    expect(close(s.bias)).toBe(0); // (0.1−0.3+0.2)/3
    expect(close(s.hitRate)).toBe(0.333); // 0.1만 0.20 미만
  });

  it("표본이 없으면 null", () => {
    expect(errorStats([])).toEqual({ n: 0, mae: null, bias: null, hitRate: null });
  });
});

describe("scoreAccuracy", () => {
  it("예측이 없는 시험은 빼고, 앞 절반과 뒤 절반을 나눈다", () => {
    const r = scoreAccuracy([
      t("d", 4, { predicted: 0.6, actual: 0.65 }),
      t("a", 1, { predicted: 0.5, actual: 0.9 }),
      t("x", 2, { predicted: null }),
      t("b", 2, { predicted: 0.5, actual: 0.8 }),
      t("c", 3, { domain: "GEOMETRY", predicted: 0.6, actual: 0.5 }),
    ]);
    expect(r.overall.n).toBe(4);
    expect(r.points.map((p) => p.id)).toEqual(["a", "b", "c", "d"]);
    expect(close(r.earlier.mae)).toBe(0.35); // a 0.4, b 0.3
    expect(close(r.recent.mae)).toBe(0.075); // c 0.1, d 0.05
    expect(r.byDomain.GEOMETRY.n).toBe(1);
    expect(r.byDomain.ALGEBRA.n).toBe(3);
    expect(r.byDomain.STATISTICS.n).toBe(0);
  });
});

describe("weightAccuracy", () => {
  it("가중치별로 모으고 급변 횟수를 센다", () => {
    const r = weightAccuracy([
      t("a", 1, { weights: [{ key: "wSpeed", before: 0.5, observed: 0.9, shock: false }] }),
      t("b", 2, { weights: [{ key: "wSpeed", before: 0.7, observed: 0.6, shock: true }, { key: "wCareless", before: 0.3, observed: 0.25, shock: false }] }),
    ]);
    const speed = r.find((x) => x.key === "wSpeed")!;
    expect(speed.n).toBe(2);
    expect(close(speed.mae)).toBe(0.25);
    expect(close(speed.bias)).toBe(0.15);
    expect(speed.shocks).toBe(1);
    expect(r.find((x) => x.key === "wCareless")!.n).toBe(1);
  });
});

describe("timeAccuracy", () => {
  it("실제 소요 ÷ 시험 시간, ±10% 안/초과/미달 비율", () => {
    const r = timeAccuracy([
      t("a", 1, { actualMinutes: 175 }), // 0.972 안
      t("b", 2, { actualMinutes: 210 }), // 1.167 초과
      t("c", 3, { actualMinutes: 120 }), // 0.667 미달
      t("d", 4, { actualMinutes: 198 }), // 1.1 경계 → 안
      t("e", 5, { actualMinutes: null }),
    ]);
    expect(r.n).toBe(4);
    expect(r.missing).toBe(1);
    expect(close(r.meanRatio)).toBe(0.976); // (175+210+120+198)/180/4
    expect(r.withinRate).toBe(0.5);
    expect(r.overRate).toBe(0.25);
    expect(r.underRate).toBe(0.25);
  });
});

describe("promotionFollowUp", () => {
  it("진급 다음, 같은 학생·같은 트랙의 다음 시험을 본다", () => {
    const r = promotionFollowUp(
      [
        t("p1", 1, { decision: "ADVANCE", actual: 0.8 }),
        t("g", 2, { trackDomain: "GEOMETRY", domain: "GEOMETRY", actual: 0.1 }), // 다른 트랙: 무시
        t("o", 2, { studentId: "s2", actual: 0.1 }), // 다른 학생: 무시
        t("n1", 3, { actual: 0.4 }), // 0.4 < 0.75 − 0.30 = 0.45 → 무너짐
        t("p2", 5, { decision: "CONDITIONAL", actual: 0.65 }),
        t("n2", 6, { actual: 0.7 }),
        t("p3", 8, { decision: "ADVANCE", actual: 0.9 }),
        t("pending", 9, { decision: "ADVANCE", closed: false, actual: 0.5 }), // 확정 전 진급은 세지 않지만, p3의 다음 시험으로는 쓴다
      ],
      () => 0.75,
    );
    expect(r.rows.map((x) => [x.id, x.nextScore, x.struggled])).toEqual([
      ["p1", 0.4, true],
      ["p2", 0.7, false],
      ["p3", 0.5, false],
    ]);
    expect(r.advance).toEqual({ n: 2, meanNext: 0.45, struggleRate: 0.5 });
    expect(r.conditional).toEqual({ n: 1, meanNext: 0.7, struggleRate: 0 });
  });
});

describe("overrideStats", () => {
  it("[수정] 비율, 엔진과 다르게 확정된 판정의 방향, 최근 메모", () => {
    const r = overrideStats([
      t("a", 1, { modified: true, engineDecision: "REMEDIATE", decision: "ADVANCE", note: "실제로는 이해함" }),
      t("b", 2, { modified: true, engineDecision: "REMEDIATE", decision: "REMEDIATE", note: "문항 수만 줄임" }),
      t("c", 3, { engineDecision: "REMEDIATE", decision: "ADVANCE" }), // AI 제안을 그대로 승인
      t("d", 4, {}),
      t("e", 5, { closed: false, modified: false }),
    ]);
    expect(r.closed).toBe(4);
    expect(r.modified).toBe(2);
    expect(r.modifiedRate).toBe(0.5);
    expect(r.decisionChanged).toBe(2);
    expect(r.flows).toEqual([{ from: "REMEDIATE", to: "ADVANCE", count: 2 }]);
    expect(r.recentNotes.map((n) => n.id)).toEqual(["b", "a"]);
  });
});
