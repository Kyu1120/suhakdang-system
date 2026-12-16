import { z } from "zod";

/**
 * 수업 일정 계산 (2026-12-16 결정: 요일별 고정 시간 + 날짜별 예외, 수업 길이는 학생 수업 시간)
 * DB·UI와 분리된 순수 함수. 날짜는 학원 현지 날짜 "YYYY-MM-DD" 문자열로 다룬다.
 */

/** 0=일 … 6=토 (Date.getDay와 같다) */
export const WEEKDAY_LABEL = ["일", "월", "화", "수", "목", "금", "토"] as const;
/** 화면 표시 순서: 월요일부터 */
export const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

export const SCHEDULE_CHANGE_KINDS = ["CANCEL", "EXTRA"] as const;
export type ScheduleChangeKind = (typeof SCHEDULE_CHANGE_KINDS)[number];
export const SCHEDULE_CHANGE_LABEL: Record<ScheduleChangeKind, string> = { CANCEL: "결석·휴강", EXTRA: "보강·추가 수업" };

export const TimeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "시각은 HH:MM (예: 16:30)으로 입력하세요.");

export const DateKeySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "날짜를 고르세요.")
  .refine((s) => toDateKey(fromDateKey(s)) === s, "없는 날짜입니다.");

const pad = (n: number) => String(n).padStart(2, "0");

/** 현지 날짜 → "YYYY-MM-DD" */
export function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "YYYY-MM-DD" → 그날 현지 0시 */
export function fromDateKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(key: string, days: number): string {
  const d = fromDateKey(key);
  d.setDate(d.getDate() + days);
  return toDateKey(d);
}

export function weekdayOf(key: string): number {
  return fromDateKey(key).getDay();
}

/** 그 날짜가 든 달을 월요일 시작 주 단위로 덮는 날짜들 (앞뒤 달 날짜 포함, 7의 배수) */
export function monthGrid(key: string): string[][] {
  const first = `${key.slice(0, 7)}-01`;
  const d = fromDateKey(first);
  const last = toDateKey(new Date(d.getFullYear(), d.getMonth() + 1, 0));
  const weeks: string[][] = [];
  for (let monday = weekOf(first)[0]; monday <= last; monday = addDays(monday, 7)) weeks.push(weekOf(monday));
  return weeks;
}

/** 다음/이전 달 같은 날 1일 ("YYYY-MM-01") */
export function addMonths(key: string, months: number): string {
  const d = fromDateKey(key);
  return toDateKey(new Date(d.getFullYear(), d.getMonth() + months, 1));
}

/** 그 날짜가 든 주의 월요일부터 일요일까지 7일 */
export function weekOf(key: string): string[] {
  const back = (weekdayOf(key) + 6) % 7; // 월=0 … 일=6
  const monday = addDays(key, -back);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export function toMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

/** "HH:MM" + 분 → "HH:MM" (자정을 넘으면 24:00 이상으로 그대로 적는다) */
export function addMinutes(time: string, minutes: number): string {
  const t = toMinutes(time) + minutes;
  return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
}

/** "M월 D일 (요일)" */
export function formatDateKey(key: string): string {
  const d = fromDateKey(key);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAY_LABEL[d.getDay()]})`;
}

export type WeeklySlot = { studentId: string; weekday: number; startTime: string };
export type Holiday = { date: string; note: string | null };
export type ScheduleChange = { id?: string; studentId: string; date: string; kind: ScheduleChangeKind; startTime: string | null; note?: string | null };

export type Session = {
  studentId: string;
  startTime: string;
  /** REGULAR: 매주 고정 / EXTRA: 그날만 추가·보강 / CANCELLED: 고정 수업인데 그날 빠짐 */
  status: "REGULAR" | "EXTRA" | "CANCELLED";
  note: string | null;
};

/**
 * 그 날짜의 수업 목록 (시각 순, 같으면 입력 순).
 * - 요일이 맞는 고정 수업은 REGULAR, 그날 CANCEL 예외가 있으면 CANCELLED (표에서 지워진 수업으로 보여 준다)
 * - 학원 휴무일이면 고정 수업이 모두 CANCELLED, 메모는 "학원 휴무" (2026-12-16 결정)
 * - EXTRA 예외는 그 시각에 수업을 더한다 (시간 변경 = CANCEL + EXTRA). 휴무일에 따로 적은 보강도 남는다
 */
export function sessionsOn(date: string, slots: WeeklySlot[], changes: ScheduleChange[], holidays: Holiday[] = []): Session[] {
  const weekday = weekdayOf(date);
  const today = changes.filter((c) => c.date === date);
  const holiday = holidays.find((h) => h.date === date);
  const out: Session[] = [];
  for (const s of slots) {
    if (s.weekday !== weekday) continue;
    if (holiday) {
      out.push({ studentId: s.studentId, startTime: s.startTime, status: "CANCELLED", note: holiday.note ? `학원 휴무 · ${holiday.note}` : "학원 휴무" });
      continue;
    }
    const cancel = today.find((c) => c.studentId === s.studentId && c.kind === "CANCEL");
    out.push({ studentId: s.studentId, startTime: s.startTime, status: cancel ? "CANCELLED" : "REGULAR", note: cancel?.note ?? null });
  }
  for (const c of today) {
    if (c.kind === "EXTRA" && c.startTime) out.push({ studentId: c.studentId, startTime: c.startTime, status: "EXTRA", note: c.note ?? null });
  }
  return out.map((s, i) => ({ s, i })).sort((a, b) => toMinutes(a.s.startTime) - toMinutes(b.s.startTime) || a.i - b.i).map((x) => x.s);
}

/** from 다음 날부터 maxDays일 안에서 실제 수업(취소 제외)이 있는 첫 날짜. 없으면 null */
export function nextClassDate(from: string, slots: WeeklySlot[], changes: ScheduleChange[], holidays: Holiday[] = [], maxDays = 14): string | null {
  for (let i = 1; i <= maxDays; i++) {
    const d = addDays(from, i);
    if (sessionsOn(d, slots, changes, holidays).some((s) => s.status !== "CANCELLED")) return d;
  }
  return null;
}

/**
 * 학생 한 명의 from(포함)부터 maxDays일 안 첫 실제 수업 날짜.
 * fromMinutes를 주면 from 날짜에서는 그 시각 이후에 시작하는 수업만 센다.
 */
export function firstClassDate(
  studentId: string,
  from: string,
  slots: WeeklySlot[],
  changes: ScheduleChange[],
  holidays: Holiday[] = [],
  maxDays = 60,
  fromMinutes = 0,
): string | null {
  const mine = slots.filter((s) => s.studentId === studentId);
  const myChanges = changes.filter((c) => c.studentId === studentId);
  for (let i = 0; i <= maxDays; i++) {
    const d = addDays(from, i);
    const ok = sessionsOn(d, mine, myChanges, holidays).some((s) => s.status !== "CANCELLED" && (i > 0 || toMinutes(s.startTime) >= fromMinutes));
    if (ok) return d;
  }
  return null;
}

/**
 * 준비된 시험(PRESCRIBED)을 쓰는 수업일 (2026-12-16 결정): 시험이 만들어진 시각 이후에 시작하는 첫 실제 수업.
 * 오늘보다 전에 만든 시험은 오늘 0시부터 센다 (밀린 시험은 오늘 수업에 쓴다).
 */
export function preparedTestDay(
  studentId: string,
  createdAt: Date,
  now: Date,
  slots: WeeklySlot[],
  changes: ScheduleChange[],
  holidays: Holiday[] = [],
): string | null {
  const today = toDateKey(now);
  const created = toDateKey(createdAt);
  return created < today
    ? firstClassDate(studentId, today, slots, changes, holidays)
    : firstClassDate(studentId, created, slots, changes, holidays, 60, createdAt.getHours() * 60 + createdAt.getMinutes());
}

/** 지금 시각 기준 수업 상태 */
export function sessionPhase(startTime: string, classMinutes: number, nowMinutes: number): "BEFORE" | "IN_CLASS" | "ENDED" {
  const start = toMinutes(startTime);
  if (nowMinutes < start) return "BEFORE";
  if (nowMinutes < start + classMinutes) return "IN_CLASS";
  return "ENDED";
}

// ─────────────────────────────────────────────
// 학생별 할 일
// ─────────────────────────────────────────────

export type StudentWork = {
  /** 채점은 끝났고 처방전 승인을 기다리는 시험 */
  pending: { id: string } | null;
  /** 승인으로(또는 직접) 만들어져 아직 채점하지 않은 시험 */
  upcoming: { id: string } | null;
};

export type TaskKind = "APPROVE" | "PREPARE" | "GRADE" | "CREATE";

/**
 * 학생 한 명의 다음 할 일 (2026-12-16 결정)
 * - 승인 대기 처방전이 있으면 먼저 승인해야 다음 시험이 생긴다 → APPROVE
 * - 준비된 시험이 있으면: 수업이 끝났으면 채점(GRADE), 아니면 매쓰플랫 학습지 준비(PREPARE)
 * - 둘 다 없으면 시험 만들기(CREATE)
 */
export function nextTask(work: StudentWork, phase: "BEFORE" | "IN_CLASS" | "ENDED"): TaskKind {
  if (work.pending) return "APPROVE";
  if (work.upcoming) return phase === "ENDED" ? "GRADE" : "PREPARE";
  return "CREATE";
}
