"use client";

import { useActionState } from "react";
import { FileUp } from "lucide-react";
import { DIFFICULTIES, DIFFICULTY_LABEL, MATHFLAT_BUTTON_RATIO, type Difficulty } from "@/lib/domain";
import { applySheet, previewSheet, type SheetPreviewState } from "../../sheet-actions";

const mixText = (m: Record<Difficulty, number>) =>
  DIFFICULTIES.filter((d) => m[d] > 0)
    .map((d) => `${DIFFICULTY_LABEL[d]} ${m[d]}`)
    .join(" · ") || "없음";

/** 매쓰플랫 학습지 PDF 가져오기: 미리 보기 → 적용 (CLAUDE.md §3.11) */
export function SheetImport({ assessmentId, importedTitle }: { assessmentId: string; importedTitle: string | null }) {
  const [preview, previewAction, previewing] = useActionState<SheetPreviewState, FormData>(previewSheet, {});
  const [applied, applyAction, applying] = useActionState<SheetPreviewState, FormData>(applySheet, {});
  const p = preview.preview;

  return (
    <section aria-labelledby="sheet-title" className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <h2 id="sheet-title" className="flex items-center gap-2 font-semibold text-slate-900">
        <FileUp className="size-4 text-indigo-600" aria-hidden /> 매쓰플랫 학습지 가져오기
        {importedTitle !== null && <span className="text-xs font-normal text-emerald-700">· 가져옴: {importedTitle || "제목 없음"}</span>}
      </h2>
      <p className="mt-1 text-sm text-slate-500">
        병합한 본 시험 문제지 PDF(오답 복습 학습지 제외)를 올리면 문항 수를 학습지에 맞추고 문항마다 유형명을 기록합니다. 결손 보강 구간은 그대로 두고 현 진도 문항 수만 맞춥니다.
      </p>
      <form action={previewAction} className="mt-3 flex flex-wrap items-center gap-2">
        <input type="hidden" name="assessmentId" value={assessmentId} />
        <input
          type="file"
          name="sheet"
          accept="application/pdf,.pdf"
          required
          className="text-sm text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-200"
        />
        <button
          type="submit"
          disabled={previewing}
          className="rounded-md px-3 py-1.5 text-sm font-semibold text-indigo-700 ring-1 ring-indigo-300 hover:bg-indigo-50 disabled:opacity-50"
        >
          {previewing ? "읽는 중…" : "미리 보기"}
        </button>
      </form>
      {preview.message && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {preview.message}
        </p>
      )}

      {p && (
        <div className="mt-4 rounded-lg bg-slate-50 p-4 text-sm ring-1 ring-slate-200">
          <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
            <div>
              <dt className="inline text-slate-500">제목 </dt>
              <dd className="inline font-medium text-slate-900">{p.title ?? "-"}</dd>
            </div>
            <div>
              <dt className="inline text-slate-500">범위 </dt>
              <dd className="inline text-slate-800">{p.range ?? "-"}</dd>
            </div>
            <div>
              <dt className="inline text-slate-500">찾은 문항 </dt>
              <dd className="inline font-medium text-slate-900">
                {p.found}문항 · 유형명 {p.typed}문항
              </dd>
            </div>
            <div>
              <dt className="inline text-slate-500">만들 때 누른 버튼 </dt>
              <dd className="inline text-slate-800">
                {p.buttonLabel ? (
                  <>
                    {DIFFICULTY_LABEL[p.buttonLabel as Difficulty]}
                    <span className="text-xs text-slate-500">
                      {" "}
                      (모든 문항이 {DIFFICULTY_LABEL[p.buttonLabel as Difficulty]}이 아니라{" "}
                      {DIFFICULTIES.filter((d) => MATHFLAT_BUTTON_RATIO[p.buttonLabel as Difficulty][d] > 0)
                        .map((d) => `${DIFFICULTY_LABEL[d]} ${MATHFLAT_BUTTON_RATIO[p.buttonLabel as Difficulty][d]}%`)
                        .join(" · ")}{" "}
                      비율로 섞임)
                    </span>
                  </>
                ) : (
                  "제목에 없음"
                )}
              </dd>
            </div>
          </dl>
          <div className="mt-3 border-t border-slate-200 pt-3">
            <p className="font-medium text-slate-900">바뀌는 구성</p>
            <ul className="mt-1 space-y-0.5 text-slate-700">
              <li>복습 {p.plan.reviewCount}문항 · 그대로</li>
              <li>
                현 진도 {p.plan.currentBefore}문항 → <b>{p.plan.currentAfter}문항</b>
                {p.plan.currentBefore === p.plan.currentAfter && " (같음)"}
              </li>
              <li>
                현 진도 예상 난이도: {mixText(p.plan.mixBefore)} → <b>{mixText(p.plan.mixAfter)}</b>
                <span className="text-xs text-slate-500"> ({p.plan.mixFrom === "SHEET_BUTTON" ? "만들 때 누른 버튼의 비율로 나눔" : "원래 구성 비율로 나눔"})</span>
              </li>
              <li>
                시험 전체 {p.plan.reviewCount + p.plan.currentBefore}문항 → <b>{p.plan.reviewCount + p.plan.currentAfter}문항</b>
              </li>
            </ul>
            <p className="mt-2 text-xs text-slate-500">문항별 실제 난이도는 학습지에 나오지 않아 예상 구성으로 둡니다.</p>
          </div>
          {p.warnings.length > 0 && (
            <ul className="mt-3 list-disc space-y-0.5 pl-5 text-xs text-amber-800">
              {p.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
          <form action={applyAction} className="mt-3">
            <input type="hidden" name="assessmentId" value={assessmentId} />
            <input type="hidden" name="payload" value={p.payload} />
            <button type="submit" disabled={applying} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 disabled:opacity-50">
              {applying ? "적용하는 중…" : "이대로 적용"}
            </button>
          </form>
          {applied.message && (
            <p role="alert" className="mt-2 text-sm text-red-700">
              {applied.message}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
