import { Suspense } from "react";
import Link from "next/link";
import { io } from "next/cache";
import { AlertTriangle } from "lucide-react";
import { getInsightTests } from "@/lib/queries";
import { DOMAINS, DOMAIN_LABEL, WEIGHT_META } from "@/lib/domain";
import { DECISION_LABEL } from "@/lib/prescription-labels";
import {
  MIN_SAMPLE,
  MISS_THRESHOLD,
  overrideStats,
  promotionFollowUp,
  scoreAccuracy,
  timeAccuracy,
  weightAccuracy,
  type ErrorStats,
} from "@/lib/insights";

// 예측 정확도 점검 (CLAUDE.md §3.10). 엔진 상수를 감이 아니라 이 숫자를 보고 고친다.

const PERIODS = [
  { key: "30", label: "최근 30일", days: 30 },
  { key: "90", label: "최근 90일", days: 90 },
  { key: "all", label: "전체", days: null },
] as const;

export default function InsightsPage(props: PageProps<"/insights">) {
  return (
    <Suspense fallback={<p className="text-sm text-slate-500">집계하는 중…</p>}>
      <Insights searchParams={props.searchParams} />
    </Suspense>
  );
}

const pct = (v: number | null) => (v === null ? "-" : `${Math.round(v * 100)}%`);
/** 성취도 차이는 %p로 */
const pp = (v: number | null, signed = false) => (v === null ? "-" : `${signed && v > 0 ? "+" : ""}${(v * 100).toFixed(1)}%p`);

async function Insights({ searchParams }: { searchParams: PageProps<"/insights">["searchParams"] }) {
  const query = await searchParams;
  const period = PERIODS.find((p) => p.key === query.period) ?? PERIODS[2];
  await io();
  const now = new Date();
  const since = period.days === null ? null : new Date(now.getTime() - period.days * 86_400_000);
  const { tests, targetOf } = await getInsightTests(since);
  const score = scoreAccuracy(tests);
  const weights = weightAccuracy(tests);
  const time = timeAccuracy(tests);
  const promo = promotionFollowUp(tests, targetOf);
  const over = overrideStats(tests);

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">예측 정확도</h1>
          <p className="mt-1 text-sm text-slate-500">
            시스템의 예측이 실제 결과와 얼마나 맞았는지 봅니다. 엔진 기준값(풀이 시간·진급 기준 등)을 고칠 때 근거로 씁니다.
          </p>
        </div>
        <nav className="flex gap-1 rounded-lg bg-slate-100 p-1 text-sm" aria-label="기간">
          {PERIODS.map((p) => (
            <Link
              key={p.key}
              href={`/insights?period=${p.key}`}
              aria-current={p.key === period.key ? "page" : undefined}
              className={`rounded-md px-3 py-1 ${p.key === period.key ? "bg-white font-semibold text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
            >
              {p.label}
            </Link>
          ))}
        </nav>
      </header>

      <p className="text-sm text-slate-600">
        채점된 시험 <b>{tests.length}건</b> · 학생 {new Set(tests.map((t) => t.studentId)).size}명
      </p>
      {score.overall.n < MIN_SAMPLE && (
        <p role="status" className="flex items-start gap-2 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          예측과 결과를 비교할 수 있는 시험이 {score.overall.n}건뿐입니다. {MIN_SAMPLE}건이 넘기 전에는 숫자가 크게 흔들리니 기준값을 고치는 근거로 쓰지 마세요.
        </p>
      )}

      {/* 1. 시험 성취도 예측 */}
      <Section title="시험 성취도 예측" desc="시험을 만들 때 예측한 성취도(그 영역 개념력)와 실제 성취도(역전파 보정 포함)의 차이입니다.">
        <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
          <div className="space-y-4">
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Tile label="평균 오차" value={pp(score.overall.mae)} sub="작을수록 좋음" />
              <Tile label="적중률" value={pct(score.overall.hitRate)} sub={`오차 ${MISS_THRESHOLD * 100}%p 미만`} />
              <Tile label="치우침" value={pp(score.overall.bias, true)} sub={biasText(score.overall.bias)} />
              <Tile
                label="나아지는 중?"
                value={score.earlier.mae !== null && score.recent.mae !== null ? `${pp(score.earlier.mae)} → ${pp(score.recent.mae)}` : "-"}
                sub="앞 절반 → 뒤 절반 평균 오차"
              />
            </dl>
            <StatTable
              caption="영역별"
              rows={DOMAINS.map((d) => ({ label: DOMAIN_LABEL[d], stats: score.byDomain[d] }))}
            />
          </div>
          <Scatter points={score.points} />
        </div>
      </Section>

      {/* 2. 가중치별 */}
      <Section title="학생 특성별 예측" desc="채점 직전 값(예측)과 이번 시험에서 관측한 값의 차이입니다. 오차가 계속 큰 항목은 관측 방법이나 기준값을 다시 볼 대상입니다.">
        <div className="overflow-x-auto rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-4 py-2 font-medium">항목</th>
                <th className="px-4 py-2 text-right font-medium">관측 수</th>
                <th className="px-4 py-2 text-right font-medium">평균 오차</th>
                <th className="px-4 py-2 text-right font-medium">적중률</th>
                <th className="px-4 py-2 text-right font-medium">치우침</th>
                <th className="px-4 py-2 text-right font-medium">급변 감지</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {WEIGHT_META.filter((m) => weights.some((w) => w.key === m.key)).map((m) => {
                const w = weights.find((x) => x.key === m.key)!;
                return (
                  <tr key={m.key}>
                    <td className="px-4 py-2 text-slate-800">{m.label}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-slate-600">{w.n}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{pp(w.mae)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{pct(w.hitRate)}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-slate-600">{pp(w.bias, true)}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-slate-600">{w.shocks}회</td>
                  </tr>
                );
              })}
              {weights.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                    아직 기록이 없습니다.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Section>

      {/* 3. 풀이 시간 */}
      <Section title="풀이 시간 예측" desc="실제 소요 ÷ 시험 시간. 문항 수를 정하는 문항당 풀이 시간(60·90·120·210·300초)이 맞는지 봅니다.">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Tile label="평균 (실제 ÷ 시험 시간)" value={time.meanRatio === null ? "-" : `${Math.round(time.meanRatio * 100)}%`} sub={ratioText(time.meanRatio)} />
          <Tile label="시험 시간 ±10% 안" value={pct(time.withinRate)} />
          <Tile label="10% 넘게 더 걸림" value={pct(time.overRate)} sub="문항이 많았음" />
          <Tile label="10% 넘게 일찍 끝남" value={pct(time.underRate)} sub="문항이 적었음" />
        </dl>
        {time.missing > 0 && <p className="mt-2 text-xs text-slate-500">실제 소요를 적지 않은 시험 {time.missing}건은 뺐습니다. 채점할 때 실제 소요를 적어 주셔야 이 지표가 정확해집니다.</p>}
      </Section>

      {/* 4. 진급 검증 */}
      <Section title="진급 판단 검증" desc="진급시킨 뒤 다음 단원 첫 시험 성취도입니다. 진급 기준이 너무 낮으면 다음 단원에서 무너지는 비율이 높아집니다.">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Tile label="정상 진급 뒤 첫 시험 평균" value={pct(promo.advance.meanNext)} sub={`${promo.advance.n}건`} />
          <Tile label="정상 진급 뒤 무너짐" value={pct(promo.advance.struggleRate)} sub="목표 −30%p 아래" />
          <Tile label="조건부 진급 뒤 첫 시험 평균" value={pct(promo.conditional.meanNext)} sub={`${promo.conditional.n}건`} />
          <Tile label="조건부 진급 뒤 무너짐" value={pct(promo.conditional.struggleRate)} sub="목표 −30%p 아래" />
        </dl>
        {promo.rows.length > 0 && (
          <ul className="mt-3 divide-y divide-slate-100 rounded-xl bg-white text-sm shadow-sm ring-1 ring-slate-200">
            {[...promo.rows].reverse().slice(0, 10).map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                <span className="text-slate-800">
                  {r.studentName} · {DECISION_LABEL[r.decision]}
                </span>
                <span className={`tabular-nums ${r.struggled ? "font-semibold text-red-700" : "text-slate-600"}`}>
                  진급 시험 {pct(r.score)} → 다음 단원 첫 시험 {pct(r.nextScore)}
                  {r.struggled && " · 무너짐"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {/* 5. 선생님 수정 */}
      <Section title="선생님 수정" desc="확정한 처방전 가운데 [수정]한 비율입니다. 높으면 엔진이 선생님 판단과 자주 어긋난다는 뜻입니다.">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Tile label="확정한 처방전" value={`${over.closed}건`} />
          <Tile label="[수정] 비율" value={pct(over.modifiedRate)} sub={`${over.modified}건`} />
          <Tile label="엔진과 다른 판정으로 확정" value={pct(over.decisionChangedRate)} sub={`${over.decisionChanged}건 (AI 제안 포함)`} />
        </dl>
        {over.flows.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-2 text-sm">
            {over.flows.map((f) => (
              <li key={`${f.from}-${f.to}`} className="rounded-full bg-slate-100 px-3 py-1 text-slate-700">
                엔진 {DECISION_LABEL[f.from]} → 확정 {DECISION_LABEL[f.to]} <b className="tabular-nums">{f.count}건</b>
              </li>
            ))}
          </ul>
        )}
        {over.recentNotes.length > 0 && (
          <div className="mt-3 rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
            <p className="text-xs font-medium text-slate-500">최근 수정 메모</p>
            <ul className="mt-2 space-y-1 text-sm">
              {over.recentNotes.map((n) => (
                <li key={n.id}>
                  <Link href={`/assessments/${n.id}/result`} className="text-slate-800 hover:text-indigo-700">
                    <span className="font-medium">{n.studentName}</span> · {n.note}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>
    </div>
  );
}

function biasText(b: number | null) {
  if (b === null) return undefined;
  if (Math.abs(b) < 0.05) return "한쪽으로 치우치지 않음";
  return b > 0 ? "실제가 예측보다 높게 나옴" : "실제가 예측보다 낮게 나옴";
}

function ratioText(r: number | null) {
  if (r === null) return undefined;
  if (r > 1.1) return "문항이 많은 편 → 풀이 시간 기준을 늘릴 후보";
  if (r < 0.9) return "문항이 적은 편 → 풀이 시간 기준을 줄일 후보";
  return "시간 예측이 잘 맞음";
}

function Section({ title, desc, children }: { title: string; desc: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
      <p className="mb-3 mt-0.5 text-sm text-slate-500">{desc}</p>
      {children}
    </section>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <dt className="text-xs font-medium text-slate-500">{label}</dt>
      <dd className="mt-1 text-xl font-bold tabular-nums text-slate-900">{value}</dd>
      {sub && <dd className="mt-0.5 text-xs text-slate-500">{sub}</dd>}
    </div>
  );
}

function StatTable({ caption, rows }: { caption: string; rows: { label: string; stats: ErrorStats }[] }) {
  return (
    <div className="overflow-x-auto rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
      <table className="w-full text-sm">
        <caption className="px-4 pt-3 text-left text-xs font-medium text-slate-500">{caption}</caption>
        <thead className="text-left text-xs text-slate-500">
          <tr>
            <th className="px-4 py-2 font-medium">영역</th>
            <th className="px-4 py-2 text-right font-medium">시험 수</th>
            <th className="px-4 py-2 text-right font-medium">평균 오차</th>
            <th className="px-4 py-2 text-right font-medium">적중률</th>
            <th className="px-4 py-2 text-right font-medium">치우침</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => (
            <tr key={r.label}>
              <td className="px-4 py-2 text-slate-800">{r.label}</td>
              <td className="px-4 py-2 text-right tabular-nums text-slate-600">{r.stats.n}</td>
              <td className="px-4 py-2 text-right tabular-nums">{pp(r.stats.mae)}</td>
              <td className="px-4 py-2 text-right tabular-nums">{pct(r.stats.hitRate)}</td>
              <td className="px-4 py-2 text-right tabular-nums text-slate-600">{pp(r.stats.bias, true)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 예측(가로) vs 실제(세로). 대각선 = 정확히 맞음, 회색 띠 = 오차 20%p 안 */
function Scatter({ points }: { points: ReturnType<typeof scoreAccuracy>["points"] }) {
  const S = 300;
  const pad = 32;
  const x = (v: number) => pad + v * (S - pad - 8);
  const y = (v: number) => S - pad - v * (S - pad - 8);
  const b = MISS_THRESHOLD;
  // 오차 20%p 띠: y = x − b 와 y = x + b 사이
  const band = [
    [0, 0],
    [0, b],
    [1 - b, 1],
    [1, 1],
    [1, 1 - b],
    [b, 0],
  ]
    .map(([px, py]) => `${x(px)},${y(py)}`)
    .join(" ");
  return (
    <figure className="mx-auto w-full max-w-sm rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
      <svg viewBox={`0 0 ${S} ${S}`} className="w-full" role="img" aria-label={`예측 대 실제 성취도, 시험 ${points.length}건`}>
        <polygon points={band} fill="#f1f5f9" />
        {[0, 0.5, 1].map((v) => (
          <g key={v}>
            <line x1={x(0)} x2={x(1)} y1={y(v)} y2={y(v)} stroke="#e2e8f0" strokeWidth={1} />
            <text x={pad - 6} y={y(v) + 4} textAnchor="end" fontSize={10} fill="#64748b">
              {v * 100}
            </text>
            <text x={x(v)} y={S - pad + 14} textAnchor="middle" fontSize={10} fill="#64748b">
              {v * 100}
            </text>
          </g>
        ))}
        <line x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} stroke="#94a3b8" strokeWidth={1} strokeDasharray="4 3" />
        {points.map((p) => (
          <circle key={p.id} cx={x(p.predicted)} cy={y(p.actual)} r={5} fill="#257de0" stroke="#ffffff" strokeWidth={2}>
            <title>{`${p.studentName} · ${DOMAIN_LABEL[p.domain]} · ${p.gradedAt.getMonth() + 1}/${p.gradedAt.getDate()} — 예측 ${Math.round(p.predicted * 100)}% · 실제 ${Math.round(p.actual * 100)}%`}</title>
          </circle>
        ))}
        <text x={x(0.5)} y={S - 4} textAnchor="middle" fontSize={11} fill="#475569">
          예측 성취도 (%)
        </text>
        <text x={10} y={y(0.5)} textAnchor="middle" fontSize={11} fill="#475569" transform={`rotate(-90 10 ${y(0.5)})`}>
          실제 성취도 (%)
        </text>
      </svg>
      <figcaption className="mt-1 text-xs text-slate-500">점선 = 정확히 맞음 · 회색 띠 = 오차 20%p 안 · 점 위에 올리면 학생과 날짜</figcaption>
    </figure>
  );
}
