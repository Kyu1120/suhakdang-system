import { DIFFICULTY_POINTS, type Difficulty, type Domain, type QuestionStatus, type Section } from "../domain";

export type GradedQuestion = {
  questionNum: number;
  section: Section;
  nodeId: string;
  domain: Domain;
  difficulty: Difficulty;
  status: QuestionStatus;
};

/** 역전파 시 현 진도 구간 X 문항이 돌려받는 배점 비율 (CLAUDE.md §3.4: 70%를 선수 단원으로 전이) */
export const BACKPROP_TRANSFER_RATIO = 0.7;

export function points(q: Pick<GradedQuestion, "difficulty">) {
  return DIFFICULTY_POINTS[q.difficulty];
}

/**
 * 문항 하나가 얻는 배점.
 * - CORRECT만 만점, 나머지(WRONG·TIME_OUT·CALC_ERROR)는 0점 (§3.6)
 * - forgive=true이면 현 진도 구간 WRONG(X) 문항은 배점의 70%를 돌려받는다 (§3.6 역전파 보정)
 */
export function earnedPoints(q: GradedQuestion, forgive: boolean) {
  if (q.status === "CORRECT") return points(q);
  if (forgive && q.section === "CURRENT" && q.status === "WRONG") return BACKPROP_TRANSFER_RATIO * points(q);
  return 0;
}

/** Weighted_Score = Σ(얻은 배점) / Σ(전체 배점). 문항이 없으면 null. */
export function weightedScore(questions: GradedQuestion[], forgive = false): number | null {
  const total = questions.reduce((s, q) => s + points(q), 0);
  if (total === 0) return null;
  return questions.reduce((s, q) => s + earnedPoints(q, forgive), 0) / total;
}

/** 핵심 구간(복습 + 현 진도)과 버퍼 구간으로 나눈다. 문항 번호 순으로 정렬해 돌려준다. */
export function splitSections(questions: GradedQuestion[]) {
  const sorted = [...questions].sort((a, b) => a.questionNum - b.questionNum);
  return {
    core: sorted.filter((q) => q.section !== "BUFFER"),
    buffer: sorted.filter((q) => q.section === "BUFFER"),
  };
}
