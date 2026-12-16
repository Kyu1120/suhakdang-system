import { z } from "zod";
import { LEARNED_WEIGHT_KEYS, type LearnedWeightKey } from "./domain";

const learned = z.object(Object.fromEntries(LEARNED_WEIGHT_KEYS.map((k) => [k, z.number()])) as Record<LearnedWeightKey, z.ZodNumber>);

/** 채점 취소용 채점 직전 상태 (Assessment.gradingUndo, §3.6 2026-12-15 결정) */
export const GradingUndoSchema = z.object({
  version: z.literal(1),
  weights: learned,
  sigmas: learned,
  streaks: learned,
  masteries: z.array(z.object({ nodeId: z.string(), existed: z.boolean(), masteryScore: z.number(), lastTestedAt: z.string().nullable() })),
  /** 채점 때 결손 체크로 만들거나 바꾼 약점 항목 (created면 취소 때 지운다) */
  weakness: z.array(
    z.object({ id: z.string(), created: z.boolean(), priority: z.string().nullable(), reason: z.string().nullable(), queuedAt: z.string().nullable() }),
  ),
  questions: z.array(z.object({ id: z.string(), status: z.string() })),
  /** 채점 전 이 시험에 있던 처방(이 시험을 출제한 처방)과 승인 상태 */
  assessment: z.object({
    aiPrescriptionJson: z.string().nullable(),
    prescriptionSource: z.string().nullable(),
    approvalStatus: z.string(),
    /** 채점 전 오답 복습 학습지 (다시 틀림 표시 전). 2026-12-16 이전 채점에는 없다 */
    retrySheet: z.string().nullable().optional(),
  }),
});
export type GradingUndo = z.infer<typeof GradingUndoSchema>;

export function parseGradingUndo(json: string | null): GradingUndo | null {
  if (!json) return null;
  const r = GradingUndoSchema.safeParse(JSON.parse(json));
  return r.success ? r.data : null;
}
