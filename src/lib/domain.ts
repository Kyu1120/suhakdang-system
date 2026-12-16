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

/** 난이도 5단계 — 매쓰플랫과 같다 (2026-12-15 결정). 배열 순서 = 쉬운 것부터 */
export const DIFFICULTIES = ["LOW", "MID_LOW", "MID", "HIGH", "TOP"] as const;
export const DifficultySchema = z.enum(DIFFICULTIES);
export type Difficulty = z.infer<typeof DifficultySchema>;

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  LOW: "하",
  MID_LOW: "중하",
  MID: "중",
  HIGH: "상",
  TOP: "최상",
};

/** 난이도 가중 성취도 배점 (CLAUDE.md §3.4, 중하·최상은 2026-12-15 결정) */
export const DIFFICULTY_POINTS: Record<Difficulty, number> = {
  LOW: 1.0,
  MID_LOW: 1.25,
  MID: 1.5,
  HIGH: 2.2,
  TOP: 3.0,
};

/** 문항당 표준 풀이 시간(초) (CLAUDE.md §3.3, 중하·최상은 2026-12-15 결정) */
export const DIFFICULTY_SECONDS: Record<Difficulty, number> = {
  LOW: 60,
  MID_LOW: 90,
  MID: 120,
  HIGH: 210,
  TOP: 300,
};

/**
 * 매쓰플랫 [난이도 비율 선택]의 기본값(%): 어느 난이도 버튼을 누르면 하·중하·중·상·최상이 몇 %씩 나오는지.
 * 출제 처방은 이 비율을 그대로 쓴다 (2026-12-15 결정). 선생님이 매쓰플랫 기본값을 바꾸면 여기도 같이 바꾼다.
 */
export const MATHFLAT_BUTTON_RATIO: Record<Difficulty, Record<Difficulty, number>> = {
  LOW: { LOW: 100, MID_LOW: 0, MID: 0, HIGH: 0, TOP: 0 },
  MID_LOW: { LOW: 30, MID_LOW: 40, MID: 30, HIGH: 0, TOP: 0 },
  MID: { LOW: 10, MID_LOW: 30, MID: 40, HIGH: 20, TOP: 0 },
  HIGH: { LOW: 0, MID_LOW: 0, MID: 40, HIGH: 40, TOP: 20 },
  TOP: { LOW: 0, MID_LOW: 0, MID: 0, HIGH: 50, TOP: 50 },
};

export const SECTIONS = ["REVIEW", "CURRENT"] as const;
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

/** 8대 가중치 허용 범위 (CLAUDE.md §3.2) */
export const WEIGHT_BOUNDS = {
  wConceptAlgebra: [0.1, 1.0],
  wConceptGeometry: [0.1, 1.0],
  wConceptStatistics: [0.1, 1.0],
  wSpeed: [0.1, 1.0],
  wCareless: [0.0, 1.0],
  wStamina: [0.1, 1.0],
  targetMastery: [0.6, 0.95],
  maxRetryLimit: [1, 3],
} as const;

export type WeightKey = keyof typeof WEIGHT_BOUNDS;

export const SIGMA_BOUNDS = [0.15, 0.8] as const;
/** Cold Start 초기 불확실성 (PRD F1) */
export const SIGMA_COLD_START = 0.8;

/** 8대 가중치 기본값 — prisma/schema.prisma 의 @default 값과 같게 유지한다. */
export const WEIGHT_DEFAULTS: Record<WeightKey, number> = {
  wConceptAlgebra: 0.5,
  wConceptGeometry: 0.5,
  wConceptStatistics: 0.5,
  wSpeed: 0.5,
  wCareless: 0.3,
  wStamina: 0.5,
  targetMastery: 0.75,
  maxRetryLimit: 2,
};

/** 학습되는 가중치 → 짝이 되는 sigma 컬럼. targetMastery·maxRetryLimit는 선생님 설정값이라 sigma가 없다. */
export const SIGMA_KEY_OF = {
  wConceptAlgebra: "sigmaConceptAlgebra",
  wConceptGeometry: "sigmaConceptGeometry",
  wConceptStatistics: "sigmaConceptStatistics",
  wSpeed: "sigmaSpeed",
  wCareless: "sigmaCareless",
  wStamina: "sigmaStamina",
} as const satisfies Partial<Record<WeightKey, string>>;

export type LearnedWeightKey = keyof typeof SIGMA_KEY_OF;
export type SigmaKey = (typeof SIGMA_KEY_OF)[LearnedWeightKey];
export const LEARNED_WEIGHT_KEYS = Object.keys(SIGMA_KEY_OF) as LearnedWeightKey[];

/** 학습 가중치 → 연속 이탈(급변 감지) 횟수 컬럼 */
export const STREAK_FIELD = {
  wConceptAlgebra: "shockStreakAlgebra",
  wConceptGeometry: "shockStreakGeometry",
  wConceptStatistics: "shockStreakStatistics",
  wSpeed: "shockStreakSpeed",
  wCareless: "shockStreakCareless",
  wStamina: "shockStreakStamina",
} as const satisfies Record<LearnedWeightKey, string>;

/** 화면 표시용 가중치 메타데이터 (표시 순서 = 배열 순서) */
export const WEIGHT_META: {
  key: WeightKey;
  label: string;
  description: string;
  step: number;
  /** true면 값이 높을수록 나쁜 지표 (색상 반전용) */
  higherIsWorse?: boolean;
  domain?: Domain;
}[] = [
  { key: "wConceptAlgebra", label: "대수 개념력", description: "식 변형·방정식·함수 개념 이해", step: 0.05, domain: "ALGEBRA" },
  { key: "wConceptGeometry", label: "기하 개념력", description: "도형 추론·공간지각", step: 0.05, domain: "GEOMETRY" },
  { key: "wConceptStatistics", label: "통계 개념력", description: "자료 해석·경우의 수 분류", step: 0.05, domain: "STATISTICS" },
  { key: "wSpeed", label: "풀이 속도", description: "표준 풀이 시간 대비 실제 속도", step: 0.05 },
  { key: "wCareless", label: "실수 지수", description: "부호·계산·조건 누락 실수 (높을수록 실수 잦음)", step: 0.05, higherIsWorse: true },
  { key: "wStamina", label: "지구력", description: "현 진도 구간 후반부 정답률 유지력", step: 0.05 },
  { key: "targetMastery", label: "목표 성취도", description: "다음 소단원 진급 기준 (선생님 설정)", step: 0.05 },
  { key: "maxRetryLimit", label: "최대 체류 한도", description: "같은 소단원 연속 보충 최대 횟수 (선생님 설정)", step: 1 },
];

/** 학생 학년 (현재 시드 교육과정 범위) */
export const GRADES = ["중1", "중2", "중3"] as const;
export const GradeSchema = z.enum(GRADES);

/** 선생님 초기 직관 태그 프리셋 (PRD F1). 자유 태그도 추가할 수 있다. */
export const INTUITION_TAG_PRESETS = [
  "#계산실수잦음",
  "#개념응용약함",
  "#풀이속도느림",
  "#후반집중력저하",
  "#심화도전가능",
  "#진도압박있음",
] as const;

/** 동적 문항 수 산출 상수 (CLAUDE.md §3.3·§3.7) — 핵심 문항 수 공식에는 하한(5)만 있고 상한은 없다 (2026-12-15 결정) */
export const N_CORE_MIN = 5;
/** 선생님이 손으로 입력하는 핵심 문항 수의 오타 방지 한도 (공식 상한이 아니다) */
export const N_CORE_INPUT_MAX = 200;
/** 학생별 수업 시간 기본값(분)과 1:1 개념 설명이 필요한 날 풀이 시간에서 빼는 시간(분) */
export const DEFAULT_CLASS_MINUTES = 180;
export const CONCEPT_EXPLANATION_MINUTES = 30;
/** 수업 앞 오답 복습 시간(분): 지난 시험 X·T·C를 매쓰플랫 오답 학습지로 다시 푼다. 모든 학생 같다 (2026-12-16 결정) */
export const REVIEW_MINUTES = 15;
/** 수업·시험 시간 입력 한도(분) */
export const MINUTES_INPUT_MAX = 300;
