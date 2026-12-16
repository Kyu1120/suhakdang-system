"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { CheckCheck } from "lucide-react";
import { approveRoutine } from "./assessments/prescription-actions";
import type { FormState } from "@/lib/assessment-input";

export type RoutineItem = {
  id: string;
  studentName: string;
  unit: string;
  decision: string;
  next: string;
  score: string;
};

/** 무난한 처방 한 번에 승인 (§3.12): 기본으로 모두 체크, 빼고 싶은 것만 체크를 푼다 */
export function BulkApprove({ items }: { items: RoutineItem[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(approveRoutine, {});
  const [off, setOff] = useState<string[]>([]);
  const chosen = items.filter((it) => !off.includes(it.id));
  return (
    <form action={action} className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-emerald-200">
      {state.message && (
        <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-200">
          {state.message}
        </p>
      )}
      <ul className="divide-y divide-slate-100">
        {items.map((it) => {
          const on = !off.includes(it.id);
          return (
            <li key={it.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
              <input
                type="checkbox"
                name="assessmentId"
                value={it.id}
                checked={on}
                onChange={() => setOff((o) => (on ? [...o, it.id] : o.filter((x) => x !== it.id)))}
                aria-label={`${it.studentName} 처방 승인에 포함`}
                className="size-4 accent-emerald-600"
              />
              <span className="font-medium text-slate-900">{it.studentName}</span>
              <span className="text-slate-600">
                {it.unit} · 성취도 {it.score}
              </span>
              <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-semibold text-emerald-800">{it.decision}</span>
              <span className="text-slate-500">→ {it.next}</span>
              <Link href={`/assessments/${it.id}/result`} className="ml-auto text-xs text-indigo-600 hover:text-indigo-500">
                자세히
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500">승인하면 처방전 그대로 진도가 바뀌고 다음 시험이 만들어집니다. 오답 학습지는 처방전 설정(기본 같은 문제)대로 냅니다.</p>
        <button
          type="submit"
          disabled={pending || chosen.length === 0}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-500 disabled:opacity-60"
        >
          <CheckCheck className="size-4" aria-hidden /> {pending ? "승인하는 중…" : `선택한 처방 ${chosen.length}개 모두 승인`}
        </button>
      </div>
    </form>
  );
}
