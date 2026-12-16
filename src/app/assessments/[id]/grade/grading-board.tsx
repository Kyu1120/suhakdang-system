"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Keyboard } from "lucide-react";
import { gradingWarnings } from "@/lib/grading-check";
import { gradeAssessment } from "../../actions";
import { DIFFICULTY_LABEL, GRADING_HOTKEYS, type Difficulty, type Domain, type QuestionStatus, type Section } from "@/lib/domain";
import { weightedScore, type GradedQuestion } from "@/lib/engine/scoring";
import type { FormState } from "@/lib/assessment-input";
import { formatPercent } from "@/lib/ui";

type Question = { questionNum: number; section: string; difficulty: string; nodeId: string; domain: string; unitName: string; typeName: string | null };
type Prereq = { id: string; unitName: string; gradeLevel: string; rootCauseLabel: string | null };
/** 수업 앞 오답 복습 학습지 문항 (지난 시험 번호·단원·지난 결과) */
type RetryItem = { questionNum: number; unitName: string; status: QuestionStatus };

const STATUS_ORDER: QuestionStatus[] = ["CORRECT", "WRONG", "TIME_OUT", "CALC_ERROR"];
const STATUS_UI: Record<QuestionStatus, { mark: string; label: string; cls: string }> = {
  CORRECT: { mark: "O", label: "정답", cls: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  WRONG: { mark: "X", label: "오답", cls: "bg-red-500 text-white ring-red-500" },
  TIME_OUT: { mark: "T", label: "시간부족", cls: "bg-amber-400 text-amber-950 ring-amber-400" },
  CALC_ERROR: { mark: "C", label: "계산실수", cls: "bg-violet-500 text-white ring-violet-500" },
};
const DIFF_LABEL: Record<string, string> = DIFFICULTY_LABEL;
const SECTION_UI: Record<Section, { title: string; hint: string }> = {
  REVIEW: { title: "① 보강 구간", hint: "결손 선수 단원 보강 (2026-12-16 전에 만든 시험은 지난 시험 오답 포함)" },
  CURRENT: { title: "② 현 진도 구간", hint: "오늘 수업 단원" },
};

export function GradingBoard({
  assessmentId,
  questions,
  prerequisites,
  allocatedMinutes,
  conceptWeight,
  retry,
  reviewMinutes,
}: {
  assessmentId: string;
  questions: Question[];
  prerequisites: Prereq[];
  allocatedMinutes: number;
  /** 시험 영역의 현재 개념력 (이상 입력 경고용) */
  conceptWeight: number;
  /** 수업 앞 오답 복습 학습지 (없으면 빈 배열) */
  retry: RetryItem[];
  reviewMinutes: number;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(gradeAssessment, {});
  // 전 문항 O(정답) 기본값
  const [statuses, setStatuses] = useState<QuestionStatus[]>(() => questions.map(() => "CORRECT"));
  const [selected, setSelected] = useState(0);
  const [checked, setChecked] = useState<string[]>([]);
  const [actualMinutes, setActualMinutes] = useState("");
  // 오답 복습에서 다시 틀린(못 푼) 지난 시험 번호 → 숙제. 기본은 모두 맞음
  const [again, setAgain] = useState<number[]>([]);
  // 제출 전 요약 확인 단계 (입력이 바뀌면 다시 확인하도록 닫힌다)
  const [confirming, setConfirming] = useState(false);

  const n = questions.length;

  // 단축키: 1 O / 2 X / 3 T / 4 C → 선택 문항에 적용하고 다음 문항으로. ←/→ 이동.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (t && ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (confirming) return;
      const status = GRADING_HOTKEYS[e.key];
      if (status) {
        e.preventDefault();
        setStatuses((s) => s.map((v, i) => (i === selected ? status : v)));
        setSelected((i) => Math.min(n - 1, i + 1));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setSelected((i) => Math.min(n - 1, i + 1));
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setSelected((i) => Math.max(0, i - 1));
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, n, confirming]);

  function cycle(i: number) {
    setConfirming(false);
    setSelected(i);
    setStatuses((s) => s.map((v, j) => (j === i ? STATUS_ORDER[(STATUS_ORDER.indexOf(v) + 1) % STATUS_ORDER.length] : v)));
  }

  const graded: GradedQuestion[] = useMemo(
    () =>
      questions.map((q, i) => ({
        questionNum: q.questionNum,
        section: q.section as Section,
        nodeId: q.nodeId,
        domain: q.domain as Domain,
        difficulty: q.difficulty as Difficulty,
        status: statuses[i],
      })),
    [questions, statuses],
  );
  const review = graded.filter((q) => q.section === "REVIEW");
  const current = graded.filter((q) => q.section === "CURRENT");
  const preview = weightedScore(graded, checked.length > 0) ?? 0;
  const counts = STATUS_ORDER.map((s) => [s, statuses.filter((v) => v === s).length] as const);
  const countOf = (qs: GradedQuestion[]) => STATUS_ORDER.map((s) => `${STATUS_UI[s].mark} ${qs.filter((q) => q.status === s).length}`).join(" · ");
  const warnings = gradingWarnings({
    questions: graded,
    coreScore: preview,
    conceptWeight,
    checkedCount: checked.length,
    allocatedMinutes,
    actualMinutes: actualMinutes.trim() === "" ? null : Number(actualMinutes),
  });
  const checkedNames = prerequisites.filter((p) => checked.includes(p.id)).map((p) => p.rootCauseLabel ?? p.unitName);

  const sections = (["REVIEW", "CURRENT"] as Section[])
    .map((section) => ({ section, items: questions.map((q, i) => ({ q, i })).filter(({ q }) => q.section === section) }))
    .filter((g) => g.items.length > 0);

  const statusesJson = JSON.stringify(questions.map((q, i) => ({ questionNum: q.questionNum, status: statuses[i] })));

  return (
    <form action={formAction} className="space-y-6">
      <input type="hidden" name="assessmentId" value={assessmentId} />
      <input type="hidden" name="statuses" value={statusesJson} />
      {again.map((n) => (
        <input key={n} type="hidden" name="retryAgain" value={n} />
      ))}
      {state.message && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 ring-1 ring-red-200">
          {state.message}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl bg-slate-800 px-4 py-3 text-sm text-slate-100">
        <span className="flex items-center gap-2">
          <Keyboard className="size-4" aria-hidden />
          문항을 고르고 <Kbd>1</Kbd> O · <Kbd>2</Kbd> X · <Kbd>3</Kbd> T · <Kbd>4</Kbd> C (자동으로 다음 문항) · <Kbd>←</Kbd>
          <Kbd>→</Kbd> 이동 · 클릭하면 O→X→T→C 순환
        </span>
      </div>

      {retry.length > 0 && (
        <section aria-label="수업 앞 오답 복습" className="rounded-xl bg-amber-50 p-5 ring-1 ring-amber-200">
          <h2 className="text-sm font-semibold text-amber-950">
            수업 앞 오답 복습 {reviewMinutes}분
            <span className="ml-2 font-normal text-amber-800">지난 시험 X·T·C {retry.length}문항 · 다시 틀렸거나 못 푼 번호만 누르세요 → 숙제 (가중치에는 반영하지 않음)</span>
          </h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {retry.map((r) => {
              const on = again.includes(r.questionNum);
              return (
                <button
                  key={r.questionNum}
                  type="button"
                  aria-pressed={on}
                  aria-label={`지난 시험 ${r.questionNum}번 ${r.unitName} (지난 결과 ${STATUS_UI[r.status].label}) ${on ? "다시 틀림, 숙제" : "맞음"}`}
                  title={`${r.unitName} · 지난 결과 ${STATUS_UI[r.status].label}`}
                  onClick={() => {
                    setConfirming(false);
                    setAgain((a) => (on ? a.filter((x) => x !== r.questionNum) : [...a, r.questionNum].sort((x, y) => x - y)));
                  }}
                  className={`min-w-16 rounded-lg px-3 py-2 text-sm font-semibold ring-1 ${on ? "bg-red-500 text-white ring-red-500" : "bg-white text-emerald-700 ring-emerald-200 hover:ring-emerald-400"}`}
                >
                  {r.questionNum}번 <span className="ml-1 text-xs font-normal opacity-80">{STATUS_UI[r.status].mark}→{on ? "X" : "O"}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <div className="space-y-4">
        {sections.map(({ section, items }) => (
          <section
            key={section}
            aria-label={SECTION_UI[section].title}
            className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200"
          >
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h2 className="text-sm font-semibold text-slate-900">
                {SECTION_UI[section].title}
                <span className="ml-2 font-normal text-slate-500">
                  {items[0].q.questionNum}~{items[items.length - 1].q.questionNum}번 · {SECTION_UI[section].hint}
                </span>
              </h2>
            </div>
            <div className="grid grid-cols-5 gap-2 sm:grid-cols-8 lg:grid-cols-10">
              {items.map(({ q, i }) => {
                const st = STATUS_UI[statuses[i]];
                return (
                  <button
                    key={q.questionNum}
                    type="button"
                    onClick={() => cycle(i)}
                    aria-label={`${q.questionNum}번 ${DIFF_LABEL[q.difficulty]} ${q.unitName}${q.typeName ? ` ${q.typeName}` : ""}: ${st.label}`}
                    aria-current={i === selected ? "true" : undefined}
                    title={q.typeName ? `${q.unitName}\n유형: ${q.typeName}` : q.unitName}
                    className={`flex h-16 flex-col items-center justify-center rounded-lg ring-1 transition ${st.cls} ${i === selected ? "outline-3 outline-offset-2 outline-indigo-500" : ""}`}
                  >
                    <span className="text-[11px] opacity-80">
                      {q.questionNum}번 · {DIFF_LABEL[q.difficulty]}
                    </span>
                    <span className="text-xl font-bold leading-none">{st.mark}</span>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      <section className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <h2 className="text-sm font-semibold text-slate-900">오늘의 결손 선수 단원</h2>
        <p className="mt-1 text-xs text-slate-500">
          막힌 근본 원인만 1~2개 체크하세요. 체크하면 현 진도 X 문항 감점의 70%가 선수 단원 숙련도로 넘어가고, 해당 단원은 약점 대기열(HIGH)에 등록됩니다.
        </p>
        {prerequisites.length === 0 ? (
          <p className="mt-3 text-sm text-slate-400">이 단원에는 연결된 선수 단원이 없습니다.</p>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            {prerequisites.map((p) => {
              const on = checked.includes(p.id);
              return (
                <label
                  key={p.id}
                  className={`flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm ring-1 ${on ? "bg-red-50 text-red-800 ring-red-300" : "bg-white text-slate-700 ring-slate-300 hover:ring-slate-400"}`}
                >
                  <input
                    type="checkbox"
                    name="checkedPrereqIds"
                    value={p.id}
                    checked={on}
                    onChange={() => {
                      setConfirming(false);
                      setChecked((c) => (on ? c.filter((x) => x !== p.id) : [...c, p.id]));
                    }}
                    className="size-4 accent-red-600"
                  />
                  <span>
                    {p.rootCauseLabel ?? p.unitName}
                    <span className="ml-1.5 text-xs text-slate-400">
                      {p.gradeLevel} {p.unitName}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        )}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-700">
          <span>
            {counts.map(([s, c]) => (
              <span key={s} className="mr-3 tabular-nums">
                {STATUS_UI[s].mark} {c}
              </span>
            ))}
          </span>
          <span>
            가중 성취도 <b className="tabular-nums">{formatPercent(preview)}</b>
            {checked.length > 0 && <span className="ml-1 text-xs text-red-600">(역전파 보정)</span>}
          </span>
          <label className="flex items-center gap-2">
            실제 소요
            <input
              name="actualMinutes"
              type="number"
              min={1}
              max={300}
              value={actualMinutes}
              onChange={(e) => {
                setConfirming(false);
                setActualMinutes(e.target.value);
              }}
              placeholder={String(allocatedMinutes)}
              className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-right focus:border-indigo-500 focus:outline-none"
            />
            분 (선택)
          </label>
        </div>
        {!confirming && (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500"
          >
            채점 완료 및 가중치 업데이트
          </button>
        )}
      </div>

      {confirming && (
        <section aria-label="채점 반영 전 확인" className="rounded-xl bg-indigo-50 p-5 ring-2 ring-indigo-300">
          <h2 className="text-sm font-semibold text-indigo-950">이대로 반영할까요?</h2>
          <ul className="mt-2 space-y-1 text-sm text-slate-800">
            {retry.length > 0 && (
              <li>
                오답 복습 {retry.length}문항: 다시 틀림 {again.length}
                {again.length > 0 && ` (숙제: 지난 시험 ${again.map((n) => `${n}번`).join(", ")})`}
              </li>
            )}
            {review.length > 0 && (
              <li>
                보강 {review.length}문항: <span className="tabular-nums">{countOf(review)}</span>
              </li>
            )}
            <li>
              현 진도 {current.length}문항: <span className="tabular-nums">{countOf(current)}</span>
            </li>
            <li>
              전체 {graded.length}문항 성취도 <b>{formatPercent(preview)}</b>
              {checked.length > 0 && <span className="ml-1 text-xs text-red-600">(역전파 보정)</span>}
            </li>
            <li>결손 체크: {checkedNames.length ? checkedNames.join(", ") : "없음"}</li>
            <li>실제 소요: {actualMinutes.trim() === "" ? "입력 안 함" : `${actualMinutes}분`}</li>
          </ul>
          {warnings.length > 0 && (
            <ul className="mt-3 space-y-1 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-300">
              {warnings.map((w) => (
                <li key={w} className="flex gap-2">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> {w}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-slate-500">반영 뒤에도 처방전을 승인하기 전이고 이 학생의 가장 최근 채점이면 결과 화면에서 [채점 취소]로 되돌릴 수 있습니다.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={pending}
              className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 disabled:opacity-60"
            >
              {pending ? "저장 중…" : "이대로 반영"}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => setConfirming(false)}
              className="rounded-lg px-4 py-2.5 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-white"
            >
              돌아가서 고치기
            </button>
          </div>
        </section>
      )}
    </form>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded bg-slate-600 px-1.5 py-0.5 font-mono text-xs text-white">{children}</kbd>;
}
