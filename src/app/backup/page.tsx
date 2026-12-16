import { Suspense } from "react";
import { connection } from "next/server";
import { AlertTriangle, CheckCircle2, DatabaseBackup } from "lucide-react";
import { BACKUP_KEEP, backupDir, listBackups } from "@/lib/backup";
import { backupNow } from "./actions";

// DB 백업 (CLAUDE.md §3.10): 하루 한 번 자동 + [지금 백업], 최근 30개 보관. 복원은 화면에서 하지 않는다(실수 방지).

export default function BackupPage(props: PageProps<"/backup">) {
  return (
    <Suspense fallback={<p className="text-sm text-slate-500">불러오는 중…</p>}>
      <Backups searchParams={props.searchParams} />
    </Suspense>
  );
}

const dateTime = new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit" });

async function Backups({ searchParams }: { searchParams: PageProps<"/backup">["searchParams"] }) {
  await connection();
  const query = await searchParams;
  const files = listBackups();
  const dir = backupDir();
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">데이터 백업</h1>
          <p className="mt-1 text-sm text-slate-500">
            하루 한 번(그날 처음 대시보드를 열거나 채점·승인할 때) 자동으로 백업하고, 최근 {BACKUP_KEEP}개를 남깁니다.
          </p>
        </div>
        <form action={backupNow}>
          <button type="submit" className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500">
            <DatabaseBackup className="size-4" aria-hidden /> 지금 백업
          </button>
        </form>
      </header>

      {typeof query.saved === "string" && (
        <p role="status" className="flex items-center gap-2 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800 ring-1 ring-emerald-200">
          <CheckCircle2 className="size-4" aria-hidden /> 백업했습니다: {query.saved}
        </p>
      )}
      {query.failed === "1" && (
        <p role="alert" className="flex items-center gap-2 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200">
          <AlertTriangle className="size-4" aria-hidden /> 백업에 실패했습니다. 디스크 공간과 폴더 권한을 확인해 주세요.
        </p>
      )}

      <section className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <h2 className="font-semibold text-slate-900">백업 목록 <span className="text-sm font-normal text-slate-500">· {files.length}개</span></h2>
        <p className="mt-1 break-all text-xs text-slate-500">저장 위치: {dir}</p>
        {files.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">아직 백업이 없습니다.</p>
        ) : (
          <table className="mt-3 w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="py-1 font-medium">만든 시각</th>
                <th className="py-1 font-medium">종류</th>
                <th className="py-1 text-right font-medium">크기</th>
                <th className="py-1 pl-4 font-medium">파일</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {files.map((f) => (
                <tr key={f.name}>
                  <td className="py-1.5 text-slate-800">{dateTime.format(f.createdAt)}</td>
                  <td className="py-1.5 text-slate-600">{f.kind === "MANUAL" ? "직접" : "자동"}</td>
                  <td className="py-1.5 text-right tabular-nums text-slate-600">{(f.bytes / 1024).toFixed(0)} KB</td>
                  <td className="py-1.5 pl-4 font-mono text-xs text-slate-500">{f.name}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="rounded-xl bg-amber-50 p-5 text-sm text-amber-900 ring-1 ring-amber-200">
        <h2 className="font-semibold">복원하는 법 (필요할 때만)</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>터미널에서 개발 서버를 멈춥니다 (Ctrl + C).</li>
          <li>지금 DB를 혹시 몰라 따로 둡니다: prisma/dev.db → prisma/dev.db.before-restore</li>
          <li>되돌릴 백업 파일을 prisma/dev.db 이름으로 복사합니다.</li>
          <li>서버를 다시 켭니다 (npm run dev).</li>
        </ol>
        <p className="mt-2 text-xs">이 컴퓨터 안에만 저장되므로 노트북 분실·고장은 막지 못합니다. 가끔 외장 디스크 등에 폴더째 복사해 두세요.</p>
      </section>
    </div>
  );
}
