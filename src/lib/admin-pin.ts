// 서버 액션에서만 가져다 쓴다 (process.env.ADMIN_PIN을 읽으므로 클라이언트 컴포넌트에서 import 금지)
import { createHash, timingSafeEqual } from "node:crypto";

/** 원장 PIN 확인 (가중치 보정 보안 조건, 2026-12-15 결정). PIN은 .env의 ADMIN_PIN, 기록에 남기지 않는다. */
const MAX_FAILURES = 5;
const LOCK_MS = 5 * 60 * 1000;
const failures = new Map<string, { count: number; lockedUntil: number }>();

export type PinResult = "ok" | "unset" | "bad" | "locked";

const digest = (v: string) => createHash("sha256").update(v, "utf8").digest();

/** scope(학생 id 등)별로 5번 틀리면 5분 동안 잠근다 (서버 재시작 시 초기화) */
export function verifyAdminPin(pin: string, scope = "global"): PinResult {
  const expected = process.env.ADMIN_PIN?.trim();
  if (!expected) return "unset";
  const now = Date.now();
  const f = failures.get(scope);
  if (f && f.lockedUntil > now) return "locked";
  if (timingSafeEqual(digest(pin.trim()), digest(expected))) {
    failures.delete(scope);
    return "ok";
  }
  const count = (f && f.lockedUntil <= now && f.lockedUntil !== 0 ? 0 : (f?.count ?? 0)) + 1;
  failures.set(scope, { count: count >= MAX_FAILURES ? 0 : count, lockedUntil: count >= MAX_FAILURES ? now + LOCK_MS : 0 });
  return count >= MAX_FAILURES ? "locked" : "bad";
}

export const PIN_MESSAGE: Record<Exclude<PinResult, "ok">, string> = {
  unset: "원장 PIN이 설정되지 않아 가중치를 보정할 수 없습니다. .env에 ADMIN_PIN을 넣고 서버를 다시 시작해 주세요.",
  bad: "원장 PIN이 맞지 않습니다.",
  locked: "PIN을 5번 틀려 5분 동안 가중치 보정이 잠겼습니다.",
};
