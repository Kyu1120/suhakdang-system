import type { Domain } from "./domain";
import type { Decision } from "./engine/prescribe";

// 학생 보고서 (2026-12-16 결정, CLAUDE.md §3.9): 끝난 단원마다 시작 전 → 진급 후 성취도, 푼 문항, 시간.
// DB·UI와 분리된 순수 함수. 쿼리는 src/lib/queries.ts 의 getStudentReport.

/** 확정(CLOSED)된 시험 한 건 */
export type ReportTest = {
  id: string;
  gradedAt: Date;
  /** 처방전의 진도 트랙 (하향 복습 시험도 돌아갈 트랙으로 묶인다) */
  trackDomain: Domain;
  /** 승인·수정으로 확정된 판정 */
  decision: Decision;
  targetNode: { id: string; unitName: string; gradeLevel: string };
  /** 시험 (보정) 가중 성취도 0~1 */
  score: number;
  /** 트랙 영역 개념력: 이 시험 채점 직전 / 직후 (기록이 없으면 null) */
  conceptBefore: number | null;
  conceptAfter: number | null;
  actualMinutes: number | null;
  allocatedMinutes: number;
  counts: StatusCounts;
};

export type StatusCounts = { correct: number; wrong: number; timeOut: number; calcError: number };

export type UnitReport = {
  domain: Domain;
  /** 진급을 결정한 시험의 단원 */
  node: ReportTest["targetNode"];
  decision: Extract<Decision, "ADVANCE" | "CONDITIONAL">;
  startedAt: Date;
  finishedAt: Date;
  /** 단원 시작 직전 / 진급 직후 개념력 (0~1, 없으면 null) */
  conceptBefore: number | null;
  conceptAfter: number | null;
  /** 이 단원을 배우는 동안 본 시험 (하향 복습 시험 포함), 채점 순 */
  tests: { id: string; gradedAt: Date; score: number; unitName: string; side: boolean }[];
  questions: number;
  counts: StatusCounts;
  /** 실제 소요 합 (실제 소요를 안 적은 시험은 시험 시간으로 셈) */
  minutes: number;
  /** 실제 소요를 안 적어 시험 시간으로 센 시험 수 */
  estimatedTests: number;
};

const ZERO: StatusCounts = { correct: 0, wrong: 0, timeOut: 0, calcError: 0 };

function addCounts(a: StatusCounts, b: StatusCounts): StatusCounts {
  return { correct: a.correct + b.correct, wrong: a.wrong + b.wrong, timeOut: a.timeOut + b.timeOut, calcError: a.calcError + b.calcError };
}

export function totalQuestions(c: StatusCounts) {
  return c.correct + c.wrong + c.timeOut + c.calcError;
}

/**
 * 영역 트랙마다 지난 진급(정상·조건부) 다음 시험부터 이번 진급 시험까지를 한 단원으로 묶는다.
 * 아직 진급하지 않은 진행 중 단원은 넣지 않는다. 결과는 진급 시각 순.
 */
export function buildUnitReports(tests: ReportTest[]): UnitReport[] {
  const sorted = [...tests].sort((a, b) => a.gradedAt.getTime() - b.gradedAt.getTime());
  const open = new Map<Domain, ReportTest[]>();
  const units: UnitReport[] = [];
  for (const t of sorted) {
    const run = [...(open.get(t.trackDomain) ?? []), t];
    if (t.decision !== "ADVANCE" && t.decision !== "CONDITIONAL") {
      open.set(t.trackDomain, run);
      continue;
    }
    open.set(t.trackDomain, []);
    const before = run.find((r) => r.conceptBefore !== null)?.conceptBefore ?? null;
    const after = [...run].reverse().find((r) => r.conceptAfter !== null)?.conceptAfter ?? null;
    units.push({
      domain: t.trackDomain,
      node: t.targetNode,
      decision: t.decision,
      startedAt: run[0].gradedAt,
      finishedAt: t.gradedAt,
      conceptBefore: before,
      conceptAfter: after,
      tests: run.map((r) => ({ id: r.id, gradedAt: r.gradedAt, score: r.score, unitName: r.targetNode.unitName, side: r.targetNode.id !== t.targetNode.id })),
      questions: run.reduce((s, r) => s + totalQuestions(r.counts), 0),
      counts: run.reduce((s, r) => addCounts(s, r.counts), ZERO),
      minutes: run.reduce((s, r) => s + (r.actualMinutes ?? r.allocatedMinutes), 0),
      estimatedTests: run.filter((r) => r.actualMinutes === null).length,
    });
  }
  return units;
}

/** 보고서에 보이는 100점 환산 (개념력 0.1~1.0 → 10~100점) */
export function toPoints(v: number) {
  return Math.round(v * 100);
}

export function summarize(units: UnitReport[]) {
  return {
    units: units.length,
    tests: units.reduce((s, u) => s + u.tests.length, 0),
    questions: units.reduce((s, u) => s + u.questions, 0),
    counts: units.reduce((s, u) => addCounts(s, u.counts), ZERO),
    minutes: units.reduce((s, u) => s + u.minutes, 0),
  };
}

/** "3시간 25분" */
export function formatMinutes(m: number) {
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r}분`;
  return r === 0 ? `${h}시간` : `${h}시간 ${r}분`;
}
