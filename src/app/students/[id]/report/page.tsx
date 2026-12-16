import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import { ArrowLeft } from "lucide-react";
import { getStudentReport } from "@/lib/queries";
import { DOMAINS, DOMAIN_LABEL, type Domain } from "@/lib/domain";
import { DOMAIN_STYLE, formatDate } from "@/lib/ui";
import { formatMinutes, summarize, toPoints, totalQuestions, type UnitReport } from "@/lib/report";
import { PrintButton } from "./print-button";

// 학생 보고서 (학부모 공유·인쇄용, CLAUDE.md §3.9). 엔진 내부 용어(가중치·sigma)는 쓰지 않는다.

const BEFORE_COLOR = "#84b9f3"; // 시작 전: 파랑 250단계
const AFTER_COLOR = "#257de0"; // 진급 후: 파랑 450단계

export default function StudentReportPage(props: PageProps<"/students/[id]/report">) {
  return (
    <div>
      <Suspense fallback={<p className="text-sm text-slate-500">보고서를 만드는 중…</p>}>
        <Report params={props.params} />
      </Suspense>
    </div>
  );
}

async function Report({ params }: { params: PageProps<"/students/[id]/report">["params"] }) {
  const { id } = await params;
  const report = await getStudentReport(id);
  if (!report) notFound();
  await io();
  const now = new Date();
  const { student, units } = report;
  const sum = summarize(units);
  const rate = sum.questions > 0 ? Math.round((sum.counts.correct / sum.questions) * 100) : null;
  const progress: Record<Domain, { gradeLevel: string; unitName: string } | null> = {
    ALGEBRA: student.algebraNode,
    GEOMETRY: student.geometryNode,
    STATISTICS: student.statisticsNode,
  };
  const newestFirst = [...units].reverse();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between print:hidden">
        <Link href={`/students/${student.id}`} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
          <ArrowLeft className="size-4" aria-hidden /> 학생 프로필
        </Link>
        <PrintButton />
      </div>

      <header className="border-b border-slate-200 pb-4">
        <p className="text-sm font-semibold text-indigo-700">수학당 학습 보고서</p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">
          {student.name}
          <span className="ml-2 align-middle text-base font-medium text-slate-500">{student.grade}</span>
        </h1>
        <p className="mt-1 text-sm text-slate-500">작성일 {formatDate(now)}</p>
        <dl className="mt-3 grid gap-2 sm:grid-cols-3">
          {DOMAINS.map((d) => (
            <div key={d} className="rounded-lg bg-slate-50 px-3 py-2 ring-1 ring-slate-200">
              <dt className={`text-xs font-semibold ${DOMAIN_STYLE[d].text}`}>{DOMAIN_LABEL[d]} · 지금 배우는 단원</dt>
              <dd className="mt-0.5 text-sm text-slate-800">{progress[d] ? `${progress[d].gradeLevel} ${progress[d].unitName}` : "아직 시작 전"}</dd>
            </div>
          ))}
        </dl>
      </header>

      {units.length === 0 ? (
        <p className="rounded-lg bg-slate-50 px-4 py-6 text-center text-sm text-slate-500 ring-1 ring-slate-200">
          아직 끝낸 단원이 없습니다. 한 단원을 마치고 진급하면 보고서에 나옵니다.
        </p>
      ) : (
        <>
          <section aria-labelledby="summary-title">
            <h2 id="summary-title" className="text-lg font-semibold text-slate-900">
              한눈에 보기
            </h2>
            <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Tile label="끝낸 단원" value={`${sum.units}개`} />
              <Tile label="본 시험" value={`${sum.tests}회`} />
              <Tile label="푼 문제" value={`${sum.questions}문제`} sub={rate !== null ? `정답 ${sum.counts.correct}문제 (${rate}%)` : undefined} />
              <Tile label="문제 푼 시간" value={formatMinutes(sum.minutes)} />
            </dl>
          </section>

          <section aria-labelledby="chart-title" className="break-inside-avoid">
            <h2 id="chart-title" className="text-lg font-semibold text-slate-900">
              단원별 실력 변화
            </h2>
            <p className="mt-1 text-sm text-slate-500">단원을 시작하기 전과 마친 뒤의 그 영역 개념 실력입니다 (100점 환산).</p>
            <ProgressChart units={units} />
          </section>

          <section aria-labelledby="units-title" className="space-y-4">
            <h2 id="units-title" className="text-lg font-semibold text-slate-900">
              단원별 기록 <span className="text-sm font-normal text-slate-500">· 최근에 끝낸 단원부터</span>
            </h2>
            {newestFirst.map((u) => (
              <UnitCard key={u.tests[u.tests.length - 1].id} unit={u} />
            ))}
          </section>
        </>
      )}
    </div>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <dt className="text-xs font-medium text-slate-500">{label}</dt>
      <dd className="mt-1 text-2xl font-bold tabular-nums text-slate-900">{value}</dd>
      {sub && <dd className="mt-0.5 text-xs text-slate-500">{sub}</dd>}
    </div>
  );
}

/** 단원마다 시작 전 / 마친 뒤 가로 막대 한 쌍 (긴 단원 이름이 잘리지 않게 가로형) */
function ProgressChart({ units }: { units: UnitReport[] }) {
  return (
    <div className="mt-3 rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <div className="mb-3 flex gap-4 text-xs text-slate-600" aria-hidden>
        <span className="flex items-center gap-1.5">
          <span className="inline-block size-3 rounded-sm" style={{ backgroundColor: BEFORE_COLOR }} /> 시작 전
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block size-3 rounded-sm" style={{ backgroundColor: AFTER_COLOR }} /> 마친 뒤
        </span>
      </div>
      <table className="w-full border-separate border-spacing-y-2 text-sm">
        <caption className="sr-only">단원별 시작 전과 마친 뒤 개념 실력 (100점 환산)</caption>
        <thead className="sr-only">
          <tr>
            <th scope="col">단원</th>
            <th scope="col">시작 전 · 마친 뒤</th>
          </tr>
        </thead>
        <tbody>
          {units.map((u) => {
            const before = u.conceptBefore !== null ? toPoints(u.conceptBefore) : null;
            const after = u.conceptAfter !== null ? toPoints(u.conceptAfter) : null;
            const diff = before !== null && after !== null ? after - before : null;
            return (
              <tr key={u.tests[u.tests.length - 1].id} className="break-inside-avoid">
                <th scope="row" className="w-2/5 pr-3 text-left align-middle font-normal">
                  <span className={`text-xs font-semibold ${DOMAIN_STYLE[u.domain].text}`}>{DOMAIN_LABEL[u.domain]}</span>
                  <span className="block leading-snug text-slate-800">{u.node.unitName}</span>
                </th>
                <td className="align-middle">
                  <Bar value={before} color={BEFORE_COLOR} label="시작 전" />
                  <Bar value={after} color={AFTER_COLOR} label="마친 뒤" />
                </td>
                <td className="w-16 pl-2 text-right align-middle text-sm font-semibold tabular-nums text-slate-700">
                  {diff === null ? "" : diff > 0 ? `+${diff}` : diff === 0 ? "±0" : `${diff}`}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Bar({ value, color, label }: { value: number | null; color: string; label: string }) {
  return (
    <div className="my-0.5 flex items-center gap-2" title={value === null ? `${label}: 기록 없음` : `${label}: ${value}점`}>
      <div className="relative h-3.5 flex-1 rounded-r bg-slate-100">
        {value !== null && (
          <div className="absolute inset-y-0 left-0 rounded-r" style={{ width: `${value}%`, backgroundColor: color, printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" }} />
        )}
      </div>
      <span className="w-14 text-right text-xs tabular-nums text-slate-600">
        <span className="sr-only">{label} </span>
        {value === null ? "-" : `${value}점`}
      </span>
    </div>
  );
}

const DECISION_TEXT = { ADVANCE: "목표 달성 · 진급", CONDITIONAL: "진급 · 이후 복습으로 보완" } as const;

function UnitCard({ unit: u }: { unit: UnitReport }) {
  const remediations = u.tests.filter((t) => !t.side).length - 1;
  const sideTests = u.tests.filter((t) => t.side).length;
  const before = u.conceptBefore !== null ? toPoints(u.conceptBefore) : null;
  const after = u.conceptAfter !== null ? toPoints(u.conceptAfter) : null;
  const q = totalQuestions(u.counts);
  return (
    <article className="break-inside-avoid rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ring-1 ${DOMAIN_STYLE[u.domain].badge}`}>{DOMAIN_LABEL[u.domain]}</span>
          <h3 className="mt-1 text-base font-semibold text-slate-900">
            {u.node.gradeLevel} {u.node.unitName}
          </h3>
          <p className="text-xs text-slate-500">
            {formatDate(u.startedAt)} ~ {formatDate(u.finishedAt)}
          </p>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${u.decision === "ADVANCE" ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-amber-50 text-amber-800 ring-amber-200"}`}>
          {DECISION_TEXT[u.decision]}
        </span>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <Fact label="개념 실력" value={before !== null && after !== null ? `${before}점 → ${after}점` : "-"} />
        <Fact
          label="본 시험"
          value={`${u.tests.length}회`}
          sub={[remediations > 0 ? `보충 ${remediations}회` : null, sideTests > 0 ? `기초 단원 복습 ${sideTests}회` : null].filter(Boolean).join(" · ") || undefined}
        />
        <Fact label="푼 문제" value={`${q}문제`} sub={`맞음 ${u.counts.correct} · 틀림 ${u.counts.wrong} · 시간 부족 ${u.counts.timeOut} · 계산 실수 ${u.counts.calcError}`} />
        <Fact label="문제 푼 시간" value={formatMinutes(u.minutes)} sub={u.estimatedTests > 0 ? `${u.estimatedTests}회는 시험 시간으로 셈` : undefined} />
      </dl>

      <ScoreTrend tests={u.tests} />
    </article>
  );
}

function Fact({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="font-semibold tabular-nums text-slate-900">{value}</dd>
      {sub && <dd className="text-xs text-slate-500">{sub}</dd>}
    </div>
  );
}

/** 이 단원 동안 본 시험의 성취도 (막대, 시험 순서대로) */
function ScoreTrend({ tests }: { tests: UnitReport["tests"] }) {
  return (
    <div className="mt-4">
      <p className="text-xs font-medium text-slate-500">시험별 성취도</p>
      <ol className="mt-2 flex items-end gap-3">
        {tests.map((t, i) => {
          const pts = toPoints(t.score);
          return (
            <li key={t.id} className="flex w-16 flex-col items-center" title={`${i + 1}회 ${formatDate(t.gradedAt)} · ${t.unitName} · ${pts}%`}>
              <span className="text-xs font-semibold tabular-nums text-slate-700">{pts}%</span>
              <div className="mt-1 flex h-16 w-6 items-end rounded-t bg-slate-100">
                <div
                  className="w-full rounded-t"
                  style={{ height: `${pts}%`, backgroundColor: t.side ? BEFORE_COLOR : AFTER_COLOR, printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" }}
                />
              </div>
              <span className="mt-1 text-[11px] text-slate-500">
                {t.gradedAt.getMonth() + 1}/{t.gradedAt.getDate()}
              </span>
              {t.side && <span className="text-[10px] text-slate-400">기초 복습</span>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
