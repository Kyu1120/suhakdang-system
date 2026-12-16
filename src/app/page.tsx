import { Suspense } from "react";
import Link from "next/link";
import { io } from "next/cache";
import { after } from "next/server";
import { ensureDailyBackup } from "@/lib/backup";
import { AlertTriangle, CalendarClock, CheckCircle2, Hourglass } from "lucide-react";
import { loadPendingApprovals } from "@/lib/prescription-status";
import { DECISION_LABEL } from "@/lib/prescription-labels";
import { BulkApprove } from "./bulk-approve";
import { getScheduleBoard } from "@/lib/queries";
import { addDays, formatDateKey, nextClassDate, preparedTestDay, sessionPhase, toDateKey } from "@/lib/schedule";
import { CancelledNote, TaskBlock, boardSessions, scheduleInputs, studentWork, type BoardSession } from "@/components/schedule-board";

/** 오늘 중심 대시보드 (2026-12-16 결정): 수업 끝난 뒤 할 일 → 오늘 수업 → 다음 수업일 미리 준비 */
export default function DashboardPage(props: PageProps<"/">) {
  return (
    <Suspense fallback={<p className="text-sm text-slate-500">불러오는 중…</p>}>
      <Today searchParams={props.searchParams} />
    </Suspense>
  );
}

const PHASE_LABEL = { BEFORE: "수업 전", IN_CLASS: "수업 중", ENDED: "수업 끝" } as const;
const PHASE_STYLE = {
  BEFORE: "bg-slate-100 text-slate-600",
  IN_CLASS: "bg-emerald-100 text-emerald-800",
  ENDED: "bg-indigo-100 text-indigo-800",
} as const;

async function Today({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const { bulk } = await searchParams;
  // 현재 시각은 요청마다 새로 읽는다 (Cache Components: io() 뒤에서 new Date())
  await io();
  // 승인 대기 처방: 낡은 것은 먼저 자동으로 다시 만들고 무난 / 예외로 나눈다 (§3.12)
  const approvals = await loadPendingApprovals();
  const routine = approvals.filter((x) => x.routine && x.rx);
  const exceptions = approvals.filter((x) => !x.routine);
  const [bulkApproved, bulkSkipped] = typeof bulk === "string" ? bulk.split("-").map(Number) : [NaN, NaN];
  after(() => ensureDailyBackup()); // 하루 한 번 자동 백업 (응답을 늦추지 않게 뒤에서)
  const now = new Date();
  const today = toDateKey(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  // 다음 수업일은 2주 안에서 찾는다
  const board = await getScheduleBoard(today, addDays(today, 14));
  const { students } = board;
  const { slots, changes, holidays } = scheduleInputs(board);
  const holiday = board.holidays.find((h) => h.date === today);

  const todaySessions = boardSessions(today, board);
  const active = todaySessions.filter((s) => s.status !== "CANCELLED");
  const phaseOf = (s: BoardSession) => sessionPhase(s.startTime, s.student.classMinutes, nowMinutes);
  // 준비된 시험을 쓰는 수업일: 시험이 만들어진 시각 이후 첫 수업 (일간 화면과 같은 규칙)
  const testDayOf = (s: BoardSession["student"]) => {
    const up = studentWork(s).upcoming;
    return up ? preparedTestDay(s.id, up.createdAt, now, slots, changes, holidays) : null;
  };
  const afterClass = active.filter((s) => {
    if (phaseOf(s) !== "ENDED") return false;
    const w = studentWork(s.student);
    return w.pending !== null || (w.upcoming !== null && testDayOf(s.student) === today);
  });
  // 같은 학생이 하루 두 번 오면 할 일은 한 번만
  const afterClassIds = [...new Set(afterClass.map((s) => s.student.id))];

  const nextDate = nextClassDate(today, slots, changes, holidays);
  const nextSessions = nextDate ? boardSessions(nextDate, board) : [];

  const shownIds = new Set([...todaySessions, ...nextSessions].map((s) => s.student.id));
  const otherPending = students.filter((s) => !shownIds.has(s.id) && studentWork(s).pending);
  const unscheduled = students.filter((s) => s.schedules.length === 0);

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">오늘 · {formatDateKey(today)}</h1>
          <p className="mt-1 text-sm text-slate-500">
            지금 {String(now.getHours()).padStart(2, "0")}:{String(now.getMinutes()).padStart(2, "0")} · 오늘 수업 {active.length}명
            {todaySessions.length > active.length && ` · 결석·휴강 ${todaySessions.length - active.length}명`}
          </p>
        </div>
        <Link
          href={`/schedule?view=day&date=${today}`}
          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50"
        >
          <CalendarClock className="size-4" aria-hidden /> 오늘 진도 자세히
        </Link>
      </header>

      {holiday && (
        <p role="status" className="rounded-lg bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 ring-1 ring-amber-200">
          오늘은 학원 휴무일입니다{holiday.note && ` · ${holiday.note}`}
        </p>
      )}

      {Number.isFinite(bulkApproved) && (
        <p role="status" className="flex items-center gap-2 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800 ring-1 ring-emerald-200">
          <CheckCircle2 className="size-4" aria-hidden /> 처방 {bulkApproved}개를 승인했습니다.
          {bulkSkipped > 0 && ` ${bulkSkipped}개는 그사이 기준이 바뀌었거나 예외라 건너뛰었습니다. 아래 '직접 확인할 처방'에서 보세요.`}
        </p>
      )}

      {approvals.length > 0 && (
        <section aria-labelledby="approval-heading" className="space-y-3">
          <h2 id="approval-heading" className="text-base font-semibold text-slate-900">
            처방전 승인 <span className="text-sm font-normal text-slate-500">(바로 승인 {routine.length} · 직접 확인 {exceptions.length})</span>
          </h2>
          {routine.length > 0 && (
            <BulkApprove
              items={routine.map(({ row, rx }) => ({
                id: row.id,
                studentName: row.student.name,
                unit: row.targetNode.unitName,
                decision: DECISION_LABEL[rx!.decision],
                next: `${rx!.transition.testTargetNode.unitName} 본 시험 ${rx!.plan.nCore}문항${rx!.plan.retry.length ? ` · 오답 복습 ${rx!.plan.retry.length}문항` : ""}`,
                score: `${Math.round((row.coreWeightedScore ?? 0) * 100)}%`,
              }))}
            />
          )}
          {exceptions.length > 0 && (
            <ul className="space-y-2">
              {exceptions.map(({ row, reasons }) => (
                <li key={row.id}>
                  <Link
                    href={`/assessments/${row.id}/result`}
                    className="block rounded-xl bg-amber-50 px-4 py-3 text-sm ring-1 ring-amber-200 hover:bg-amber-100"
                  >
                    <span className="flex flex-wrap items-center gap-2 font-semibold text-amber-950">
                      <AlertTriangle className="size-4" aria-hidden /> 직접 확인 · {row.student.name}
                      <span className="font-normal text-amber-800">{row.targetNode.unitName}</span>
                    </span>
                    <span className="mt-1 block text-xs text-amber-900">{reasons.join(" · ")}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {students.length === 0 && (
        <p className="rounded-xl bg-white p-6 text-sm text-slate-600 shadow-sm ring-1 ring-slate-200">
          재원생이 없습니다.{" "}
          <Link href="/students/new" className="font-medium text-indigo-600">
            신규 학생 등록
          </Link>
        </p>
      )}

      {afterClassIds.length > 0 && (
        <section aria-labelledby="after-heading">
          <h2 id="after-heading" className="mb-3 text-base font-semibold text-slate-900">
            수업 끝난 뒤 할 일 <span className="text-sm font-normal text-slate-500">({afterClassIds.length}명)</span>
          </h2>
          <ul className="grid gap-3 md:grid-cols-2">
            {afterClassIds.map((id) => {
              const s = students.find((x) => x.id === id)!;
              return (
                <li key={id} className="space-y-2 rounded-xl bg-white p-4 shadow-sm ring-1 ring-indigo-200">
                  <StudentName student={s} />
                  <TaskBlock student={s} phase="ENDED" />
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {students.length > 0 && (
        <section aria-labelledby="today-heading">
          <h2 id="today-heading" className="mb-3 text-base font-semibold text-slate-900">
            오늘 수업
          </h2>
          {todaySessions.length === 0 ? (
            <p className="rounded-xl bg-white p-5 text-sm text-slate-500 shadow-sm ring-1 ring-slate-200">오늘은 수업이 없습니다.</p>
          ) : (
            <ol className="space-y-3">
              {todaySessions.map((s, i) => (
                <SessionRow
                  key={`${s.student.id}-${s.startTime}-${i}`}
                  session={s}
                  phase={s.status === "CANCELLED" ? null : phaseOf(s)}
                  testDay={testDayOf(s.student)}
                  date={today}
                />
              ))}
            </ol>
          )}
        </section>
      )}

      {nextDate && (
        <section aria-labelledby="next-heading">
          <h2 id="next-heading" className="mb-1 text-base font-semibold text-slate-900">
            다음 수업일 미리 준비 · {formatDateKey(nextDate)}
          </h2>
          <p className="mb-3 text-sm text-slate-500">처방전을 승인해 두고 매쓰플랫 학습지를 미리 뽑아 두세요.</p>
          <ol className="space-y-3">
            {nextSessions.map((s, i) => (
              <SessionRow
                key={`${s.student.id}-${s.startTime}-${i}`}
                session={s}
                phase={s.status === "CANCELLED" ? null : "BEFORE"}
                testDay={testDayOf(s.student)}
                date={nextDate}
              />
            ))}
          </ol>
        </section>
      )}

      {otherPending.length > 0 && (
        <section aria-labelledby="other-heading">
          <h2 id="other-heading" className="mb-3 flex items-center gap-2 text-base font-semibold text-slate-900">
            <Hourglass className="size-4 text-amber-600" aria-hidden /> 그 밖의 승인 대기
          </h2>
          <ul className="grid gap-3 md:grid-cols-2">
            {otherPending.map((s) => (
              <li key={s.id} className="space-y-2 rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
                <StudentName student={s} />
                <TaskBlock student={s} phase="BEFORE" />
              </li>
            ))}
          </ul>
        </section>
      )}

      {unscheduled.length > 0 && (
        <p className="rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-600 ring-1 ring-slate-200">
          수업 요일이 정해지지 않은 학생:{" "}
          {unscheduled.map((s, i) => (
            <span key={s.id}>
              {i > 0 && ", "}
              <Link href={`/students/${s.id}#schedule`} className="font-medium text-indigo-600 hover:text-indigo-500">
                {s.name}
              </Link>
            </span>
          ))}
        </p>
      )}

      {students.length > 0 && todaySessions.length === 0 && !nextDate && unscheduled.length === 0 && (
        <p className="flex items-center gap-2 text-sm text-slate-500">
          <CheckCircle2 className="size-4" aria-hidden /> 2주 안에 잡힌 수업이 없습니다.
        </p>
      )}
    </div>
  );
}

function StudentName({ student }: { student: BoardSession["student"] }) {
  return (
    <Link href={`/students/${student.id}`} className="font-semibold text-slate-900 hover:text-indigo-600">
      {student.name}
      <span className="ml-1.5 text-sm font-medium text-slate-500">{student.grade}</span>
    </Link>
  );
}

function SessionRow({
  session: s,
  phase,
  testDay,
  date,
}: {
  session: BoardSession;
  phase: "BEFORE" | "IN_CLASS" | "ENDED" | null;
  /** 준비된 시험을 쓰는 수업일 (시험이 만들어진 시각 이후 첫 수업) */
  testDay: string | null;
  /** 이 줄의 수업 날짜 */
  date: string;
}) {
  const work = studentWork(s.student);
  const settled = work.upcoming && !work.pending && testDay;
  // 준비된 시험이 이보다 앞 수업(예: 오늘, 아직 채점 전)의 것이면 이날 시험은 아직 정해지지 않았다
  const deferred = settled && testDay < date ? testDay : null;
  // 준비된 시험이 이보다 뒤 수업의 것이면 이날 시험은 이미 채점·승인까지 끝났다
  const done = settled && testDay > date ? testDay : null;
  const cancelled = phase === null;
  return (
    <li className={`flex flex-col gap-3 rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:flex-row sm:items-start ${cancelled ? "opacity-60" : ""}`}>
      <div className="w-40 shrink-0">
        <p className={`text-lg font-semibold tabular-nums ${cancelled ? "text-slate-400 line-through" : "text-slate-900"}`}>
          {s.startTime}
          <span className="text-sm font-normal text-slate-500"> ~ {s.endTime}</span>
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <StudentName student={s.student} />
        </div>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {phase && <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${PHASE_STYLE[phase]}`}>{PHASE_LABEL[phase]}</span>}
          {s.status === "EXTRA" && <span className="rounded bg-sky-100 px-1.5 py-0.5 text-xs font-semibold text-sky-800">보강·추가{s.note && ` · ${s.note}`}</span>}
        </div>
      </div>
      <div className="min-w-0 flex-1">
        {cancelled ? (
          <CancelledNote note={s.note} />
        ) : deferred ? (
          <p className="text-sm text-slate-500">
            이날 시험은 {formatDateKey(deferred)} 수업 시험을 채점·승인한 뒤에 정해집니다.
          </p>
        ) : done ? (
          <p className="flex items-center gap-1.5 text-sm font-medium text-emerald-700">
            <CheckCircle2 className="size-4" aria-hidden /> 채점·승인 완료 · 다음 시험은 {formatDateKey(done)} 수업용으로 준비됐습니다
          </p>
        ) : (
          <TaskBlock student={s.student} phase={phase} />
        )}
      </div>
    </li>
  );
}
