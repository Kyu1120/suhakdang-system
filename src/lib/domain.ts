import { z } from "zod";

// SQLite에는 enum이 없으므로 String 컬럼의 허용 값을 여기서 단일 출처로 관리한다.

export const DOMAINS = ["ALGEBRA", "GEOMETRY", "STATISTICS"] as const;
export const DomainSchema = z.enum(DOMAINS);
export type Domain = z.infer<typeof DomainSchema>;

export const DOMAIN_LABEL: Record<Domain, string> = {
  ALGEBRA: "대수",
  GEOMETRY: "기하",
  STATISTICS: "통계",
};

export const DIFFICULTIES = ["LOW", "MID", "HIGH"] as const;
export const DifficultySchema = z.enum(DIFFICULTIES);
export type Difficulty = z.infer<typeof DifficultySchema>;

/** 난이도 가중 성취도 배점 (CLAUDE.md §3.4) */
export const DIFFICULTY_POINTS: Record<Difficulty, number> = {
  LOW: 1.0,
  MID: 1.5,
  HIGH: 2.2,
};

export const SECTIONS = ["REVIEW", "CURRENT", "BUFFER"] as const;
export const SectionSchema = z.enum(SECTIONS);
export type Section = z.infer<typeof SectionSchema>;

export const QUESTION_STATUSES = ["CORRECT", "WRONG", "TIME_OUT", "CALC_ERROR"] as const;
export const QuestionStatusSchema = z.enum(QUESTION_STATUSES);
export type QuestionStatus = z.infer<typeof QuestionStatusSchema>;

/** 채점 단축키 (1: O, 2: X, 3: T, 4: C) */
export const GRADING_HOTKEYS: Record<string, QuestionStatus> = {
  "1": "CORRECT",
  "2": "WRONG",
  "3": "TIME_OUT",
  "4": "CALC_ERROR",
};

export const ASSESSMENT_STATUSES = ["PRESCRIBED", "GRADED", "CLOSED"] as const;
export const APPROVAL_STATUSES = ["PENDING", "APPROVED", "MODIFIED"] as const;
export const WEAKNESS_PRIORITIES = ["HIGH", "NORMAL"] as const;

/** 9대 가중치 허용 범위 (CLAUDE.md §3.2) */
export const WEIGHT_BOUNDS = {
  wConceptAlgebra: [0.1, 1.0],
  wConceptGeometry: [0.1, 1.0],
  wConceptStatistics: [0.1, 1.0],
  wSpeed: [0.1, 1.0],
  wCareless: [0.0, 1.0],
  wStamina: [0.1, 1.0],
  wStretch: [0.0, 1.0],
  targetMastery: [0.6, 0.95],
  maxRetryLimit: [1, 3],
} as const;

export const SIGMA_BOUNDS = [0.15, 0.8] as const;

/** 동적 문항 수 산출 상수 (CLAUDE.md §3.3) */
export const N_CORE_MIN = 5;
export const N_CORE_MAX = 30;
export const N_BUFFER = 5;
