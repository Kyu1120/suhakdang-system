import { describe, expect, it } from "vitest";
import {
  DateKeySchema,
  TimeSchema,
  addDays,
  addMonths,
  firstClassDate,
  preparedTestDay,
  monthGrid,
  addMinutes,
  formatDateKey,
  nextClassDate,
  nextTask,
  sessionPhase,
  sessionsOn,
  weekOf,
  weekdayOf,
  type ScheduleChange,
  type WeeklySlot,
} from "./schedule";

// 2026-12-16은 수요일이다 (2026-01-01 목요일에서 349일 뒤).

describe("날짜 계산", () => {
  it("요일: 2026-12-16 수(3), 2026-12-20 일(0), 2027-01-01 금(5)", () => {
    expect([weekdayOf("2026-12-16"), weekdayOf("2026-12-20"), weekdayOf("2027-01-01")]).toEqual([3, 0, 5]);
  });
  it("addDays: 월말·연말을 넘는다", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });
  it("weekOf: 수요일이 든 주 → 12/14(월) ~ 12/20(일), 일요일이 든 주도 같은 주", () => {
    const week = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"];
    expect(weekOf("2026-12-16")).toEqual(week);
    expect(weekOf("2026-12-20")).toEqual(week);
    expect(weekOf("2026-12-14")).toEqual(week);
  });
  it("addMinutes: 16:30 + 180분 = 19:30, 22:00 + 180분 = 25:00", () => {
    expect(addMinutes("16:30", 180)).toBe("19:30");
    expect(addMinutes("22:00", 180)).toBe("25:00");
  });
  it("formatDateKey: 2026-12-16 → 12월 16일 (수)", () => {
    expect(formatDateKey("2026-12-16")).toBe("12월 16일 (수)");
  });
  it("입력 검사: 24:00·9:00·2026-02-30은 거부, 09:05·2028-02-29는 통과", () => {
    expect(TimeSchema.safeParse("24:00").success).toBe(false);
    expect(TimeSchema.safeParse("9:00").success).toBe(false);
    expect(TimeSchema.safeParse("09:05").success).toBe(true);
    expect(DateKeySchema.safeParse("2026-02-30").success).toBe(false);
    expect(DateKeySchema.safeParse("2028-02-29").success).toBe(true);
  });
});

const slots: WeeklySlot[] = [
  { studentId: "A", weekday: 3, startTime: "18:00" }, // 수
  { studentId: "B", weekday: 3, startTime: "16:00" }, // 수
  { studentId: "A", weekday: 5, startTime: "17:00" }, // 금
];

describe("sessionsOn (요일별 고정 + 날짜별 예외)", () => {
  it("예외 없음: 수요일은 B 16:00, A 18:00 (시각 순)", () => {
    expect(sessionsOn("2026-12-16", slots, []).map((s) => [s.studentId, s.startTime, s.status])).toEqual([
      ["B", "16:00", "REGULAR"],
      ["A", "18:00", "REGULAR"],
    ]);
  });
  it("A 결석: A는 CANCELLED로 남고 사유가 붙는다, 다른 날짜의 예외는 무시", () => {
    const changes: ScheduleChange[] = [
      { studentId: "A", date: "2026-12-16", kind: "CANCEL", startTime: null, note: "감기" },
      { studentId: "B", date: "2026-12-23", kind: "CANCEL", startTime: null },
    ];
    expect(sessionsOn("2026-12-16", slots, changes).map((s) => [s.studentId, s.status, s.note])).toEqual([
      ["B", "REGULAR", null],
      ["A", "CANCELLED", "감기"],
    ]);
  });
  it("시간 변경 = CANCEL + EXTRA: A 18:00 → 14:00, 14:00이 맨 앞", () => {
    const changes: ScheduleChange[] = [
      { studentId: "A", date: "2026-12-16", kind: "CANCEL", startTime: null },
      { studentId: "A", date: "2026-12-16", kind: "EXTRA", startTime: "14:00" },
    ];
    expect(sessionsOn("2026-12-16", slots, changes).map((s) => [s.studentId, s.startTime, s.status])).toEqual([
      ["A", "14:00", "EXTRA"],
      ["B", "16:00", "REGULAR"],
      ["A", "18:00", "CANCELLED"],
    ]);
  });
  it("수업 없는 요일(목)에 보강 추가 → 그 학생만", () => {
    const changes: ScheduleChange[] = [{ studentId: "B", date: "2026-12-17", kind: "EXTRA", startTime: "19:00" }];
    expect(sessionsOn("2026-12-17", slots, changes)).toEqual([{ studentId: "B", startTime: "19:00", status: "EXTRA", note: null }]);
  });
});

describe("nextClassDate", () => {
  it("수요일 다음 수업일은 금요일", () => {
    expect(nextClassDate("2026-12-16", slots, [])).toBe("2026-12-18");
  });
  it("금요일 A가 결석이면 그 금요일은 건너뛰고 다음 주 수요일", () => {
    const changes: ScheduleChange[] = [{ studentId: "A", date: "2026-12-18", kind: "CANCEL", startTime: null }];
    expect(nextClassDate("2026-12-16", slots, changes)).toBe("2026-12-23");
  });
  it("목요일 보강이 있으면 목요일", () => {
    const changes: ScheduleChange[] = [{ studentId: "B", date: "2026-12-17", kind: "EXTRA", startTime: "19:00" }];
    expect(nextClassDate("2026-12-16", slots, changes)).toBe("2026-12-17");
  });
  it("일정이 하나도 없으면 null", () => {
    expect(nextClassDate("2026-12-16", [], [])).toBeNull();
  });
});

describe("sessionPhase·nextTask", () => {
  it("16:00 시작 180분: 15:59 전, 16:00 수업 중, 18:59 수업 중, 19:00 끝남", () => {
    expect([959, 960, 1139, 1140].map((m) => sessionPhase("16:00", 180, m))).toEqual(["BEFORE", "IN_CLASS", "IN_CLASS", "ENDED"]);
  });
  it("승인 대기 → 승인 먼저 / 준비된 시험 → 수업 전·중 준비, 끝나면 채점 / 둘 다 없음 → 시험 만들기", () => {
    expect(nextTask({ pending: { id: "p" }, upcoming: { id: "u" } }, "ENDED")).toBe("APPROVE");
    expect(nextTask({ pending: null, upcoming: { id: "u" } }, "BEFORE")).toBe("PREPARE");
    expect(nextTask({ pending: null, upcoming: { id: "u" } }, "IN_CLASS")).toBe("PREPARE");
    expect(nextTask({ pending: null, upcoming: { id: "u" } }, "ENDED")).toBe("GRADE");
    expect(nextTask({ pending: null, upcoming: null }, "BEFORE")).toBe("CREATE");
  });
});

describe("학원 휴무일 (2026-12-16 결정)", () => {
  const holidays = [{ date: "2026-12-16", note: "원장 연수" }];
  it("휴무일에는 고정 수업이 모두 CANCELLED, 메모는 '학원 휴무 · 사유'", () => {
    expect(sessionsOn("2026-12-16", slots, [], holidays).map((s) => [s.studentId, s.status, s.note])).toEqual([
      ["B", "CANCELLED", "학원 휴무 · 원장 연수"],
      ["A", "CANCELLED", "학원 휴무 · 원장 연수"],
    ]);
  });
  it("휴무일에 따로 적은 보강은 남는다", () => {
    const changes: ScheduleChange[] = [{ studentId: "B", date: "2026-12-16", kind: "EXTRA", startTime: "10:00" }];
    expect(sessionsOn("2026-12-16", slots, changes, holidays).filter((s) => s.status !== "CANCELLED")).toEqual([
      { studentId: "B", startTime: "10:00", status: "EXTRA", note: null },
    ]);
  });
  it("nextClassDate: 12/15에서 보면 12/16 휴무를 건너뛰고 12/18(금)", () => {
    expect(nextClassDate("2026-12-15", slots, [], holidays)).toBe("2026-12-18");
  });
  it("firstClassDate: 오늘 포함. B는 12/16 휴무라 다음 수요일 12/23, A는 12/18", () => {
    expect(firstClassDate("B", "2026-12-16", slots, [], holidays)).toBe("2026-12-23");
    expect(firstClassDate("A", "2026-12-16", slots, [], holidays)).toBe("2026-12-18");
    expect(firstClassDate("A", "2026-12-16", slots, [])).toBe("2026-12-16");
  });
});

describe("monthGrid·addMonths", () => {
  it("2026년 12월: 11/30(월) ~ 2027-01-03(일), 5주", () => {
    const g = monthGrid("2026-12-16");
    expect(g.length).toBe(5);
    expect(g[0][0]).toBe("2026-11-30");
    expect(g[4][6]).toBe("2027-01-03");
  });
  it("2027년 2월(1일 월요일, 28일): 4주", () => {
    const g = monthGrid("2027-02-10");
    expect([g.length, g[0][0], g[3][6]]).toEqual([4, "2027-02-01", "2027-02-28"]);
  });
  it("addMonths: 12월 → 다음 달 2027-01-01, 이전 달 2026-11-01", () => {
    expect([addMonths("2026-12-16", 1), addMonths("2026-12-16", -1)]).toEqual(["2027-01-01", "2026-11-01"]);
  });
});

describe("preparedTestDay (시험이 만들어진 시각 이후 첫 수업)", () => {
  const now = new Date(2026, 11, 16, 18, 10); // 12/16(수) 18:10
  it("어제 만든 시험 → 오늘 A 수업(18:00)이 끝났어도 오늘", () => {
    expect(preparedTestDay("A", new Date(2026, 11, 15, 20, 0), now, slots, [])).toBe("2026-12-16");
  });
  it("오늘 18:10에 승인으로 만든 시험 → 오늘 18:00 수업은 지났으니 금요일 12/18", () => {
    expect(preparedTestDay("A", now, now, slots, [])).toBe("2026-12-18");
  });
  it("오늘 17:00에 만든 시험 → 오늘 18:00 수업", () => {
    expect(preparedTestDay("A", new Date(2026, 11, 16, 17, 0), now, slots, [])).toBe("2026-12-16");
  });
  it("수업 시작 시각과 같은 시각에 만든 시험은 그 수업 (18:00 = 18:00)", () => {
    expect(preparedTestDay("A", new Date(2026, 11, 16, 18, 0), now, slots, [])).toBe("2026-12-16");
  });
});
