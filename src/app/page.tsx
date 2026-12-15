import { Suspense } from "react";
import Link from "next/link";
import { ClipboardCheck, ClipboardPlus, Hourglass } from "lucide-react";
import { getDashboard } from "@/lib/queries";
import { parsePrescription } from "@/lib/prescription";
import { DOMAINS, DOMAIN_LABEL, type Domain } from "@/lib/domain";
import { DOMAIN_STYLE } from "@/lib/ui";
import { ConceptBadge, DecisionBadge } from "@/components/prescription-card";

export default function DashboardPage() {
  return (
    <div>
      <h1 className="text-2xl font-bold text-slate-900">오늘 수업 대시보드</h1>
      <p className="mt-1 text-sm text-slate-500">학생별 진도, 승인 대기 처방전, 준비된 매쓰플랫 출제 세팅을 한눈에 봅니다.</p>
      <Suspense fallback={<p className="mt-6 text-sm text-slate-500">불러오는 중…</p>}>
        <Cards />
      </Suspense>
    </div>
  );
}

const NODE_KEY: Record<Domain, "algebraNode" | "geometryNode" | "statisticsNode"> = {
  ALGEBRA: "algebraNode",
  GEOMETRY: "geometryNode",
  STATISTICS: "statisticsNode",
};

async function Cards() {
  const students = await getDashboard();
  if (students.length === 0) {
    return (
      <p className="mt-6 rounded-xl bg-white p-6 text-sm text-slate-600 shadow-sm ring-1 ring-slate-200">
        재원생이 없습니다.{" "}
        <Link href="/students/new" className="font-medium text-indigo-600">
          신규 학생 등록
        </Link>
      </p>
    );
  }
  const pendingCount = students.filter((s) => s.assessments.some((a) => a.status === "GRADED")).length;

  return (
    <>
      {pendingCount > 0 && (
        <p className="mt-4 flex items-center gap-2 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <Hourglass className="size-4" aria-hidden /> 승인 대기 처방전이 있는 학생 {pendingCount}명
        </p>
      )}
      <ul className="mt-6 grid gap-4 md:grid-cols-2">
        {students.map((s) => {
          const pending = s.assessments.find((a) => a.status === "GRADED");
          const pendingRx = pending ? parsePrescription(pending.aiPrescriptionJson) : null;
          const upcoming = s.assessments.find((a) => a.status === "PRESCRIBED");
          const upcomingRx = upcoming ? parsePrescription(upcoming.aiPrescriptionJson) : null;
          return (
            <li key={s.id} className="space-y-3 rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
              <div className="flex items-baseline justify-between gap-2">
                <Link href={`/students/${s.id}`} className="text-lg font-semibold text-slate-900 hover:text-indigo-600">
                  {s.name}
                  <span className="ml-2 text-sm font-medium text-slate-500">{s.grade}</span>
                </Link>
              </div>
              <ul className="space-y-1 text-sm">
                {DOMAINS.map((d) => {
                  const n = s[NODE_KEY[d]];
                  return (
                    <li key={d} className="flex items-center gap-2">
                      <span className={`w-10 shrink-0 rounded px-1.5 py-0.5 text-center text-xs font-semibold ring-1 ${DOMAIN_STYLE[d].badge}`}>{DOMAIN_LABEL[d]}</span>
                      {n ? (
                        <span className="truncate text-slate-700">
                          <span className="mr-1 text-xs text-slate-400">{n.gradeLevel}</span>
                          {n.unitName}
                        </span>
                      ) : (
                        <span className="text-slate-400">미설정</span>
                      )}
                    </li>
                  );
                })}
              </ul>

              {pending && (
                <Link
                  href={`/assessments/${pending.id}/result`}
                  className="block rounded-lg bg-amber-50 px-3 py-2 text-sm ring-1 ring-amber-200 hover:bg-amber-100"
                >
                  <span className="flex flex-wrap items-center gap-2 font-semibold text-amber-900">
                    <Hourglass className="size-4" aria-hidden /> 처방전 승인 대기
                    {pendingRx && <DecisionBadge decision={pendingRx.decision} />}
                    {pendingRx?.needsConceptExplanation && <ConceptBadge />}
                  </span>
                  <span className="mt-1 block text-xs text-amber-800">{pending.targetNode.unitName} 채점 완료 → 확인하고 승인/수정하기</span>
                </Link>
              )}

              {upcoming ? (
                <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm ring-1 ring-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">
                      매쓰플랫 출제 처방 {upcomingRx?.needsConceptExplanation && <ConceptBadge />}
                    </span>
                    <Link href={`/assessments/${upcoming.id}/grade`} className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-500">
                      <ClipboardCheck className="size-4" aria-hidden /> 채점하기
                    </Link>
                  </div>
                  <p className="mt-1 text-slate-700">
                    [총 {upcoming.coreCount + upcoming.bufferCount}문항 / {upcoming.allocatedMinutes}분] 복습 {upcoming.reviewCount} · 현 진도 {upcoming.currentCount} · 버퍼{" "}
                    {upcoming.bufferCount}
                  </p>
                  <p className="text-xs text-slate-500">
                    {upcoming.targetNode.gradeLevel} {upcoming.targetNode.unitName}
                    {upcomingRx && ` · 하 ${upcomingRx.plan.current.low} / 중 ${upcomingRx.plan.current.mid} / 상 ${upcomingRx.plan.current.high}`}
                  </p>
                  {upcomingRx && <p className="mt-1 line-clamp-2 text-xs text-violet-800">{upcomingRx.interventionGuide}</p>}
                </div>
              ) : (
                !pending && (
                  <Link href={`/assessments/new?studentId=${s.id}`} className="inline-flex items-center gap-1 text-sm font-medium text-indigo-600 hover:text-indigo-500">
                    <ClipboardPlus className="size-4" aria-hidden /> 준비된 시험 없음 · 시험 만들기
                  </Link>
                )
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
