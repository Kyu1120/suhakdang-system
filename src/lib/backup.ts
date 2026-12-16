import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";
import { toDateKey } from "./schedule";

// DB 자동 백업 (2026-12-16 결정, CLAUDE.md §3.10): 이 컴퓨터 안 prisma/backups 에 하루 한 번 + [지금 백업], 최근 30개 보관.
// SQLite `VACUUM INTO`로 복사하므로 앱이 쓰는 중에도 깨지지 않은 사본이 만들어진다.

export const BACKUP_KEEP = 30;
const PREFIX = "suhakdang-";

/** Prisma와 같은 규칙: file:./x.db 는 prisma/ 폴더 기준 */
export function dbPath() {
  const url = process.env.DATABASE_URL ?? "file:./dev.db";
  const file = url.replace(/^file:/, "");
  return file.startsWith("/") ? file : resolve(process.cwd(), "prisma", file);
}

export function backupDir() {
  return process.env.BACKUP_DIR ? resolve(process.env.BACKUP_DIR) : resolve(process.cwd(), "prisma", "backups");
}

export type BackupFile = { name: string; createdAt: Date; bytes: number; kind: "AUTO" | "MANUAL" };

export function listBackups(): BackupFile[] {
  const dir = backupDir();
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => n.startsWith(PREFIX) && n.endsWith(".db"))
    .map((name) => {
      const st = statSync(join(dir, name));
      return { name, createdAt: st.mtime, bytes: st.size, kind: name.includes("-manual") ? ("MANUAL" as const) : ("AUTO" as const) };
    })
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

function stamp(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${toDateKey(d)}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** 백업 하나를 만들고 오래된 것을 정리한다. 만든 파일 이름을 돌려준다 */
export function createBackup(kind: "AUTO" | "MANUAL", now = new Date()): string {
  const dir = backupDir();
  mkdirSync(dir, { recursive: true });
  const name = `${PREFIX}${stamp(now)}${kind === "MANUAL" ? "-manual" : ""}.db`;
  const target = join(dir, name);
  if (existsSync(target)) return name;
  const db = new DatabaseSync(dbPath());
  try {
    db.exec(`VACUUM INTO '${target.replaceAll("'", "''")}'`);
  } finally {
    db.close();
  }
  for (const old of listBackups().slice(BACKUP_KEEP)) unlinkSync(join(dir, old.name));
  return name;
}

/** 오늘 만든 백업이 없으면 하나 만든다. 실패해도 앱 동작은 막지 않는다 */
export function ensureDailyBackup(now = new Date()) {
  try {
    const today = toDateKey(now);
    if (listBackups().some((b) => toDateKey(b.createdAt) === today)) return null;
    return createBackup("AUTO", now);
  } catch (e) {
    console.error("[백업] 자동 백업 실패:", e);
    return null;
  }
}
