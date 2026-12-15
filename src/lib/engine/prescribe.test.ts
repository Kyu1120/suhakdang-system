import { describe, expect, it } from "vitest";
import {
  allocateReview,
  computeNCore,
  decideProgress,
  difficultyRatio,
  distributeMix,
  forgettingOrder,
  planTest,
  splitCore,
  transition,
  reviewSources,
  weakestPrerequisite,
  weaknessOutcome,
  solvingMinutes,
  clampCore,
  applyPendingWeakness,
  queueSignature,
  requeueTimes,
} from "./prescribe";

// 기대값은 모두 CLAUDE.md §3.3·§3.7 공식을 손으로 계산한 값이다.

describe("difficultyRatio (P 값)", () => {
  it("개념력 구간 경계: 0.39 → 3:5:1, 0.4 → 2:5:2, 0.7 → 2:5:2, 0.71 → 1:5:3", () => {
    expect(difficultyRatio(0.39)).toEqual({ low: 3, mid: 5, high: 1 });
    expect(difficultyRatio(0.4)).toEqual({ low: 2, mid: 5, high: 2 });
    expect(difficultyRatio(0.7)).toEqual({ low: 2, mid: 5, high: 2 });
    expect(difficultyRatio(0.71)).toEqual({ low: 1, mid: 5, high: 3 });
  });
});

describe("computeNCore (§3.3)", () => {
  it("기본 학생: 30분, k 1.0, 속도·개념 0.5, 지구력 0.5, 버퍼 0.2", () => {
    // S = 0.5, t = (60·2 + 120·5 + 210·2)/9 / 0.5 = 126.667/0.5 = 253.333초
    // 1800/253.333 = 7.1053 × 0.85 × 1.05 = 6.3414 → 6
    const r = computeNCore({ minutes: 30, kUnit: 1, wSpeed: 0.5, wConcept: 0.5, wStamina: 0.5, wStretch: 0.2 });
    expect(r.sEffective).toBeCloseTo(0.5, 10);
    expect(r.tExpected).toBeCloseTo(1140 / 9 / 0.5, 9);
    expect(r.raw).toBeCloseTo((1800 / (1140 / 9 / 0.5)) * 0.85 * 1.05, 9);
    expect(r.nCore).toBe(6);
  });

  it("상위 학생: 40분, k 1.2, 속도 0.9, 개념 0.8(1:5:3), 지구력 0.8, 버퍼 0.6 → 13", () => {
    // S = 0.54 + 0.32 = 0.86, t = 1.2 × 1290/9 / 0.86 = 172/0.86 = 200초
    // 2400/200 = 12 × 0.94 × 1.15 = 12.972 → 13
    const r = computeNCore({ minutes: 40, kUnit: 1.2, wSpeed: 0.9, wConcept: 0.8, wStamina: 0.8, wStretch: 0.6 });
    expect(r.tExpected).toBeCloseTo(200, 9);
    expect(r.raw).toBeCloseTo(12.972, 9);
    expect(r.nCore).toBe(13);
  });

  it("하한 5문항 클램핑: 10분, k 1.3, 속도·개념 0.1 → raw 0.31 → 5", () => {
    // S = 0.1, t = 1.3 × 990/9 / 0.1 = 1430초, 600/1430 × 0.73 × 1 = 0.306
    const r = computeNCore({ minutes: 10, kUnit: 1.3, wSpeed: 0.1, wConcept: 0.1, wStamina: 0.1, wStretch: 0 });
    expect(r.tExpected).toBeCloseTo(1430, 9);
    expect(r.raw).toBeCloseTo((600 / 1430) * 0.73, 9);
    expect(r.nCore).toBe(5);
  });

  it("상한 없음: 120분, k 0.9, 모든 가중치 1.0 → raw 69.8 → 70 (예전 30 클램핑 제거)", () => {
    // S = 1, t = 0.9 × 1290/9 = 129초, 7200/129 × 1 × 1.25 = 69.77
    const r = computeNCore({ minutes: 120, kUnit: 0.9, wSpeed: 1, wConcept: 1, wStamina: 1, wStretch: 1 });
    expect(r.tExpected).toBeCloseTo(129, 9);
    expect(r.raw).toBeCloseTo(69.767, 3);
    expect(r.nCore).toBe(70);
  });
});

describe("splitCore (복습 비율)", () => {
  it("약점 없음 → 20%: N_core 6 → 복습 round(1.2)=1, 현 진도 5", () => {
    expect(splitCore(6, { any: false, high: false })).toEqual({ nReview: 1, nCurrent: 5 });
  });
  it("약점(NORMAL)만 있음 → 30%: N_core 10 → 복습 3", () => {
    expect(splitCore(10, { any: true, high: false })).toEqual({ nReview: 3, nCurrent: 7 });
  });
  it("HIGH 약점 → 최소 3: N_core 6 → round(1.8)=2 → 3, 현 진도 3", () => {
    expect(splitCore(6, { any: true, high: true })).toEqual({ nReview: 3, nCurrent: 3 });
  });
  it("현 진도 최소 3 보장: N_core 5, HIGH → 3을 원해도 2", () => {
    expect(splitCore(5, { any: true, high: true })).toEqual({ nReview: 2, nCurrent: 3 });
  });
});

describe("distributeMix (현 진도 하·중·상)", () => {
  it("5문항 2:5:2 → 하 round(1.11)=1, 상 1, 중 3", () => {
    expect(distributeMix(5, { low: 2, mid: 5, high: 2 })).toEqual({ low: 1, mid: 3, high: 1 });
  });
  it("9문항 1:5:3 → 하 1, 상 3, 중 5", () => {
    expect(distributeMix(9, { low: 1, mid: 5, high: 3 })).toEqual({ low: 1, mid: 5, high: 3 });
  });
  it("1문항 → 중 1", () => {
    expect(distributeMix(1, { low: 2, mid: 5, high: 2 })).toEqual({ low: 0, mid: 1, high: 0 });
  });
});

describe("allocateReview (복습 단원 배정)", () => {
  it("5문항: HIGH 단원 3, 나머지 2는 NORMAL·망각 단원에 1씩 (최대 3단원)", () => {
    const r = allocateReview(5, [
      { nodeId: "H1", priority: "HIGH" },
      { nodeId: "N1", priority: "NORMAL" },
      { nodeId: "F1", priority: "FORGET" },
      { nodeId: "F2", priority: "FORGET" },
    ]);
    expect(r.rows.map((x) => [x.nodeId, x.mid])).toEqual([
      ["H1", 3],
      ["N1", 1],
      ["F1", 1],
    ]);
    expect(r.rows.every((x) => x.low === 0 && x.high === 0)).toBe(true);
    expect(r.leftover).toBe(0);
  });
  it("HIGH 단원만 있고 4문항 → HIGH는 3을 넘지 않고 남은 1은 leftover(현 진도로)", () => {
    const r = allocateReview(4, [{ nodeId: "H1", priority: "HIGH" }]);
    expect(r.rows.map((x) => [x.nodeId, x.mid])).toEqual([["H1", 3]]);
    expect(r.leftover).toBe(1);
  });
  it("HIGH 1개 + 직전 단원(망각), 4문항 → HIGH 3, 직전 단원 1", () => {
    const r = allocateReview(4, [
      { nodeId: "H1", priority: "HIGH" },
      { nodeId: "P", priority: "FORGET" },
    ]);
    expect(r.rows.map((x) => [x.nodeId, x.mid])).toEqual([
      ["H1", 3],
      ["P", 1],
    ]);
    expect(r.leftover).toBe(0);
  });
  it("3단원 상한: HIGH 1 + NORMAL 3, 복습 6 → H 3, 남은 3을 N1·N2에 순환 → N1 2, N2 1 (N3 제외)", () => {
    const r = allocateReview(6, [
      { nodeId: "H", priority: "HIGH" },
      { nodeId: "N1", priority: "NORMAL" },
      { nodeId: "N2", priority: "NORMAL" },
      { nodeId: "N3", priority: "NORMAL" },
    ]);
    expect(r.rows.map((x) => [x.nodeId, x.mid])).toEqual([
      ["H", 3],
      ["N1", 2],
      ["N2", 1],
    ]);
  });
  it("후보가 없으면 전부 leftover", () => {
    expect(allocateReview(3, [])).toEqual({ rows: [], leftover: 3 });
  });
  it("같은 단원이 HIGH·망각으로 중복되면 한 번만", () => {
    const r = allocateReview(2, [
      { nodeId: "A", priority: "HIGH" },
      { nodeId: "A", priority: "FORGET" },
    ]);
    expect(r.rows).toEqual([{ nodeId: "A", priority: "HIGH", low: 0, mid: 2, high: 0 }]);
  });
});

describe("planTest (3단 구성)", () => {
  it("기본 학생 + 복습 후보 없음 → N_core 6 전부 현 진도(하1·중4·상1), 총 11문항", () => {
    const p = planTest({ minutes: 30, kUnit: 1, wSpeed: 0.5, wConcept: 0.5, wStamina: 0.5, wStretch: 0.2, candidates: [], weakness: { any: false, high: false } });
    expect(p.nCore).toBe(6);
    expect(p.nReview).toBe(0);
    expect(p.nCurrent).toBe(6);
    // 하 round(6·2/9)=round(1.33)=1, 상 1, 중 4
    expect(p.current).toEqual({ low: 1, mid: 4, high: 1 });
    expect(p.nTotal).toBe(11);
  });
  it("N_core 조정값(12)과 HIGH 약점 → 복습 round(3.6)=4 (HIGH 3 + 망각 1), 현 진도 8", () => {
    const p = planTest({
      minutes: 30, kUnit: 1, wSpeed: 0.5, wConcept: 0.5, wStamina: 0.5, wStretch: 0.2,
      candidates: [{ nodeId: "H", priority: "HIGH" }, { nodeId: "F", priority: "FORGET" }],
      weakness: { any: true, high: true },
      nCoreOverride: 12,
    });
    expect(p.nReview).toBe(4);
    expect(p.review.map((x) => [x.nodeId, x.mid])).toEqual([["H", 3], ["F", 1]]);
    // 8문항 2:5:2 → 하 round(1.78)=2, 상 2, 중 4
    expect(p.current).toEqual({ low: 2, mid: 4, high: 2 });
    expect(p.nTotal).toBe(17);
  });
});

describe("forgettingOrder (망각곡선)", () => {
  it("경과일 × (1 − 숙련도): 10일·0.8 → 2, 4일·0.2 → 3.2 → 뒤의 것이 먼저", () => {
    const now = new Date("2026-12-15T00:00:00Z");
    const a = { id: "a", mastery: 0.8, lastTestedAt: new Date("2026-12-05T00:00:00Z") };
    const b = { id: "b", mastery: 0.2, lastTestedAt: new Date("2026-12-11T00:00:00Z") };
    expect(forgettingOrder([a, b], now).map((x) => x.id)).toEqual(["b", "a"]);
  });
});

describe("decideProgress (진도 판정, 목표 0.75 · 한도 2)", () => {
  const base = { targetMastery: 0.75, maxRetryLimit: 2, hasPrerequisite: true };
  it("성취도 = 목표 0.75 → 정상 진급", () => {
    expect(decideProgress({ ...base, score: 0.75, retryCount: 0 })).toBe("ADVANCE");
  });
  it("체류 2회(한도 도달) + 0.60(= 목표 − 0.15) → 조건부 진급", () => {
    expect(decideProgress({ ...base, score: 0.6, retryCount: 2 })).toBe("CONDITIONAL");
  });
  it("체류 1회 + 0.70 → 보충", () => {
    expect(decideProgress({ ...base, score: 0.7, retryCount: 1 })).toBe("REMEDIATE");
  });
  it("체류 2회 + 0.59 → 조건부 아님, 0.45 이상이라 보충", () => {
    expect(decideProgress({ ...base, score: 0.59, retryCount: 2 })).toBe("REMEDIATE");
  });
  it("0.44 (< 목표 − 0.30 = 0.45) + 선수 단원 있음 → 하향 복습", () => {
    expect(decideProgress({ ...base, score: 0.44, retryCount: 0 })).toBe("DOWNGRADE");
  });
  it("정확히 0.45 → 하향 복습 아님(보충)", () => {
    expect(decideProgress({ ...base, score: 0.45, retryCount: 0 })).toBe("REMEDIATE");
  });
  it("현 진도가 아닌 단원 시험(하향 복습 시험)은 성취도와 관계없이 보충(현 진도 복귀)", () => {
    expect(decideProgress({ ...base, score: 0.95, retryCount: 0, sideTest: true })).toBe("REMEDIATE");
  });
  it("0.44인데 선수 단원 없음 → 보충", () => {
    expect(decideProgress({ ...base, score: 0.44, retryCount: 0, hasPrerequisite: false })).toBe("REMEDIATE");
  });
});

describe("transition (승인 후 상태 변화)", () => {
  const t = { currentNodeId: "C", nextNodeId: "N", downgradeNodeId: "P", retryCount: 1 };
  it("정상 진급 → 다음 단원, 체류 0", () => {
    expect(transition({ ...t, decision: "ADVANCE" })).toEqual({ progressNodeId: "N", retryCountAfter: 0, testTargetNodeId: "N", weaknessNodeId: null });
  });
  it("조건부 진급 → 다음 단원, 체류 0, 현 단원 NORMAL 약점 등록", () => {
    expect(transition({ ...t, decision: "CONDITIONAL" })).toEqual({ progressNodeId: "N", retryCountAfter: 0, testTargetNodeId: "N", weaknessNodeId: "C" });
  });
  it("보충 → 같은 단원, 체류 +1", () => {
    expect(transition({ ...t, decision: "REMEDIATE" })).toEqual({ progressNodeId: "C", retryCountAfter: 2, testTargetNodeId: "C", weaknessNodeId: null });
  });
  it("하향 복습 → 포인터·체류 그대로, 시험은 선수 단원", () => {
    expect(transition({ ...t, decision: "DOWNGRADE" })).toEqual({ progressNodeId: "C", retryCountAfter: 1, testTargetNodeId: "P", weaknessNodeId: null });
  });
  it("하향 복습 시험 뒤 복귀(sideTest) → 현 단원, 체류 횟수 그대로", () => {
    expect(transition({ ...t, decision: "REMEDIATE", sideTest: true })).toEqual({ progressNodeId: "C", retryCountAfter: 1, testTargetNodeId: "C", weaknessNodeId: null });
  });
  it("트랙 마지막 단원에서 진급 → 포인터 그대로 같은 단원 재출제", () => {
    expect(transition({ ...t, nextNodeId: null, decision: "ADVANCE" }).progressNodeId).toBe("C");
  });
});

describe("weakestPrerequisite", () => {
  it("기록 없는 단원은 0.5로 본다: A 0.6, B 기록 없음, C 0.4 → C", () => {
    expect(weakestPrerequisite(["A", "B", "C"], { A: 0.6, C: 0.4 })).toBe("C");
  });
  it("동점이면 앞 단원: A 기록 없음(0.5), B 0.5 → A", () => {
    expect(weakestPrerequisite(["A", "B"], { B: 0.5 })).toBe("A");
  });
  it("선수 단원이 없으면 null", () => {
    expect(weakestPrerequisite([], {})).toBeNull();
  });
});

describe("검증관 지적 보강 테스트", () => {
  it("raw가 정확히 7.5 → 8 (부동소수 7.4999… 내림 방지): 20분, k 0.8, 속도 0.5, 개념 0.35(3:5:1), 지구력·버퍼 1", () => {
    // S = 0.3 + 0.14 = 0.44, t = 0.8 × 990/9 / 0.44 = 200초, 1200/200 × 1.0 × 1.25 = 7.5
    const r = computeNCore({ minutes: 20, kUnit: 0.8, wSpeed: 0.5, wConcept: 0.35, wStamina: 1, wStretch: 1 });
    expect(r.raw).toBeCloseTo(7.5, 9);
    expect(r.nCore).toBe(8);
  });

  it("15분, k 0.9, 속도 1.0, 개념 0.15, 지구력·버퍼 1 → 7.5 → 8", () => {
    // S = 0.6 + 0.06 = 0.66, t = 0.9 × 110 / 0.66 = 150초, 900/150 × 1.25 = 7.5
    expect(computeNCore({ minutes: 15, kUnit: 0.9, wSpeed: 1, wConcept: 0.15, wStamina: 1, wStretch: 1 }).nCore).toBe(8);
  });

  it("복습 30% 반올림: N_core 15 → 4.5 → 5, N_core 25 → 7.5 → 8", () => {
    expect(splitCore(15, { any: true, high: false })).toEqual({ nReview: 5, nCurrent: 10 });
    expect(splitCore(25, { any: true, high: false })).toEqual({ nReview: 8, nCurrent: 17 });
  });

  it("3:5:1 배분: 7문항 → 하 round(2.33)=2, 상 round(0.78)=1, 중 4", () => {
    expect(distributeMix(7, { low: 3, mid: 5, high: 1 })).toEqual({ low: 2, mid: 4, high: 1 });
  });

  it("HIGH 단원 2개, 복습 5 → 첫 단원 3, 둘째 단원 2", () => {
    const r = allocateReview(5, [{ nodeId: "H1", priority: "HIGH" }, { nodeId: "H2", priority: "HIGH" }]);
    expect(r.rows.map((x) => [x.nodeId, x.mid])).toEqual([["H1", 3], ["H2", 2]]);
  });

  it("같은 단원이 NORMAL 다음 HIGH로 들어와도 HIGH로 남고 맨 앞에 온다", () => {
    const r = allocateReview(4, [{ nodeId: "A", priority: "NORMAL" }, { nodeId: "B", priority: "FORGET" }, { nodeId: "A", priority: "HIGH" }]);
    expect(r.rows.map((x) => [x.nodeId, x.priority, x.mid])).toEqual([["A", "HIGH", 3], ["B", "FORGET", 1]]);
  });

  it("체류 횟수가 한도를 넘어도(3 > 2) 0.60 이상이면 조건부 진급", () => {
    expect(decideProgress({ score: 0.6, targetMastery: 0.75, retryCount: 3, maxRetryLimit: 2, hasPrerequisite: true })).toBe("CONDITIONAL");
  });

  it("목표 0.95·한도 도달·성취도 0.80 → 0.95−0.15의 부동소수 오차에도 조건부 진급", () => {
    expect(decideProgress({ score: 0.8, targetMastery: 0.95, retryCount: 2, maxRetryLimit: 2, hasPrerequisite: true })).toBe("CONDITIONAL");
  });

  it("한도 도달이지만 0.40 (< 0.45) → 조건부가 아니라 하향 복습", () => {
    expect(decideProgress({ score: 0.4, targetMastery: 0.75, retryCount: 2, maxRetryLimit: 2, hasPrerequisite: true })).toBe("DOWNGRADE");
  });

  it("마지막 단원에서 정상·조건부 진급 → 같은 단원 재출제, 체류 0, 조건부면 NORMAL 약점 등록", () => {
    const t = { currentNodeId: "C", nextNodeId: null, downgradeNodeId: "P", retryCount: 2 };
    expect(transition({ ...t, decision: "ADVANCE" })).toEqual({ progressNodeId: "C", retryCountAfter: 0, testTargetNodeId: "C", weaknessNodeId: null });
    expect(transition({ ...t, decision: "CONDITIONAL" })).toEqual({ progressNodeId: "C", retryCountAfter: 0, testTargetNodeId: "C", weaknessNodeId: "C" });
  });

  it("하향 복습인데 대상 선수 단원이 없으면 현 단원 재출제", () => {
    expect(transition({ currentNodeId: "C", nextNodeId: "N", downgradeNodeId: null, retryCount: 1, decision: "DOWNGRADE" }).testTargetNodeId).toBe("C");
  });
});

describe("reviewSources (복습 후보, 2026-12-15 결정)", () => {
  const now = new Date("2026-12-15T00:00:00Z");
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);
  const test = { id: "T", domain: "ALGEBRA", orderIndex: 10 };

  it("다른 영역 약점은 넣지 않고 30% 판단에도 세지 않는다 → 약점 플래그 꺼짐, 직전 단원만", () => {
    const r = reviewSources({
      testNode: test,
      weakness: [{ nodeId: "G", priority: "HIGH", domain: "GEOMETRY", orderIndex: 3 }],
      masteries: [],
      prevNodeId: "P",
      now,
    });
    expect(r.candidates).toEqual([{ nodeId: "P", priority: "FORGET" }]);
    expect(r.weakness).toEqual({ any: false, high: false });
  });
  it("시험 단원 자신의 약점은 빼고 세지 않는다 (하향 복습으로 HIGH 선수 단원을 시험할 때)", () => {
    const r = reviewSources({
      testNode: test,
      weakness: [{ nodeId: "T", priority: "HIGH", domain: "ALGEBRA", orderIndex: 3 }],
      masteries: [],
      prevNodeId: "P",
      now,
    });
    expect(r.weakness).toEqual({ any: false, high: false });
    expect(r.candidates.map((c) => c.nodeId)).toEqual(["P"]);
  });
  it("약점이 있어도 숙련도 기록이 없으면 직전 단원을 함께 넣는다: HIGH H, NORMAL N 순서 → 직전 P", () => {
    const r = reviewSources({
      testNode: test,
      weakness: [
        { nodeId: "N", priority: "NORMAL", domain: "ALGEBRA", orderIndex: 3 },
        { nodeId: "H", priority: "HIGH", domain: "ALGEBRA", orderIndex: 3 },
      ],
      masteries: [],
      prevNodeId: "P",
      now,
    });
    expect(r.candidates).toEqual([
      { nodeId: "H", priority: "HIGH" },
      { nodeId: "N", priority: "NORMAL" },
      { nodeId: "P", priority: "FORGET" },
    ]);
    expect(r.weakness).toEqual({ any: true, high: true });
  });
  it("망각곡선: 같은 영역·앞 단원만, 점수 높은 순. A 10일·0.8 → 2, B 4일·0.2 → 3.2. 기록이 있으면 직전 단원은 넣지 않음", () => {
    const r = reviewSources({
      testNode: test,
      weakness: [],
      masteries: [
        { nodeId: "A", mastery: 0.8, lastTestedAt: daysAgo(10), domain: "ALGEBRA", orderIndex: 3 },
        { nodeId: "B", mastery: 0.2, lastTestedAt: daysAgo(4), domain: "ALGEBRA", orderIndex: 5 },
        { nodeId: "LATER", mastery: 0.1, lastTestedAt: daysAgo(30), domain: "ALGEBRA", orderIndex: 12 },
        { nodeId: "GEO", mastery: 0.1, lastTestedAt: daysAgo(30), domain: "GEOMETRY", orderIndex: 2 },
        { nodeId: "T", mastery: 0.1, lastTestedAt: daysAgo(30), domain: "ALGEBRA", orderIndex: 10 },
      ],
      prevNodeId: "P",
      now,
    });
    expect(r.candidates.map((c) => c.nodeId)).toEqual(["B", "A"]);
  });
  it("planTest 연결: HIGH 1개 + 직전 단원, N_core 12 → 복습 round(3.6)=4 (H 3 + P 1), 현 진도 8", () => {
    const src = reviewSources({
      testNode: test,
      weakness: [{ nodeId: "H", priority: "HIGH", domain: "ALGEBRA", orderIndex: 3 }],
      masteries: [],
      prevNodeId: "P",
      now,
    });
    const p = planTest({ minutes: 30, kUnit: 1, wSpeed: 0.5, wConcept: 0.5, wStamina: 0.5, wStretch: 0.2, ...src, nCoreOverride: 12 });
    expect(p.review.map((x) => [x.nodeId, x.mid])).toEqual([
      ["H", 3],
      ["P", 1],
    ]);
    expect([p.nReview, p.nCurrent, p.nTotal]).toEqual([4, 8, 17]);
  });
});

describe("검증관 2차 지적 보강", () => {
  const now = new Date("2026-12-15T00:00:00Z");
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);
  const test = { id: "T", domain: "ALGEBRA", orderIndex: 10 };

  it("HIGH 4개, 복습 10 → H1·H2·H3 각 3 (3단원 상한으로 H4 제외), 남은 1은 leftover", () => {
    const r = allocateReview(10, ["H1", "H2", "H3", "H4"].map((nodeId) => ({ nodeId, priority: "HIGH" as const })));
    expect(r.rows.map((x) => [x.nodeId, x.mid])).toEqual([
      ["H1", 3],
      ["H2", 3],
      ["H3", 3],
    ]);
    expect(r.leftover).toBe(1);
  });
  it("HIGH 2개 + 망각 1개, 복습 8 → H1 3, H2 3, F 2 (HIGH가 아닌 단원은 상한 없음)", () => {
    const r = allocateReview(8, [
      { nodeId: "H1", priority: "HIGH" },
      { nodeId: "H2", priority: "HIGH" },
      { nodeId: "F", priority: "FORGET" },
    ]);
    expect(r.rows.map((x) => [x.nodeId, x.mid])).toEqual([
      ["H1", 3],
      ["H2", 3],
      ["F", 2],
    ]);
    expect(r.leftover).toBe(0);
  });
  it("기록은 있지만 전부 다른 영역·뒤 단원 → 망각 후보 0개라 직전 단원 P", () => {
    const r = reviewSources({
      testNode: test,
      weakness: [],
      masteries: [
        { nodeId: "GEO", mastery: 0.1, lastTestedAt: daysAgo(9), domain: "GEOMETRY", orderIndex: 3 },
        { nodeId: "LATER", mastery: 0.1, lastTestedAt: daysAgo(9), domain: "ALGEBRA", orderIndex: 11 },
      ],
      prevNodeId: "P",
      now,
    });
    expect(r.candidates).toEqual([{ nodeId: "P", priority: "FORGET" }]);
  });
  it("시드에서 빠진 단원(orderIndex −3) 기록은 망각 후보가 아니다 → 직전 단원 P", () => {
    const r = reviewSources({
      testNode: test,
      weakness: [],
      masteries: [{ nodeId: "OLD", mastery: 0.1, lastTestedAt: daysAgo(30), domain: "ALGEBRA", orderIndex: -3 }],
      prevNodeId: "P",
      now,
    });
    expect(r.candidates).toEqual([{ nodeId: "P", priority: "FORGET" }]);
  });
  it("직전 단원도 기록도 없음 → 후보 0개, planTest에서 복습 round(1.2)=1이 현 진도로 → N_core 6 전부 현 진도", () => {
    const src = reviewSources({ testNode: test, weakness: [], masteries: [], prevNodeId: null, now });
    expect(src).toEqual({ candidates: [], weakness: { any: false, high: false } });
    const p = planTest({ minutes: 30, kUnit: 1, wSpeed: 0.5, wConcept: 0.5, wStamina: 0.5, wStretch: 0.2, ...src });
    expect([p.nCore, p.nReview, p.nCurrent]).toEqual([6, 0, 6]);
  });
  it("약점도 시험 단원보다 앞선 단원만: 뒤 단원 C(12)의 NORMAL 약점은 빼고 세지 않는다 → 직전 단원 P만", () => {
    const r = reviewSources({
      testNode: test,
      weakness: [{ nodeId: "C", priority: "NORMAL", domain: "ALGEBRA", orderIndex: 12 }],
      masteries: [],
      prevNodeId: "P",
      now,
    });
    expect(r.candidates).toEqual([{ nodeId: "P", priority: "FORGET" }]);
    expect(r.weakness).toEqual({ any: false, high: false });
  });
  it("NORMAL 약점만 → 플래그 {any: true, high: false}", () => {
    const r = reviewSources({ testNode: test, weakness: [{ nodeId: "N", priority: "NORMAL", domain: "ALGEBRA", orderIndex: 3 }], masteries: [], prevNodeId: null, now });
    expect(r.weakness).toEqual({ any: true, high: false });
  });
});

describe("경계 보강", () => {
  it("difficultyRatio 부동소수: 0.1+0.3(=0.4000000000000001) → 2:5:2, 0.7000000000000001 → 2:5:2", () => {
    expect(difficultyRatio(0.1 + 0.3)).toEqual(difficultyRatio(0.4));
    expect(difficultyRatio(0.7000000000000001)).toEqual(difficultyRatio(0.7));
  });
  it("forgettingOrder: 동점이면 입력 순서, 경과 0일은 점수 0이라 맨 뒤", () => {
    const now = new Date("2026-12-15T00:00:00Z");
    const ago = (d: number) => new Date(now.getTime() - d * 86_400_000);
    const order = forgettingOrder(
      [
        { id: "today", mastery: 0, lastTestedAt: now },
        { id: "x", mastery: 0.5, lastTestedAt: ago(4) },
        { id: "y", mastery: 0.5, lastTestedAt: ago(4) },
      ],
      now,
    );
    expect(order.map((o) => o.id)).toEqual(["x", "y", "today"]);
  });
});

describe("weaknessOutcome (약점 해소·순환, 목표 0.75)", () => {
  const entries = [
    { id: "w1", nodeId: "A" },
    { id: "w2", nodeId: "B" },
    { id: "w3", nodeId: "C" },
  ];
  it("복습 '중' 3문항 3개 정답 → 4.5/4.5 = 1.0 ≥ 0.75 해소, 2개 정답 → 3/4.5 = 0.667 맨 뒤로, 안 나온 단원은 그대로", () => {
    const r = weaknessOutcome({
      entries,
      unitScores: [
        { nodeId: "A", observed: 4.5 / 4.5 },
        { nodeId: "B", observed: 3 / 4.5 },
        { nodeId: "CUR", observed: 0.5 },
      ],
      targetMastery: 0.75,
      checkedNodeIds: [],
    });
    expect(r).toEqual({ resolve: ["w1"], requeue: ["w2"] });
  });
  it("하 1·중 1·상 1 중 중·상 정답 → (1.5+2.2)/4.7 = 0.787 ≥ 0.75 해소", () => {
    expect(weaknessOutcome({ entries, unitScores: [{ nodeId: "A", observed: 3.7 / 4.7 }], targetMastery: 0.75, checkedNodeIds: [] }).resolve).toEqual(["w1"]);
  });
  it("경계: 정확히 0.75 → 해소, 0.7499 → 맨 뒤로, 0.9499999999999999(부동소수로 0.95보다 아주 조금 작음)와 목표 0.95 → 해소", () => {
    const one = (observed: number, targetMastery: number) =>
      weaknessOutcome({ entries: [entries[0]], unitScores: [{ nodeId: "A", observed }], targetMastery, checkedNodeIds: [] });
    expect(one(0.75, 0.75)).toEqual({ resolve: ["w1"], requeue: [] });
    expect(one(0.7499, 0.75)).toEqual({ resolve: [], requeue: ["w1"] });
    expect(one(0.9499999999999999, 0.95)).toEqual({ resolve: ["w1"], requeue: [] });
  });
  it("체크했지만 시험에 안 나온 단원(observed null) → 아무것도 하지 않음 (HIGH 등록은 연결부에서)", () => {
    expect(weaknessOutcome({ entries, unitScores: [{ nodeId: "A", observed: null }], targetMastery: 0.75, checkedNodeIds: ["A"] })).toEqual({ resolve: [], requeue: [] });
  });
  it("같은 단원의 미해결 항목이 2개면 둘 다 같은 판정", () => {
    const dup = [
      { id: "w1", nodeId: "A" },
      { id: "w9", nodeId: "A" },
    ];
    expect(weaknessOutcome({ entries: dup, unitScores: [{ nodeId: "A", observed: 1 }], targetMastery: 0.75, checkedNodeIds: [] }).resolve).toEqual(["w1", "w9"]);
  });
  it("이번에 선생님이 결손 체크한 단원은 1.0이어도 해소하지 않고 맨 뒤로", () => {
    const r = weaknessOutcome({ entries, unitScores: [{ nodeId: "A", observed: 1 }], targetMastery: 0.75, checkedNodeIds: ["A"] });
    expect(r).toEqual({ resolve: [], requeue: ["w1"] });
  });
  it("observed가 null(핵심 구간에 안 나옴)이면 아무것도 하지 않는다", () => {
    expect(weaknessOutcome({ entries, unitScores: [{ nodeId: "A", observed: null }], targetMastery: 0.75, checkedNodeIds: [] })).toEqual({ resolve: [], requeue: [] });
  });
});

describe("나중 관찰 우선·대기열 반영 (2026-12-15 결정)", () => {
  it("이 시험 뒤에 다른 시험에서 결손 체크된 단원은 1.0이어도 해소도 순환도 하지 않는다", () => {
    const r = weaknessOutcome({
      entries: [
        { id: "w1", nodeId: "A" },
        { id: "w2", nodeId: "B" },
      ],
      unitScores: [
        { nodeId: "A", observed: 1 },
        { nodeId: "B", observed: 1 },
      ],
      targetMastery: 0.75,
      checkedNodeIds: [],
      laterCheckedNodeIds: ["A"],
    });
    expect(r).toEqual({ resolve: ["w2"], requeue: [] });
  });

  const queue = [
    { id: "h1", nodeId: "H1", priority: "HIGH" as const },
    { id: "h2", nodeId: "H2", priority: "HIGH" as const },
    { id: "h3", nodeId: "H3", priority: "HIGH" as const },
    { id: "h4", nodeId: "H4", priority: "HIGH" as const },
    { id: "n1", nodeId: "N1", priority: "NORMAL" as const },
  ];
  it("순환한 H1은 HIGH 맨 뒤로: [h2,h3,h4,n1,h1] → reviewSources HIGH 순서 H2,H3,H4,H1 → 복습 9문항이면 H2·H3·H4 각 3 (H1은 이번에 빠짐)", () => {
    const r = applyPendingWeakness(queue, { resolve: [], requeue: ["h1"] });
    expect(r.ordered.map((w) => w.id)).toEqual(["h2", "h3", "h4", "n1", "h1"]);
    const src = reviewSources({
      testNode: { id: "T", domain: "ALGEBRA", orderIndex: 10 },
      weakness: r.ordered.map((w) => ({ nodeId: w.nodeId, priority: w.priority, domain: "ALGEBRA", orderIndex: 3 })),
      masteries: [],
      prevNodeId: null,
      now: new Date("2026-12-15T00:00:00Z"),
    });
    expect(src.candidates.filter((c) => c.priority === "HIGH").map((c) => c.nodeId)).toEqual(["H2", "H3", "H4", "H1"]);
    expect(allocateReview(9, src.candidates).rows.map((x) => [x.nodeId, x.mid])).toEqual([
      ["H2", 3],
      ["H3", 3],
      ["H4", 3],
    ]);
  });
  it("[수정]에서 해소 예정 h2만 체크, h3 체크 해제 → h2 제외, h3는 순환으로 뒤로", () => {
    const r = applyPendingWeakness(queue, { resolve: ["h2", "h3"], requeue: [] }, ["h2"]);
    expect(r.resolveIds).toEqual(["h2"]);
    expect(r.requeueIds).toEqual(["h3"]);
    expect(r.ordered.map((w) => w.id)).toEqual(["h1", "h4", "n1", "h3"]);
  });
  it("해소 예정이 아닌 id를 골라도 무시", () => {
    expect(applyPendingWeakness(queue, { resolve: ["h2"], requeue: [] }, ["h1", "h2"]).resolveIds).toEqual(["h2"]);
  });
  it("유일한 HIGH 약점이 해소 예정 → 플래그 꺼짐 → N_core 12 복습 round(2.4)=2 (20%), 직전 단원 P", () => {
    const one = [{ id: "h", nodeId: "H", priority: "HIGH" as const }];
    const r = applyPendingWeakness(one, { resolve: ["h"], requeue: [] });
    const src = reviewSources({
      testNode: { id: "T", domain: "ALGEBRA", orderIndex: 10 },
      weakness: r.ordered.map((w) => ({ nodeId: w.nodeId, priority: w.priority, domain: "ALGEBRA", orderIndex: 3 })),
      masteries: [],
      prevNodeId: "P",
      now: new Date("2026-12-15T00:00:00Z"),
    });
    expect(src.weakness).toEqual({ any: false, high: false });
    const p = planTest({ minutes: 30, kUnit: 1, wSpeed: 0.5, wConcept: 0.5, wStamina: 0.5, wStretch: 0.2, ...src, nCoreOverride: 12 });
    expect(p.review.map((x) => [x.nodeId, x.mid])).toEqual([["P", 2]]);
  });
});

describe("검증관 3차 지적 보강", () => {
  const base = { targetMastery: 0.75, checkedNodeIds: [] as string[] };
  it("laterChecked 단원은 성취도가 목표 미만(0.5)이어도 순환하지 않는다", () => {
    expect(weaknessOutcome({ ...base, entries: [{ id: "w1", nodeId: "A" }], unitScores: [{ nodeId: "A", observed: 0.5 }], laterCheckedNodeIds: ["A"] })).toEqual({
      resolve: [],
      requeue: [],
    });
  });
  it("이번 체크와 laterChecked에 모두 있으면 순환하지 않는다 (나중 관찰 우선)", () => {
    expect(
      weaknessOutcome({ ...base, entries: [{ id: "w1", nodeId: "A" }], unitScores: [{ nodeId: "A", observed: 1 }], checkedNodeIds: ["A"], laterCheckedNodeIds: ["A"] }),
    ).toEqual({ resolve: [], requeue: [] });
  });
  it("queueSignature: 입력 순서와 무관, 우선순위·queuedAt이 바뀌면 달라짐, 사유(reason)만 바뀌면 같음(그래서 재체크는 따로 감지)", () => {
    const t = new Date("2026-12-15T00:00:00Z");
    const a = { id: "a", priority: "HIGH", queuedAt: t };
    const b = { id: "b", priority: "NORMAL", queuedAt: t };
    expect(queueSignature([a, b])).toBe(queueSignature([b, a]));
    expect(queueSignature([a, { ...b, priority: "HIGH" }])).not.toBe(queueSignature([a, b]));
    expect(queueSignature([a, { ...b, queuedAt: new Date(t.getTime() + 1) }])).not.toBe(queueSignature([a, b]));
    expect(queueSignature([{ ...a, reason: "다른 사유" } as typeof a, b])).toBe(queueSignature([a, b]));
    expect(queueSignature([])).toBe("");
  });
  it("함께 순환하는 X·Y는 대기열 순서대로 1ms씩 → 다음 조회에서도 [X, Y] (createdAt 동점 처리에 맡기지 않음)", () => {
    const now = new Date("2026-12-15T00:00:00Z");
    const r = requeueTimes(["x", "y"], now);
    expect(r.map((v) => [v.id, v.queuedAt.getTime() - now.getTime()])).toEqual([
      ["x", 0],
      ["y", 1],
    ]);
  });
});

describe("순환 순서: 미리 계산 = DB 정렬", () => {
  it("HIGH h1·h2, NORMAL n1·n2 중 h1·n1 순환 → 미리 계산 [h2,n2,h1,n1]의 HIGH/NORMAL 내 순서와, requeueTimes 뒤 (우선순위→queuedAt) 정렬이 같다", () => {
    const t0 = new Date("2026-12-01T00:00:00Z");
    const at = (d: number) => new Date(t0.getTime() + d * 86_400_000);
    const queue = [
      { id: "h1", priority: "HIGH", queuedAt: at(1), createdAt: at(1) },
      { id: "h2", priority: "HIGH", queuedAt: at(2), createdAt: at(2) },
      { id: "n1", priority: "NORMAL", queuedAt: at(1), createdAt: at(1) },
      { id: "n2", priority: "NORMAL", queuedAt: at(2), createdAt: at(2) },
    ];
    const r = applyPendingWeakness(queue, { resolve: [], requeue: ["n1", "h1"] });
    expect(r.ordered.map((w) => w.id)).toEqual(["h2", "n2", "h1", "n1"]);
    expect(r.requeueIds).toEqual(["h1", "n1"]);

    const now = at(14);
    const times = new Map(requeueTimes(r.requeueIds, now).map((x) => [x.id, x.queuedAt]));
    const db = queue
      .map((w) => ({ ...w, queuedAt: times.get(w.id) ?? w.queuedAt }))
      .sort((a, b) => a.priority.localeCompare(b.priority) || a.queuedAt.getTime() - b.queuedAt.getTime() || a.createdAt.getTime() - b.createdAt.getTime());
    const byPriority = (ids: string[], p: string) => ids.filter((id) => queue.find((w) => w.id === id)!.priority === p);
    const predicted = r.ordered.map((w) => w.id);
    expect(byPriority(db.map((w) => w.id), "HIGH")).toEqual(byPriority(predicted, "HIGH"));
    expect(byPriority(db.map((w) => w.id), "NORMAL")).toEqual(byPriority(predicted, "NORMAL"));
  });
});

describe("수업 시간 기준 문항 수 (2026-12-15 결정: 수업 180분, 개념 설명 날 −30분, 상한 없음)", () => {
  it("solvingMinutes: 180분 → 180, 개념 설명 → 150, 20분 수업에 개념 설명 → 최소 5", () => {
    expect(solvingMinutes(180, false)).toBe(180);
    expect(solvingMinutes(180, true)).toBe(150);
    expect(solvingMinutes(20, true)).toBe(5);
  });
  it("보통 학생 180분: t = 1140/9/0.5 = 253.33초, 10800/253.33 = 42.63 × 0.85 × 1.05 = 38.05 → 38", () => {
    const r = computeNCore({ minutes: 180, kUnit: 1, wSpeed: 0.5, wConcept: 0.5, wStamina: 0.5, wStretch: 0.2 });
    expect(r.tExpected).toBeCloseTo(1140 / 9 / 0.5, 9);
    expect(r.raw).toBeCloseTo(38.05, 2);
    expect(r.nCore).toBe(38);
  });
  it("보통 학생 개념 설명 날 150분: 9000/253.33 = 35.53 × 0.8925 = 31.71 → 32", () => {
    const r = computeNCore({ minutes: solvingMinutes(180, true), kUnit: 1, wSpeed: 0.5, wConcept: 0.5, wStamina: 0.5, wStretch: 0.2 });
    expect(r.raw).toBeCloseTo(31.71, 2);
    expect(r.nCore).toBe(32);
  });
  it("상위 학생 180분: k 1.2, 속도 0.9, 개념 0.8(1:5:3), 지구력 0.8, 버퍼 0.6 → t 200초, 54 × 0.94 × 1.15 = 58.37 → 58", () => {
    const r = computeNCore({ minutes: 180, kUnit: 1.2, wSpeed: 0.9, wConcept: 0.8, wStamina: 0.8, wStretch: 0.6 });
    expect(r.tExpected).toBeCloseTo(200, 9);
    expect(r.nCore).toBe(58);
  });
  it("38문항·약점 있음 → 복습 round(11.4)=11, HIGH 1개(3) + 망각 단원 2개(4·4), 현 진도 27 = 2:5:2 → 하 round(6)=6, 상 6, 중 15", () => {
    const p = planTest({
      minutes: 180,
      kUnit: 1,
      wSpeed: 0.5,
      wConcept: 0.5,
      wStamina: 0.5,
      wStretch: 0.2,
      candidates: [
        { nodeId: "H", priority: "HIGH" },
        { nodeId: "F1", priority: "FORGET" },
        { nodeId: "F2", priority: "FORGET" },
      ],
      weakness: { any: true, high: true },
    });
    expect([p.nCore, p.nReview, p.nCurrent, p.nTotal]).toEqual([38, 11, 27, 43]);
    expect(p.review.map((x) => [x.nodeId, x.mid])).toEqual([
      ["H", 3],
      ["F1", 4],
      ["F2", 4],
    ]);
    expect(p.current).toEqual({ low: 6, mid: 15, high: 6 });
  });
});

describe("상한 없음·경계 (검증관 지적 보강)", () => {
  it("clampCore: 200 → 200, 4.5 → 5, 4.4 → 5, 31.5 → 32", () => {
    expect(clampCore(200)).toBe(200);
    expect(clampCore(4.5)).toBe(5);
    expect(clampCore(4.4)).toBe(5);
    expect(clampCore(31.5)).toBe(32);
  });
  it("solvingMinutes 경계: (35, 개념) → 5, (36, 개념) → 6, (30, 개념) → 5", () => {
    expect(solvingMinutes(35, true)).toBe(5);
    expect(solvingMinutes(36, true)).toBe(6);
    expect(solvingMinutes(30, true)).toBe(5);
  });
  it("nCoreOverride 50은 잘리지 않음: 약점 없음 → 복습 round(10)=10, 현 진도 40, 총 55", () => {
    const p = planTest({
      minutes: 30, kUnit: 1, wSpeed: 0.5, wConcept: 0.5, wStamina: 0.5, wStretch: 0.2,
      candidates: [{ nodeId: "F1", priority: "FORGET" }],
      weakness: { any: false, high: false },
      nCoreOverride: 50,
    });
    expect([p.nCore, p.nReview, p.nCurrent, p.nTotal]).toEqual([50, 10, 40, 55]);
  });
});

describe("PRD F2 예시 (결손 체크 → 개념 설명 날 150분)", () => {
  it("보통 학생 150분: N_core 32, 복습 round(9.6)=10 → H 3·F1 4·F2 3, 현 진도 22 → 하 round(4.89)=5 / 상 5 / 중 12, 총 37", () => {
    const p = planTest({
      minutes: solvingMinutes(180, true),
      kUnit: 1, wSpeed: 0.5, wConcept: 0.5, wStamina: 0.5, wStretch: 0.2,
      candidates: [
        { nodeId: "H", priority: "HIGH" },
        { nodeId: "F1", priority: "FORGET" },
        { nodeId: "F2", priority: "FORGET" },
      ],
      weakness: { any: true, high: true },
    });
    expect([p.nCore, p.nReview, p.nCurrent, p.nTotal]).toEqual([32, 10, 22, 37]);
    expect(p.review.map((x) => [x.nodeId, x.mid])).toEqual([["H", 3], ["F1", 4], ["F2", 3]]);
    expect(p.current).toEqual({ low: 5, mid: 12, high: 5 });
  });
});
