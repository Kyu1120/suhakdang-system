"use server";

import { buildRetrySheet } from "@/lib/retry-sheet";
import { ensureDailyBackup } from "@/lib/backup";
import { approvalSelect, ensureFreshPrescription, staleReason, triageRow } from "@/lib/prescription-status";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { buildQuestions, zodFieldErrors, type FormState } from "@/lib/assessment-input";
import { DECISIONS, requeueTimes } from "@/lib/engine/prescribe";
import { MINUTES_INPUT_MAX, N_CORE_INPUT_MAX, N_CORE_MIN } from "@/lib/domain";
import {
  CONCEPT_FIELD,
  DECISION_LABEL,
  NODE_FIELD,
  RETRY_FIELD,
  allowedDecisions,
  fallbackGuide,
  generatePrescription,
  loadContext,
  parsePrescription,
  resolveNext,
  savePrescription,
  WrongModeSchema,
  type Prescription,
} from "@/lib/prescription";

// 선생님 1인 로컬 도구라 인증이 없다. 외부 배포 시 여기서 권한 검사를 추가해야 한다.

async function pendingAssessment(id: string) {
  const a = await prisma.assessment.findUnique({ where: { id }, select: { id: true, studentId: true, status: true, approvalStatus: true, aiPrescriptionJson: true, gradedAt: true } });
  if (!a) return { error: "시험을 찾을 수 없습니다." } as const;
  if (a.status !== "GRADED" || a.approvalStatus !== "PENDING") return { error: "이미 승인·수정이 끝난 처방전입니다." } as const;
  // §3.7·§3.12: 처방전을 만든 뒤 기준이 바뀌었으면 확정하지 않는다 (호출한 쪽이 자동으로 다시 만든다)
  const stale = await staleReason(a);
  const rx = parsePrescription(a.aiPrescriptionJson);
  if (stale || !rx) return { stale: stale ?? "처방전 없음" } as const;
  return { a, rx } as const;
}

/** 낡은 처방이면 현재 기준으로 다시 만들고 결과 화면으로 돌려보낸다 (선생님이 바뀐 내용을 보고 다시 확정) */
async function regenerateStale(id: string): Promise<never> {
  await ensureFreshPrescription(id);
  redirect(`/assessments/${id}/result`);
}

/** 처방전 다시 생성 (AI 재호출, 승인 전에만) */
export async function regeneratePrescription(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = String(formData.get("assessmentId") ?? "");
  const a = await prisma.assessment.findUnique({ where: { id }, select: { status: true, approvalStatus: true } });
  if (!a) return { message: "시험을 찾을 수 없습니다." };
  if (a.status !== "GRADED" || a.approvalStatus !== "PENDING") return { message: "이미 승인·수정이 끝난 처방전입니다." };
  try {
    await savePrescription(id, await generatePrescription(id));
  } catch (e) {
    return { message: e instanceof Error ? e.message : "처방전을 만들지 못했습니다." };
  }
  redirect(`/assessments/${id}/result?regenerated=1`);
}

/**
 * 확정: 진도 포인터·체류 횟수 갱신, 조건부 진급 약점 등록, 다음 시험 세션 생성, 선생님 피드백 누적.
 * 동시 클릭 방지를 위해 GRADED·PENDING 상태일 때만 CLOSED로 바꾼다.
 */
async function commit(
  assessmentId: string,
  mode: "APPROVED" | "MODIFIED",
  original: Prescription,
  final: Prescription,
  note: string | null,
  diff: Record<string, unknown> | null,
) {
  const a = await prisma.assessment.findUniqueOrThrow({ where: { id: assessmentId }, include: { student: true } });
  const s = a.student;
  const testTarget = final.transition.testTargetNode;
  const plan = final.plan;
  const questions = buildQuestions({ review: plan.review, current: plan.current }, testTarget.id);

  return prisma.$transaction(async (tx) => {
    const claim = await tx.assessment.updateMany({
      where: { id: a.id, status: "GRADED", approvalStatus: "PENDING" },
      data: {
        status: "CLOSED",
        approvalStatus: mode,
        teacherOverrideNote: note,
        // 확정하면 채점 취소는 더 이상 할 수 없다
        gradingUndo: null,
        // 이 시험 화면에는 원래 제안을 두되, 실제 해소 확정 결과를 함께 남긴다
        aiPrescriptionJson: JSON.stringify({ ...original, confirmedResolve: final.weaknessUpdate.resolve.map((w) => w.unitName) } satisfies Prescription),
      },
    });
    if (claim.count !== 1) return null;

    await tx.student.update({
      where: { id: s.id },
      data: {
        [NODE_FIELD[final.trackDomain]]: final.transition.progressNode.id,
        [RETRY_FIELD[final.trackDomain]]: final.transition.retryCountAfter,
      },
    });

    // §3.7 약점 해소·순환 확정 (그사이 이미 해소된 항목은 건드리지 않는다)
    const now = new Date();
    const resolveIds = final.weaknessUpdate.resolve.map((w) => w.id);
    if (resolveIds.length) await tx.weaknessQueue.updateMany({ where: { id: { in: resolveIds }, resolved: false }, data: { resolved: true, resolvedAt: now } });
    // 함께 맨 뒤로 가는 항목은 대기열 순서를 지키도록 1ms씩 차이를 둔다 (미리 계산한 다음 시험 구성과 일치)
    for (const r of requeueTimes(final.weaknessUpdate.requeue, now)) {
      await tx.weaknessQueue.updateMany({ where: { id: r.id, resolved: false }, data: { queuedAt: r.queuedAt } });
    }

    const weakId = final.transition.weaknessNodeId;
    if (weakId) {
      const existing = await tx.weaknessQueue.findFirst({ where: { studentId: s.id, nodeId: weakId, resolved: false } });
      if (!existing) await tx.weaknessQueue.create({ data: { studentId: s.id, nodeId: weakId, priority: "NORMAL", reason: "조건부 진급 이관" } });
    }

    const next = await tx.assessment.create({
      data: {
        studentId: s.id,
        targetNodeId: testTarget.id,
        domain: testTarget.domain,
        allocatedMinutes: plan.minutes,
        coreCount: plan.nCore,
        reviewCount: plan.nReview,
        currentCount: plan.nCurrent,
        predictedScore: s[CONCEPT_FIELD[testTarget.domain]],
        // 수업 앞 오답 복습: 이 시험(방금 채점한 시험)의 X·T·C (2026-12-16 결정)
        reviewMinutes: plan.reviewMinutes,
        retrySheet: retrySheetJson(a.id, plan.retry),
        aiPrescriptionJson: JSON.stringify(final),
        prescriptionSource: final.source,
        approvalStatus: mode,
        questions: { create: questions.map((q) => ({ ...q, status: "CORRECT" })) },
      },
      select: { id: true },
    });

    await tx.teacherFeedback.create({
      data: { studentId: s.id, assessmentId: a.id, action: mode, note, diffJson: diff ? JSON.stringify(diff) : null },
    });
    return next.id;
  });
}

/** 처방전의 오답 복습 목록 → Assessment.retrySheet JSON (없으면 null) */
function retrySheetJson(fromAssessmentId: string, retry: Prescription["plan"]["retry"]) {
  const sheet = buildRetrySheet(fromAssessmentId, retry);
  return sheet ? JSON.stringify(sheet) : null;
}

/** [승인] — AI(또는 폴백) 처방 그대로 확정 */
export async function approvePrescription(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = String(formData.get("assessmentId") ?? "");
  const wrongMode = WrongModeSchema.safeParse(formData.get("wrongMode"));
  if (!wrongMode.success) return { message: "오답 출제 방식을 골라 주세요." };
  const p = await pendingAssessment(id);
  if ("error" in p) return { message: p.error };
  if ("stale" in p) return regenerateStale(id);
  ensureDailyBackup(); // 그날 첫 변경 전 백업 (CLAUDE.md §3.10)
  // 오답 출제 방식은 문항 수·구성에 영향이 없어 [승인]에서도 고를 수 있다 (매쓰플랫 오답 학습지를 만드는 방법만 다르다)
  const final: Prescription = { ...p.rx, plan: { ...p.rx.plan, wrongMode: wrongMode.data } };
  const nextId = await commit(id, "APPROVED", p.rx, final, null, null);
  if (!nextId) return { message: "이미 승인·수정이 끝난 처방전입니다." };
  redirect(`/students/${p.a.studentId}?approved=${nextId}`);
}

/**
 * [선택한 처방 모두 승인] — 대시보드의 무난한 처방을 한 번에 확정 (§3.12, 2026-12-16 결정)
 * 한 건씩 다시 확인한다: 그사이 낡았으면 자동으로 다시 만들고 건너뛰며(다시 만든 처방은 예외라 직접 확인),
 * 예외로 바뀌었으면 건너뛴다. 오답 출제 방식은 처방전 값(기본 같은 문제)을 그대로 쓴다.
 */
export async function approveRoutine(_prev: FormState, formData: FormData): Promise<FormState> {
  const ids = [...new Set(formData.getAll("assessmentId").map(String).filter(Boolean))];
  if (ids.length === 0) return { message: "승인할 처방을 골라 주세요." };
  ensureDailyBackup(); // 그날 첫 변경 전 백업 (CLAUDE.md §3.10)
  let approved = 0;
  let skipped = 0;
  // 채점 순서대로 확정한다 (같은 학생의 앞 처방 확정으로 뒤 처방이 낡으면 다시 만들고 건너뛴다)
  const order = await prisma.assessment.findMany({ where: { id: { in: ids } }, select: { id: true }, orderBy: { gradedAt: "asc" } });
  for (const { id } of order) {
    const p = await pendingAssessment(id);
    if ("error" in p) {
      skipped++;
      continue;
    }
    if ("stale" in p) {
      await ensureFreshPrescription(id);
      skipped++;
      continue;
    }
    const row = await prisma.assessment.findUnique({ where: { id }, select: approvalSelect });
    if (!row || !triageRow(row).routine) {
      skipped++;
      continue;
    }
    if (await commit(id, "APPROVED", p.rx, p.rx, null, null)) approved++;
    else skipped++;
  }
  redirect(`/?bulk=${approved}-${skipped}`);
}

const ModifySchema = z.object({
  assessmentId: z.string().min(1),
  decision: z.enum(DECISIONS),
  testTargetNodeId: z.string().min(1, "다음 시험 단원을 고르세요."),
  needsConceptExplanation: z.boolean(),
  minutes: z.coerce.number().int("분 단위 정수").min(5, "5분 이상").max(MINUTES_INPUT_MAX, `${MINUTES_INPUT_MAX}분 이하`),
  nCore: z
    .string()
    .trim()
    .transform((v) => (v === "" ? undefined : Number(v)))
    .pipe(z.number().int("정수로 입력하세요.").min(N_CORE_MIN, `문항 수는 ${N_CORE_MIN}개 이상`).max(N_CORE_INPUT_MAX, `문항 수는 ${N_CORE_INPUT_MAX}개 이하`).optional()),
  note: z.string().trim().min(1, "수정 이유를 한 줄 남겨 주세요. 다음 AI 처방에 반영됩니다.").max(200, "200자 이하로 적어 주세요."),
  /** 해소를 확정할 약점 항목 (처방전의 해소 예정 목록 중 체크한 것) */
  resolveIds: z.array(z.string()),
  wrongMode: WrongModeSchema,
});

/** [수정] — 진도 판정·시험 단원·개념 설명·시간·문항 수를 고치고 한 줄 메모를 남긴다 (다음 AI 호출에 주입) */
export async function modifyPrescription(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = ModifySchema.safeParse({
    assessmentId: formData.get("assessmentId"),
    decision: formData.get("decision"),
    testTargetNodeId: formData.get("testTargetNodeId"),
    needsConceptExplanation: formData.get("needsConceptExplanation") === "on",
    minutes: formData.get("minutes"),
    nCore: String(formData.get("nCore") ?? ""),
    note: String(formData.get("note") ?? ""),
    resolveIds: formData.getAll("resolveIds").map(String),
    wrongMode: formData.get("wrongMode"),
  });
  if (!parsed.success) return { message: "입력값을 확인해 주세요.", fieldErrors: zodFieldErrors(parsed.error) };
  ensureDailyBackup(); // 그날 첫 변경 전 백업 (CLAUDE.md §3.10)
  const input = parsed.data;

  const p = await pendingAssessment(input.assessmentId);
  if ("error" in p) return { message: p.error };
  if ("stale" in p) return regenerateStale(input.assessmentId);
  const rx = p.rx;

  const ctx = await loadContext(input.assessmentId);
  if (!allowedDecisions(ctx).includes(input.decision)) return { message: "이 학생에게는 하향 복습할 선수 단원이 없습니다." };
  const target = await prisma.curriculumNode.findUnique({ where: { id: input.testTargetNodeId }, select: { domain: true } });
  if (!target) return { message: "다음 시험 단원을 다시 골라 주세요." };
  const progressing = input.decision === "ADVANCE" || input.decision === "CONDITIONAL";
  if (progressing && target.domain !== rx.trackDomain) return { message: "진급이면 다음 시험 단원은 같은 영역 트랙 안에서 골라야 합니다." };

  if (input.resolveIds.some((id) => !ctx.pendingWeakness.resolve.includes(id))) return { message: "해소할 약점 단원 값이 올바르지 않습니다. 처방전을 다시 생성해 주세요." };
  const next = await resolveNext(ctx, input.decision, {
    testTargetNodeId: input.testTargetNodeId,
    minutes: input.minutes,
    needsConceptExplanation: input.needsConceptExplanation,
    nCoreOverride: input.nCore,
    resolveIds: input.resolveIds,
    wrongMode: input.wrongMode,
  });
  // 판정이 바뀌면 기존 가이드(원래 판정 기준)는 맞지 않으므로 새 판정의 규칙 기반 가이드로 바꾼다. 선생님 메모는 항상 맨 앞에.
  const decisionChanged = input.decision !== rx.decision;
  const guide = decisionChanged ? fallbackGuide(ctx, input.decision, ctx.snapshot) : null;
  const final: Prescription = {
    ...rx,
    decision: input.decision,
    decisionReason: decisionChanged ? `선생님 수정: ${input.note}` : rx.decisionReason,
    needsConceptExplanation: input.needsConceptExplanation,
    remediationFocus: progressing ? "NONE" : (guide?.remediationFocus ?? rx.remediationFocus),
    interventionGuide: `선생님 메모: ${input.note} — ${guide?.interventionGuide ?? rx.interventionGuide}`,
    explanationPoints: guide?.explanationPoints ?? rx.explanationPoints,
    ...next,
  };

  const summary = (x: Prescription) => ({
    decision: DECISION_LABEL[x.decision],
    testUnit: x.transition.testTargetNode.unitName,
    needsConceptExplanation: x.needsConceptExplanation,
    minutes: x.plan.minutes,
    nCore: x.plan.nCore,
    resolvedWeakness: x.weaknessUpdate.resolve.map((w) => w.unitName).join(", ") || "없음",
    wrongMode: x.plan.wrongMode,
  });
  const before = summary(rx);
  const after = summary(final);
  const changed = (Object.keys(before) as (keyof typeof before)[]).filter((k) => before[k] !== after[k]);
  const diff = { before: Object.fromEntries(changed.map((k) => [k, before[k]])), after: Object.fromEntries(changed.map((k) => [k, after[k]])) };

  const nextId = await commit(input.assessmentId, "MODIFIED", rx, final, input.note, diff);
  if (!nextId) return { message: "이미 승인·수정이 끝난 처방전입니다." };
  redirect(`/students/${p.a.studentId}?approved=${nextId}`);
}
