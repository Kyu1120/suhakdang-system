import type { Domain, LearnedWeightKey } from "./domain";
import type { Decision } from "./engine/prescribe";

// 예측 정확도 점검 (2026-12-16 결정, CLAUDE.md §3.10). 엔진을 바꾸지 않고 기록만 읽어 집계하는 순수 함수.
// 상수(문항당 풀이 시간, 진급 기준 등)를 감이 아니라 이 지표를 보고 고치기 위한 것이다.

/** 엔진이 스스로 쓰는 이탈 기준 (CLAUDE.md §3.6: 오차 0.20 이상이면 이탈) */
export const MISS_THRESHOLD = 0.2;
/** 부동소수점 오차로 경계값(0.6 − 0.4 = 0.1999…)이 적중으로 바뀌지 않게 */
const EPS = 1e-9;
/** 이보다 적은 표본은 "판단 보류"로 보여 준다 */
export const MIN_SAMPLE = 10;

/** 채점된 시험 한 건 (GRADED 또는 CLOSED) */
export type InsightTest = {
  id: string;
  studentId: string;
  studentName: string;
  /** 시험 단원 영역 */
  domain: Domain;
  /** 처방전의 진도 트랙 (처방전이 없으면 시험 영역) */
  trackDomain: Domain;
  gradedAt: Date;
  /** 시험 만들 때 저장한 예측 성취도 (그 영역 개념력) */
  predicted: number | null;
  /** 시험 (보정) 가중 성취도 */
  actual: number | null;
  allocatedMinutes: number;
  actualMinutes: number | null;
  /** 학습 가중치별: 채점 직전 값(예측) vs 이번 관측값. 갱신하지 않은 가중치는 빠진다 */
  weights: { key: LearnedWeightKey; before: number; observed: number; shock: boolean }[];
  closed: boolean;
  modified: boolean;
  /** 확정된 판정 / 수식 엔진 판정 (처방전이 없으면 null) */
  decision: Decision | null;
  engineDecision: Decision | null;
  note: string | null;
};

export type ErrorStats = {
  n: number;
  /** 평균 절대 오차 */
  mae: number | null;
  /** 평균 (실제 − 예측): 양수면 예측이 낮게 잡음 */
  bias: number | null;
  /** 오차 0.20 미만 비율 */
  hitRate: number | null;
};

export function errorStats(pairs: { predicted: number; actual: number }[]): ErrorStats {
  const n = pairs.length;
  if (n === 0) return { n, mae: null, bias: null, hitRate: null };
  const diffs = pairs.map((p) => p.actual - p.predicted);
  return {
    n,
    mae: diffs.reduce((s, d) => s + Math.abs(d), 0) / n,
    bias: diffs.reduce((s, d) => s + d, 0) / n,
    hitRate: diffs.filter((d) => Math.abs(d) < MISS_THRESHOLD - EPS).length / n,
  };
}

function scorePairs(tests: InsightTest[]) {
  return tests.flatMap((t) => (t.predicted !== null && t.actual !== null ? [{ predicted: t.predicted, actual: t.actual }] : []));
}

/** 시험 성취도 예측: 전체, 영역별, 앞 절반 vs 뒤 절반(나아지고 있는가) */
export function scoreAccuracy(tests: InsightTest[]) {
  const sorted = [...tests].sort((a, b) => a.gradedAt.getTime() - b.gradedAt.getTime());
  const withPair = sorted.filter((t) => t.predicted !== null && t.actual !== null);
  const half = Math.floor(withPair.length / 2);
  const byDomain = {} as Record<Domain, ErrorStats>;
  for (const d of ["ALGEBRA", "GEOMETRY", "STATISTICS"] as const) byDomain[d] = errorStats(scorePairs(sorted.filter((t) => t.domain === d)));
  return {
    overall: errorStats(scorePairs(sorted)),
    byDomain,
    earlier: errorStats(scorePairs(withPair.slice(0, half))),
    recent: errorStats(scorePairs(withPair.slice(half))),
    points: withPair.map((t) => ({ id: t.id, studentName: t.studentName, domain: t.domain, gradedAt: t.gradedAt, predicted: t.predicted!, actual: t.actual! })),
  };
}

/** 학습 가중치별 예측 오차 (채점 직전 값 vs 관측값)와 급변 횟수 */
export function weightAccuracy(tests: InsightTest[]) {
  const map = new Map<LearnedWeightKey, { pairs: { predicted: number; actual: number }[]; shocks: number }>();
  for (const t of tests) {
    for (const w of t.weights) {
      const e = map.get(w.key) ?? { pairs: [], shocks: 0 };
      e.pairs.push({ predicted: w.before, actual: w.observed });
      if (w.shock) e.shocks += 1;
      map.set(w.key, e);
    }
  }
  return [...map.entries()].map(([key, e]) => ({ key, ...errorStats(e.pairs), shocks: e.shocks }));
}

/** 풀이 시간 예측: 실제 소요 ÷ 시험 시간 (실제 소요를 적은 시험만) */
export function timeAccuracy(tests: InsightTest[]) {
  const ratios = tests.flatMap((t) => (t.actualMinutes !== null && t.allocatedMinutes > 0 ? [t.actualMinutes / t.allocatedMinutes] : []));
  const n = ratios.length;
  if (n === 0) return { n, meanRatio: null, withinRate: null, overRate: null, underRate: null, missing: tests.length };
  return {
    n,
    meanRatio: ratios.reduce((s, r) => s + r, 0) / n,
    /** 시험 시간의 ±10% 안에 끝낸 비율 */
    withinRate: ratios.filter((r) => r >= 0.9 - EPS && r <= 1.1 + EPS).length / n,
    /** 시험 시간보다 10% 넘게 더 걸린 비율 (문항이 많았다) */
    overRate: ratios.filter((r) => r > 1.1 + EPS).length / n,
    /** 10% 넘게 일찍 끝난 비율 (문항이 적었다) */
    underRate: ratios.filter((r) => r < 0.9 - EPS).length / n,
    missing: tests.length - n,
  };
}

/**
 * 진급 검증: 확정된 진급(정상·조건부) 다음, 같은 학생·같은 트랙에서 바로 채점된 시험(= 다음 단원 첫 시험)의 성취도.
 * 진급시킨 판단이 맞았다면 다음 단원 첫 시험도 크게 무너지지 않아야 한다.
 */
export function promotionFollowUp(tests: InsightTest[], targetOf: (studentId: string) => number) {
  const sorted = [...tests].sort((a, b) => a.gradedAt.getTime() - b.gradedAt.getTime());
  const rows: { id: string; studentName: string; decision: "ADVANCE" | "CONDITIONAL"; score: number | null; nextScore: number; struggled: boolean }[] = [];
  sorted.forEach((t, i) => {
    if (!t.closed || (t.decision !== "ADVANCE" && t.decision !== "CONDITIONAL")) return;
    const next = sorted.slice(i + 1).find((x) => x.studentId === t.studentId && x.trackDomain === t.trackDomain);
    if (!next || next.actual === null) return;
    rows.push({
      id: t.id,
      studentName: t.studentName,
      decision: t.decision,
      score: t.actual,
      nextScore: next.actual,
      // 다음 단원 첫 시험이 하향 복습 기준(목표 − 0.30) 아래로 떨어졌다
      struggled: next.actual < targetOf(t.studentId) - 0.3,
    });
  });
  const summarize = (d: "ADVANCE" | "CONDITIONAL") => {
    const r = rows.filter((x) => x.decision === d);
    return {
      n: r.length,
      meanNext: r.length ? r.reduce((s, x) => s + x.nextScore, 0) / r.length : null,
      struggleRate: r.length ? r.filter((x) => x.struggled).length / r.length : null,
    };
  };
  return { rows, advance: summarize("ADVANCE"), conditional: summarize("CONDITIONAL") };
}

/** 선생님 [수정] 비율과 판정이 바뀐 방향 (엔진 판정 → 확정 판정) */
export function overrideStats(tests: InsightTest[]) {
  const closed = tests.filter((t) => t.closed);
  const modified = closed.filter((t) => t.modified);
  const changed = closed.filter((t) => t.decision !== null && t.engineDecision !== null && t.decision !== t.engineDecision);
  const flows = new Map<string, number>();
  for (const t of changed) {
    const k = `${t.engineDecision}>${t.decision}`;
    flows.set(k, (flows.get(k) ?? 0) + 1);
  }
  return {
    closed: closed.length,
    modified: modified.length,
    modifiedRate: closed.length ? modified.length / closed.length : null,
    decisionChanged: changed.length,
    decisionChangedRate: closed.length ? changed.length / closed.length : null,
    flows: [...flows.entries()]
      .map(([k, count]) => {
        const [from, to] = k.split(">") as [Decision, Decision];
        return { from, to, count };
      })
      .sort((a, b) => b.count - a.count),
    recentNotes: modified
      .filter((t) => t.note)
      .sort((a, b) => b.gradedAt.getTime() - a.gradedAt.getTime())
      .slice(0, 10)
      .map((t) => ({ id: t.id, studentName: t.studentName, note: t.note!, from: t.engineDecision, to: t.decision })),
  };
}
