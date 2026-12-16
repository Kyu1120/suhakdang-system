import { z } from "zod";
import { DIFFICULTIES, DomainSchema, MINUTES_INPUT_MAX, N_CORE_INPUT_MAX, N_CORE_MIN, QuestionStatusSchema, type Difficulty, type Section } from "./domain";
import type { EvaluateResult } from "./engine/evaluate";

const count = z.coerce.number().int("정수로 입력하세요.").min(0, "0 이상이어야 합니다.").max(N_CORE_INPUT_MAX, `${N_CORE_INPUT_MAX} 이하여야 합니다.`);

/** 난이도 5단계별 문항 수 (하·중하·중·상·최상, 2026-12-15 결정) */
export const DifficultyMixSchema = z.object({ LOW: count, MID_LOW: count, MID: count, HIGH: count, TOP: count });
export type DifficultyMix = z.infer<typeof DifficultyMixSchema>;

/** 시험 세션 생성 입력 (CLAUDE.md §3.6: 출제 처방 엔진 전까지 선생님이 직접 구성) */
export const AssessmentCreateSchema = z
  .object({
    studentId: z.string().min(1),
    domain: DomainSchema,
    allocatedMinutes: z.coerce.number().int().min(5, "5분 이상").max(MINUTES_INPUT_MAX, `${MINUTES_INPUT_MAX}분 이하`),
    review: z.array(z.object({ nodeId: z.string().min(1, "복습 단원을 고르세요."), mix: DifficultyMixSchema })).max(10),
    current: DifficultyMixSchema,
  })
  .superRefine((v, ctx) => {
    const nCurrent = mixTotal(v.current);
    const nCore = nCurrent + v.review.reduce((s, r) => s + mixTotal(r.mix), 0);
    if (nCurrent < 1) ctx.addIssue({ code: "custom", path: ["current"], message: "현 진도 문항이 1개 이상 필요합니다." });
    if (nCore < N_CORE_MIN || nCore > N_CORE_INPUT_MAX)
      ctx.addIssue({ code: "custom", path: ["current"], message: `문항 수(복습+현 진도)는 ${N_CORE_MIN}~${N_CORE_INPUT_MAX}문항이어야 합니다. (지금 ${nCore})` });
    v.review.forEach((r, i) => {
      if (mixTotal(r.mix) < 1) ctx.addIssue({ code: "custom", path: ["review", i], message: "복습 단원마다 1문항 이상 넣거나 줄을 삭제하세요." });
    });
  });

export type AssessmentCreateInput = z.infer<typeof AssessmentCreateSchema>;

export function mixTotal(m: DifficultyMix) {
  return DIFFICULTIES.reduce((s, d) => s + m[d], 0);
}

export type PlannedQuestion = { questionNum: number; section: Section; nodeId: string; difficulty: Difficulty };

/** 문항 배치: 복습 구간(줄 순서, 쉬운 난이도부터) → 현 진도 구간(쉬운 난이도부터). 버퍼 없음 (2026-12-15 결정) */
export function buildQuestions(
  input: { review: { nodeId: string; mix: DifficultyMix }[]; current: DifficultyMix },
  targetNodeId: string,
): PlannedQuestion[] {
  const out: PlannedQuestion[] = [];
  const push = (section: Section, nodeId: string, m: DifficultyMix) => {
    for (const difficulty of DIFFICULTIES) {
      for (let i = 0; i < m[difficulty]; i++) out.push({ questionNum: out.length + 1, section, nodeId, difficulty });
    }
  };
  for (const r of input.review) push("REVIEW", r.nodeId, r.mix);
  push("CURRENT", targetNodeId, input.current);
  return out;
}

/** 채점 제출 입력 */
export const GradeSubmitSchema = z.object({
  assessmentId: z.string().min(1),
  statuses: z.array(z.object({ questionNum: z.number().int().min(1), status: QuestionStatusSchema })).min(1),
  checkedPrereqIds: z.array(z.string().min(1)).max(10),
  /** 수업 앞 오답 복습에서 다시 틀린(못 푼) 지난 시험 문항 번호 → 숙제 (가중치에는 쓰지 않는다) */
  retryAgain: z.array(z.number().int().min(1)).max(500),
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
