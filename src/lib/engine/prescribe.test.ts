import { describe, expect, it } from "vitest";
import {
  computeNCore,
  decideProgress,
  difficultyRatio,
  distributeMix,
  emptyMix,
  highReviewUnits,
  mathflatButton,
  planTest,
  transition,
  weakestPrerequisite,
  weaknessOutcome,
  solvingMinutes,
  clampCore,
  applyPendingWeakness,
  queueSignature,
  requeueTimes,
  type PreviousQuestion,
} from "./prescribe";

// 기대값은 모두 CLAUDE.md §3.3·§3.7 공식을 손으로 계산한 값이다.
// 난이도 5단계 표준 시간: 하 60 / 중하 90 / 중 120 / 상 210 / 최상 300초 (2026-12-15 결정)
// 버튼 '중' 비율 10/30/40/20/0 → 문항당 0.1·60 + 0.3·90 + 0.4·120 + 0.2·210 = 123초
// 버튼 '상' 비율 0/0/40/40/20 → 0.4·120 + 0.4·210 + 0.2·300 = 192초, '최상' 50/50 → 255초, '중하' 30/40/30 → 90초, '하' → 60초

const base30 = { minutes: 30, kUnit: 1, wSpeed: 0.5, wConcept: 0.5, wStamina: 0.5 };
const pq = (questionNum: number, nodeId: string, difficulty: PreviousQuestion["difficulty"], status: PreviousQuestion["status"]): PreviousQuestion => ({
  questionNum,
  nodeId,
  difficulty,
  status,
});
const mix = (LOW: number, MID_LOW: number, MID: number, HIGH: number, TOP: number) => ({ LOW, MID_LOW, MID, HIGH, TOP });

describe("mathflatButton (개념력 → 매쓰플랫 난이도 버튼, 2026-12-15 결정)", () => {
  it("경계: 0.2499 하 / 0.25 중하 / 0.3999 중하 / 0.4 중 / 0.7 중 / 0.7001 상 / 0.85 상 / 0.8501 최상", () => {
    expect([0.2499, 0.25, 0.3999, 0.4, 0.7, 0.7001, 0.85, 0.8501].map(mathflatButton)).toEqual([
      "LOW",
      "MID_LOW",
      "MID_LOW",
      "MID",
      "MID",
      "HIGH",
      "HIGH",
      "TOP",
    ]);
  });
  it("부동소수: 0.1+0.3(=0.4000000000000001) → 중, 0.7+0.15(=0.8499999999999999) → 상, 0.7000000000000001 → 중", () => {
    expect(mathflatButton(0.1 + 0.3)).toBe("MID");
    expect(mathflatButton(0.7 + 0.15)).toBe("HIGH");
    expect(mathflatButton(0.7000000000000001)).toBe("MID");
  });
  it("비율은 매쓰플랫 기본값: 중 → 10/30/40/20/0, 최상 → 0/0/0/50/50", () => {
    expect(difficultyRatio(0.5)).toEqual(mix(10, 30, 40, 20, 0));
    expect(difficultyRatio(0.9)).toEqual(mix(0, 0, 0, 50, 50));
  });
});

describe("computeNCore (§3.3, 난이도 5단계)", () => {
  it("기본 학생 30분: 버튼 중, S 0.5, t = 123/0.5 = 246초, 1800/246 × 0.85 = 6.22 → 6", () => {
    const r = computeNCore(base30);
    expect(r.button).toBe("MID");
    expect(r.tExpected).toBeCloseTo(246, 9);
    expect(r.raw).toBeCloseTo((1800 / 246) * 0.85, 9);
    expect(r.nCore).toBe(6);
  });
  it("기본 학생 180분: 10800/246 = 43.90 × 0.85 = 37.32 → 37", () => {
    const r = computeNCore({ ...base30, minutes: 180 });
    expect(r.raw).toBeCloseTo(37.317, 3);
    expect(r.nCore).toBe(37);
  });
  it("개념 설명 날 150분: 9000/246 = 36.59 × 0.85 = 31.10 → 31", () => {
    const r = computeNCore({ ...base30, minutes: solvingMinutes(180, true) });
    expect(r.raw).toBeCloseTo(31.098, 3);
    expect(r.nCore).toBe(31);
  });
  it("상위 학생 180분: k 1.2, 속도 0.9, 개념 0.8(버튼 상), 지구력 0.8 → S 0.86, t = 230.4/0.86 = 267.9초, 40.3125 × 0.94 = 37.89 → 38", () => {
    const r = computeNCore({ minutes: 180, kUnit: 1.2, wSpeed: 0.9, wConcept: 0.8, wStamina: 0.8 });
    expect(r.button).toBe("HIGH");
    expect(r.tExpected).toBeCloseTo(230.4 / 0.86, 9);
    expect(r.raw).toBeCloseTo(37.89375, 9);
    expect(r.nCore).toBe(38);
  });
  it("상위 학생 40분: 2400 × 0.86/230.4 = 8.958 × 0.94 = 8.42 → 8", () => {
    expect(computeNCore({ minutes: 40, kUnit: 1.2, wSpeed: 0.9, wConcept: 0.8, wStamina: 0.8 }).nCore).toBe(8);
  });
  it("하한 5: 10분, k 1.3, 속도·개념 0.1(버튼 하) → t = 78/0.1 = 780초, 600/780 × 0.73 = 0.56 → 5", () => {
    const r = computeNCore({ minutes: 10, kUnit: 1.3, wSpeed: 0.1, wConcept: 0.1, wStamina: 0.1 });
    expect(r.button).toBe("LOW");
    expect(r.tExpected).toBeCloseTo(780, 9);
    expect(r.nCore).toBe(5);
  });
  it("상한 없음·최상: 120분, k 0.9, 모든 가중치 1.0 → t = 0.9 × 255 = 229.5초, 7200/229.5 = 31.37 → 31", () => {
    const r = computeNCore({ minutes: 120, kUnit: 0.9, wSpeed: 1, wConcept: 1, wStamina: 1 });
    expect(r.button).toBe("TOP");
    expect(r.tExpected).toBeCloseTo(229.5, 9);
    expect(r.nCore).toBe(31);
  });
  it("raw 정확히 7.5 → 8 (부동소수 내림 방지): 30분, k 0.8, 속도·개념 0.2(버튼 하), 지구력 1 → S 0.2, t = 48/0.2 = 240초, 1800/240 = 7.5", () => {
    const r = computeNCore({ minutes: 30, kUnit: 0.8, wSpeed: 0.2, wConcept: 0.2, wStamina: 1 });
    expect(r.raw).toBeCloseTo(7.5, 9);
    expect(r.nCore).toBe(8);
  });
  it("raw 7.5 → 8: 15분, k 0.56, 속도 0.5, 개념 0.3(버튼 중하), 지구력 1 → S 0.42, t = 50.4/0.42 = 120초, 900/120 = 7.5", () => {
    const r = computeNCore({ minutes: 15, kUnit: 0.56, wSpeed: 0.5, wConcept: 0.3, wStamina: 1 });
    expect(r.button).toBe("MID_LOW");
    expect(r.nCore).toBe(8);
  });
});

describe("solvingMinutes·clampCore", () => {
  it("solvingMinutes: 180 → 180, 개념 설명 → 150, (20, 개념) → 최소 5, (35, 개념) → 5, (36, 개념) → 6", () => {
    expect(solvingMinutes(180, false)).toBe(180);
    expect(solvingMinutes(180, true)).toBe(150);
    expect(solvingMinutes(20, true)).toBe(5);
    expect(solvingMinutes(35, true)).toBe(5);
    expect(solvingMinutes(36, true)).toBe(6);
  });
  it("clampCore: 200 → 200, 4.5 → 5, 4.4 → 5, 31.5 → 32", () => {
    expect([200, 4.5, 4.4, 31.5].map(clampCore)).toEqual([200, 5, 5, 32]);
  });
});

describe("distributeMix (최대 나머지 방식, 동점은 쉬운 난이도부터)", () => {
  it("6문항·중 버튼: 0.6/1.8/2.4/1.2/0 → 내림 0·1·2·1·0, 남은 2를 소수부 큰 중하(.8)·하(.6)에 → 1·2·2·1·0", () => {
    expect(distributeMix(6, mix(10, 30, 40, 20, 0))).toEqual(mix(1, 2, 2, 1, 0));
  });
  it("25문항·중 버튼: 2.5/7.5/10/5/0 → 남은 1은 동점 .5 중 쉬운 하에 → 3·7·10·5·0", () => {
    expect(distributeMix(25, mix(10, 30, 40, 20, 0))).toEqual(mix(3, 7, 10, 5, 0));
  });
  it("7문항·상 버튼: 0/0/2.8/2.8/1.4 → 중·상에 1씩 → 0·0·3·3·1", () => {
    expect(distributeMix(7, mix(0, 0, 40, 40, 20))).toEqual(mix(0, 0, 3, 3, 1));
  });
  it("3문항·최상 버튼: 1.5/1.5 → 동점이면 상 → 상 2·최상 1 / 0문항 → 전부 0", () => {
    expect(distributeMix(3, mix(0, 0, 0, 50, 50))).toEqual(mix(0, 0, 0, 2, 1));
    expect(distributeMix(0, mix(10, 30, 40, 20, 0))).toEqual(emptyMix());
  });
});

describe("highReviewUnits (결손 선수 단원 보강, 2026-12-15 결정)", () => {
  const testNode = { id: "T", domain: "ALGEBRA", orderIndex: 10 };
  it("같은 영역·앞 단원의 HIGH만 대기열 순서로: NORMAL·다른 영역·뒤 단원·시험 단원 자신·시드 밖(orderIndex ≤ 0) 제외, 중복 제거", () => {
    expect(
      highReviewUnits({
        testNode,
        weakness: [
          { nodeId: "N", priority: "NORMAL", domain: "ALGEBRA", orderIndex: 3 },
          { nodeId: "H2", priority: "HIGH", domain: "ALGEBRA", orderIndex: 5 },
          { nodeId: "G", priority: "HIGH", domain: "GEOMETRY", orderIndex: 2 },
          { nodeId: "L", priority: "HIGH", domain: "ALGEBRA", orderIndex: 12 },
          { nodeId: "T", priority: "HIGH", domain: "ALGEBRA", orderIndex: 10 },
          { nodeId: "X", priority: "HIGH", domain: "ALGEBRA", orderIndex: -3 },
          { nodeId: "H1", priority: "HIGH", domain: "ALGEBRA", orderIndex: 2 },
          { nodeId: "H2", priority: "HIGH", domain: "ALGEBRA", orderIndex: 5 },
        ],
      }),
    ).toEqual(["H2", "H1"]);
  });
});

describe("planTest (보강 + 오답지 + 현 진도, 2026-12-15 결정)", () => {
  it("N_core 6(복습 칸 3): 오답 X 2·5·6번 모두 → 문항마다 한 줄(R 중 [2], T 상 [5], T 중 [6]), 현 진도 3 → 중 버튼 0.3/0.9/1.2/0.6 → 0·1·1·1·0, T·C는 숙제", () => {
    const previous = [
      pq(1, "R", "MID", "CORRECT"),
      pq(2, "R", "MID", "WRONG"),
      pq(3, "T", "LOW", "TIME_OUT"),
      pq(4, "T", "MID_LOW", "CALC_ERROR"),
      pq(5, "T", "HIGH", "WRONG"),
      pq(6, "T", "MID", "WRONG"),
    ];
    const p = planTest({ ...base30, highUnits: [], previous });
    expect(p.nCore).toBe(6);
    expect(p.review).toEqual([
      { source: "WRONG", nodeId: "R", mix: mix(0, 0, 1, 0, 0), questionNums: [2] },
      { source: "WRONG", nodeId: "T", mix: mix(0, 0, 0, 1, 0), questionNums: [5] },
      { source: "WRONG", nodeId: "T", mix: mix(0, 0, 1, 0, 0), questionNums: [6] },
    ]);
    expect([p.nReview, p.nCurrent]).toEqual([3, 3]);
    expect(p.current).toEqual(mix(0, 1, 1, 1, 0));
    expect(p.homework).toEqual({ timeOut: [3], calcError: [4], overflowWrong: [] });
  });
  it("기본 학생 180분(N_core 37): HIGH H 3 + 오답 4개를 번호 순(3 A중, 7 A중하, 9 B상, 12 B최상) → 복습 7, 현 진도 30 → 3·9·12·6·0", () => {
    const previous = [pq(12, "B", "TOP", "WRONG"), pq(3, "A", "MID", "WRONG"), pq(9, "B", "HIGH", "WRONG"), pq(7, "A", "MID_LOW", "WRONG"), pq(1, "A", "LOW", "CORRECT")];
    const p = planTest({ ...base30, minutes: 180, highUnits: ["H"], previous });
    expect(p.nCore).toBe(37);
    expect(p.review).toEqual([
      { source: "HIGH", nodeId: "H", mix: mix(0, 0, 3, 0, 0), questionNums: [] },
      { source: "WRONG", nodeId: "A", mix: mix(0, 0, 1, 0, 0), questionNums: [3] },
      { source: "WRONG", nodeId: "A", mix: mix(0, 1, 0, 0, 0), questionNums: [7] },
      { source: "WRONG", nodeId: "B", mix: mix(0, 0, 0, 1, 0), questionNums: [9] },
      { source: "WRONG", nodeId: "B", mix: mix(0, 0, 0, 0, 1), questionNums: [12] },
    ]);
    expect([p.nReview, p.nCurrent]).toEqual([7, 30]);
    expect(p.current).toEqual(mix(3, 9, 12, 6, 0));
  });
  it("HIGH 4개·N_core 12(복습 칸 9): H1·H2·H3 각 3 (3단원 상한으로 H4 제외), 칸이 없어 오답 2개는 숙제로", () => {
    const p = planTest({ ...base30, highUnits: ["H1", "H2", "H3", "H4"], previous: [pq(2, "A", "MID", "WRONG"), pq(5, "A", "MID", "WRONG")], nCoreOverride: 12 });
    expect(p.review.map((r) => [r.source, r.nodeId, r.mix.MID])).toEqual([
      ["HIGH", "H1", 3],
      ["HIGH", "H2", 3],
      ["HIGH", "H3", 3],
    ]);
    expect([p.nReview, p.nCurrent]).toEqual([9, 3]);
    expect(p.homework.overflowWrong).toEqual([2, 5]);
  });
  it("N_core 5(복습 칸 2): HIGH 단원은 2문항만, 오답은 전부 숙제", () => {
    const p = planTest({ ...base30, highUnits: ["H1", "H2"], previous: [pq(1, "A", "LOW", "WRONG")], nCoreOverride: 5 });
    expect(p.review).toEqual([{ source: "HIGH", nodeId: "H1", mix: mix(0, 0, 2, 0, 0), questionNums: [] }]);
    expect(p.nCurrent).toBe(3);
    expect(p.homework.overflowWrong).toEqual([1]);
  });
  it("오답이 칸보다 많으면 번호가 앞선 것부터: N_core 5(칸 2), X 8·2·5번 → 2·5번, 8번은 숙제", () => {
    const p = planTest({ ...base30, highUnits: [], previous: [pq(8, "A", "MID", "WRONG"), pq(2, "A", "MID", "WRONG"), pq(5, "B", "MID", "WRONG")], nCoreOverride: 5 });
    expect(p.review.map((r) => [r.nodeId, r.questionNums])).toEqual([
      ["A", [2]],
      ["B", [5]],
    ]);
    expect(p.homework.overflowWrong).toEqual([8]);
  });
  it("지난 시험이 없으면(첫 시험·직접 만든 시험) 복습 0, 전부 현 진도", () => {
    const p = planTest({ ...base30, highUnits: [], previous: [] });
    expect([p.nReview, p.nCurrent]).toEqual([0, 6]);
    expect(p.current).toEqual(mix(1, 2, 2, 1, 0));
    expect(p.homework).toEqual({ timeOut: [], calcError: [], overflowWrong: [] });
  });
});

describe("검증관 지적 보강 (5단계·오답지)", () => {
  it("nCoreOverride 3 → 5로 올림, 복습 칸 2: HIGH H 2문항, 현 진도 3", () => {
    const p = planTest({ ...base30, highUnits: ["H"], previous: [], nCoreOverride: 3 });
    expect([p.nCore, p.nReview, p.nCurrent]).toEqual([5, 2, 3]);
    expect(p.review).toEqual([{ source: "HIGH", nodeId: "H", mix: mix(0, 0, 2, 0, 0), questionNums: [] }]);
  });
  it("N_core 7(칸 4): HIGH 3 + 오답 X 2개 중 앞 번호 1개만, 뒤 번호는 숙제", () => {
    const p = planTest({ ...base30, highUnits: ["H"], previous: [pq(6, "A", "LOW", "WRONG"), pq(3, "A", "TOP", "WRONG")], nCoreOverride: 7 });
    expect(p.review.map((r) => [r.source, r.nodeId, r.questionNums])).toEqual([
      ["HIGH", "H", []],
      ["WRONG", "A", [3]],
    ]);
    expect(p.review[1].mix).toEqual(mix(0, 0, 0, 0, 1));
    expect(p.homework.overflowWrong).toEqual([6]);
    expect([p.nReview, p.nCurrent]).toEqual([4, 3]);
  });
  it("N_core 8(칸 5): HIGH 2단원 → 3 + 2 (둘째 단원 일부만)", () => {
    const p = planTest({ ...base30, highUnits: ["H1", "H2"], previous: [], nCoreOverride: 8 });
    expect(p.review.map((r) => [r.nodeId, r.mix.MID])).toEqual([
      ["H1", 3],
      ["H2", 2],
    ]);
  });
  it("highUnits 중복(H1, H1, H2)은 한 번만: N_core 12 → H1 3, H2 3", () => {
    const p = planTest({ ...base30, highUnits: ["H1", "H1", "H2"], previous: [], nCoreOverride: 12 });
    expect(p.review.map((r) => [r.nodeId, r.mix.MID])).toEqual([
      ["H1", 3],
      ["H2", 3],
    ]);
  });
  it("distributeMix 하 버튼 7문항 → 하 7, 중하 버튼 7문항 → 2.1/2.8/2.1 → 2·3·2·0·0", () => {
    expect(distributeMix(7, mix(100, 0, 0, 0, 0))).toEqual(mix(7, 0, 0, 0, 0));
    expect(distributeMix(7, mix(30, 40, 30, 0, 0))).toEqual(mix(2, 3, 2, 0, 0));
  });
  it("버튼 경계에서 문항 수가 뛴다: 180분, 속도 0.5, 지구력 0.5 / 개념 0.7(중, S 0.58, t 212.07초) → 43.28 → 43, 개념 0.7001(상, t 331.0초) → 27.73 → 28", () => {
    const a = computeNCore({ ...base30, minutes: 180, wConcept: 0.7 });
    const b = computeNCore({ ...base30, minutes: 180, wConcept: 0.7001 });
    expect(a.tExpected).toBeCloseTo(123 / 0.58, 9);
    expect(a.nCore).toBe(43);
    expect(b.button).toBe("HIGH");
    expect(b.tExpected).toBeCloseTo(192 / 0.58004, 9);
    expect(b.nCore).toBe(28);
  });
});

describe("오답지 세부 규칙 (2026-12-15 결정)", () => {
  it("지난 시험 복습 구간 X도 넣되, 이번 HIGH 보강 단원(H)의 X는 빼서 숙제로: N_core 12(칸 9) → H 3 + A [2], [7] / H의 5번은 숙제", () => {
    const previous = [pq(2, "A", "MID", "WRONG"), pq(5, "H", "MID", "WRONG"), pq(7, "A", "HIGH", "WRONG"), pq(8, "B", "MID", "TIME_OUT")];
    const p = planTest({ ...base30, highUnits: ["H"], previous, nCoreOverride: 12 });
    expect(p.review.map((r) => [r.source, r.nodeId, r.questionNums])).toEqual([
      ["HIGH", "H", []],
      ["WRONG", "A", [2]],
      ["WRONG", "A", [7]],
    ]);
    expect(p.homework).toEqual({ timeOut: [8], calcError: [], overflowWrong: [5] });
  });
  it("HIGH 단원이 칸 부족으로 일부(2문항)만 들어가도 그 단원 X는 빼서 숙제로: N_core 5(칸 2)", () => {
    const p = planTest({ ...base30, highUnits: ["H"], previous: [pq(3, "H", "MID", "WRONG")], nCoreOverride: 5 });
    expect(p.review).toEqual([{ source: "HIGH", nodeId: "H", mix: mix(0, 0, 2, 0, 0), questionNums: [] }]);
    expect(p.homework.overflowWrong).toEqual([3]);
  });
  it("HIGH 단원이 칸이 없어 이번에 빠지면(4번째 단원) 그 단원 X는 오답지에 들어간다", () => {
    const p = planTest({ ...base30, highUnits: ["H1", "H2", "H3", "H4"], previous: [pq(4, "H4", "MID", "WRONG")], nCoreOverride: 13 });
    expect(p.review.map((r) => [r.source, r.nodeId])).toEqual([
      ["HIGH", "H1"],
      ["HIGH", "H2"],
      ["HIGH", "H3"],
      ["WRONG", "H4"],
    ]);
    expect(p.homework.overflowWrong).toEqual([]);
  });
});

describe("PRD F2 예시 (결손 체크 → 개념 설명 날 150분)", () => {
  it("기본 학생 150분: N_core 31, 판별식 HIGH 3 + 오답 5 = 복습 8, 현 진도 23 → 중 버튼 2.3/6.9/9.2/4.6 → 2·7·9·5·0", () => {
    const previous = [4, 9, 13, 18, 22].map((n, i) => pq(n, i < 2 ? "Q1" : "Q2", "MID", "WRONG"));
    const p = planTest({ ...base30, minutes: solvingMinutes(180, true), highUnits: ["D"], previous });
    expect(p.nCore).toBe(31);
    expect([p.nReview, p.nCurrent]).toEqual([8, 23]);
    expect(p.current).toEqual(mix(2, 7, 9, 5, 0));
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
  it("observed가 null(시험에 안 나옴)이면 아무것도 하지 않는다", () => {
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
  it("순환한 H1은 HIGH 맨 뒤로: [h2,h3,h4,n1,h1] → 보강 단원 H2,H3,H4,H1 → N_core 12(복습 칸 9)면 H2·H3·H4 각 3 (H1은 이번에 빠짐)", () => {
    const r = applyPendingWeakness(queue, { resolve: [], requeue: ["h1"] });
    expect(r.ordered.map((w) => w.id)).toEqual(["h2", "h3", "h4", "n1", "h1"]);
    const units = highReviewUnits({
      testNode: { id: "T", domain: "ALGEBRA", orderIndex: 10 },
      weakness: r.ordered.map((w) => ({ nodeId: w.nodeId, priority: w.priority, domain: "ALGEBRA", orderIndex: 3 })),
    });
    expect(units).toEqual(["H2", "H3", "H4", "H1"]);
    const p = planTest({ ...base30, highUnits: units, previous: [], nCoreOverride: 12 });
    expect(p.review.map((x) => [x.nodeId, x.mix.MID])).toEqual([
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
  it("유일한 HIGH 약점이 해소 예정 → 보강 단원 없음 → 복습은 오답만", () => {
    const one = [{ id: "h", nodeId: "H", priority: "HIGH" as const }];
    const r = applyPendingWeakness(one, { resolve: ["h"], requeue: [] });
    const units = highReviewUnits({
      testNode: { id: "T", domain: "ALGEBRA", orderIndex: 10 },
      weakness: r.ordered.map((w) => ({ nodeId: w.nodeId, priority: w.priority, domain: "ALGEBRA", orderIndex: 3 })),
    });
    expect(units).toEqual([]);
    const p = planTest({ ...base30, highUnits: units, previous: [pq(4, "A", "MID", "WRONG")], nCoreOverride: 12 });
    expect(p.review.map((x) => [x.source, x.nodeId, x.questionNums])).toEqual([["WRONG", "A", [4]]]);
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
