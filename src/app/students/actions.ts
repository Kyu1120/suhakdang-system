"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { LEARNED_WEIGHT_KEYS, SIGMA_KEY_OF, STREAK_FIELD, WEIGHT_META, type Domain, type LearnedWeightKey, type WeightKey } from "@/lib/domain";
import { adjustWeights } from "@/lib/engine/adjust";
import { PIN_MESSAGE, verifyAdminPin } from "@/lib/admin-pin";
import { ClassMinutesSchema, StudentCreateSchema, bounded, studentFormDataToObject, type StudentFormState } from "@/lib/student-input";

// 이 앱은 선생님 1인이 로컬에서 쓰는 도구라 인증이 없다. 외부에 배포할 때는 여기서 권한 검사를 추가해야 한다.

/** 신규 학생 등록 (Cold Start: 9대 가중치 + sigma 초기값 + 영역별 시작 진도) */
export async function createStudent(_prev: StudentFormState, formData: FormData): Promise<StudentFormState> {
  const parsed = StudentCreateSchema.safeParse(studentFormDataToObject(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      (fieldErrors[key] ??= []).push(issue.message);
    }
    return { message: "입력값을 확인해 주세요.", fieldErrors };
  }
  const { intuitionTags, algebraNodeId, geometryNodeId, statisticsNodeId, ...rest } = parsed.data;

  // 시작 진도 단원이 실제로 존재하고 해당 영역의 단원인지 확인 (CLAUDE.md §3.1 영역 분리)
  const picks: [keyof typeof nodeIds, Domain][] = [
    ["algebraNodeId", "ALGEBRA"],
    ["geometryNodeId", "GEOMETRY"],
    ["statisticsNodeId", "STATISTICS"],
  ];
  const nodeIds = { algebraNodeId, geometryNodeId, statisticsNodeId };
  const ids = Object.values(nodeIds).filter((v): v is string => v !== null);
  const nodes = await prisma.curriculumNode.findMany({ where: { id: { in: ids } }, select: { id: true, domain: true } });
  const fieldErrors: Record<string, string[]> = {};
  for (const [field, domain] of picks) {
    const id = nodeIds[field];
    if (id && nodes.find((n) => n.id === id)?.domain !== domain) fieldErrors[field] = ["올바른 진도 단원을 선택하세요."];
  }
  if (Object.keys(fieldErrors).length) return { message: "입력값을 확인해 주세요.", fieldErrors };

  const student = await prisma.student.create({
    data: {
      ...rest,
      ...nodeIds,
      intuitionTags: JSON.stringify(intuitionTags),
    },
    select: { id: true },
  });

  redirect(`/students/${student.id}?created=1`);
}

/** 학생 수업 시간(분) 변경. 다음에 만드는 처방전부터 반영된다 (§3.7) */
export async function updateClassMinutes(studentId: string, formData: FormData): Promise<void> {
  const parsed = ClassMinutesSchema.safeParse(formData.get("classMinutes"));
  if (!parsed.success) redirect(`/students/${studentId}?classMinutesError=1`);
  await prisma.student.update({ where: { id: studentId }, data: { classMinutes: parsed.data } });
  redirect(`/students/${studentId}?classMinutesSaved=1`);
}

/** 선생님 수동 해소: 약점 대기열 항목을 끝낸다 (§3.7, 2026-12-15 결정) */
export async function resolveWeakness(weaknessId: string): Promise<void> {
  const w = await prisma.weaknessQueue.findUnique({ where: { id: weaknessId }, select: { studentId: true, resolved: true, reason: true } });
  if (!w) redirect("/students");
  if (!w.resolved) {
    await prisma.weaknessQueue.update({
      where: { id: weaknessId },
      // 원래 등록 사유(역전파·조건부 진급)는 남기고 해소 방법을 덧붙인다
      data: { resolved: true, resolvedAt: new Date(), reason: `${w.reason ?? "등록 사유 없음"} → 선생님 수동 해소` },
    });
  }
  redirect(`/students/${w.studentId}?weaknessResolved=1`);
}

export type AdjustState = { message?: string };

/**
 * 가중치 보정 — 원장 PIN과 사유가 있어야 저장된다 (2026-12-15 결정).
 * 학습 가중치는 sigma를 0.60 이상으로 올리고 연속 이탈 횟수를 0으로 한다. 바뀐 키마다 기록을 남긴다.
 */
export async function adjustStudentWeights(studentId: string, _prev: AdjustState, formData: FormData): Promise<AdjustState> {
  const reason = String(formData.get("reason") ?? "").trim();
  if (!reason) return { message: "보정 사유를 적어 주세요." };
  if (reason.length > 200) return { message: "사유는 200자 이하로 적어 주세요." };
  const requested: Partial<Record<WeightKey, number>> = {};
  for (const m of WEIGHT_META) {
    const raw = formData.get(m.key);
    if (raw === null || String(raw).trim() === "") continue;
    const parsed = bounded(m.key).safeParse(raw);
    if (!parsed.success) return { message: `${m.label}: ${parsed.error.issues[0]?.message ?? "값을 확인해 주세요."}` };
    requested[m.key] = parsed.data;
  }

  const pin = verifyAdminPin(String(formData.get("pin") ?? ""), `adjust:${studentId}`);
  if (pin !== "ok") return { message: PIN_MESSAGE[pin] };

  const s = await prisma.student.findUnique({ where: { id: studentId } });
  if (!s) return { message: "학생을 찾을 수 없습니다." };
  const changes = adjustWeights({
    weights: Object.fromEntries(WEIGHT_META.map((m) => [m.key, s[m.key]])) as Record<WeightKey, number>,
    sigmas: Object.fromEntries(LEARNED_WEIGHT_KEYS.map((k) => [k, s[SIGMA_KEY_OF[k]]])) as Record<LearnedWeightKey, number>,
    requested,
  });
  if (changes.length === 0) return { message: "바뀐 값이 없습니다." };

  await prisma.$transaction(async (tx) => {
    const data: Record<string, number> = {};
    for (const c of changes) {
      data[c.key] = c.after;
      if (c.sigmaAfter !== null) {
        const k = c.key as LearnedWeightKey;
        data[SIGMA_KEY_OF[k]] = c.sigmaAfter;
        data[STREAK_FIELD[k]] = 0;
      }
    }
    await tx.student.update({ where: { id: studentId }, data });
    await tx.weightAdjustment.createMany({
      data: changes.map((c) => ({ studentId, key: c.key, before: c.before, after: c.after, sigmaBefore: c.sigmaBefore, sigmaAfter: c.sigmaAfter, reason })),
    });
  });
  redirect(`/students/${studentId}?weightsAdjusted=${changes.length}`);
}
