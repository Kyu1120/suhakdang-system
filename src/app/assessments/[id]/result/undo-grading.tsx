"use client";

import { useActionState, useState } from "react";
import { Undo2 } from "lucide-react";
import { undoGrading } from "../../actions";
import type { FormState } from "@/lib/assessment-input";

/** [채점 취소] — 승인 전, 이 학생의 가장 최근 채점만 (§3.6) */
export function UndoGrading({ assessmentId }: { assessmentId: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(undoGrading, {});
  const [open, setOpen] = useState(false);
  return (
    <section aria-label="채점 취소" className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
          <Undo2 className="size-4" aria-hidden /> 채점을 잘못했나요? 채점 취소하고 다시 채점하기
        </button>
      ) : (
        <form action={action} className="space-y-2">
          <input type="hidden" name="assessmentId" value={assessmentId} />
          <p className="text-sm text-slate-700">
            이 채점으로 바뀐 가중치·sigma·단원 숙련도·약점 대기열을 모두 채점 전으로 되돌리고, 이 처방전은 버립니다. 시험은 다시 채점할 수 있는 상태가 됩니다.
          </p>
          {state.message && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-200">
              {state.message}
            </p>
          )}
          <div className="flex gap-2">
            <button type="submit" disabled={pending} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-500 disabled:opacity-60">
              {pending ? "되돌리는 중…" : "채점 취소"}
            </button>
            <button type="button" disabled={pending} onClick={() => setOpen(false)} className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-700 ring-1 ring-slate-300">
              그만두기
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
