import { DOMAIN_LABEL, SIGMA_KEY_OF, WEIGHT_BOUNDS, WEIGHT_META, type SigmaKey, type WeightKey } from "@/lib/domain";
import { DOMAIN_STYLE } from "@/lib/ui";

type Values = Record<WeightKey, number> & Record<SigmaKey, number>;

/**
 * 8대 가중치 벡터 시각화.
 * 학습되는 가중치는 막대(현재값) 위에 ±sigma 범위를 옅은 띠로 겹쳐 '얼마나 확실한 추정인지'를 함께 보여준다.
 */
export function WeightVector({ values }: { values: Values }) {
  return (
    <ul className="space-y-4">
      {WEIGHT_META.map((m) => {
        const value = values[m.key];
        const sigmaKey = m.key in SIGMA_KEY_OF ? SIGMA_KEY_OF[m.key as keyof typeof SIGMA_KEY_OF] : null;
        const sigma = sigmaKey ? values[sigmaKey] : null;

        if (m.key === "maxRetryLimit") {
          const [, max] = WEIGHT_BOUNDS.maxRetryLimit;
          return (
            <li key={m.key}>
              <Header label={m.label} description={m.description} valueText={`${value}회`} />
              <div className="mt-1.5 flex gap-1.5" aria-hidden>
                {Array.from({ length: max }, (_, i) => (
                  <span key={i} className={`h-2.5 flex-1 rounded-full ${i < value ? "bg-slate-700" : "bg-slate-200"}`} />
                ))}
              </div>
            </li>
          );
        }

        const barColor = m.domain ? DOMAIN_STYLE[m.domain].bar : m.higherIsWorse ? "bg-rose-500" : m.key === "targetMastery" ? "bg-slate-700" : "bg-indigo-500";
        const bandColor = m.domain ? DOMAIN_STYLE[m.domain].band : m.higherIsWorse ? "bg-rose-200" : "bg-indigo-200";
        const lo = sigma !== null ? Math.max(0, value - sigma) : null;
        const hi = sigma !== null ? Math.min(1, value + sigma) : null;

        return (
          <li key={m.key}>
            <Header
              label={m.label}
              domainLabel={m.domain ? DOMAIN_LABEL[m.domain] : undefined}
              domainClass={m.domain ? DOMAIN_STYLE[m.domain].text : undefined}
              description={m.description}
              valueText={value.toFixed(2)}
              sigmaText={sigma !== null ? `±${sigma.toFixed(2)}` : undefined}
            />
            <div
              className="relative mt-1.5 h-2.5 rounded-full bg-slate-100"
              role="img"
              aria-label={`${m.label} ${value.toFixed(2)}${sigma !== null ? `, 불확실성 ${sigma.toFixed(2)}` : ""}`}
            >
              {lo !== null && hi !== null && (
                <span className={`absolute inset-y-0 rounded-full opacity-70 ${bandColor}`} style={{ left: `${lo * 100}%`, width: `${(hi - lo) * 100}%` }} />
              )}
              <span className={`absolute inset-y-0 left-0 rounded-full ${barColor}`} style={{ width: `${value * 100}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Header(props: {
  label: string;
  description: string;
  valueText: string;
  sigmaText?: string;
  domainLabel?: string;
  domainClass?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <div className="min-w-0">
        <span className="text-sm font-medium text-slate-800">{props.label}</span>
        {props.domainLabel && <span className={`ml-1.5 text-xs ${props.domainClass}`}>{props.domainLabel}</span>}
        <span className="ml-2 hidden text-xs text-slate-400 sm:inline">{props.description}</span>
      </div>
      <span className="shrink-0 font-mono text-sm tabular-nums text-slate-900">
        {props.valueText}
        {props.sigmaText && <span className="ml-1.5 text-xs text-slate-400">{props.sigmaText}</span>}
      </span>
    </div>
  );
}
