"use client";

import { useActionState, useState } from "react";
import { CalendarPlus, Save } from "lucide-react";
import { addScheduleChange, saveWeeklySchedule, type ScheduleFormState } from "../schedule-actions";
import { SCHEDULE_CHANGE_KINDS, SCHEDULE_CHANGE_LABEL, WEEKDAY_LABEL, WEEKDAY_ORDER, addMinutes, type ScheduleChangeKind } from "@/lib/schedule";

/** 매주 고정 수업: 요일 체크 + 시작 시각. 끝 시각은 수업 시간으로 계산해 보여 준다 */
export function WeeklyScheduleForm({
  studentId,
  classMinutes,
  slots,
}: {
  studentId: string;
  classMinutes: number;
  slots: { weekday: number; startTime: string }[];
}) {
  const [state, action, pending] = useActionState<ScheduleFormState, FormData>(saveWeeklySchedule.bind(null, studentId), {});
  const [days, setDays] = useState(() => Object.fromEntries(slots.map((s) => [s.weekday, s.startTime])) as Record<number, string>);
  const [checked, setChecked] = useState(() => new Set(slots.map((s) => s.weekday)));

  return (
    <form action={action} className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {WEEKDAY_ORDER.map((w) => {
          const on = checked.has(w);
          const time = days[w] ?? "16:00";
          return (
            <div key={w} className={`rounded-lg p-2 ring-1 ${on ? "bg-indigo-50 ring-indigo-300" : "bg-white ring-slate-200"}`}>
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                <input
                  type="checkbox"
                  name={`day-${w}`}
                  checked={on}
                  onChange={(e) =>
                    setChecked((prev) => {
                      const next = new Set(prev);
                      if (e.target.checked) next.add(w);
                      else next.delete(w);
                      return next;
                    })
                  }
                  className="size-4 accent-indigo-600"
                />
                {WEEKDAY_LABEL[w]}요일
              </label>
              <input
                type="time"
                name={`time-${w}`}
                value={time}
                disabled={!on}
                step={300}
                aria-label={`${WEEKDAY_LABEL[w]}요일 시작 시각`}
                onChange={(e) => setDays((d) => ({ ...d, [w]: e.target.value }))}
                className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1 text-sm tabular-nums disabled:bg-slate-50 disabled:text-slate-300"
              />
              {on && <p className="mt-1 text-xs text-slate-500">~ {addMinutes(time, classMinutes)}</p>}
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
        >
          <Save className="size-4" aria-hidden /> {pending ? "저장하는 중…" : "매주 일정 저장"}
        </button>
        <span className="text-xs text-slate-500">끝 시각 = 시작 + 수업 시간 {classMinutes}분</span>
        {state.message && (
          <span role="alert" className="text-sm text-red-700">
            {state.message}
          </span>
        )}
      </div>
    </form>
  );
}

/** 날짜별 예외 추가: 결석·휴강 / 보강·추가 수업. 시간 변경은 결석 + 보강 두 줄로 적는다 */
export function ScheduleChangeForm({ studentId, today }: { studentId: string; today: string }) {
  const [state, action, pending] = useActionState<ScheduleFormState, FormData>(addScheduleChange.bind(null, studentId), {});
  const [kind, setKind] = useState<ScheduleChangeKind>("CANCEL");
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <label className="text-xs text-slate-500">
        날짜
        <input type="date" name="date" defaultValue={today} required className="mt-1 block rounded-md border border-slate-300 px-2 py-1 text-sm" />
      </label>
      <fieldset className="text-xs text-slate-500">
        <legend>종류</legend>
        <div className="mt-1 flex gap-3">
          {SCHEDULE_CHANGE_KINDS.map((k) => (
            <label key={k} className="flex items-center gap-1 text-sm text-slate-700">
              <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="size-4 accent-indigo-600" />
              {SCHEDULE_CHANGE_LABEL[k]}
            </label>
          ))}
        </div>
      </fieldset>
      {kind === "EXTRA" && (
        <label className="text-xs text-slate-500">
          시작 시각
          <input type="time" name="startTime" defaultValue="16:00" step={300} required className="mt-1 block rounded-md border border-slate-300 px-2 py-1 text-sm" />
        </label>
      )}
      <label className="min-w-48 flex-1 text-xs text-slate-500">
        메모 (선택)
        <input name="note" maxLength={100} placeholder="예: 감기, 학교 시험 기간" className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1 text-sm" />
      </label>
      <button
        type="submit"
        disabled={pending}
        className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold text-indigo-700 ring-1 ring-indigo-300 hover:bg-indigo-50 disabled:opacity-60"
      >
        <CalendarPlus className="size-4" aria-hidden /> 추가
      </button>
      {state.message && (
        <p role="alert" className="w-full text-sm text-red-700">
          {state.message}
        </p>
      )}
    </form>
  );
}
