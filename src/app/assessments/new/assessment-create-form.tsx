"use client";

import { useActionState, useMemo, useState } from "react";
import { Calculator, Plus, Trash2 } from "lucide-react";
import { createAssessment } from "../actions";
import { DOMAINS, DOMAIN_LABEL, MINUTES_INPUT_MAX, N_BUFFER, N_CORE_INPUT_MAX, N_CORE_MIN, type Domain } from "@/lib/domain";
import { mixTotal, type DifficultyMix, type FormState } from "@/lib/assessment-input";
import type { CurriculumOption, getAssessmentSetup } from "@/lib/queries";
import { DOMAIN_STYLE } from "@/lib/ui";
import { planTest, type NCoreInput, type ReviewCandidate } from "@/lib/engine/prescribe";

/** 영역별 §3.3 엔진 입력 (시험 시간 제외) */
export type EngineInputs = Omit<NCoreInput, "minutes"> & { candidates: ReviewCandidate[]; weakness: { any: boolean; high: boolean } };

type Setup = NonNullable<Awaited<ReturnType<typeof getAssessmentSetup>>>;
type ReviewRow = DifficultyMix & { key: number; nodeId: string };

const NODE_KEY: Record<Domain, "algebraNode" | "geometryNode" | "statisticsNode"> = {
  ALGEBRA: "algebraNode",
  GEOMETRY: "geometryNode",
  STATISTICS: "statisticsNode",
};

let rowKey = 0;

/** §3.3·§3.7 엔진 추천 구성 */
function enginePlan(engine: Partial<Record<Domain, EngineInputs>>, domain: Domain | undefined, minutes: number) {
  const input = domain ? engine[domain] : undefined;
  if (!input || !(minutes >= 5)) return null;
  const p = planTest({ ...input, minutes });
  return {
    nCore: p.nCore,
    tExpected: p.tExpected,
    review: p.review.map((r) => ({ key: ++rowKey, nodeId: r.nodeId, low: r.low, mid: r.mid, high: r.high })),
    current: p.current,
  };
}

export function AssessmentCreateForm({
  student,
  options,
  engine,
}: {
  student: Setup;
  options: Record<Domain, CurriculumOption[]>;
  engine: Partial<Record<Domain, EngineInputs>>;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(createAssessment, {});
  const available = DOMAINS.filter((d) => student[NODE_KEY[d]]);

  const [domain, setDomain] = useState<Domain | undefined>(available[0]);
  // 기본 풀이 시간 = 학생 수업 시간 (§3.7, 개념 설명이 필요한 날은 선생님이 30분 줄인다)
  const [minutes, setMinutes] = useState(student.classMinutes);
  const [suggestion, setSuggestion] = useState(() => enginePlan(engine, available[0], student.classMinutes));
  const [review, setReview] = useState<ReviewRow[]>(() => suggestion?.review ?? []);
  const [current, setCurrent] = useState<DifficultyMix>(() => suggestion?.current ?? { low: 2, mid: 5, high: 2 });

  function applyEngine(d: Domain | undefined, m: number) {
    const plan = enginePlan(engine, d, m);
    setSuggestion(plan);
    if (plan) {
      setReview(plan.review);
      setCurrent(plan.current);
    }
  }

  const nReview = review.reduce((s, r) => s + mixTotal(r), 0);
  const nCurrent = mixTotal(current);
  const nCore = nReview + nCurrent;
  const reviewRatio = nCore ? nReview / nCore : 0;

  const payload = useMemo(
    () => JSON.stringify({ studentId: student.id, domain, allocatedMinutes: minutes, review: review.map((r) => ({ nodeId: r.nodeId, low: r.low, mid: r.mid, high: r.high })), current }),
    [student.id, domain, minutes, review, current],
  );

  if (!domain) {
    return (
      <p className="rounded-xl bg-white p-6 text-sm text-slate-600 shadow-sm ring-1 ring-slate-200">
        이 학생은 진도가 설정된 영역이 없습니다. 학생 프로필에서 시작 진도를 먼저 정해 주세요.
      </p>
    );
  }
  const target = student[NODE_KEY[domain]]!;

  function chooseDomain(d: Domain) {
    setDomain(d);
    applyEngine(d, minutes);
  }

  const errors = state.fieldErrors ?? {};
  const allErrors = Object.values(errors).flat();

  return (
    <form action={formAction} className="space-y-6">
      <input type="hidden" name="payload" value={payload} />
      {(state.message || allErrors.length > 0) && (
        <div role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 ring-1 ring-red-200">
          <p>{state.message}</p>
          {allErrors.length > 0 && (
            <ul className="mt-1 list-disc pl-5">
              {allErrors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <section className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <h2 className="text-base font-semibold text-slate-900">오늘 시험 영역</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="시험 영역">
          {available.map((d) => {
            const node = student[NODE_KEY[d]]!;
            const on = d === domain;
            return (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => chooseDomain(d)}
                className={`rounded-lg p-3 text-left ring-1 transition ${on ? "bg-indigo-50 ring-2 ring-indigo-500" : "bg-white ring-slate-200 hover:ring-slate-300"}`}
              >
                <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ring-1 ${DOMAIN_STYLE[d].badge}`}>{DOMAIN_LABEL[d]}</span>
                <span className="mt-2 block text-xs text-slate-500">{node.gradeLevel}</span>
                <span className="block text-sm font-medium text-slate-900">{node.unitName}</span>
              </button>
            );
          })}
        </div>
        <label className="mt-4 flex items-center gap-2 text-sm text-slate-700">
          풀이 시간
          <input
            type="number"
            min={5}
            max={MINUTES_INPUT_MAX}
            value={minutes}
            onChange={(e) => {
              const m = Number(e.target.value);
              setMinutes(m);
              applyEngine(domain, m);
            }}
            className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-right focus:border-indigo-500 focus:outline-none"
          />
          분<span className="text-xs text-slate-400">(수업 {student.classMinutes}분 기준 · 1:1 개념 설명하는 날은 30분 줄이세요)</span>
        </label>
        {suggestion && (
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-indigo-50 px-3 py-2 text-sm text-indigo-900 ring-1 ring-indigo-200">
            <Calculator className="size-4" aria-hidden />
            <span>
              엔진 추천: 핵심 <b className="tabular-nums">{suggestion.nCore}</b>문항 + 버퍼 {N_BUFFER} (문항당 예상 {Math.round(suggestion.tExpected)}초)
            </span>
            <button
              type="button"
              onClick={() => applyEngine(domain, minutes)}
              className="rounded-md px-2 py-1 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-300 hover:bg-white"
            >
              엔진 추천값으로 다시 채우기
            </button>
          </div>
        )}
      </section>

      <section className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">① 복습 구간</h2>
            <p className="mt-1 text-sm text-slate-500">약점 대기열 단원이 먼저 채워집니다. 권장 비율은 핵심 문항의 20~30%입니다.</p>
          </div>
          <button
            type="button"
            onClick={() => setReview((r) => [...r, { key: ++rowKey, nodeId: "", low: 0, mid: 2, high: 0 }])}
            disabled={review.length >= 6}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-sm text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-50"
          >
            <Plus className="size-4" aria-hidden /> 복습 단원 추가
          </button>
        </div>
        {review.length === 0 && <p className="mt-4 text-sm text-slate-400">복습 문항 없음</p>}
        <ul className="mt-4 space-y-3">
          {review.map((row, i) => (
            <li key={row.key} className="flex flex-wrap items-end gap-3">
              <label className="min-w-64 flex-1 text-xs text-slate-500">
                복습 단원 {i + 1}
                <select
                  value={row.nodeId}
                  onChange={(e) => setReview((rs) => rs.map((r) => (r.key === row.key ? { ...r, nodeId: e.target.value } : r)))}
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">단원 선택</option>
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
              <MixInputs value={row} onChange={(m) => setReview((rs) => rs.map((r) => (r.key === row.key ? { ...r, ...m } : r)))} label={`복습 단원 ${i + 1}`} />
              <button
                type="button"
                onClick={() => setReview((rs) => rs.filter((r) => r.key !== row.key))}
                aria-label={`복습 단원 ${i + 1} 삭제`}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-50 hover:text-red-600"
              >
                <Trash2 className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <h2 className="text-base font-semibold text-slate-900">② 현 진도 구간</h2>
        <p className="mt-1 text-sm text-slate-500">
          {target.gradeLevel} · {target.unitName}
        </p>
        <div className="mt-3">
          <MixInputs value={current} onChange={(m) => setCurrent((c) => ({ ...c, ...m }))} label="현 진도" />
        </div>
      </section>

      <section className="rounded-xl bg-slate-50 p-6 ring-1 ring-slate-200">
        <h2 className="text-base font-semibold text-slate-900">③ 조기 종료 방지 버퍼 (고정)</h2>
        <p className="mt-1 text-sm text-slate-600">
          현 진도 단원 <b>상 {N_BUFFER}문항</b>을 마지막에 배치합니다. 버퍼 결과는 버퍼 소화력(w_stretch)에만 반영됩니다.
        </p>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <p className="text-sm text-slate-700">
          총 <b className="tabular-nums">{nCore + N_BUFFER}</b>문항 = 복습 <b className="tabular-nums">{nReview}</b> + 현 진도 <b className="tabular-nums">{nCurrent}</b> + 버퍼 {N_BUFFER}
          <span className="ml-2 text-slate-500">
            · 핵심 {nCore}문항 (복습 {Math.round(reviewRatio * 100)}%)
          </span>
          {(nCore < N_CORE_MIN || nCore > N_CORE_INPUT_MAX) && <span className="ml-2 text-red-600">핵심 문항은 {N_CORE_MIN}~{N_CORE_INPUT_MAX}개</span>}
          {nCore >= N_CORE_MIN && nReview > 0 && (reviewRatio < 0.2 || reviewRatio > 0.3) && (
            <span className="ml-2 text-amber-600">권장 복습 비율(20~30%) 밖</span>
          )}
        </p>
        <button
          type="submit"
          disabled={pending || nCore < N_CORE_MIN || nCore > N_CORE_INPUT_MAX}
          className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 disabled:opacity-60"
        >
          {pending ? "만드는 중…" : "시험 만들고 채점하러 가기"}
        </button>
      </div>
    </form>
  );
}

function MixInputs({ value, onChange, label }: { value: DifficultyMix; onChange: (m: Partial<DifficultyMix>) => void; label: string }) {
  const fields = [
    ["low", "하"],
    ["mid", "중"],
    ["high", "상"],
  ] as const;
  return (
    <div className="flex gap-2">
      {fields.map(([k, name]) => (
        <label key={k} className="text-xs text-slate-500">
          {name}
          <input
            type="number"
            min={0}
            max={30}
            value={value[k]}
            aria-label={`${label} ${name} 문항 수`}
            onChange={(e) => onChange({ [k]: Math.max(0, Math.min(30, Math.trunc(Number(e.target.value) || 0))) })}
            className="mt-1 block w-16 rounded-lg border border-slate-300 px-2 py-1.5 text-right text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none"
          />
        </label>
      ))}
    </div>
  );
}
