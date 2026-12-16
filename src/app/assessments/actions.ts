"use server";

import { ensureDailyBackup } from "@/lib/backup";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import {
  AssessmentCreateSchema,
  buildQuestions,
  GradeSubmitSchema,
  zodFieldErrors,
  type FormState,
  type WeightSnapshot,
} from "@/lib/assessment-input";
import { DifficultySchema, DomainSchema, LEARNED_WEIGHT_KEYS, REVIEW_MINUTES, SIGMA_KEY_OF, STREAK_FIELD, SectionSchema, type Domain, type LearnedWeightKey } from "@/lib/domain";
import { GradingUndoSchema, parseGradingUndo, type GradingUndo } from "@/lib/grading-undo";
import { CONCEPT_KEY, evaluateAssessment, type LearnedState } from "@/lib/engine/evaluate";
import { generatePrescription, savePrescription } from "@/lib/prescription";
import { getLatestGraded } from "@/lib/queries";
import { buildRetrySheet, markRetry, parseRetrySheet } from "@/lib/retry-sheet";

// 선생님 1인 로컬 도구라 인증이 없다. 외부 배포 시 여기서 권한 검사를 추가해야 한다.

const NODE_FIELD: Record<Domain, "algebraNodeId" | "geometryNodeId" | "statisticsNodeId"> = {
  ALGEBRA: "algebraNodeId",
  GEOMETRY: "geometryNodeId",
  STATISTICS: "statisticsNodeId",
};


/** 시험 세션 생성 → 전 문항 CORRECT(O) 기본값으로 저장 후 채점 화면으로 이동 */
export async function createAssessment(_prev: FormState, formData: FormData): Promise<FormState> {
  let payload: unknown;
  try {
    payload = JSON.parse(String(formData.get("payload") ?? ""));
  } catch {
    return { message: "입력값을 읽을 수 없습니다." };
  }
  const parsed = AssessmentCreateSchema.safeParse(payload);
  if (!parsed.success) return { message: "입력값을 확인해 주세요.", fieldErrors: zodFieldErrors(parsed.error) };
  const input = parsed.data;

  const student = await prisma.student.findUnique({ where: { id: input.studentId } });
  if (!student) return { message: "학생을 찾을 수 없습니다." };
  const targetNodeId = student[NODE_FIELD[input.domain]];
  if (!targetNodeId) return { message: "이 영역의 현재 진도가 설정되어 있지 않습니다." };

  const reviewIds = [...new Set(input.review.map((r) => r.nodeId))];
  const found = await prisma.curriculumNode.count({ where: { id: { in: reviewIds } } });
  if (found !== reviewIds.length) return { message: "복습 단원을 다시 선택해 주세요." };

  const planned = buildQuestions(input, targetNodeId);
  // 수업 앞 오답 복습: 이 영역에서 가장 최근에 채점한 시험의 X·T·C (2026-12-16 결정, 다른 영역 오답은 넣지 않는다 §3.1)
  const latest = await getLatestGraded(student.id, input.domain);
  const retry = latest ? buildRetrySheet(latest.id, latest.questions) : null;
  const reviewCount = planned.filter((q) => q.section === "REVIEW").length;
  const currentCount = planned.filter((q) => q.section === "CURRENT").length;

  const assessment = await prisma.assessment.create({
    data: {
      studentId: student.id,
      targetNodeId,
      domain: input.domain,
      allocatedMinutes: input.allocatedMinutes,
      coreCount: reviewCount + currentCount,
      reviewCount,
      currentCount,
      predictedScore: student[CONCEPT_KEY[input.domain]],
      reviewMinutes: retry ? REVIEW_MINUTES : 0,
      retrySheet: retry ? JSON.stringify(retry) : null,
      questions: { create: planned.map((q) => ({ ...q, status: "CORRECT" })) },
    },
    select: { id: true },
  });

  redirect(`/assessments/${assessment.id}/grade`);
}

/** 채점 완료 → 엔진으로 8대 가중치·sigma·단원 숙련도 업데이트, 역전파, WeaknessQueue 등록 */
export async function gradeAssessment(_prev: FormState, formData: FormData): Promise<FormState> {
  let statuses: unknown;
  try {
    statuses = JSON.parse(String(formData.get("statuses") ?? ""));
  } catch {
    return { message: "채점 결과를 읽을 수 없습니다." };
  }
  const parsed = GradeSubmitSchema.safeParse({
    assessmentId: formData.get("assessmentId"),
    statuses,
    checkedPrereqIds: formData.getAll("checkedPrereqIds").map(String),
    retryAgain: formData.getAll("retryAgain").map(Number),
    actualMinutes: String(formData.get("actualMinutes") ?? ""),
  });
  if (!parsed.success) return { message: "입력값을 확인해 주세요.", fieldErrors: zodFieldErrors(parsed.error) };
  const input = parsed.data;
  ensureDailyBackup(); // 그날 첫 채점 전 백업 (CLAUDE.md §3.10)

  const assessment = await prisma.assessment.findUnique({
    where: { id: input.assessmentId },
    include: {
      student: true,
      questions: { include: { node: { select: { domain: true } } } },
      targetNode: { select: { prerequisites: { select: { id: true } } } },
    },
  });
  if (!assessment) return { message: "시험을 찾을 수 없습니다." };
  if (assessment.status !== "PRESCRIBED") return { message: "이미 채점이 끝난 시험입니다. (가중치 중복 반영 방지)" };

  // 체크박스는 현 진도 단원의 선수 단원만 허용
  const allowedPrereqs = new Set(assessment.targetNode.prerequisites.map((p) => p.id));
  const checked = [...new Set(input.checkedPrereqIds)];
  if (checked.some((id) => !allowedPrereqs.has(id))) return { message: "선수 단원 체크 값이 올바르지 않습니다." };

  // 오답 복습: 다시 틀린 번호는 이 시험 오답 학습지의 번호여야 한다
  const retrySheet = parseRetrySheet(assessment.retrySheet);
  const retryNums = new Set(retrySheet?.items.map((it) => it.questionNum) ?? []);
  if (input.retryAgain.some((n) => !retryNums.has(n))) return { message: "오답 복습 표시 값이 올바르지 않습니다. 새로고침 후 다시 채점해 주세요." };

  const statusByNum = new Map(input.statuses.map((s) => [s.questionNum, s.status]));
  if (statusByNum.size !== assessment.questions.length || assessment.questions.some((q) => !statusByNum.has(q.questionNum))) {
    return { message: "문항 수가 맞지 않습니다. 새로고침 후 다시 채점해 주세요." };
  }

  const questions = assessment.questions.map((q) => ({
    questionNum: q.questionNum,
    section: SectionSchema.parse(q.section),
    nodeId: q.nodeId,
    domain: DomainSchema.parse(q.node.domain),
    difficulty: DifficultySchema.parse(q.difficulty),
    status: statusByNum.get(q.questionNum)!,
  }));

  const s = assessment.student;
  const pick = (f: (k: LearnedWeightKey) => number) => Object.fromEntries(LEARNED_WEIGHT_KEYS.map((k) => [k, f(k)])) as LearnedState;
  const touchedNodeIds = [...new Set([...questions.map((q) => q.nodeId), ...checked])];
  const masteryRows = await prisma.studentNodeMastery.findMany({ where: { studentId: s.id, nodeId: { in: touchedNodeIds } } });

  const result = evaluateAssessment({
    questions,
    checkedPrereqNodeIds: checked,
    weights: {
      wConceptAlgebra: s.wConceptAlgebra,
      wConceptGeometry: s.wConceptGeometry,
      wConceptStatistics: s.wConceptStatistics,
      wSpeed: s.wSpeed,
      wCareless: s.wCareless,
      wStamina: s.wStamina,
      targetMastery: s.targetMastery,
      maxRetryLimit: s.maxRetryLimit,
    },
    sigmas: pick((k) => s[SIGMA_KEY_OF[k]]),
    streaks: pick((k) => s[STREAK_FIELD[k]]),
    masteries: Object.fromEntries(masteryRows.map((m) => [m.nodeId, m.masteryScore])),
  });

  const nodeInfo = await prisma.curriculumNode.findMany({
    where: { id: { in: result.masteryChanges.map((m) => m.nodeId) } },
    select: { id: true, unitName: true, gradeLevel: true },
  });
  const snapshot: WeightSnapshot = {
    version: 1,
    coreWeightedScore: result.coreWeightedScore,
    rawCoreWeightedScore: result.rawCoreWeightedScore,
    coreScoreByDomain: result.coreScoreByDomain,
    changes: result.changes,
    masteryChanges: result.masteryChanges.map((m) => {
      const n = nodeInfo.find((x) => x.id === m.nodeId);
      return { ...m, unitName: n?.unitName ?? "?", gradeLevel: n?.gradeLevel ?? "" };
    }),
    backprop: result.backprop,
  };
  const now = new Date();
  const testedNodeIds = new Set(result.masteryChanges.filter((m) => m.observed !== null).map((m) => m.nodeId));

  // 채점 취소용: 채점 직전 상태 (§3.6, 2026-12-15 결정)
  const undo: GradingUndo = {
    version: 1,
    weights: pick((k) => s[k]),
    sigmas: pick((k) => s[SIGMA_KEY_OF[k]]),
    streaks: pick((k) => s[STREAK_FIELD[k]]),
    masteries: result.masteryChanges.map((m) => {
      const row = masteryRows.find((r) => r.nodeId === m.nodeId);
      return { nodeId: m.nodeId, existed: !!row, masteryScore: row?.masteryScore ?? 0, lastTestedAt: row?.lastTestedAt?.toISOString() ?? null };
    }),
    weakness: [],
    questions: assessment.questions.map((q) => ({ id: q.id, status: q.status })),
    assessment: {
      aiPrescriptionJson: assessment.aiPrescriptionJson,
      prescriptionSource: assessment.prescriptionSource,
      approvalStatus: assessment.approvalStatus,
      retrySheet: assessment.retrySheet,
    },
  };

  const updated = await prisma.$transaction(async (tx) => {
    // 동시 제출 방지: PRESCRIBED 상태일 때만 GRADED로 바꾼다
    const claim = await tx.assessment.updateMany({
      where: { id: assessment.id, status: "PRESCRIBED" },
      data: {
        status: "GRADED",
        // 처방전 저장이 실패해도 [처방전 생성]으로 다시 만들 수 있게 승인 대기 상태로 둔다
        approvalStatus: "PENDING",
        gradedAt: now,
        actualMinutes: input.actualMinutes,
        coreWeightedScore: result.coreWeightedScore,
        checkedPrereqIds: JSON.stringify(checked),
        weightSnapshot: JSON.stringify(snapshot),
        // 오답 복습 결과: 다시 틀린 문항 = 숙제. 가중치에는 쓰지 않는다 (2026-12-16 결정)
        ...(retrySheet ? { retrySheet: JSON.stringify(markRetry(retrySheet, input.retryAgain)) } : {}),
      },
    });
    if (claim.count !== 1) return false;

    for (const q of assessment.questions) {
      const status = statusByNum.get(q.questionNum)!;
      if (status !== q.status) await tx.questionResult.update({ where: { id: q.id }, data: { status } });
    }

    await tx.student.update({
      where: { id: s.id },
      data: {
        ...Object.fromEntries(LEARNED_WEIGHT_KEYS.map((k) => [k, result.weights[k]])),
        ...Object.fromEntries(LEARNED_WEIGHT_KEYS.map((k) => [SIGMA_KEY_OF[k], result.sigmas[k]])),
        ...Object.fromEntries(LEARNED_WEIGHT_KEYS.map((k) => [STREAK_FIELD[k], result.streaks[k]])),
      },
    });

    for (const m of result.masteryChanges) {
      const tested = testedNodeIds.has(m.nodeId);
      await tx.studentNodeMastery.upsert({
        where: { studentId_nodeId: { studentId: s.id, nodeId: m.nodeId } },
        create: { studentId: s.id, nodeId: m.nodeId, masteryScore: m.after, ...(tested ? { lastTestedAt: now } : {}) },
        update: { masteryScore: m.after, ...(tested ? { lastTestedAt: now } : {}) },
      });
    }

    // 약점 해소·순환은 채점 때 확정하지 않는다: 처방전에 "해소 예정"으로 싣고 선생님 [승인/수정] 때 확정한다 (§3.7)
    // 여러 단원이 함께 HIGH 맨 뒤로 갈 때 체크 순서를 지키도록 1ms씩 차이를 둔다
    for (const [i, nodeId] of result.weaknessNodeIds.entries()) {
      const at = new Date(now.getTime() + i);
      const reason = "선생님 결손 체크 (역전파)";
      const existing = await tx.weaknessQueue.findFirst({ where: { studentId: s.id, nodeId, resolved: false } });
      // NORMAL → HIGH 승격은 HIGH 맨 뒤로 (queuedAt 갱신, §3.7). 이미 HIGH면 순서는 그대로.
      if (existing) {
        undo.weakness.push({ id: existing.id, created: false, priority: existing.priority, reason: existing.reason, queuedAt: existing.queuedAt.toISOString() });
        await tx.weaknessQueue.update({ where: { id: existing.id }, data: { priority: "HIGH", reason, ...(existing.priority !== "HIGH" ? { queuedAt: at } : {}) } });
      } else {
        const created = await tx.weaknessQueue.create({ data: { studentId: s.id, nodeId, priority: "HIGH", reason, queuedAt: at }, select: { id: true } });
        undo.weakness.push({ id: created.id, created: true, priority: null, reason: null, queuedAt: null });
      }
    }
    await tx.assessment.update({ where: { id: assessment.id }, data: { gradingUndo: JSON.stringify(GradingUndoSchema.parse(undo)) } });
    return true;
  });

  if (!updated) return { message: "이미 채점이 끝난 시험입니다. (가중치 중복 반영 방지)" };

  // 업데이트된 가중치로 다음 수업 처방전 생성 (AI 실패 시 수식 엔진 폴백이므로 여기서 예외가 나는 경우는 DB 오류뿐)
  try {
    await savePrescription(assessment.id, await generatePrescription(assessment.id));
  } catch (e) {
    console.error("[채점] 처방전 생성 실패:", e);
  }
  redirect(`/assessments/${assessment.id}/result`);
}

/**
 * [채점 취소] — 처방전을 승인하기 전이고 이 학생의 가장 최근 채점이면 채점 전 상태로 되돌린다 (§3.6, 2026-12-15 결정).
 * 그 뒤에 다른 시험 채점이나 가중치 보정이 있었으면 값이 그 위에 이어 계산됐으므로 되돌리지 않는다.
 */
export async function undoGrading(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = String(formData.get("assessmentId") ?? "");
  const a = await prisma.assessment.findUnique({ where: { id }, select: { id: true, studentId: true, status: true, gradedAt: true, gradingUndo: true } });
  if (!a) return { message: "시험을 찾을 수 없습니다." };
  if (a.status !== "GRADED") return { message: "처방전을 승인·수정해 확정한 시험은 채점을 취소할 수 없습니다." };
  const undo = parseGradingUndo(a.gradingUndo);
  if (!undo || !a.gradedAt) return { message: "이 시험에는 채점 취소 정보가 없습니다 (이 기능을 넣기 전에 채점한 시험)." };
  const later = await prisma.assessment.count({ where: { studentId: a.studentId, id: { not: a.id }, gradedAt: { gt: a.gradedAt } } });
  if (later > 0) return { message: "이 시험 뒤에 채점한 다른 시험이 있어 취소할 수 없습니다. 가중치가 그 위에 이어서 계산됐습니다." };
  const adjusted = await prisma.weightAdjustment.count({ where: { studentId: a.studentId, createdAt: { gt: a.gradedAt } } });
  if (adjusted > 0) return { message: "이 채점 뒤에 가중치 보정이 있어 취소할 수 없습니다. 필요하면 가중치 보정으로 고쳐 주세요." };
  // 이 채점 뒤에 다른 시험 처방을 승인·수정했으면 그 확정(다음 시험·약점 해소·순환)이 이 채점 결과 위에 만들어졌다
  const confirmed = await prisma.teacherFeedback.count({ where: { studentId: a.studentId, createdAt: { gt: a.gradedAt } } });
  if (confirmed > 0) return { message: "이 채점 뒤에 다른 시험의 처방전을 확정해 취소할 수 없습니다. 필요하면 가중치 보정으로 고쳐 주세요." };

  const done = await prisma.$transaction(async (tx) => {
    const claim = await tx.assessment.updateMany({
      where: { id: a.id, status: "GRADED", gradedAt: a.gradedAt },
      data: {
        status: "PRESCRIBED",
        gradedAt: null,
        actualMinutes: null,
        coreWeightedScore: null,
        checkedPrereqIds: null,
        weightSnapshot: null,
        gradingUndo: null,
        aiPrescriptionJson: undo.assessment.aiPrescriptionJson,
        prescriptionSource: undo.assessment.prescriptionSource,
        approvalStatus: undo.assessment.approvalStatus,
        ...(undo.assessment.retrySheet !== undefined ? { retrySheet: undo.assessment.retrySheet } : {}),
      },
    });
    if (claim.count !== 1) return false;
    await tx.student.update({
      where: { id: a.studentId },
      data: {
        // 이 시각 전에 만든 다른 시험의 처방전은 취소된 가중치로 계산됐으므로 낡은 처방이 된다
        gradingUndoneAt: new Date(),
        ...Object.fromEntries(LEARNED_WEIGHT_KEYS.map((k) => [k, undo.weights[k]])),
        ...Object.fromEntries(LEARNED_WEIGHT_KEYS.map((k) => [SIGMA_KEY_OF[k], undo.sigmas[k]])),
        ...Object.fromEntries(LEARNED_WEIGHT_KEYS.map((k) => [STREAK_FIELD[k], undo.streaks[k]])),
      },
    });
    for (const m of undo.masteries) {
      if (m.existed) {
        await tx.studentNodeMastery.update({
          where: { studentId_nodeId: { studentId: a.studentId, nodeId: m.nodeId } },
          data: { masteryScore: m.masteryScore, ...(m.lastTestedAt ? { lastTestedAt: new Date(m.lastTestedAt) } : {}) },
        });
      } else {
        await tx.studentNodeMastery.deleteMany({ where: { studentId: a.studentId, nodeId: m.nodeId } });
      }
    }
    for (const w of undo.weakness) {
      if (w.created) await tx.weaknessQueue.deleteMany({ where: { id: w.id } });
      else
        await tx.weaknessQueue.updateMany({
          where: { id: w.id, resolved: false },
          data: { priority: w.priority ?? "HIGH", reason: w.reason, ...(w.queuedAt ? { queuedAt: new Date(w.queuedAt) } : {}) },
        });
    }
    for (const q of undo.questions) await tx.questionResult.update({ where: { id: q.id }, data: { status: q.status } });
    return true;
  });
  if (!done) return { message: "이미 다른 곳에서 처리된 시험입니다. 새로고침해 주세요." };
  redirect(`/assessments/${a.id}/grade?undone=1`);
}
