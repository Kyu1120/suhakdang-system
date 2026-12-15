import { Suspense } from "react";
import Link from "next/link";
import { UserPlus, Users } from "lucide-react";
import { getStudents } from "@/lib/queries";
import { DOMAINS, DOMAIN_LABEL, type Domain } from "@/lib/domain";
import { DOMAIN_STYLE, formatDate, formatPercent } from "@/lib/ui";

export default function StudentsPage() {
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">학생 관리</h1>
          <p className="mt-1 text-sm text-slate-500">영역별 진도와 목표 성취도를 한눈에 확인합니다.</p>
        </div>
        <Link
          href="/students/new"
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500"
        >
          <UserPlus className="size-4" aria-hidden /> 신규 학생 등록
        </Link>
      </div>
      <div className="mt-6">
        <Suspense fallback={<p className="text-sm text-slate-500">학생 목록을 불러오는 중…</p>}>
          <StudentTable />
        </Suspense>
      </div>
    </div>
  );
}

const NODE_KEY: Record<Domain, "algebraNode" | "geometryNode" | "statisticsNode"> = {
  ALGEBRA: "algebraNode",
  GEOMETRY: "geometryNode",
  STATISTICS: "statisticsNode",
};

async function StudentTable() {
  const students = await getStudents();

  if (students.length === 0) {
    return (
      <div className="rounded-xl bg-white px-6 py-16 text-center shadow-sm ring-1 ring-slate-200">
        <Users className="mx-auto size-10 text-slate-300" aria-hidden />
        <p className="mt-3 font-medium text-slate-800">아직 등록된 학생이 없습니다</p>
        <p className="mt-1 text-sm text-slate-500">첫 학생을 등록하고 초기 가중치를 세팅해 보세요.</p>
        <Link href="/students/new" className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-indigo-600 hover:text-indigo-500">
          <UserPlus className="size-4" aria-hidden /> 신규 학생 등록
        </Link>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
      <table className="w-full min-w-[760px] text-left text-sm">
        <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
          <tr>
            <th className="px-4 py-3 font-medium">이름</th>
            <th className="px-4 py-3 font-medium">학년</th>
            {DOMAINS.map((d) => (
              <th key={d} className="px-4 py-3 font-medium">
                {DOMAIN_LABEL[d]} 진도
              </th>
            ))}
            <th className="px-4 py-3 font-medium">목표 성취도</th>
            <th className="px-4 py-3 font-medium">등록일</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {students.map((s) => (
            <tr key={s.id} className="hover:bg-slate-50">
              <td className="px-4 py-3">
                <Link href={`/students/${s.id}`} className="font-medium text-slate-900 hover:text-indigo-600">
                  {s.name}
                </Link>
                {!s.isActive && <span className="ml-2 text-xs text-slate-400">비활성</span>}
              </td>
              <td className="px-4 py-3 text-slate-600">{s.grade}</td>
              {DOMAINS.map((d) => {
                const node = s[NODE_KEY[d]];
                return (
                  <td key={d} className="px-4 py-3">
                    {node ? (
                      <span className="block max-w-[180px]">
                        <span className={`mr-1.5 rounded px-1.5 py-0.5 text-xs ring-1 ${DOMAIN_STYLE[d].badge}`}>{node.gradeLevel}</span>
                        <span className="text-slate-700">{node.unitName}</span>
                      </span>
                    ) : (
                      <span className="text-slate-400">미설정</span>
                    )}
                  </td>
                );
              })}
              <td className="px-4 py-3 font-mono tabular-nums text-slate-700">{formatPercent(s.targetMastery)}</td>
              <td className="px-4 py-3 text-slate-500">{formatDate(s.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
