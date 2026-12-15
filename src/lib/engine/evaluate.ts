import { DOMAINS, WEIGHT_BOUNDS, type Domain, type LearnedWeightKey, type WeightKey } from "../domain";
import { BACKPROP_TRANSFER_RATIO, points, sortByNumber, weightedScore, type GradedQuestion } from "./scoring";
import { alphaOf, ema, predictionError, updateSigma } from "./sigma";

/**
 * 채점 결과 → 8대 가중치·sigma·단원 숙련도 업데이트 (CLAUDE.md §3.4, §3.6)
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
  /** 시험 전체(복습 + 현 진도)의 (역전파 보정) 가중 성취도 — 진급 판정용 */
  coreWeightedScore: number;
  /** 시험 전체 원 점수 (보정 전) */
  rawCoreWeightedScore: number;
  coreScoreByDomain: Partial<Record<Domain, number>>;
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
  // 버퍼 구간이 없으므로 시험 전체가 평가 대상이다 (2026-12-15 결정). 이름은 기존 core를 유지한다.
  const core = sortByNumber(input.questions);
  if (core.length === 0) throw new Error("채점할 문항이 없습니다.");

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

  // ── 1. 개념력: 영역별 분리 집계 (§3.1). 시험에 나온 영역만 갱신, 나머지는 건드리지 않는다.
  const coreScoreByDomain: EvaluateResult["coreScoreByDomain"] = {};
  for (const d of DOMAINS) {
    const items = core.filter((q) => q.domain === d);
    const score = weightedScore(items, forgive);
    if (score === null) continue;
    coreScoreByDomain[d] = score;
    learn(CONCEPT_KEY[d], score);
  }

  // ── 2. 공통 가중치 (시험 전체, 원 점수 기준 §3.6)
  const count = (status: GradedQuestion["status"]) => core.filter((q) => q.status === status).length;
  const nCore = core.length;

  learn("wSpeed", 1 - count("TIME_OUT") / nCore);

  const carelessDenominator = count("CORRECT") + count("CALC_ERROR");
  if (carelessDenominator > 0) learn("wCareless", count("CALC_ERROR") / carelessDenominator);
  else skip("wCareless", "정답·계산실수 문항이 없어 이번에는 갱신하지 않음");

  // 지구력: 현 진도 구간 안에서만 앞쪽 ⌊n/2⌋문항과 나머지를 비교한다 (2026-12-15 결정).
  // 복습(중)과 새 진도(하·중·상)의 난이도 차이가 전반·후반 비교에 섞이지 않게 하기 위함이다.
  const current = core.filter((q) => q.section === "CURRENT");
  const half = Math.floor(current.length / 2);
  const firstHalf = half > 0 ? weightedScore(current.slice(0, half)) : null;
  const secondHalf = weightedScore(current.slice(half));
  if (firstHalf && secondHalf !== null) learn("wStamina", Math.min(1, secondHalf / firstHalf));
  else skip("wStamina", half === 0 ? "현 진도 문항이 2개 미만이라 이번에는 갱신하지 않음" : "현 진도 전반부 성취도가 0이라 이번에는 갱신하지 않음");

  // ── 3. 단원 숙련도: 시험에 나온 단원마다 EMA (α = 0.5 × 그 영역 개념력 sigma, 갱신 전)
  const masteryMap = new Map<string, MasteryChange>();
  const nodeIds = [...new Set(core.map((q) => q.nodeId))];
  for (const nodeId of nodeIds) {
    const items = core.filter((q) => q.nodeId === nodeId);
    const observed = weightedScore(items, forgive)!;
    const before = input.masteries[nodeId] ?? DEFAULT_MASTERY;
    const alpha = alphaOf(input.sigmas[CONCEPT_KEY[items[0].domain]]);
    masteryMap.set(nodeId, { nodeId, before, after: clamp01(ema(before, observed, alpha)), observed, backpropDeduction: 0 });
  }

  // ── 4. 역전파 70:30: 돌려받은 배점 비율만큼 체크된 선수 단원 숙련도에서 균등 차감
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
    weights,
    sigmas,
    streaks,
    changes,
    masteryChanges: [...masteryMap.values()],
    backprop: { applied: forgive, transferredShare, perNodeDeduction },
    weaknessNodeIds: checked,
  };
}
