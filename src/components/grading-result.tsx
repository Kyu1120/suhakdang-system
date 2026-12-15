import { ArrowRight, Zap } from "lucide-react";
import { LEARNED_WEIGHT_KEYS, WEIGHT_META, DOMAIN_LABEL, DOMAINS } from "@/lib/domain";
import type { WeightSnapshot } from "@/lib/assessment-input";
import { formatPercent } from "@/lib/ui";

const labelOf = (k: string) => WEIGHT_META.find((m) => m.key === k)?.label ?? k;

function Delta({ before, after, higherIsWorse }: { before: number; after: number; higherIsWorse?: boolean }) {
  const d = after - before;
  if (Math.abs(d) < 0.0005) return <span className="text-slate-400">±0</span>;
  const good = higherIsWorse ? d < 0 : d > 0;
  return (
    <span className={`font-semibold ${good ? "text-emerald-600" : "text-red-600"}`}>
      {d > 0 ? "+" : "−"}
      {Math.abs(d).toFixed(3)}
    </span>
  );
}

/** 채점 1회의 업데이트 결과: 성취도, 가중치·sigma 변화량, 단원 숙련도 변화, 역전파 */
export function GradingResult({ snapshot, highlight }: { snapshot: WeightSnapshot; highlight: boolean }) {
  const s = snapshot;
  return (
    <section
      aria-labelledby="result-heading"
      className={`rounded-xl bg-white p-6 shadow-sm ring-1 ${highlight ? "ring-2 ring-emerald-400" : "ring-slate-200"}`}
    >
      <h2 id="result-heading" className="text-base font-semibold text-slate-900">
        최근 채점 결과
      </h2>

      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="핵심 가중 성취도" value={formatPercent(s.coreWeightedScore)} sub={s.backprop.applied ? `원 점수 ${formatPercent(s.rawCoreWeightedScore)}` : "진급 판정 기준"} />
        <Stat label="버퍼 성취도" value={s.bufferScore === null ? "–" : formatPercent(s.bufferScore)} sub="w_stretch 전용" />
        {DOMAINS.filter((d) => s.coreScoreByDomain[d] !== undefined).map((d) => (
          <Stat key={d} label={`${DOMAIN_LABEL[d]} 영역 성취도`} value={formatPercent(s.coreScoreByDomain[d]!)} />
        ))}
      </dl>

      {s.backprop.applied && (
        <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800 ring-1 ring-red-200">
          역전파 적용: 현 진도 X 감점의 70% (핵심 배점의 {formatPercent(s.backprop.transferredShare)})를 체크된 선수 단원으로 넘겼습니다 · 단원당{" "}
          {s.backprop.perNodeDeduction.toFixed(3)} 차감
        </p>
      )}

      <div className="mt-5 overflow-x-auto">
        <table className="w-full min-w-[520px] text-left text-sm">
          <caption className="sr-only">가중치 변화</caption>
          <thead className="text-xs text-slate-500">
            <tr className="border-b border-slate-100">
              <th className="py-2 font-medium">가중치</th>
              <th className="py-2 font-medium">관측값</th>
              <th className="py-2 font-medium">변화</th>
              <th className="py-2 font-medium">Δ</th>
              <th className="py-2 font-medium">sigma</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50">
            {LEARNED_WEIGHT_KEYS.filter((k) => s.changes[k]).map((k) => {
              const c = s.changes[k]!;
              const worse = WEIGHT_META.find((m) => m.key === k)?.higherIsWorse;
              return (
                <tr key={k}>
                  <td className="py-2 text-slate-800">{labelOf(k)}</td>
                  <td className="py-2 font-mono tabular-nums text-slate-500">{c.observed === null ? "–" : c.observed.toFixed(3)}</td>
                  <td className="py-2 font-mono tabular-nums text-slate-700">
                    {c.before.toFixed(3)} <ArrowRight className="inline size-3 text-slate-400" aria-label="에서" /> {c.after.toFixed(3)}
                  </td>
                  <td className="py-2 font-mono tabular-nums">
                    <Delta before={c.before} after={c.after} higherIsWorse={worse} />
                  </td>
                  <td className="py-2 font-mono text-xs tabular-nums text-slate-600">
                    {c.sigmaBefore.toFixed(2)} → {c.sigmaAfter.toFixed(2)}
                    {c.shock && (
                      <span className="ml-1.5 inline-flex items-center gap-0.5 rounded bg-amber-100 px-1 font-sans text-amber-800">
                        <Zap className="size-3" aria-hidden />
                        급변
                      </span>
                    )}
                    {c.note && <span className="ml-1.5 font-sans text-slate-400">{c.note}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {s.masteryChanges.length > 0 && (
        <>
          <h3 className="mt-6 text-sm font-semibold text-slate-900">단원 숙련도 변화</h3>
          <ul className="mt-2 divide-y divide-slate-50 text-sm">
            {s.masteryChanges.map((m) => (
              <li key={m.nodeId} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="text-slate-800">
                  <span className="mr-1.5 text-xs text-slate-400">{m.gradeLevel}</span>
                  {m.unitName}
                  {m.backpropDeduction > 0 && <span className="ml-2 rounded bg-red-50 px-1.5 text-xs text-red-700">역전파 −{m.backpropDeduction.toFixed(3)}</span>}
                  {m.observed === null && m.backpropDeduction === 0 && <span className="ml-2 text-xs text-slate-400">결손 체크</span>}
                </span>
                <span className="font-mono tabular-nums text-slate-700">
                  {m.before.toFixed(3)} → {m.after.toFixed(3)} <Delta before={m.before} after={m.after} />
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums text-slate-900">{value}</dd>
      {sub && <dd className="text-[11px] text-slate-400">{sub}</dd>}
    </div>
  );
}
