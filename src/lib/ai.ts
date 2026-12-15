import Anthropic from "@anthropic-ai/sdk";

/** 처방전 생성 모델 (CLAUDE.md §2: 모델 ID는 이 상수 한 곳에서만 관리) */
export const CLAUDE_MODEL = "claude-sonnet-5-5";

/** 선생님이 채점 제출 후 기다리는 시간 상한 (밀리초). 넘으면 수식 엔진 처방으로 폴백한다. */
export const AI_TIMEOUT_MS = 45_000;

/** `.env`에 API 키(또는 토큰)가 없으면 AI 호출을 시도하지 않고 바로 폴백한다. */
export function hasAnthropicCredentials() {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim() || process.env.ANTHROPIC_AUTH_TOKEN?.trim());
}

let client: Anthropic | undefined;

export function getAnthropic() {
  client ??= new Anthropic({ timeout: AI_TIMEOUT_MS, maxRetries: 1 });
  return client;
}
