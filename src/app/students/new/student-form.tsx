"use client";

import { useActionState, useState } from "react";
import { Plus, RotateCcw, X } from "lucide-react";
import { createStudent } from "../actions";
import { DOMAINS, DOMAIN_LABEL, GRADES, INTUITION_TAG_PRESETS, LEARNED_WEIGHT_KEYS, SIGMA_BOUNDS, SIGMA_KEY_OF, WEIGHT_BOUNDS, WEIGHT_META, type Domain, type LearnedWeightKey, type WeightKey, DEFAULT_CLASS_MINUTES, MINUTES_INPUT_MAX } from "@/lib/domain";
import { INITIAL_SIGMAS, INITIAL_WEIGHTS, type StudentFormState } from "@/lib/student-input";
import type { CurriculumOption } from "@/lib/queries";
import { DOMAIN_STYLE } from "@/lib/ui";

const NODE_FIELD: Record<Domain, "algebraNodeId" | "geometryNodeId" | "statisticsNodeId"> = {
  ALGEBRA: "algebraNodeId",
  GEOMETRY: "geometryNodeId",
  STATISTICS: "statisticsNodeId",
};

/** 학년을 고르면 각 영역에서 그 학년의 첫 소단원을 시작 진도로 제안한다 (선생님이 바꿀 수 있음). */
function firstNodeOfGrade(options: CurriculumOption[], grade: string) {
  return options.find((o) => o.gradeLevel.startsWith(`${grade}-`))?.id ?? "";
}

function groupByGrade(options: CurriculumOption[]) {
  const groups = new Map<string, CurriculumOption[]>();
  for (const o of options) groups.set(o.gradeLevel, [...(groups.get(o.gradeLevel) ?? []), o]);
  return [...groups.entries()];
}

export function StudentForm({ options }: { options: Record<Domain, CurriculumOption[]> }) {
  const [state, formAction, pending] = useActionState<StudentFormState, FormData>(createStudent, {});
  const errors = state.fieldErrors ?? {};

  const [name, setName] = useState("");
  const [grade, setGrade] = useState<string>(GRADES[0]);
  const [nodes, setNodes] = useState<Record<Domain, string>>(() => ({
    ALGEBRA: firstNodeOfGrade(options.ALGEBRA, GRADES[0]),
    GEOMETRY: firstNodeOfGrade(options.GEOMETRY, GRADES[0]),
    STATISTICS: firstNodeOfGrade(options.STATISTICS, GRADES[0]),
  }));
  const [tags, setTags] = useState<string[]>([]);
  const [customTag, setCustomTag] = useState("");
  const [note, setNote] = useState("");
  const [weights, setWeights] = useState<Record<WeightKey, number>>(INITIAL_WEIGHTS);
  const [sigmas, setSigmas] = useState<Record<LearnedWeightKey, number>>(INITIAL_SIGMAS);

  function changeGrade(g: string) {
    setGrade(g);
    setNodes({
      ALGEBRA: firstNodeOfGrade(options.ALGEBRA, g),
      GEOMETRY: firstNodeOfGrade(options.GEOMETRY, g),
      STATISTICS: firstNodeOfGrade(options.STATISTICS, g),
    });
  }

  function toggleTag(tag: string) {
    setTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  }

  function addCustomTag() {
    const raw = customTag.trim().replace(/\s+/g, "");
    if (!raw) return;
    const tag = raw.startsWith("#") ? raw : `#${raw}`;
    setTags((prev) => (prev.includes(tag) ? prev : [...prev, tag]));
    setCustomTag("");
  }

  function resetWeights() {
    setWeights(INITIAL_WEIGHTS);
    setSigmas(INITIAL_SIGMAS);
  }

  const customTags = tags.filter((t) => !(INTUITION_TAG_PRESETS as readonly string[]).includes(t));

  return (
    <form action={formAction} className="space-y-6">
      {state.message && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 ring-1 ring-red-200">
          {state.message}
        </p>
      )}

      {/* 1. 기본 정보 */}
      <Section title="기본 정보">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="이름" htmlFor="name" errors={errors.name}>
            <input
              id="name"
              name="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={30}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              placeholder="예: 김수학"
            />
          </Field>
          <Field label="학년" htmlFor="grade" errors={errors.grade}>
            <select
              id="grade"
              name="grade"
              value={grade}
              onChange={(e) => changeGrade(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            >
              {GRADES.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </Field>
          <Field label="수업 시간 (분) — 이 시간 동안 풀 수 있는 만큼 문항 수를 정합니다" htmlFor="classMinutes" errors={errors.classMinutes}>
            <input
              id="classMinutes"
              name="classMinutes"
              type="number"
              min={30}
              max={MINUTES_INPUT_MAX}
              step={10}
              defaultValue={DEFAULT_CLASS_MINUTES}
              required
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </Field>
        </div>
      </Section>

      {/* 2. 시작 진도 */}
      <Section title="영역별 시작 진도" hint="학년을 바꾸면 그 학년의 첫 단원이 자동으로 골라집니다. 실제 진도에 맞게 바꿔 주세요.">
        <div className="grid gap-4 md:grid-cols-3">
          {DOMAINS.map((d) => (
            <Field key={d} label={`${DOMAIN_LABEL[d]} 진도`} htmlFor={NODE_FIELD[d]} errors={errors[NODE_FIELD[d]]}>
              <select
                id={NODE_FIELD[d]}
                name={NODE_FIELD[d]}
                value={nodes[d]}
                onChange={(e) => setNodes((prev) => ({ ...prev, [d]: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              >
                <option value="">아직 시작 안 함 (미설정)</option>
                {groupByGrade(options[d]).map(([gradeLevel, items]) => (
                  <optgroup key={gradeLevel} label={gradeLevel}>
                    {items.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.chapterName} · {o.unitName}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </Field>
          ))}
        </div>
      </Section>

      {/* 3. 관찰 태그 & 메모 */}
      <Section title="선생님 초기 관찰" hint="관찰 태그와 메모는 저장되어 이후 AI 처방의 참고 자료로 쓰입니다.">
        <div className="space-y-4">
          <div>
            <p className="mb-2 text-sm font-medium text-slate-700">직관 태그</p>
            <div className="flex flex-wrap gap-2">
              {INTUITION_TAG_PRESETS.map((tag) => {
                const on = tags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleTag(tag)}
                    className={`rounded-full px-3 py-1.5 text-sm ring-1 transition ${
                      on ? "bg-indigo-600 text-white ring-indigo-600" : "bg-white text-slate-700 ring-slate-300 hover:ring-indigo-400"
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
              {customTags.map((tag) => (
                <span key={tag} className="inline-flex items-center gap-1 rounded-full bg-indigo-600 py-1.5 pl-3 pr-2 text-sm text-white">
                  {tag}
                  <button type="button" onClick={() => toggleTag(tag)} aria-label={`${tag} 태그 삭제`} className="rounded-full p-0.5 hover:bg-indigo-500">
                    <X className="size-3.5" aria-hidden />
                  </button>
                </span>
              ))}
            </div>
            <div className="mt-3 flex max-w-sm gap-2">
              <input
                value={customTag}
                onChange={(e) => setCustomTag(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    addCustomTag();
                  }
                }}
                maxLength={20}
                placeholder="직접 입력 (예: 서술형약함)"
                aria-label="직접 입력할 태그"
                className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
              />
              <button type="button" onClick={addCustomTag} className="inline-flex items-center gap-1 rounded-lg px-3 text-sm text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50">
                <Plus className="size-4" aria-hidden /> 추가
              </button>
            </div>
            {tags.map((t) => (
              <input key={t} type="hidden" name="intuitionTags" value={t} />
            ))}
            <FieldErrors errors={errors.intuitionTags} />
          </div>

          <Field label="자유 메모 · 과거 진단/성적 정보" htmlFor="intakeNote" errors={errors.intakeNote}>
            <textarea
              id="intakeNote"
              name="intakeNote"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={4}
              maxLength={4000}
              placeholder="예: 중1 2학기 기말 78점. 일차방정식 활용에서 식 세우기를 어려워함."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </Field>
        </div>
      </Section>

      {/* 4. 8대 가중치 */}
      <Section
        title="초기 가중치 (8대 파라미터)"
        hint="관찰한 만큼만 조정하세요. 모르는 항목은 기본값으로 두면 첫 시험 결과로 빠르게 보정됩니다."
        action={
          <button type="button" onClick={resetWeights} className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900">
            <RotateCcw className="size-4" aria-hidden /> 기본값으로
          </button>
        }
      >
        <div className="grid gap-x-8 gap-y-5 md:grid-cols-2">
          {WEIGHT_META.map((m) => {
            const [min, max] = WEIGHT_BOUNDS[m.key];
            const value = weights[m.key];
            return (
              <div key={m.key}>
                <div className="flex items-baseline justify-between gap-2">
                  <label htmlFor={m.key} className="text-sm font-medium text-slate-800">
                    {m.label}
                    {m.domain && <span className={`ml-1.5 text-xs ${DOMAIN_STYLE[m.domain].text}`}>{DOMAIN_LABEL[m.domain]}</span>}
                  </label>
                  <output htmlFor={m.key} className="font-mono text-sm tabular-nums text-slate-900">
                    {m.key === "maxRetryLimit" ? `${value}회` : value.toFixed(2)}
                  </output>
                </div>
                <input
                  id={m.key}
                  name={m.key}
                  type="range"
                  min={min}
                  max={max}
                  step={m.step}
                  value={value}
                  onChange={(e) => setWeights((prev) => ({ ...prev, [m.key]: Number(e.target.value) }))}
                  className="mt-1 w-full"
                />
                <p className="text-xs text-slate-500">
                  {m.description} · 범위 {min}~{max}
                </p>
                <FieldErrors errors={errors[m.key]} />
              </div>
            );
          })}
        </div>

        <details className="mt-6 rounded-lg bg-slate-50 p-4 ring-1 ring-slate-200">
          <summary className="cursor-pointer text-sm font-medium text-slate-700">
            불확실성 지수(sigma) 설정 — 기본 {INITIAL_SIGMAS.wSpeed.toFixed(2)} (Cold Start)
          </summary>
          <p className="mt-2 text-xs text-slate-500">
            sigma가 클수록 시험 결과로 가중치가 크게 움직입니다 (업데이트 폭 α = 0.5 × sigma). 관찰이 확실한 항목만 낮추세요. 범위 {SIGMA_BOUNDS[0]}~{SIGMA_BOUNDS[1]}.
          </p>
          <div className="mt-4 grid gap-x-8 gap-y-4 md:grid-cols-2">
            {LEARNED_WEIGHT_KEYS.map((k) => {
              const meta = WEIGHT_META.find((m) => m.key === k)!;
              const sigmaKey = SIGMA_KEY_OF[k];
              return (
                <div key={k}>
                  <div className="flex items-baseline justify-between">
                    <label htmlFor={sigmaKey} className="text-sm text-slate-700">
                      {meta.label} sigma
                    </label>
                    <output htmlFor={sigmaKey} className="font-mono text-sm tabular-nums">
                      {sigmas[k].toFixed(2)}
                    </output>
                  </div>
                  <input
                    id={sigmaKey}
                    name={sigmaKey}
                    type="range"
                    min={SIGMA_BOUNDS[0]}
                    max={SIGMA_BOUNDS[1]}
                    step={0.05}
                    value={sigmas[k]}
                    onChange={(e) => setSigmas((prev) => ({ ...prev, [k]: Number(e.target.value) }))}
                    className="mt-1 w-full"
                  />
                  <FieldErrors errors={errors[sigmaKey]} />
                </div>
              );
            })}
          </div>
        </details>
      </Section>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 disabled:opacity-60"
        >
          {pending ? "등록 중…" : "학생 등록 (프로필 확정)"}
        </button>
      </div>
    </form>
  );
}

function Section({ title, hint, action, children }: { title: string; hint?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          {hint && <p className="mt-1 text-sm text-slate-500">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Field({ label, htmlFor, errors, children }: { label: string; htmlFor: string; errors?: string[]; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-slate-700">
        {label}
      </label>
      {children}
      <FieldErrors errors={errors} />
    </div>
  );
}

function FieldErrors({ errors }: { errors?: string[] }) {
  if (!errors?.length) return null;
  return <p className="mt-1 text-xs text-red-600">{errors.join(" ")}</p>;
}
