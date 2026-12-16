"use client";

import { useActionState, useState } from "react";
import { Check, PencilLine, RefreshCw } from "lucide-react";
import { approvePrescription, modifyPrescription, regeneratePrescription } from "../../prescription-actions";
import type { FormState } from "@/lib/assessment-input";
import { CONCEPT_EXPLANATION_MINUTES, DOMAINS, DOMAIN_LABEL, MINUTES_INPUT_MAX, N_CORE_INPUT_MAX, N_CORE_MIN, type Domain } from "@/lib/domain";
import { solvingMinutes, type Decision } from "@/lib/engine/prescribe";
import { DECISION_LABEL, WRONG_MODES, WRONG_MODE_LABEL, type WrongMode } from "@/lib/prescription-labels";
import type { CurriculumOption } from "@/lib/queries";

export type ApprovalDefaults = {
  decision: Decision;
  testTargetNodeId: string;
  needsConceptExplanation: boolean;
  /** 처방전의 풀이 시간(분) */
  minutes: number;
  /** 학생 수업 시간(분) */
  classMinutes: number;
  /** 수업 앞 오답 복습 시간(분, 0 또는 15) */
  reviewMinutes: number;
  nCore: number;
  /** 해소 예정 약점 단원 (기본 체크) */
  resolve: { id: string; unitName: string; gradeLevel: string; score: number }[];
  /** 오답 출제 방식 (같은 문제 / 쌍둥이) */
  wrongMode: WrongMode;
  /** 오답 복습 시간에 다시 풀 지난 시험 문항 수 (0이면 선택지를 숨긴다) */
  wrongCount: number;
};

export function ApprovalPanel({
  assessmentId,
  defaults,
  allowed,
  suggestions,
  options,
}: {
  assessmentId: string;
  defaults: ApprovalDefaults;
  allowed: Decision[];
  /** 판정을 바꿨을 때 자동으로 고를 다음 시험 단원 */
  suggestions: Record<Decision, string>;
  options: Record<Domain, CurriculumOption[]>;
}) {
  const [approveState, approveAction, approving] = useActionState<FormState, FormData>(approvePrescription, {});
  const [regenState, regenAction, regenerating] = useActionState<FormState, FormData>(regeneratePrescription, {});
  const [modifyState, modifyAction, modifying] = useActionState<FormState, FormData>(modifyPrescription, {});
  const [editing, setEditing] = useState(false);
  const [decision, setDecision] = useState(defaults.decision);
  const [target, setTarget] = useState(defaults.testTargetNodeId);
  const [minutes, setMinutes] = useState(defaults.minutes);
  // 풀이 시간이 바뀌면 문항 수 칸을 비워 새 풀이 시간으로 다시 계산되게 한다 (§3.7)
  const [nCore, setNCore] = useState(String(defaults.nCore));
  // 오답 출제 방식은 [승인]과 [수정] 모두에 쓰인다 (메모 없이 승인 때도 고를 수 있게)
  const [wrongMode, setWrongMode] = useState<WrongMode>(defaults.wrongMode);

  const busy = approving || regenerating || modifying;
  const message = approveState.message ?? regenState.message ?? modifyState.message;
  const fieldErrors = Object.values(modifyState.fieldErrors ?? {}).flat();

  return (
    <section aria-label="처방전 승인" className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
      <h2 className="text-base font-semibold text-slate-900">선생님 확정</h2>
      <p className="mt-1 text-sm text-slate-500">
        승인하면 진도와 보충 횟수가 바뀌고, 위 세팅대로 다음 시험이 바로 만들어집니다. 수정하면 남긴 한 줄 메모가 이 학생의 다음 AI 처방에 반영됩니다.
      </p>
      {(message || fieldErrors.length > 0) && (
        <div role="alert" className="mt-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 ring-1 ring-red-200">
          {message && <p>{message}</p>}
          {fieldErrors.length > 0 && (
            <ul className="list-disc pl-5">
              {fieldErrors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {defaults.wrongCount > 0 && (
        <fieldset className="mt-4 flex flex-wrap items-center gap-4 text-sm text-slate-700">
          <legend className="sr-only">오답 출제 방식</legend>
          <span className="text-slate-500">오답 복습 학습지 {defaults.wrongCount}문항을</span>
          {WRONG_MODES.map((m) => (
            <label key={m} className="flex items-center gap-1.5">
              <input type="radio" name="wrongModeChoice" value={m} checked={wrongMode === m} onChange={() => setWrongMode(m)} className="size-4 accent-indigo-600" />
              {WRONG_MODE_LABEL[m]}
            </label>
          ))}
          <span className="text-slate-500">로 출제</span>
        </fieldset>
      )}

      <div className="mt-4 flex flex-wrap gap-3">
        <form action={approveAction}>
          <input type="hidden" name="assessmentId" value={assessmentId} />
          <input type="hidden" name="wrongMode" value={wrongMode} />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 disabled:opacity-60"
          >
            <Check className="size-4" aria-hidden /> {approving ? "확정하는 중…" : "승인하여 다음 진도 확정"}
          </button>
        </form>
        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
          aria-expanded={editing}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-60"
        >
          <PencilLine className="size-4" aria-hidden /> 진도/처방 수정
        </button>
        <form action={regenAction}>
          <input type="hidden" name="assessmentId" value={assessmentId} />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm text-slate-600 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`size-4 ${regenerating ? "animate-spin" : ""}`} aria-hidden /> {regenerating ? "다시 만드는 중…" : "처방전 다시 생성"}
          </button>
        </form>
      </div>

      {editing && (
        <form action={modifyAction} className="mt-5 space-y-4 border-t border-slate-100 pt-5">
          <input type="hidden" name="assessmentId" value={assessmentId} />
          <input type="hidden" name="wrongMode" value={wrongMode} />
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm text-slate-700">
              진도 판정
              <select
                name="decision"
                value={decision}
                onChange={(e) => {
                  const d = e.target.value as Decision;
                  setDecision(d);
                  setTarget(suggestions[d]);
                }}
                className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              >
                {allowed.map((d) => (
                  <option key={d} value={d}>
                    {DECISION_LABEL[d]}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm text-slate-700">
              다음 시험 단원 {(decision === "ADVANCE" || decision === "CONDITIONAL") && <span className="text-xs text-slate-400">(진도도 이 단원으로 이동)</span>}
              <select
                name="testTargetNodeId"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              >
                {DOMAINS.map((d) => (
                  <optgroup key={d} label={DOMAIN_LABEL[d]}>
                    {options[d].map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.gradeLevel} · {o.unitName}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <label className="text-sm text-slate-700">
              본 시험 풀이 시간 (분) <span className="text-xs text-slate-400">(수업 {defaults.classMinutes}분{defaults.reviewMinutes > 0 && ` − 오답 복습 ${defaults.reviewMinutes}분`} · 개념 설명 체크 시 −{CONCEPT_EXPLANATION_MINUTES}분)</span>
              <input
                name="minutes"
                type="number"
                min={5}
                max={MINUTES_INPUT_MAX}
                value={minutes}
                onChange={(e) => {
                  setMinutes(Number(e.target.value));
                  setNCore("");
                }}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </label>
            <label className="text-sm text-slate-700">
              문항 수 N_core <span className="text-xs text-slate-400">({N_CORE_MIN} 이상, 비우면 풀이 시간으로 자동 계산)</span>
              <input
                name="nCore"
                type="number"
                min={N_CORE_MIN}
                max={N_CORE_INPUT_MAX}
                value={nCore}
                onChange={(e) => setNCore(e.target.value)}
                placeholder="풀이 시간으로 자동 계산"
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </label>
          </div>
          {defaults.resolve.length > 0 && (
            <fieldset className="rounded-lg bg-emerald-50 px-3 py-2 ring-1 ring-emerald-200">
              <legend className="px-1 text-xs font-semibold text-emerald-800">약점 해소 확정 (체크 해제하면 대기열에 남아 맨 뒤로)</legend>
              {defaults.resolve.map((w) => (
                <label key={w.id} className="mt-1 flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" name="resolveIds" value={w.id} defaultChecked className="size-4 accent-emerald-600" />
                  <span className="text-xs text-slate-400">{w.gradeLevel}</span> {w.unitName}
                  <span className="text-xs text-slate-500">(이번 {Math.round(w.score * 100)}%)</span>
                </label>
              ))}
            </fieldset>
          )}
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              name="needsConceptExplanation"
              defaultChecked={defaults.needsConceptExplanation}
              // 개념 설명 날은 풀이 시간이 30분 줄어든다 (§3.7)
              onChange={(e) => {
                setMinutes(solvingMinutes(defaults.classMinutes, e.target.checked, defaults.reviewMinutes));
                setNCore("");
              }}
              className="size-4 accent-violet-600"
            />
            다음 수업에 1:1 개념 설명 필요 <span className="text-xs text-slate-400">(풀이 시간 −{CONCEPT_EXPLANATION_MINUTES}분)</span>
          </label>
          <label className="block text-sm text-slate-700">
            한 줄 피드백 메모 <span className="text-xs text-slate-400">(필수 · 다음 AI 처방에 그대로 전달됩니다)</span>
            <input
              name="note"
              maxLength={200}
              required
              placeholder="예: 연립방정식은 속도보다 식 세우기가 문제라 문항 수를 줄이고 개념 설명부터"
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-slate-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-60"
          >
            {modifying ? "저장하는 중…" : "수정 내용으로 확정하고 피드백 저장"}
          </button>
        </form>
      )}
    </section>
  );
}

/** 처방전이 아직 없는 채점 완료 시험 (처방 기능 이전에 채점했거나 생성 중 DB 오류) */
export function GenerateOnly({ assessmentId }: { assessmentId: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(regeneratePrescription, {});
  return (
    <section className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
      <p className="text-sm text-slate-600">이 시험에는 아직 처방전이 없습니다.</p>
      {state.message && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {state.message}
        </p>
      )}
      <form action={action} className="mt-3">
        <input type="hidden" name="assessmentId" value={assessmentId} />
        <button type="submit" disabled={pending} className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60">
          {pending ? "만드는 중…" : "처방전 생성"}
        </button>
      </form>
    </section>
  );
}
