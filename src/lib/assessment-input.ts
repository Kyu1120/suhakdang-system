import { z } from "zod";
import { DomainSchema, MINUTES_INPUT_MAX, N_BUFFER, N_CORE_INPUT_MAX, N_CORE_MIN, QuestionStatusSchema, type Difficulty, type Section } from "./domain";
import type { EvaluateResult } from "./engine/evaluate";

const count = z.coerce.number().int("정수로 입력하세요.").min(0, "0 이상이어야 합니다.").max(30, "30 이하여야 합니다.");

export const DifficultyMixSchema = z.object({ low: count, mid: count, high: count });
export type DifficultyMix = z.infer<typeof DifficultyMixSchema>;

/** 시험 세션 생성 입력 (CLAUDE.md §3.6: 출제 처방 엔진 전까지 선생님이 직접 구성) */
export const AssessmentCreateSchema = z
  .object({
    studentId: z.string().min(1),
    domain: DomainSchema,
    allocatedMinutes: z.coerce.number().int().min(5, "5분 이상").max(MINUTES_INPUT_MAX, `${MINUTES_INPUT_MAX}분 이하`),
    review: z.array(DifficultyMixSchema.extend({ nodeId: z.string().min(1, "복습 단원을 고르세요.") })).max(6),
    current: DifficultyMixSchema,
  })
  .superRefine((v, ctx) => {
    const nCurrent = mixTotal(v.current);
    const nCore = nCurrent + v.review.reduce((s, r) => s + mixTotal(r), 0);
    if (nCurrent < 1) ctx.addIssue({ code: "custom", path: ["current"], message: "현 진도 문항이 1개 이상 필요합니다." });
    if (nCore < N_CORE_MIN || nCore > N_CORE_INPUT_MAX)
      ctx.addIssue({ code: "custom", path: ["current"], message: `핵심 문항 수(복습+현 진도)는 ${N_CORE_MIN}~${N_CORE_INPUT_MAX}문항이어야 합니다. (지금 ${nCore})` });
    v.review.forEach((r, i) => {
      if (mixTotal(r) < 1) ctx.addIssue({ code: "custom", path: ["review", i], message: "복습 단원마다 1문항 이상 넣거나 줄을 삭제하세요." });
    });
  });

export type AssessmentCreateInput = z.infer<typeof AssessmentCreateSchema>;

export function mixTotal(m: DifficultyMix) {
  return m.low + m.mid + m.high;
}

export type PlannedQuestion = { questionNum: number; section: Section; nodeId: string; difficulty: Difficulty };

/** 문항 배치: 복습 구간(단원 순, 하→중→상) → 현 진도 구간(하→중→상) → 버퍼(현 진도 단원 상 5문항) */
export function buildQuestions(input: Pick<AssessmentCreateInput, "review" | "current">, targetNodeId: string): PlannedQuestion[] {
  const out: PlannedQuestion[] = [];
  const push = (section: Section, nodeId: string, m: DifficultyMix) => {
    for (const [difficulty, n] of [["LOW", m.low], ["MID", m.mid], ["HIGH", m.high]] as const) {
      for (let i = 0; i < n; i++) out.push({ questionNum: out.length + 1, section, nodeId, difficulty });
    }
  };
  for (const r of input.review) push("REVIEW", r.nodeId, r);
  push("CURRENT", targetNodeId, input.current);
  push("BUFFER", targetNodeId, { low: 0, mid: 0, high: N_BUFFER });
  return out;
}

/** 채점 제출 입력 */
export const GradeSubmitSchema = z.object({
  assessmentId: z.string().min(1),
  statuses: z.array(z.object({ questionNum: z.number().int().min(1), status: QuestionStatusSchema })).min(1),
  checkedPrereqIds: z.array(z.string().min(1)).max(10),
  actualMinutes: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : Number(v)))
    .pipe(z.number().int("분 단위 정수로 입력하세요.").min(1).max(300).nullable()),
});

export type FormState = { message?: string; fieldErrors?: Partial<Record<string, string[]>> };

/** Assessment.weightSnapshot 에 저장하는 업데이트 기록 */
export type WeightSnapshot = {
  version: 1;
  coreWeightedScore: number;
  rawCoreWeightedScore: number;
  bufferScore: number | null;
  coreScoreByDomain: EvaluateResult["coreScoreByDomain"];
  changes: EvaluateResult["changes"];
  masteryChanges: (EvaluateResult["masteryChanges"][number] & { unitName: string; gradeLevel: string })[];
  backprop: EvaluateResult["backprop"];
};

export function parseSnapshot(raw: string | null): WeightSnapshot | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as WeightSnapshot;
    return v?.version === 1 ? v : null;
  } catch {
    return null;
  }
}

export function zodFieldErrors(error: z.ZodError) {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join(".") || "form";
    (fieldErrors[key] ??= []).push(issue.message);
  }
  return fieldErrors;
}
