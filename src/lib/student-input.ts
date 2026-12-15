import { z } from "zod";
import {
  GradeSchema,
  MINUTES_INPUT_MAX,
  LEARNED_WEIGHT_KEYS,
  SIGMA_BOUNDS,
  SIGMA_COLD_START,
  SIGMA_KEY_OF,
  WEIGHT_BOUNDS,
  WEIGHT_DEFAULTS,
  type LearnedWeightKey,
  type SigmaKey,
  type WeightKey,
} from "./domain";

/** 범위 검증이 붙은 숫자 필드 (FormData 문자열 → number) */
export const bounded = (key: WeightKey) => {
  const [min, max] = WEIGHT_BOUNDS[key];
  return z.coerce
    .number({ error: "숫자를 입력하세요." })
    .min(min, `${min} 이상이어야 합니다.`)
    .max(max, `${max} 이하여야 합니다.`);
};

const sigma = z.coerce
  .number({ error: "숫자를 입력하세요." })
  .min(SIGMA_BOUNDS[0], `${SIGMA_BOUNDS[0]} 이상이어야 합니다.`)
  .max(SIGMA_BOUNDS[1], `${SIGMA_BOUNDS[1]} 이하여야 합니다.`);

/** 빈 문자열은 '미설정(null)'으로 */
const optionalNodeId = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .nullable();

const sigmaShape = Object.fromEntries(
  LEARNED_WEIGHT_KEYS.map((k) => [SIGMA_KEY_OF[k], sigma]),
) as Record<SigmaKey, typeof sigma>;

/** 학생별 수업 시간(분). 문항 수 산출의 기준 (§3.7) */
export const ClassMinutesSchema = z.coerce
  .number({ error: "수업 시간을 분 단위로 입력하세요." })
  .int("분 단위 정수로 입력하세요.")
  .min(30, "수업 시간은 30분 이상")
  .max(MINUTES_INPUT_MAX, `수업 시간은 ${MINUTES_INPUT_MAX}분 이하`);

/** 신규 학생 등록 입력 (Cold Start) */
export const StudentCreateSchema = z.object({
  name: z.string().trim().min(1, "이름을 입력하세요.").max(30, "이름은 30자 이내로 입력하세요."),
  grade: GradeSchema,
  intuitionTags: z
    .array(z.string().trim().min(1).max(20, "태그는 20자 이내로 입력하세요."))
    .max(12, "태그는 12개까지 입력할 수 있습니다.")
    .transform((tags) => [...new Set(tags.map((t) => (t.startsWith("#") ? t : `#${t}`)))]),
  intakeNote: z
    .string()
    .trim()
    .max(4000, "메모는 4000자 이내로 입력하세요.")
    .transform((v) => (v === "" ? null : v)),

  algebraNodeId: optionalNodeId,
  geometryNodeId: optionalNodeId,
  statisticsNodeId: optionalNodeId,

  wConceptAlgebra: bounded("wConceptAlgebra"),
  wConceptGeometry: bounded("wConceptGeometry"),
  wConceptStatistics: bounded("wConceptStatistics"),
  wSpeed: bounded("wSpeed"),
  wCareless: bounded("wCareless"),
  wStamina: bounded("wStamina"),
  wStretch: bounded("wStretch"),
  targetMastery: bounded("targetMastery"),
  maxRetryLimit: bounded("maxRetryLimit").int("정수여야 합니다."),
  classMinutes: ClassMinutesSchema,

  ...sigmaShape,
});

export type StudentCreateInput = z.infer<typeof StudentCreateSchema>;

/** FormData → 스키마 입력 객체 (태그는 여러 개의 같은 이름 필드) */
export function studentFormDataToObject(formData: FormData) {
  const obj: Record<string, unknown> = {};
  for (const [key, value] of formData.entries()) {
    if (key === "intuitionTags" || key.startsWith("$")) continue; // $ACTION_* 등 내부 필드 제외
    obj[key] = typeof value === "string" ? value : "";
  }
  obj.intuitionTags = formData.getAll("intuitionTags").filter((v): v is string => typeof v === "string");
  obj.intakeNote ??= "";
  return obj;
}

/** 폼 초기값 (Cold Start 기본값) */
export const INITIAL_WEIGHTS: Record<WeightKey, number> = { ...WEIGHT_DEFAULTS };
export const INITIAL_SIGMAS: Record<LearnedWeightKey, number> = Object.fromEntries(
  LEARNED_WEIGHT_KEYS.map((k) => [k, SIGMA_COLD_START]),
) as Record<LearnedWeightKey, number>;

export type StudentFormState = {
  message?: string;
  fieldErrors?: Partial<Record<string, string[]>>;
};
