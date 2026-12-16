import { z } from "zod";
import { DifficultySchema, QuestionStatusSchema } from "./domain";

/**
 * 수업 앞 오답 복습 학습지 (Assessment.retrySheet, CLAUDE.md §3.7 2026-12-16 결정)
 * 방금 채점한 시험의 X·T·C 문항을 매쓰플랫 오답 학습지(같은 문제)로 복습 시간 동안 다시 푼다.
 * 채점 때 다시 틀린(또는 못 푼) 문항만 표시하고, 그 문항이 숙제가 된다. 가중치·성취도에는 쓰지 않는다.
 */
export const RetrySheetSchema = z.object({
  /** 오답을 가져온 시험 */
  fromAssessmentId: z.string(),
  items: z.array(
    z.object({
      /** 지난 시험의 문항 번호 */
      questionNum: z.number().int(),
      nodeId: z.string(),
      unitName: z.string(),
      difficulty: DifficultySchema,
      /** 지난 시험 결과 (X·T·C) */
      status: QuestionStatusSchema,
      /** 복습에서 다시 틀렸거나 못 풀었으면 true → 숙제. 채점 전에는 null */
      again: z.boolean().nullable(),
    }),
  ),
});
export type RetrySheet = z.infer<typeof RetrySheetSchema>;

export function parseRetrySheet(json: string | null): RetrySheet | null {
  if (!json) return null;
  try {
    const r = RetrySheetSchema.safeParse(JSON.parse(json));
    return r.success && r.data.items.length > 0 ? r.data : null;
  } catch {
    return null;
  }
}

/** 오답 학습지 만들기 (채점 전: again = null) */
export function buildRetrySheet(
  fromAssessmentId: string,
  questions: { questionNum: number; nodeId: string; unitName: string; difficulty: string; status: string }[],
): RetrySheet | null {
  const items = questions
    .filter((q) => q.status !== "CORRECT")
    .sort((a, b) => a.questionNum - b.questionNum)
    .map((q) => ({
      questionNum: q.questionNum,
      nodeId: q.nodeId,
      unitName: q.unitName,
      difficulty: DifficultySchema.parse(q.difficulty),
      status: QuestionStatusSchema.parse(q.status),
      again: null,
    }));
  return items.length > 0 ? { fromAssessmentId, items } : null;
}

/** 채점 때: 다시 틀린 지난 시험 번호만 true, 나머지는 false */
export function markRetry(sheet: RetrySheet, againNums: number[]): RetrySheet {
  const again = new Set(againNums);
  return { ...sheet, items: sheet.items.map((it) => ({ ...it, again: again.has(it.questionNum) })) };
}

/** 숙제 = 복습에서 다시 틀린 문항 */
export function retryHomework(sheet: RetrySheet | null) {
  return sheet ? sheet.items.filter((it) => it.again === true) : [];
}
