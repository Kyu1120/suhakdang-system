import type { Domain } from "./domain";

/** 영역별 색상 (Tailwind 클래스는 빌드 시 탐지되도록 전체 문자열로 둔다) */
export const DOMAIN_STYLE: Record<Domain, { badge: string; bar: string; band: string; text: string }> = {
  ALGEBRA: { badge: "bg-indigo-50 text-indigo-700 ring-indigo-200", bar: "bg-indigo-500", band: "bg-indigo-200", text: "text-indigo-700" },
  GEOMETRY: { badge: "bg-emerald-50 text-emerald-700 ring-emerald-200", bar: "bg-emerald-500", band: "bg-emerald-200", text: "text-emerald-700" },
  STATISTICS: { badge: "bg-amber-50 text-amber-700 ring-amber-200", bar: "bg-amber-500", band: "bg-amber-200", text: "text-amber-700" },
};

export function formatPercent(v: number) {
  return `${Math.round(v * 100)}%`;
}

export function formatDate(d: Date) {
  return new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "long", day: "numeric" }).format(d);
}
