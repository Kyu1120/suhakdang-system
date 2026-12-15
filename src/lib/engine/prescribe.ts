import { CONCEPT_EXPLANATION_MINUTES, N_BUFFER, N_CORE_MIN } from "../domain";

/**
 * 출제 처방(동적 문항 수·3단 구성)과 진도 판정 (CLAUDE.md §3.3, §3.5, §3.7)
 * DB·UI와 분리된 순수 함수.
 */

const r9 = (x: number) => Math.round(x * 1e9) / 1e9;

export type Mix = { low: number; mid: number; high: number };

/** 하·중·상 비율 (합 9). 개념력 < 0.4 → 3:5:1, 0.4~0.7 → 2:5:2, > 0.7 → 1:5:3 */
export function difficultyRatio(conceptWeight: number): Mix {
  const w = r9(conceptWeight);
  if (w < 0.4) return { low: 3, mid: 5, high: 1 };
  if (w <= 0.7) return { low: 2, mid: 5, high: 2 };
  return { low: 1, mid: 5, high: 3 };
}

export type NCoreInput = {
  minutes: number;
  kUnit: number;
  wSpeed: number;
  wConcept: number;
  wStamina: number;
  wStretch: number;
};

export type NCoreResult = {
  ratio: Mix;
  sEffective: number;
  /** 문항당 예상 소요 시간(초) */
  tExpected: number;
  /** 반올림·클램핑 전 값 */
  raw: number;
  nCore: number;
};

/** §3.3 핵심 문항 수 N_core */
export function computeNCore(i: NCoreInput): NCoreResult {
  const ratio = difficultyRatio(i.wConcept);
  const sEffective = 0.6 * i.wSpeed + 0.4 * i.wConcept;
  const tExpected = (i.kUnit * (60 * ratio.low + 120 * ratio.mid + 210 * ratio.high)) / 9 / sEffective;
  const raw = ((i.minutes * 60) / tExpected) * (0.7 + 0.3 * i.wStamina) * (1 + 0.25 * i.wStretch);
  // 정확히 x.5인 값이 부동소수 오차로 x.4999…가 되어 내림되지 않도록 r9로 정리한 뒤 반올림한다
  return { ratio, sEffective, tExpected, raw, nCore: clampCore(Math.round(r9(raw))) };
}

/** 핵심 문항 수: 반올림 후 최소 5문항 (상한 없음, 2026-12-15 결정) */
export function clampCore(n: number) {
  return Math.max(N_CORE_MIN, Math.round(r9(n)));
}

/**
 * T_available(분) = 학생 수업 시간 − (1:1 개념 설명이 필요한 날 30분). 최소 5분. (§3.7, 2026-12-15 결정)
 */
export function solvingMinutes(classMinutes: number, needsConceptExplanation: boolean): number {
  return Math.max(5, classMinutes - (needsConceptExplanation ? CONCEPT_EXPLANATION_MINUTES : 0));
}

/** 현 진도 최소 문항 수 (복습이 현 진도를 잠식하지 않도록) */
export const MIN_CURRENT = 3;

/** 복습/현 진도 분할: 약점 있으면 30%, 없으면 20%. HIGH 약점이 있으면 최소 3문항 (현 진도 3문항 보장) */
export function splitCore(nCore: number, weakness: { any: boolean; high: boolean }) {
  let nReview = Math.round(r9(nCore * (weakness.any ? 0.3 : 0.2)));
  if (weakness.high) nReview = Math.max(nReview, 3);
  nReview = Math.max(0, Math.min(nReview, nCore - MIN_CURRENT));
  return { nReview, nCurrent: nCore - nReview };
}

/** 하 = round(N × P_low), 상 = round(N × P_high), 중 = 나머지 */
export function distributeMix(n: number, ratio: Mix): Mix {
  const low = Math.round(r9((n * ratio.low) / 9));
  const high = Math.round(r9((n * ratio.high) / 9));
  const mid = n - low - high;
  if (mid < 0) return { low: Math.max(0, low + mid), mid: 0, high };
  return { low, mid, high };
}

export type ReviewCandidate = { nodeId: string; priority: "HIGH" | "NORMAL" | "FORGET" };
export type ReviewRow = { nodeId: string; low: number; mid: number; high: number; priority: ReviewCandidate["priority"] };

export const MAX_REVIEW_UNITS = 3;
export const HIGH_REVIEW_QUOTA = 3;

/**
 * 복습 문항 배정 (전부 '중'): HIGH 약점 단원에 먼저 최대 3문항씩, 나머지는 HIGH가 아닌 후보에 앞에서부터 1문항씩 순환.
 * HIGH 단원은 3문항을 넘기지 않는다. 받을 후보가 없으면 남은 문항(leftover)을 돌려준다 → 현 진도로 넘긴다.
 */
export function allocateReview(nReview: number, candidates: ReviewCandidate[]): { rows: ReviewRow[]; leftover: number } {
  // 같은 단원이 여러 우선순위로 들어오면 가장 높은 우선순위(HIGH > NORMAL > FORGET) 하나만 남긴다
  const rank = { HIGH: 0, NORMAL: 1, FORGET: 2 } as const;
  const best = new Map<string, ReviewCandidate>();
  for (const c of candidates) {
    const prev = best.get(c.nodeId);
    if (!prev || rank[c.priority] < rank[prev.priority]) best.set(c.nodeId, c);
  }
  const unique = [...best.values()].sort((a, b) => rank[a.priority] - rank[b.priority]);
  const counts = new Map<string, number>();
  const rows: ReviewCandidate[] = [];
  let remaining = nReview;

  for (const c of unique.filter((c) => c.priority === "HIGH")) {
    if (remaining <= 0 || rows.length >= MAX_REVIEW_UNITS) break;
    const take = Math.min(HIGH_REVIEW_QUOTA, remaining);
    rows.push(c);
    counts.set(c.nodeId, take);
    remaining -= take;
  }

  if (remaining > 0) {
    const others = unique.filter((c) => c.priority !== "HIGH").slice(0, MAX_REVIEW_UNITS - rows.length);
    rows.push(...others);
    for (let i = 0; remaining > 0 && others.length > 0; i++, remaining--) {
      const c = others[i % others.length];
      counts.set(c.nodeId, (counts.get(c.nodeId) ?? 0) + 1);
    }
  }

  return {
    rows: rows.filter((c) => (counts.get(c.nodeId) ?? 0) > 0).map((c) => ({ nodeId: c.nodeId, priority: c.priority, low: 0, mid: counts.get(c.nodeId)!, high: 0 })),
    leftover: remaining,
  };
}

/** 망각곡선 점수 = 경과일 × (1 − 숙련도). 높은 순 정렬 (동점은 입력 순서 유지) */
export function forgettingOrder<T extends { mastery: number; lastTestedAt: Date }>(items: T[], now: Date): T[] {
  const score = (x: T) => ((now.getTime() - x.lastTestedAt.getTime()) / 86_400_000) * (1 - x.mastery);
  return [...items].sort((a, b) => score(b) - score(a));
}

export type ReviewSourceInput = {
  /** 다음 시험의 현 진도 구간 단원 */
  testNode: { id: string; domain: string; orderIndex: number };
  /** 미해결 약점 대기열 (조건부 진급으로 새로 등록될 단원도 NORMAL로 포함) */
  weakness: { nodeId: string; priority: "HIGH" | "NORMAL"; domain: string; orderIndex: number }[];
  /** 학생의 단원 숙련도 기록 */
  masteries: { nodeId: string; mastery: number; lastTestedAt: Date; domain: string; orderIndex: number }[];
  /** 같은 트랙에서 시험 단원 바로 앞 단원 (없으면 null) */
  prevNodeId: string | null;
  now: Date;
};

/**
 * 복습 후보와 약점 플래그 (§3.7, 2026-12-15 결정):
 * - 약점은 시험 단원과 같은 영역이고 시험 단원보다 앞선 단원만 넣는다 (§3.1). 시험 단원 자신·뒤 단원의 약점은 빼고, 30%·HIGH 판단에도 세지 않는다.
 * - 그다음 같은 영역·시험 단원보다 앞선 단원의 망각곡선 순서. 숙련도 기록이 하나도 없으면 같은 트랙의 직전 단원.
 */
export function reviewSources(input: ReviewSourceInput): { candidates: ReviewCandidate[]; weakness: { any: boolean; high: boolean } } {
  const { testNode } = input;
  // orderIndex ≤ 0 은 시드에서 빠진(현 커리큘럼에 없는) 단원
  const before = (x: { domain: string; orderIndex: number; nodeId: string }) =>
    x.domain === testNode.domain && x.orderIndex > 0 && x.orderIndex < testNode.orderIndex && x.nodeId !== testNode.id;
  const weak = input.weakness.filter(before);
  const candidates: ReviewCandidate[] = [
    ...weak.filter((w) => w.priority === "HIGH").map((w) => ({ nodeId: w.nodeId, priority: "HIGH" as const })),
    ...weak.filter((w) => w.priority === "NORMAL").map((w) => ({ nodeId: w.nodeId, priority: "NORMAL" as const })),
  ];
  const forgetting = forgettingOrder(
    input.masteries.filter(before),
    input.now,
  );
  candidates.push(...forgetting.map((f) => ({ nodeId: f.nodeId, priority: "FORGET" as const })));
  if (forgetting.length === 0 && input.prevNodeId && input.prevNodeId !== testNode.id) {
    candidates.push({ nodeId: input.prevNodeId, priority: "FORGET" });
  }
  return { candidates, weakness: { any: weak.length > 0, high: weak.some((w) => w.priority === "HIGH") } };
}

export type TestPlan = NCoreResult & {
  minutes: number;
  nReview: number;
  nCurrent: number;
  review: ReviewRow[];
  current: Mix;
  buffer: { high: number };
  nTotal: number;
};

/** 다음 시험 3단 구성 전체 (nCoreOverride: AI·선생님이 조정한 N_core) */
export function planTest(input: NCoreInput & { candidates: ReviewCandidate[]; weakness: { any: boolean; high: boolean }; nCoreOverride?: number }): TestPlan {
  const base = computeNCore(input);
  const nCore = input.nCoreOverride === undefined ? base.nCore : clampCore(input.nCoreOverride);
  const split = splitCore(nCore, input.weakness);
  const { rows, leftover } = allocateReview(split.nReview, input.candidates);
  const nReview = split.nReview - leftover;
  const nCurrent = nCore - nReview;
  return {
    ...base,
    nCore,
    minutes: input.minutes,
    nReview,
    nCurrent,
    review: rows,
    current: distributeMix(nCurrent, base.ratio),
    buffer: { high: N_BUFFER },
    nTotal: nCore + N_BUFFER,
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
  /** 핵심 구간 (역전파 보정) 가중 성취도 */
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
 * 약점 대기열 해소·순환 (§3.7, 2026-12-15 결정). 채점 직후 핵심 구간 결과로 판단한다 (버퍼는 제외).
 * - 핵심 구간(복습·현 진도 어디든)에 나온 약점 단원의 (보정) 가중 성취도 ≥ target_mastery → 해소
 * - 나왔지만 못 미치면 → 같은 우선순위의 맨 뒤로 (queuedAt 갱신)
 * - 이번 채점에서 선생님이 결손으로 체크한 단원은 해소하지 않는다 (선생님 관찰이 우선, HIGH로 다시 올라간다)
 * - 이번 시험에 나오지 않은 단원은 그대로 둔다
 * - 이 시험 채점 뒤 다른 시험에서 결손 체크된 단원(laterCheckedNodeIds)도 그대로 둔다 (나중 관찰 우선)
 */
export function weaknessOutcome(input: {
  entries: { id: string; nodeId: string }[];
  /** 핵심 구간 단원별 가중 성취도 (나오지 않은 단원은 null) */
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
 *   (reviewSources가 HIGH → NORMAL 순으로 입력 순서대로 뽑으므로 같은 우선순위 안에서 맨 뒤가 된다)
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
