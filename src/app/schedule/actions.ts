"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { DateKeySchema } from "@/lib/schedule";

// 선생님 1인 로컬 도구라 인증이 없다. 외부 배포 시 여기서 권한 검사를 추가해야 한다.

export type HolidayFormState = { message?: string };

const HolidaySchema = z.object({
  date: DateKeySchema,
  note: z.string().trim().max(50, "사유는 50자 이하로 적어 주세요."),
});

/** 학원 휴무일 추가 (2026-12-16 결정): 그날 모든 학생의 고정 수업이 빠진다 */
export async function addHoliday(_prev: HolidayFormState, formData: FormData): Promise<HolidayFormState> {
  const parsed = HolidaySchema.safeParse({ date: formData.get("date"), note: String(formData.get("note") ?? "") });
  if (!parsed.success) return { message: parsed.error.issues[0]?.message ?? "입력값을 확인해 주세요." };
  const { date, note } = parsed.data;
  const dup = await prisma.academyHoliday.findUnique({ where: { date } });
  if (dup) return { message: "그날은 이미 학원 휴무일입니다." };
  await prisma.academyHoliday.create({ data: { date, note: note || null } });
  redirect(`/schedule?view=month&date=${date}`);
}

/** 학원 휴무일 지우기 */
export async function deleteHoliday(id: string): Promise<void> {
  const h = await prisma.academyHoliday.findUnique({ where: { id }, select: { date: true } });
  if (h) await prisma.academyHoliday.delete({ where: { id } });
  redirect(`/schedule?view=month${h ? `&date=${h.date}` : ""}`);
}
