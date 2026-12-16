import { CONCEPT_EXPLANATION_MINUTES, DIFFICULTIES, REVIEW_MINUTES, DIFFICULTY_SECONDS, MATHFLAT_BUTTON_RATIO, N_CORE_MIN, type Difficulty, type QuestionStatus } from "../domain";

/**
 * 출제 처방(수업 앞 오답 복습·동적 문항 수·결손 보강/현 진도 구성)과 진도 판정 (CLAUDE.md §3.3, §3.5, §3.7)
 * DB·UI와 분리된 순수 함수.
 */

const r9 = (x: number) => Math.round(x * 1e9) / 1e9;

/** 난이도 5단계별 문항 수 (또는 비율 %) */
export type Mix = Record<Difficulty, number>;

export const emptyMix = (): Mix => ({ LOW: 0, MID_LOW: 0, MID: 0, HIGH: 0, TOP: 0 });
export const mixTotal = (m: Mix) => DIFFICULTIES.reduce((s, d) => s + m[d], 0);

/**
 * 시험 영역 개념력으로 누를 매쓰플랫 난이도 버튼 (2026-12-15 결정)
 * 0.25 미만 하 / 0.25 이상 0.4 미만 중하 / 0.4 이상 0.7 이하 중 / 0.7 초과 0.85 이하 상 / 0.85 초과 최상
 */
export function mathflatButton(conceptWeight: number): Difficulty {
  const w = r9(conceptWeight);
  if (w < 0.25) return "LOW";
  if (w < 0.4) return "MID_LOW";
  if (w <= 0.7) return "MID";
  if (w <= 0.85) return "HIGH";
  return "TOP";
}

/** 난이도 비율 P(%) = 그 버튼의 매쓰플랫 기본 비율 */
export function difficultyRatio(conceptWeight: number): Mix {
  return { ...MATHFLAT_BUTTON_RATIO[mathflatButton(conceptWeight)] };
}

export type NCoreInput = {
  minutes: number;
  kUnit: number;
  wSpeed: number;
  wConcept: number;
  wStamina: number;
};

export type NCoreResult = {
  /** 누를 매쓰플랫 난이도 버튼 */
  button: Difficulty;
  /** 난이도 비율(%) */
  ratio: Mix;
  sEffective: number;
  /** 문항당 예상 소요 시간(초) */
  tExpected: number;
  /** 반올림·클램핑 전 값 */
  raw: number;
  nCore: number;
};

/** §3.3 문항 수 N_core (t_expected = k × Σ P_d × 표준 시간_d / S_effective) */
export function computeNCore(i: NCoreInput): NCoreResult {
  const button = mathflatButton(i.wConcept);
  const ratio = difficultyRatio(i.wConcept);
  const sEffective = 0.6 * i.wSpeed + 0.4 * i.wConcept;
  const perQuestion = DIFFICULTIES.reduce((s, d) => s + (ratio[d] / 100) * DIFFICULTY_SECONDS[d], 0);
  const tExpected = (i.kUnit * perQuestion) / sEffective;
  const raw = ((i.minutes * 60) / tExpected) * (0.7 + 0.3 * i.wStamina);
  // 정확히 x.5인 값이 부동소수 오차로 x.4999…가 되어 내림되지 않도록 r9로 정리한 뒤 반올림한다
  return { button, ratio, sEffective, tExpected, raw, nCore: clampCore(Math.round(r9(raw))) };
}

/** 문항 수: 반올림 후 최소 5문항 (상한 없음, 2026-12-15 결정) */
export function clampCore(n: number) {
  return Math.max(N_CORE_MIN, Math.round(r9(n)));
}

/**
 * 본 시험 풀이 시간 T_available(분) = 학생 수업 시간 − 오답 복습 시간 − (1:1 개념 설명이 필요한 날 30분). 최소 5분.
 * (§3.7, 2026-12-15·2026-12-16 결정)
 */
export function solvingMinutes(classMinutes: number, needsConceptExplanation: boolean, reviewMinutes = 0): number {
  return Math.max(5, classMinutes - reviewMinutes - (needsConceptExplanation ? CONCEPT_EXPLANATION_MINUTES : 0));
}

/** 현 진도 최소 문항 수 (복습이 현 진도를 잠식하지 않도록) */
export const MIN_CURRENT = 3;

/**
 * 현 진도 난이도 배분: 최대 나머지 방식. 각 난이도 n × P%를 내림한 뒤, 남은 문항을 소수부가 큰 난이도부터 1개씩 준다.
 * 소수부가 같으면 쉬운 난이도부터. 합은 항상 n이다.
 */
export function distributeMix(n: number, ratio: Mix): Mix {
  const exact = DIFFICULTIES.map((d) => ({ d, v: r9((n * ratio[d]) / 100) }));
  const out = emptyMix();
  for (const { d, v } of exact) out[d] = Math.floor(v);
  let left = n - mixTotal(out);
  const order = exact
    .map((x, i) => ({ ...x, frac: r9(x.v - Math.floor(x.v)), i }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; left > 0 && k < order.length; k++, left--) out[order[k].d] += 1;
  return out;
}

/** 선생님이 결손 체크한 선수 단원(HIGH 약점) 보강: 단원당 3문항, 최대 3단원, 모두 '중' (§3.4) */
export const MAX_REVIEW_UNITS = 3;
export const HIGH_REVIEW_QUOTA = 3;

export type HighUnitInput = {
  /** 다음 시험의 현 진도 구간 단원 */
  testNode: { id: string; domain: string; orderIndex: number };
  /** 미해결 약점 대기열 (대기열 순서) */
  weakness: { nodeId: string; priority: "HIGH" | "NORMAL"; domain: string; orderIndex: number }[];
};

/**
 * 보강할 HIGH 선수 단원 (2026-12-15 결정): 시험 단원과 같은 영역이고 그보다 앞선 단원의 HIGH 약점만, 대기열 순서대로.
 * 시험 단원 자신(하향 복습)·뒤 단원·다른 영역·시드에서 빠진 단원(orderIndex ≤ 0)은 뺀다. NORMAL 약점과 망각곡선은 복습에 쓰지 않는다.
 */
export function highReviewUnits(input: HighUnitInput): string[] {
  const { testNode } = input;
  const ids = input.weakness
    .filter((w) => w.priority === "HIGH" && w.domain === testNode.domain && w.orderIndex > 0 && w.orderIndex < testNode.orderIndex && w.nodeId !== testNode.id)
    .map((w) => w.nodeId);
  return [...new Set(ids)];
}

/** 방금 채점한 시험의 문항 (오답 학습지 계산용) */
export type PreviousQuestion = { questionNum: number; nodeId: string; difficulty: Difficulty; status: QuestionStatus };

export type ReviewRow = {
  /** 결손 선수 단원 보강 (본 시험 앞부분). 엔진은 HIGH 줄만 만든다 (옛 처방전의 WRONG 줄은 prescription.ts 스키마가 읽는다) */
  source: "HIGH";
  nodeId: string;
  mix: Mix;
  questionNums: number[];
};

/**
 * 수업 앞 오답 복습 (2026-12-16 결정): 방금 채점한 시험의 X·T·C 문항을 번호 순으로 모두,
 * 매쓰플랫 오답 학습지(같은 문제)로 복습 시간 동안 다시 푼다. 본 시험에 넣지 않고 가중치에도 쓰지 않는다.
 */
export function retryQuestions(previous: PreviousQuestion[]): PreviousQuestion[] {
  return previous.filter((q) => q.status !== "CORRECT").sort((a, b) => a.questionNum - b.questionNum);
}

/** 오답 복습 시간: 다시 풀 문항이 있으면 REVIEW_MINUTES(15분), 없으면 0 (바로 본 시험) */
export function reviewMinutesFor(previous: PreviousQuestion[]): number {
  return retryQuestions(previous).length > 0 ? REVIEW_MINUTES : 0;
}

export type TestPlan = NCoreResult & {
  minutes: number;
  nReview: number;
  nCurrent: number;
  review: ReviewRow[];
  current: Mix;
  /** 수업 앞 오답 복습 시간에 다시 풀 지난 시험 문항 (X·T·C, 번호 순) */
  retry: PreviousQuestion[];
};

/**
 * 다음 시험 구성 (2026-12-16 결정: 오답은 수업 앞 복습 시간으로 분리, 본 시험 = 결손 보강 + 현 진도)
 * - minutes는 본 시험 풀이 시간(수업 시간 − 복습 시간 − 개념 설명 시간)이고, 그 시간으로 N_core를 구한다.
 * 1. 보강 칸 = N_core − 3 (현 진도 최소 3문항 보장)
 * 2. HIGH 선수 단원에 대기열 순서로 단원당 최대 3문항('중' 버튼), 최대 3단원. 칸이 모자라 빠진 단원은 대기열에 남는다.
 * 3. 현 진도 = N_core − 보강, 버튼 비율로 배분.
 * 4. 지난 시험 X·T·C는 retry(복습 시간 오답 학습지)로 따로 돌려준다.
 */
export function planTest(input: NCoreInput & { highUnits: string[]; previous: PreviousQuestion[]; nCoreOverride?: number }): TestPlan {
  const base = computeNCore(input);
  const nCore = input.nCoreOverride === undefined ? base.nCore : clampCore(input.nCoreOverride);
  let remaining = Math.max(0, nCore - MIN_CURRENT);
  const review: ReviewRow[] = [];

  // 같은 단원이 두 번 들어와도 한 번만 (단원 수 상한 3도 중복 없이 센다)
  for (const nodeId of [...new Set(input.highUnits)].slice(0, MAX_REVIEW_UNITS)) {
    const take = Math.min(HIGH_REVIEW_QUOTA, remaining);
    if (take <= 0) break;
    review.push({ source: "HIGH", nodeId, mix: { ...emptyMix(), MID: take }, questionNums: [] });
    remaining -= take;
  }

  const nReview = review.reduce((s, r) => s + mixTotal(r.mix), 0);
  const nCurrent = nCore - nReview;
  return {
    ...base,
    nCore,
    minutes: input.minutes,
    nReview,
    nCurrent,
    review,
    current: distributeMix(nCurrent, base.ratio),
    retry: retryQuestions(input.previous),
  };
}

// ─────────────────────────────────────────────
// 진도 판정 (§3.5, §3.7)
// ─────────────────────────────────────────────

export const DECISIONS = ["ADVANCE", "CONDITIONAL", "REMEDIATE", "DOWNGRADE"] as const;
export type Decision = (typeof DECISIONS)[number];

export const CONDITIONAL_MARGIN = 0.15;
export const DOWNGRADE_MARGIN = 0.3;

export type DecideInput = {
  /** 시험 전체 (역전파 보정) 가중 성취도 */
  score: number;
  targetMastery: number;
  retryCount: number;
  maxRetryLimit: number;
  /** 하향 복습 대상이 될 선수 단원이 있는지 */
  hasPrerequisite: boolean;
  /** 시험 단원이 학생의 현 진도 단원이 아님 (하향 복습 시험 등) → 진급 판정 없이 현 진도로 복귀 */
  sideTest?: boolean;
};

export function decideProgress(i: DecideInput): Decision {
  if (i.sideTest) return "REMEDIATE";
  const s = r9(i.score);
  if (s >= r9(i.targetMastery)) return "ADVANCE";
  if (i.retryCount >= i.maxRetryLimit && s >= r9(i.targetMastery - CONDITIONAL_MARGIN)) return "CONDITIONAL";
  if (i.hasPrerequisite && s < r9(i.targetMastery - DOWNGRADE_MARGIN)) return "DOWNGRADE";
  return "REMEDIATE";
}

export type TransitionInput = {
  decision: Decision;
  currentNodeId: string;
  /** 같은 트랙의 다음 소단원 (마지막 단원이면 null) */
  nextNodeId: string | null;
  /** 하향 복습 대상 (숙련도 최저 선수 단원) */
  downgradeNodeId: string | null;
  retryCount: number;
  /** 현 진도 단원이 아닌 시험(하향 복습 등) 뒤의 복귀면 보충이어도 체류 횟수를 올리지 않는다 */
  sideTest?: boolean;
};

export type Transition = {
  /** 승인 후 진도 포인터 */
  progressNodeId: string;
  retryCountAfter: number;
  /** 다음 시험 현 진도 구간 단원 */
  testTargetNodeId: string;
  /** 조건부 진급 시 NORMAL로 약점 대기열에 등록할 단원 */
  weaknessNodeId: string | null;
};

export function transition(t: TransitionInput): Transition {
  switch (t.decision) {
    case "ADVANCE":
    case "CONDITIONAL": {
      const target = t.nextNodeId ?? t.currentNodeId;
      return {
        progressNodeId: target,
        retryCountAfter: 0,
        testTargetNodeId: target,
        weaknessNodeId: t.decision === "CONDITIONAL" ? t.currentNodeId : null,
      };
    }
    case "DOWNGRADE":
      return {
        progressNodeId: t.currentNodeId,
        retryCountAfter: t.retryCount,
        testTargetNodeId: t.downgradeNodeId ?? t.currentNodeId,
        weaknessNodeId: null,
      };
    case "REMEDIATE":
      return {
        progressNodeId: t.currentNodeId,
        retryCountAfter: t.sideTest ? t.retryCount : t.retryCount + 1,
        testTargetNodeId: t.currentNodeId,
        weaknessNodeId: null,
      };
  }
}

/** 하향 복습 대상: 숙련도 최저 선수 단원 (기록 없으면 0.5, 동점이면 입력 순서) */
export function weakestPrerequisite(prereqIds: string[], masteries: Record<string, number>): string | null {
  let best: string | null = null;
  let bestScore = Infinity;
  for (const id of prereqIds) {
    const m = masteries[id] ?? 0.5;
    if (m < bestScore) {
      best = id;
      bestScore = m;
    }
  }
  return best;
}

/**
 * 약점 대기열 해소·순환 (§3.7, 2026-12-15 결정). 채점 직후 시험 전체(결손 보강 + 현 진도) 결과로 판단한다.
 * - 시험(보강·현 진도 어디든)에 나온 약점 단원의 (보정) 가중 성취도 ≥ target_mastery → 해소
 * - 나왔지만 못 미치면 → 같은 우선순위의 맨 뒤로 (queuedAt 갱신)
 * - 이번 채점에서 선생님이 결손으로 체크한 단원은 해소하지 않는다 (선생님 관찰이 우선, HIGH로 다시 올라간다)
 * - 이번 시험에 나오지 않은 단원은 그대로 둔다
 * - 이 시험 채점 뒤 다른 시험에서 결손 체크된 단원(laterCheckedNodeIds)도 그대로 둔다 (나중 관찰 우선)
 */
export function weaknessOutcome(input: {
  entries: { id: string; nodeId: string }[];
  /** 시험에 나온 단원별 가중 성취도 (나오지 않은 단원은 null) */
  unitScores: { nodeId: string; observed: number | null }[];
  targetMastery: number;
  checkedNodeIds: string[];
  laterCheckedNodeIds?: string[];
}): { resolve: string[]; requeue: string[] } {
  const score = new Map(input.unitScores.filter((u) => u.observed !== null).map((u) => [u.nodeId, u.observed as number]));
  const checked = new Set(input.checkedNodeIds);
  const later = new Set(input.laterCheckedNodeIds ?? []);
  const resolve: string[] = [];
  const requeue: string[] = [];
  for (const e of input.entries) {
    const s = score.get(e.nodeId);
    if (s === undefined || later.has(e.nodeId)) continue;
    if (!checked.has(e.nodeId) && r9(s) >= r9(input.targetMastery)) resolve.push(e.id);
    else requeue.push(e.id);
  }
  return { resolve, requeue };
}

/**
 * 승인 때 확정할 대기열 변경을 다음 시험 구성에 미리 반영한다 (§3.7).
 * - chosenResolveIds: 선생님이 확정할 해소 항목 (생략하면 엔진 판단 그대로). 해소 예정이 아닌 id는 무시.
 * - 해소 확정 항목은 빼고, 순환 항목과 해소를 보류한 항목은 입력 순서를 지킨 채 뒤로 보낸다.
 *   (highReviewUnits가 HIGH를 입력 순서대로 뽑으므로 같은 우선순위 안에서 맨 뒤가 된다)
 */
export function applyPendingWeakness<T extends { id: string }>(
  queue: T[],
  pending: { resolve: string[]; requeue: string[] },
  chosenResolveIds?: string[],
): { ordered: T[]; resolveIds: string[]; requeueIds: string[] } {
  const pendingResolve = new Set(pending.resolve);
  const resolve = new Set((chosenResolveIds ?? pending.resolve).filter((id) => pendingResolve.has(id)));
  const requeue = new Set([...pending.requeue, ...pending.resolve.filter((id) => !resolve.has(id))]);
  const remaining = queue.filter((w) => !resolve.has(w.id));
  return {
    ordered: [...remaining.filter((w) => !requeue.has(w.id)), ...remaining.filter((w) => requeue.has(w.id))],
    resolveIds: queue.filter((w) => resolve.has(w.id)).map((w) => w.id),
    requeueIds: queue.filter((w) => requeue.has(w.id)).map((w) => w.id),
  };
}

/** 미해결 약점 대기열 서명 (항목·우선순위·순서가 바뀌면 달라진다). 낡은 처방 감지용 (§3.7) */
export function queueSignature(rows: { id: string; priority: string; queuedAt: Date }[]): string {
  return rows
    .map((w) => `${w.id}:${w.priority}:${w.queuedAt.toISOString()}`)
    .sort()
    .join("|");
}

/**
 * 여러 항목을 함께 맨 뒤로 보낼 때 기존 대기열 순서를 지키는 queuedAt (1ms씩 차이).
 * applyPendingWeakness가 미리 계산한 다음 시험 구성과 실제 DB 순서를 맞춘다.
 */
export function requeueTimes(idsInQueueOrder: string[], now: Date): { id: string; queuedAt: Date }[] {
  return idsInQueueOrder.map((id, i) => ({ id, queuedAt: new Date(now.getTime() + i) }));
}
