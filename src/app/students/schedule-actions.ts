"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { DateKeySchema, SCHEDULE_CHANGE_KINDS, TimeSchema } from "@/lib/schedule";

// 선생님 1인 로컬 도구라 인증이 없다. 외부 배포 시 여기서 권한 검사를 추가해야 한다.

export type ScheduleFormState = { message?: string };

/** 매주 고정 수업 저장: 요일마다 체크와 시작 시각 (2026-12-16 결정) */
export async function saveWeeklySchedule(studentId: string, _prev: ScheduleFormState, formData: FormData): Promise<ScheduleFormState> {
  const student = await prisma.student.findUnique({ where: { id: studentId }, select: { id: true } });
  if (!student) return { message: "학생을 찾을 수 없습니다." };
  const slots: { weekday: number; startTime: string }[] = [];
  for (let weekday = 0; weekday < 7; weekday++) {
    if (formData.get(`day-${weekday}`) !== "on") continue;
    const time = TimeSchema.safeParse(String(formData.get(`time-${weekday}`) ?? ""));
    if (!time.success) return { message: "체크한 요일마다 시작 시각을 HH:MM으로 입력하세요." };
    slots.push({ weekday, startTime: time.data });
  }
  await prisma.$transaction([
    prisma.studentSchedule.deleteMany({ where: { studentId } }),
    prisma.studentSchedule.createMany({ data: slots.map((s) => ({ ...s, studentId })) }),
  ]);
  redirect(`/students/${studentId}?scheduleSaved=1#schedule`);
}

const ChangeSchema = z
  .object({
    date: DateKeySchema,
    kind: z.enum(SCHEDULE_CHANGE_KINDS, "결석·휴강 또는 보강·추가 수업을 고르세요."),
    startTime: z.string().trim(),
    note: z.string().trim().max(100, "메모는 100자 이하로 적어 주세요."),
  })
  .superRefine((v, ctx) => {
    if (v.kind === "EXTRA" && !TimeSchema.safeParse(v.startTime).success)
      ctx.addIssue({ code: "custom", path: ["startTime"], message: "보강·추가 수업은 시작 시각을 HH:MM으로 입력하세요." });
  });

/** 날짜별 예외 추가: 그날 결석·휴강(CANCEL) 또는 보강·추가 수업(EXTRA) */
export async function addScheduleChange(studentId: string, _prev: ScheduleFormState, formData: FormData): Promise<ScheduleFormState> {
  const parsed = ChangeSchema.safeParse({
    date: formData.get("date"),
    kind: formData.get("kind"),
    startTime: String(formData.get("startTime") ?? ""),
    note: String(formData.get("note") ?? ""),
  });
  if (!parsed.success) return { message: parsed.error.issues[0]?.message ?? "입력값을 확인해 주세요." };
  const v = parsed.data;
  const student = await prisma.student.findUnique({ where: { id: studentId }, select: { id: true } });
  if (!student) return { message: "학생을 찾을 수 없습니다." };

  if (v.kind === "CANCEL") {
    const dup = await prisma.scheduleException.findFirst({ where: { studentId, date: v.date, kind: "CANCEL" } });
    if (dup) return { message: "그날은 이미 결석·휴강으로 적혀 있습니다." };
  }
  await prisma.scheduleException.create({
    data: { studentId, date: v.date, kind: v.kind, startTime: v.kind === "EXTRA" ? v.startTime : null, note: v.note || null },
  });
  redirect(`/students/${studentId}?scheduleChanged=1#schedule`);
}

/** 날짜별 예외 지우기 (되돌리기) */
export async function deleteScheduleChange(changeId: string): Promise<void> {
  const c = await prisma.scheduleException.findUnique({ where: { id: changeId }, select: { studentId: true } });
  if (!c) redirect("/students");
  await prisma.scheduleException.delete({ where: { id: changeId } });
  redirect(`/students/${c.studentId}?scheduleChanged=1#schedule`);
}
