"use client";

import { useActionState, useState } from "react";
import { KeyRound, SlidersHorizontal } from "lucide-react";
import { adjustStudentWeights, type AdjustState } from "../actions";
import { WEIGHT_BOUNDS, WEIGHT_META, type WeightKey } from "@/lib/domain";

/** 가중치 보정 — 원장 PIN + 사유 필수 (2026-12-15 결정) */
export function WeightAdjustForm({ studentId, values }: { studentId: string; values: Record<WeightKey, number> }) {
  const [state, action, pending] = useActionState<AdjustState, FormData>(adjustStudentWeights.bind(null, studentId), {});
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-4 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-600 ring-1 ring-slate-300 hover:bg-slate-50"
      >
        <SlidersHorizontal className="size-3.5" aria-hidden /> 가중치 보정 (원장 PIN 필요)
      </button>
    );
  }
  return (
    <form action={action} className="mt-4 space-y-3 rounded-lg bg-slate-50 p-4 ring-1 ring-slate-200">
      <p className="text-xs text-slate-600">
        바꿀 값만 고치세요. 보정한 학습 가중치는 시험으로 확인되지 않은 값이라 sigma를 0.60 이상으로 올려 다음 시험 결과가 빨리 반영되게 합니다. 승인 대기 중인 처방전은 다시 생성해야 확정할 수
        있습니다.
      </p>
      <div className="grid gap-2 sm:grid-cols-3">
        {WEIGHT_META.map((m) => (
          <label key={m.key} className="text-xs text-slate-600">
            {m.label}
            <input
              name={m.key}
              type="number"
              step={m.key === "maxRetryLimit" ? 1 : "any"}
              min={WEIGHT_BOUNDS[m.key][0]}
              max={WEIGHT_BOUNDS[m.key][1]}
              defaultValue={m.key === "maxRetryLimit" ? values[m.key] : Number(values[m.key].toFixed(3))}
              className="mt-0.5 block w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-right text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
            />
          </label>
        ))}
      </div>
      <label className="block text-xs text-slate-600">
        보정 사유 <span className="text-slate-400">(필수 · 기록에 남습니다)</span>
        <input
          name="reason"
          required
          maxLength={200}
          placeholder="예: 채점 실수로 대수 개념력이 낮게 반영됨 (12/15 시험 X 3개 잘못 입력)"
          className="mt-0.5 block w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
        />
      </label>
      <label className="flex items-center gap-2 text-xs text-slate-600">
        <KeyRound className="size-3.5" aria-hidden /> 원장 PIN
        <input
          name="pin"
          type="password"
          required
          autoComplete="off"
          className="w-32 rounded-md border border-slate-300 bg-white px-2 py-1 text-sm focus:border-indigo-500 focus:outline-none"
        />
      </label>
      {state.message && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-200">
          {state.message}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60">
          {pending ? "저장 중…" : "보정 저장"}
        </button>
        <button type="button" disabled={pending} onClick={() => setOpen(false)} className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-700 ring-1 ring-slate-300">
          닫기
        </button>
      </div>
    </form>
  );
}
