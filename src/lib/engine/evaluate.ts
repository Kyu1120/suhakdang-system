import { DOMAINS, WEIGHT_BOUNDS, type Domain, type LearnedWeightKey, type WeightKey } from "../domain";
import { BACKPROP_TRANSFER_RATIO, points, splitSections, weightedScore, type GradedQuestion } from "./scoring";
import { alphaOf, ema, predictionError, updateSigma } from "./sigma";

/**
 * 채점 결과 → 9대 가중치·sigma·단원 숙련도 업데이트 (CLAUDE.md §3.4, §3.6)
 * DB·UI와 분리된 순수 함수. 입력값을 바꾸지 않고 새 값을 돌려준다.
 */

export type LearnedState = Record<LearnedWeightKey, number>;

export type EvaluateInput = {
  questions: GradedQuestion[];
  /** 선생님이 체크한 결손 선수 단원 ID (현 진도 단원의 선수 단원 중에서) */
  checkedPrereqNodeIds: string[];
  weights: Record<WeightKey, number>;
  sigmas: LearnedState;
  streaks: LearnedState;
  /** 학생의 현재 단원 숙련도 (기록 없는 단원은 생략) */
  masteries: Record<string, number>;
};

export type WeightChange = {
  before: number;
  after: number;
  /** 이번 시험에서 관측한 값. 갱신하지 않았으면 null */
  observed: number | null;
  sigmaBefore: number;
  sigmaAfter: number;
  shock: boolean;
  /** 갱신하지 않았거나 특수 규칙이 적용된 이유 */
  note?: string;
};

export type MasteryChange = {
  nodeId: string;
  before: number;
  after: number;
  /** 이번 시험에서 이 단원 문항의 (보정) 가중 성취도. 출제되지 않은 단원(역전파만)이면 null */
  observed: number | null;
  /** 역전파로 차감된 양 */
  backpropDeduction: number;
};

export type EvaluateResult = {
  /** 핵심 구간 전체의 (역전파 보정) 가중 성취도 — 진급 판정용 */
  coreWeightedScore: number;
  /** 핵심 구간 원 점수 (보정 전) */
  rawCoreWeightedScore: number;
  coreScoreByDomain: Partial<Record<Domain, number>>;
  /** 버퍼 구간 성취도. 버퍼 문항이 없으면 null */
  bufferScore: number | null;
  weights: Record<WeightKey, number>;
  sigmas: LearnedState;
  streaks: LearnedState;
  changes: Partial<Record<LearnedWeightKey, WeightChange>>;
  masteryChanges: MasteryChange[];
  backprop: { applied: boolean; transferredShare: number; perNodeDeduction: number };
  /** WeaknessQueue에 HIGH로 등록할 단원 */
  weaknessNodeIds: string[];
};

export const DEFAULT_MASTERY = 0.5;
/** 버퍼 정답이 없을 때 w_stretch 감쇠율 (PRD F4) */
export const STRETCH_DECAY = 0.95;

export const CONCEPT_KEY: Record<Domain, LearnedWeightKey> = {
  ALGEBRA: "wConceptAlgebra",
  GEOMETRY: "wConceptGeometry",
  STATISTICS: "wConceptStatistics",
};

function clampWeight(key: WeightKey, v: number) {
  const [min, max] = WEIGHT_BOUNDS[key];
  return Math.min(max, Math.max(min, v));
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export function evaluateAssessment(input: EvaluateInput): EvaluateResult {
  const { core, buffer } = splitSections(input.questions);
  if (core.length === 0) throw new Error("핵심 구간 문항이 없습니다.");

  const forgive = input.checkedPrereqNodeIds.length > 0;
  const weights = { ...input.weights };
  const sigmas = { ...input.sigmas };
  const streaks = { ...input.streaks };
  const changes: EvaluateResult["changes"] = {};

  /** 일반 EMA 갱신 + sigma 규칙 (모두 갱신 전 sigma로 α 계산) */
  function learn(key: LearnedWeightKey, observed: number) {
    const before = input.weights[key];
    const sigmaBefore = input.sigmas[key];
    const after = clampWeight(key, ema(before, observed, alphaOf(sigmaBefore)));
    const s = updateSigma(sigmaBefore, input.streaks[key], predictionError(observed, before));
    weights[key] = after;
    sigmas[key] = s.sigma;
    streaks[key] = s.streak;
    changes[key] = { before, after, observed, sigmaBefore, sigmaAfter: s.sigma, shock: s.shock };
  }

  function skip(key: LearnedWeightKey, note: string) {
    changes[key] = {
      before: input.weights[key],
      after: input.weights[key],
      observed: null,
      sigmaBefore: input.sigmas[key],
      sigmaAfter: input.sigmas[key],
      shock: false,
      note,
    };
  }

  // ── 1. 개념력: 영역별 분리 집계 (§3.1). 핵심 구간에 나온 영역만 갱신, 나머지는 건드리지 않는다.
  const coreScoreByDomain: EvaluateResult["coreScoreByDomain"] = {};
  for (const d of DOMAINS) {
    const items = core.filter((q) => q.domain === d);
    const score = weightedScore(items, forgive);
    if (score === null) continue;
    coreScoreByDomain[d] = score;
    learn(CONCEPT_KEY[d], score);
  }

  // ── 2. 공통 가중치 (핵심 구간, 원 점수 기준 §3.6)
  const count = (status: GradedQuestion["status"]) => core.filter((q) => q.status === status).length;
  const nCore = core.length;

  learn("wSpeed", 1 - count("TIME_OUT") / nCore);

  const carelessDenominator = count("CORRECT") + count("CALC_ERROR");
  if (carelessDenominator > 0) learn("wCareless", count("CALC_ERROR") / carelessDenominator);
  else skip("wCareless", "정답·계산실수 문항이 없어 이번에는 갱신하지 않음");

  const half = Math.floor(nCore / 2);
  const firstHalf = half > 0 ? weightedScore(core.slice(0, half)) : null;
  const secondHalf = weightedScore(core.slice(half));
  if (firstHalf && secondHalf !== null) learn("wStamina", Math.min(1, secondHalf / firstHalf));
  else skip("wStamina", "전반부 성취도가 0이라 이번에는 갱신하지 않음");

  // ── 3. 버퍼 구간 → w_stretch 전용 (다른 8개 가중치에는 영향 없음)
  let bufferScore: number | null = null;
  if (buffer.length > 0) {
    bufferScore = weightedScore(buffer);
    const hasCorrect = buffer.some((q) => q.status === "CORRECT");
    if (hasCorrect && bufferScore !== null) {
      const before = input.weights.wStretch;
      const sigmaBefore = input.sigmas.wStretch;
      const raised = ema(before, bufferScore, alphaOf(sigmaBefore));
      const after = clampWeight("wStretch", Math.max(before, raised)); // 상향만
      const s = updateSigma(sigmaBefore, input.streaks.wStretch, predictionError(bufferScore, before));
      weights.wStretch = after;
      sigmas.wStretch = s.sigma;
      streaks.wStretch = s.streak;
      changes.wStretch = { before, after, observed: bufferScore, sigmaBefore, sigmaAfter: s.sigma, shock: s.shock };
    } else {
      const before = input.weights.wStretch;
      const after = clampWeight("wStretch", before * STRETCH_DECAY);
      weights.wStretch = after;
      changes.wStretch = {
        before,
        after,
        observed: bufferScore,
        sigmaBefore: input.sigmas.wStretch,
        sigmaAfter: input.sigmas.wStretch,
        shock: false,
        note: "버퍼 정답 없음 → 0.95배 미세 감쇠",
      };
    }
  } else {
    skip("wStretch", "버퍼 문항 없음");
  }

  // ── 4. 단원 숙련도: 핵심 구간에 나온 단원마다 EMA (α = 0.5 × 그 영역 개념력 sigma, 갱신 전)
  const masteryMap = new Map<string, MasteryChange>();
  const nodeIds = [...new Set(core.map((q) => q.nodeId))];
  for (const nodeId of nodeIds) {
    const items = core.filter((q) => q.nodeId === nodeId);
    const observed = weightedScore(items, forgive)!;
    const before = input.masteries[nodeId] ?? DEFAULT_MASTERY;
    const alpha = alphaOf(input.sigmas[CONCEPT_KEY[items[0].domain]]);
    masteryMap.set(nodeId, { nodeId, before, after: clamp01(ema(before, observed, alpha)), observed, backpropDeduction: 0 });
  }

  // ── 5. 역전파 70:30: 돌려받은 배점 비율만큼 체크된 선수 단원 숙련도에서 균등 차감
  const coreTotal = core.reduce((s, q) => s + points(q), 0);
  const currentWrongPoints = core.filter((q) => q.section === "CURRENT" && q.status === "WRONG").reduce((s, q) => s + points(q), 0);
  const transferredShare = forgive ? (BACKPROP_TRANSFER_RATIO * currentWrongPoints) / coreTotal : 0;
  const checked = [...new Set(input.checkedPrereqNodeIds)];
  const perNodeDeduction = checked.length ? transferredShare / checked.length : 0;
  for (const nodeId of checked) {
    const existing = masteryMap.get(nodeId);
    const base = existing ? existing.after : (input.masteries[nodeId] ?? DEFAULT_MASTERY);
    masteryMap.set(nodeId, {
      nodeId,
      before: existing ? existing.before : base,
      after: clamp01(base - perNodeDeduction),
      observed: existing ? existing.observed : null,
      backpropDeduction: perNodeDeduction,
    });
  }

  return {
    coreWeightedScore: weightedScore(core, forgive)!,
    rawCoreWeightedScore: weightedScore(core)!,
    coreScoreByDomain,
    bufferScore,
    weights,
    sigmas,
    streaks,
    changes,
    masteryChanges: [...masteryMap.values()],
    backprop: { applied: forgive, transferredShare, perNodeDeduction },
    weaknessNodeIds: checked,
  };
}
