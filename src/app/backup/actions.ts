"use server";

import { redirect } from "next/navigation";
import { createBackup } from "@/lib/backup";

/** [지금 백업] */
export async function backupNow(): Promise<void> {
  let name: string;
  try {
    name = createBackup("MANUAL");
  } catch (e) {
    console.error("[백업] 수동 백업 실패:", e);
    redirect("/backup?failed=1");
  }
  redirect(`/backup?saved=${encodeURIComponent(name)}`);
}
