"use client";

import { useActionState } from "react";
import { CalendarOff } from "lucide-react";
import { addHoliday, type HolidayFormState } from "./actions";

/** 학원 휴무일 추가 폼 */
export function HolidayForm({ defaultDate }: { defaultDate: string }) {
  const [state, action, pending] = useActionState<HolidayFormState, FormData>(addHoliday, {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <label className="text-xs text-slate-500">
        날짜
        <input type="date" name="date" defaultValue={defaultDate} required className="mt-1 block rounded-md border border-slate-300 px-2 py-1 text-sm" />
      </label>
      <label className="min-w-48 flex-1 text-xs text-slate-500">
        사유 (선택)
        <input name="note" maxLength={50} placeholder="예: 설날, 여름 방학" className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1 text-sm" />
      </label>
      <button
        type="submit"
        disabled={pending}
        className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold text-amber-800 ring-1 ring-amber-300 hover:bg-amber-50 disabled:opacity-60"
      >
        <CalendarOff className="size-4" aria-hidden /> 휴무일로 지정
      </button>
      {state.message && (
        <p role="alert" className="w-full text-sm text-red-700">
          {state.message}
        </p>
      )}
    </form>
  );
}
