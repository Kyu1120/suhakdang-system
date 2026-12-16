import { Suspense } from "react";
import Link from "next/link";
import { io } from "next/cache";
import { ChevronLeft, ChevronRight, Hourglass } from "lucide-react";
import { getScheduleBoard, type ScheduleBoard } from "@/lib/queries";
import { DOMAINS, DOMAIN_LABEL, type Domain } from "@/lib/domain";
import {
  DateKeySchema,
  WEEKDAY_LABEL,
  addDays,
  addMonths,
  formatDateKey,
  fromDateKey,
  monthGrid,
  preparedTestDay,
  toDateKey,
  weekOf,
} from "@/lib/schedule";
import { boardSessions, scheduleInputs, studentWork, type BoardSession } from "@/components/schedule-board";
import { ConceptBadge, DecisionBadge, PlanSummary } from "@/components/prescription-card";
import { HolidayForm } from "./holiday-form";
import { deleteHoliday } from "./actions";

/**
 * 시간표 (2026-12-16 결정): 월간(학원 일정·휴무·날마다 인원) / 주간(요일별 학생 나열) / 일간(학생별 진도·출제 준비)
 * 주소: /schedule?view=month|week|day&date=YYYY-MM-DD (기본 주간·오늘)
 */
export default function SchedulePage(props: PageProps<"/schedule">) {
  return (
    <Suspense fallback={<p className="text-sm text-slate-500">불러오는 중…</p>}>
      <Schedule searchParams={props.searchParams} />
    </Suspense>
  );
}

type View = "month" | "week" | "day";
const VIEW_LABEL: Record<View, string> = { month: "월간", week: "주간", day: "일간" };

async function Schedule({ searchParams }: { searchParams: PageProps<"/schedule">["searchParams"] }) {
  const q = await searchParams;
  await io();
  const now = new Date();
  const today = toDateKey(now);
  const view: View = q.view === "month" || q.view === "day" ? q.view : "week";
  const date = typeof q.date === "string" && DateKeySchema.safeParse(q.date).success ? q.date : today;

  return (
    <div className="space-y-5">
      <nav aria-label="시간표 보기" className="inline-flex rounded-lg bg-slate-100 p-1 text-sm">
        {(["month", "week", "day"] as const).map((v) => (
          <Link
            key={v}
            href={`/schedule?view=${v}&date=${date}`}
            aria-current={v === view ? "page" : undefined}
            className={`rounded-md px-4 py-1.5 font-medium ${v === view ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}
          >
            {VIEW_LABEL[v]}
          </Link>
        ))}
      </nav>
      {view === "month" && <MonthView date={date} today={today} />}
      {view === "week" && <WeekView date={date} today={today} />}
      {view === "day" && <DayView date={date} today={today} now={now} />}
    </div>
  );
}

function Pager({ title, sub, prev, next, todayHref }: { title: string; sub?: string; prev: string; next: string; todayHref: string }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
        {sub && <p className="mt-1 text-sm text-slate-500">{sub}</p>}
      </div>
      <nav aria-label="기간 이동" className="flex items-center gap-1 text-sm">
        <Link href={prev} className="inline-flex items-center rounded-lg px-2 py-1.5 ring-1 ring-slate-300 hover:bg-slate-50" aria-label="이전">
          <ChevronLeft className="size-4" aria-hidden />
        </Link>
        <Link href={todayHref} className="rounded-lg px-3 py-1.5 font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50">
          오늘
        </Link>
        <Link href={next} className="inline-flex items-center rounded-lg px-2 py-1.5 ring-1 ring-slate-300 hover:bg-slate-50" aria-label="다음">
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      </nav>
    </header>
  );
}

function Unscheduled({ board }: { board: ScheduleBoard }) {
  const list = board.students.filter((s) => s.schedules.length === 0);
  if (list.length === 0) return null;
  return (
    <p className="rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-600 ring-1 ring-slate-200">
      수업 요일이 정해지지 않은 학생:{" "}
      {list.map((s, i) => (
        <span key={s.id}>
          {i > 0 && ", "}
          <Link href={`/students/${s.id}#schedule`} className="font-medium text-indigo-600 hover:text-indigo-500">
            {s.name}
          </Link>
        </span>
      ))}
    </p>
  );
}

// ─────────────────────────────────────────────
// 월간: 학원이 언제 쉬는지, 날마다 몇 명 오는지
// ─────────────────────────────────────────────

async function MonthView({ date, today }: { date: string; today: string }) {
  const weeks = monthGrid(date);
  const board = await getScheduleBoard(weeks[0][0], weeks[weeks.length - 1][6]);
  const month = date.slice(0, 7);
  const d = fromDateKey(date);
  const monthHolidays = board.holidays.filter((h) => h.date.startsWith(month));
  const cells = weeks.map((w) =>
    w.map((day) => ({
      day,
      count: boardSessions(day, board).filter((s) => s.status !== "CANCELLED").length,
      holiday: board.holidays.find((h) => h.date === day) ?? null,
    })),
  );
  const inMonth = cells.flat().filter((c) => c.day.startsWith(month) && c.count > 0);
  const classDays = inMonth.length;
  const total = inMonth.reduce((n, c) => n + c.count, 0);

  return (
    <div className="space-y-5">
      <Pager
        title={`${d.getFullYear()}년 ${d.getMonth() + 1}월`}
        sub={`수업 있는 날 ${classDays}일 · 수업 연인원 ${total}명 · 학원 휴무 ${monthHolidays.length}일`}
        prev={`/schedule?view=month&date=${addMonths(date, -1)}`}
        next={`/schedule?view=month&date=${addMonths(date, 1)}`}
        todayHref={`/schedule?view=month&date=${today}`}
      />
      <div className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
        <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-xs font-semibold text-slate-500">
          {[1, 2, 3, 4, 5, 6, 0].map((w) => (
            <div key={w} className={`py-2 ${w === 0 ? "text-red-500" : w === 6 ? "text-sky-600" : ""}`}>
              {WEEKDAY_LABEL[w]}
            </div>
          ))}
        </div>
        {cells.map((w, i) => (
          <div key={i} className="grid grid-cols-7 border-b border-slate-100 last:border-b-0">
            {w.map(({ day, count, holiday }) => {
              const inMonth = day.startsWith(month);
              return (
                <Link
                  key={day}
                  href={`/schedule?view=day&date=${day}`}
                  aria-label={`${formatDateKey(day)} ${holiday ? "학원 휴무" : `${count}명`}`}
                  className={`min-h-20 border-r border-slate-100 p-2 last:border-r-0 hover:bg-indigo-50 ${holiday ? "bg-amber-50" : ""} ${inMonth ? "" : "opacity-40"}`}
                >
                  <span
                    className={`inline-flex size-6 items-center justify-center rounded-full text-xs tabular-nums ${
                      day === today ? "bg-indigo-600 font-semibold text-white" : "text-slate-600"
                    }`}
                  >
                    {fromDateKey(day).getDate()}
                  </span>
                  {holiday ? (
                    <p className="mt-1 text-xs font-semibold text-amber-800">
                      휴무
                      {holiday.note && <span className="block truncate font-normal">{holiday.note}</span>}
                    </p>
                  ) : count > 0 ? (
                    <p className="mt-1 text-sm font-semibold text-slate-900">
                      {count}
                      <span className="text-xs font-normal text-slate-500">명</span>
                    </p>
                  ) : null}
                </Link>
              );
            })}
          </div>
        ))}
      </div>

      <section aria-labelledby="holiday-heading" className="space-y-3 rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <h2 id="holiday-heading" className="text-base font-semibold text-slate-900">
          학원 휴무일
        </h2>
        <p className="text-xs text-slate-500">휴무일에는 모든 학생의 고정 수업이 빠집니다. 그날 학생 프로필에 따로 적은 보강·추가 수업은 남습니다.</p>
        {monthHolidays.length > 0 && (
          <ul className="divide-y divide-slate-100 rounded-lg ring-1 ring-slate-200">
            {monthHolidays.map((h) => (
              <li key={h.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                <span className="w-32 tabular-nums text-slate-700">{formatDateKey(h.date)}</span>
                <span className="text-slate-500">{h.note ?? "사유 없음"}</span>
                <form action={deleteHoliday.bind(null, h.id)} className="ml-auto">
                  <button type="submit" className="text-xs text-slate-400 hover:text-red-600">
                    지우기
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <HolidayForm defaultDate={date.startsWith(today.slice(0, 7)) ? today : `${month}-01`} />
      </section>
      <Unscheduled board={board} />
    </div>
  );
}

// ─────────────────────────────────────────────
// 주간: 요일마다 학생을 시각 순으로 나열
// ─────────────────────────────────────────────

async function WeekView({ date, today }: { date: string; today: string }) {
  const days = weekOf(date);
  const board = await getScheduleBoard(days[0], days[6]);
  const monday = fromDateKey(days[0]);
  const sunday = fromDateKey(days[6]);

  return (
    <div className="space-y-5">
      <Pager
        title="주간 시간표"
        sub={`${monday.getMonth() + 1}월 ${monday.getDate()}일 ~ ${sunday.getMonth() + 1}월 ${sunday.getDate()}일 · 요일·시간은 학생 프로필의 [수업 일정]에서 정합니다`}
        prev={`/schedule?view=week&date=${addDays(days[0], -7)}`}
        next={`/schedule?view=week&date=${addDays(days[0], 7)}`}
        todayHref={`/schedule?view=week&date=${today}`}
      />
      <div className="grid gap-3 md:grid-cols-7">
        {days.map((d) => {
          const sessions = boardSessions(d, board);
          const holiday = board.holidays.find((h) => h.date === d);
          const count = sessions.filter((s) => s.status !== "CANCELLED").length;
          return (
            <section
              key={d}
              aria-label={formatDateKey(d)}
              className={`min-h-32 rounded-xl p-3 shadow-sm ring-1 ${holiday ? "bg-amber-50" : "bg-white"} ${d === today ? "ring-2 ring-indigo-500" : "ring-slate-200"}`}
            >
              <h2 className="flex items-baseline justify-between text-sm font-semibold text-slate-900">
                <Link href={`/schedule?view=day&date=${d}`} className="hover:text-indigo-600">
                  {WEEKDAY_LABEL[fromDateKey(d).getDay()]} <span className="font-normal text-slate-500">{fromDateKey(d).getDate()}일</span>
                </Link>
                {count > 0 && <span className="text-xs font-normal text-slate-500">{count}명</span>}
              </h2>
              {holiday && (
                <p className="mt-1 text-xs font-semibold text-amber-800">
                  학원 휴무{holiday.note && ` · ${holiday.note}`}
                </p>
              )}
              {sessions.length === 0 ? (
                !holiday && <p className="mt-3 text-xs text-slate-300">수업 없음</p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {sessions.map((s, i) => {
                    const cancelled = s.status === "CANCELLED";
                    return (
                      <li
                        key={`${s.student.id}-${s.startTime}-${i}`}
                        className={`rounded-md px-2 py-1.5 text-xs ring-1 ${
                          cancelled ? "bg-slate-50 text-slate-400 ring-slate-200" : s.status === "EXTRA" ? "bg-sky-50 ring-sky-200" : "bg-indigo-50 ring-indigo-100"
                        }`}
                        title={s.note ?? undefined}
                      >
                        <p className={`tabular-nums ${cancelled ? "line-through" : "text-slate-600"}`}>
                          {s.startTime}~{s.endTime}
                        </p>
                        <Link href={`/students/${s.student.id}`} className={`text-sm font-semibold ${cancelled ? "line-through" : "text-slate-900 hover:text-indigo-600"}`}>
                          {s.student.name}
                        </Link>
                        {cancelled && !holiday && <span className="ml-1">결석·휴강</span>}
                        {s.status === "EXTRA" && <span className="ml-1 font-semibold text-sky-700">보강</span>}
                        {s.note && !holiday && <p className="truncate text-slate-500">{s.note}</p>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>
      <Unscheduled board={board} />
    </div>
  );
}

// ─────────────────────────────────────────────
// 일간: 학생별 오늘 진도와 매쓰플랫 출제 준비
// ─────────────────────────────────────────────

async function DayView({ date, today, now }: { date: string; today: string; now: Date }) {
  // 학생마다 '준비된 시험을 쓰는 첫 수업일'을 찾으려고 오늘부터 넉넉히 불러온다
  const from = date < today ? date : today;
  const to = addDays(date > today ? date : today, 60);
  const board = await getScheduleBoard(from, to);
  const { slots, changes, holidays } = scheduleInputs(board);
  const sessions = boardSessions(date, board);
  const holiday = board.holidays.find((h) => h.date === date);
  const active = sessions.filter((s) => s.status !== "CANCELLED");

  return (
    <div className="space-y-5">
      <Pager
        title={`${formatDateKey(date)}${date === today ? " · 오늘" : ""}`}
        sub={`수업 ${active.length}명${sessions.length > active.length ? ` · 빠짐 ${sessions.length - active.length}명` : ""}`}
        prev={`/schedule?view=day&date=${addDays(date, -1)}`}
        next={`/schedule?view=day&date=${addDays(date, 1)}`}
        todayHref={`/schedule?view=day&date=${today}`}
      />
      {holiday && (
        <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 ring-1 ring-amber-200">
          학원 휴무일입니다{holiday.note && ` · ${holiday.note}`}
        </p>
      )}
      {date < today && (
        <p className="rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-600 ring-1 ring-slate-200">
          지난 날짜입니다. 진도는 지금 기준으로 보여 주며, 그날 채점 결과는 학생 프로필의 시험 기록에서 확인하세요.
        </p>
      )}
      {sessions.length === 0 ? (
        !holiday && <p className="rounded-xl bg-white p-5 text-sm text-slate-500 shadow-sm ring-1 ring-slate-200">이날은 수업이 없습니다.</p>
      ) : (
        <ol className="space-y-4">
          {sessions.map((s, i) => (
            <DayRow
              key={`${s.student.id}-${s.startTime}-${i}`}
              session={s}
              testDay={(() => {
                const up = studentWork(s.student).upcoming;
                return date >= today && up ? preparedTestDay(s.student.id, up.createdAt, now, slots, changes, holidays) : null;
              })()}
              date={date}
              past={date < today}
            />
          ))}
        </ol>
      )}
      <Unscheduled board={board} />
    </div>
  );
}

const NODE_OF: Record<Domain, "algebraNode" | "geometryNode" | "statisticsNode"> = {
  ALGEBRA: "algebraNode",
  GEOMETRY: "geometryNode",
  STATISTICS: "statisticsNode",
};

function DayRow({ session: s, testDay, date, past }: { session: BoardSession; testDay: string | null; date: string; past: boolean }) {
  const cancelled = s.status === "CANCELLED";
  const { pending, upcoming, upcomingRx } = studentWork(s.student);
  // 준비된 시험은 이 학생의 오늘 이후 첫 수업에 쓴다. 그 뒤 수업의 시험은 앞 수업 채점·승인 뒤에 정해진다
  const isTestDay = testDay === date;

  return (
    <li className={`rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200 ${cancelled ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-3">
          <span className={`text-lg font-semibold tabular-nums ${cancelled ? "text-slate-400 line-through" : "text-slate-900"}`}>
            {s.startTime}
            <span className="text-sm font-normal text-slate-500"> ~ {s.endTime}</span>
          </span>
          <Link href={`/students/${s.student.id}`} className="text-base font-semibold text-slate-900 hover:text-indigo-600">
            {s.student.name}
            <span className="ml-1.5 text-sm font-medium text-slate-500">{s.student.grade}</span>
          </Link>
          {s.status === "EXTRA" && <span className="rounded bg-sky-100 px-1.5 py-0.5 text-xs font-semibold text-sky-800">보강·추가{s.note && ` · ${s.note}`}</span>}
          {cancelled && <span className="text-xs text-slate-500">{s.note ?? "결석·휴강"}</span>}
        </div>
      </div>

      {/* 3개 영역 현재 진도 */}
      <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
        {DOMAINS.map((d) => {
          const node = s.student[NODE_OF[d]];
          const isTest = isTestDay && upcoming?.targetNode.domain === d;
          return (
            <div key={d} className={`rounded-lg px-3 py-2 ring-1 ${isTest ? "bg-indigo-50 ring-indigo-300" : "bg-slate-50 ring-slate-200"}`}>
              <dt className="text-xs font-semibold text-slate-500">
                {DOMAIN_LABEL[d]}
                {isTest && <span className="ml-1.5 text-indigo-700">· 이날 시험</span>}
              </dt>
              <dd className="mt-0.5 text-slate-800">{node ? `${node.gradeLevel} ${node.unitName}` : <span className="text-slate-400">진도 미설정</span>}</dd>
            </div>
          );
        })}
      </dl>

      {!cancelled && !past && (
        <div className="mt-3 space-y-3">
          {pending && (
            <Link
              href={`/assessments/${pending.id}/result`}
              className="flex items-center gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100"
            >
              <Hourglass className="size-4" aria-hidden /> 처방전 승인 대기 · 승인해야 다음 시험이 만들어집니다
            </Link>
          )}
          {isTestDay && upcoming ? (
            <div className="space-y-2">
              <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">
                이날 시험 · {upcoming.targetNode.gradeLevel} {upcoming.targetNode.unitName}
                {upcomingRx && <DecisionBadge decision={upcomingRx.decision} />}
                {upcomingRx?.needsConceptExplanation && <ConceptBadge />}
                <Link href={`/assessments/${upcoming.id}/grade`} className="ml-auto text-xs font-semibold text-indigo-600 hover:text-indigo-500">
                  채점하기
                </Link>
              </p>
              {upcomingRx ? (
                <>
                  <p className="rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-950 ring-1 ring-violet-200">{upcomingRx.interventionGuide}</p>
                  <PlanSummary rx={upcomingRx} />
                </>
              ) : (
                <p className="text-sm text-slate-500">
                  직접 만든 시험 · 총 {upcoming.coreCount}문항 / {upcoming.allocatedMinutes}분
                </p>
              )}
            </div>
          ) : !upcoming && !pending ? (
            <Link href={`/assessments/new?studentId=${s.student.id}`} className="text-sm font-medium text-indigo-600 hover:text-indigo-500">
              준비된 시험 없음 · 시험 만들기
            </Link>
          ) : upcoming && !pending && testDay && testDay > date ? (
            <p className="text-sm font-medium text-emerald-700">
              이날 시험은 채점·승인까지 끝났습니다 · 다음 시험은 {formatDateKey(testDay)} 수업용으로 준비됐습니다.
            </p>
          ) : !isTestDay ? (
            <p className="text-sm text-slate-500">
              이날 시험은 {testDay ? `${formatDateKey(testDay)} 수업` : "앞 수업"}의 채점·승인 뒤에 정해집니다.
            </p>
          ) : null}
        </div>
      )}
    </li>
  );
}
