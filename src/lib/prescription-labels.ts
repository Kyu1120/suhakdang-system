import type { Decision } from "./engine/prescribe";

// 처방전 화면 라벨. 클라이언트 컴포넌트에서도 쓰므로 DB·SDK를 불러오지 않는 이 파일에 둔다.

export const DECISION_LABEL: Record<Decision, string> = {
  ADVANCE: "정상 진급",
  CONDITIONAL: "조건부 진급",
  REMEDIATE: "보충",
  DOWNGRADE: "하향 복습",
};

export const FOCUS_VALUES = ["CONCEPT", "SPEED", "CARELESS", "NONE"] as const;
export const FOCUS_LABEL: Record<(typeof FOCUS_VALUES)[number], string> = {
  CONCEPT: "개념 보강",
  SPEED: "속도 타임어택",
  CARELESS: "실수 교정",
  NONE: "없음",
};
