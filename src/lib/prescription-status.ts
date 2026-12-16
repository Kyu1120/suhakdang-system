import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { DomainSchema } from "./domain";
import { parseSnapshot } from "./assessment-input";
import { triagePrescription } from "./approval-triage";
import {
  NODE_FIELD,
  currentQueueSignature,
  generatePrescription,
  laterCheckedNodeIds,
  parsePrescription,
  savePrescription,
  type Prescription,
} from "./prescription";

/**
 * 승인 대기 처방전이 아직 현재 기준에 맞는지 (CLAUDE.md §3.7·§3.12)
 * 맞지 않으면 짧은 이유를, 맞으면 null을 돌려준다. 처방전이 없거나 이번 채점 전 것이면 "처방전 없음".
 */
export async function staleReason(a: { id: string; studentId: string; gradedAt: Date | null; aiPrescriptionJson: string | null }): Promise<string | null> {
  const rx = parsePrescription(a.aiPrescriptionJson);
  // 채점 뒤 처방 저장이 실패하면 이 칸에는 이 시험을 출제한 지난 처방이 남는다
  if (!rx || !a.gradedAt || new Date(rx.generatedAt) < a.gradedAt) return "처방전 없음";
  // 처방전을 만든 뒤 다른 시험의 채점·승인으로 약점 대기열이 바뀜
  if (rx.queueSig === undefined || rx.queueSig !== (await currentQueueSignature(a.studentId))) return "약점 대기열이 바뀜";
  // 처방전을 만든 뒤 다른 시험의 채점을 취소함
  const undoneAt = (await prisma.student.findUnique({ where: { id: a.studentId }, select: { gradingUndoneAt: true } }))?.gradingUndoneAt;
  if (undoneAt && undoneAt > new Date(rx.generatedAt)) return "다른 시험 채점을 취소함";
  // 처방전을 만든 뒤 가중치를 보정함
  if ((await prisma.weightAdjustment.count({ where: { studentId: a.studentId, createdAt: { gt: new Date(rx.generatedAt) } } })) > 0) return "가중치를 보정함";
  // 이미 HIGH인 단원이 다른 시험에서 다시 결손 체크되면 서명은 그대로지만, 나중 관찰이 이기므로 이 처방의 해소·순환은 낡았다
  const touched = new Set(rx.weaknessUpdate.resolve.map((w) => w.nodeId));
  if (rx.weaknessUpdate.requeue.length) {
    const rows = await prisma.weaknessQueue.findMany({ where: { id: { in: rx.weaknessUpdate.requeue } }, select: { nodeId: true } });
    rows.forEach((r) => touched.add(r.nodeId));
  }
  if (touched.size && (await laterCheckedNodeIds(a.studentId, a.id, a.gradedAt)).some((n) => touched.has(n))) return "다른 시험에서 결손 체크됨";
  return null;
}

/**
 * 낡은 처방 자동 다시 만들기 (2026-12-16 원장님 결정): 승인 대기 처방전이 현재 기준에 맞지 않으면
 * 현재 기준으로 다시 만들어 저장하고, 다시 만든 이유를 처방전(autoRegenerated)에 남긴다.
 * 다시 만든 처방은 예외로 분류돼 선생님이 한 번 직접 확인한다. 승인 대기가 아니면 아무것도 하지 않는다.
 */
export async function ensureFreshPrescription(assessmentId: string): Promise<{ regenerated: string | null; rx: Prescription | null }> {
  const a = await prisma.assessment.findUnique({
    where: { id: assessmentId },
    select: { id: true, studentId: true, status: true, approvalStatus: true, gradedAt: true, aiPrescriptionJson: true },
  });
  if (!a || a.status !== "GRADED" || a.approvalStatus !== "PENDING") return { regenerated: null, rx: null };
  const reason = await staleReason(a);
  if (!reason) return { regenerated: null, rx: parsePrescription(a.aiPrescriptionJson) };
  try {
    const rx: Prescription = { ...(await generatePrescription(a.id)), autoRegenerated: reason };
    await savePrescription(a.id, rx);
    return { regenerated: reason, rx };
  } catch (e) {
    console.error("[처방전] 자동 다시 만들기 실패:", e);
    return { regenerated: null, rx: null };
  }
}

// ─────────────────────────────────────────────
// 예외만 직접 보는 승인 (§3.12)
// ─────────────────────────────────────────────

export const approvalSelect = {
  id: true,
  domain: true,
  targetNodeId: true,
  gradedAt: true,
  coreWeightedScore: true,
  actualMinutes: true,
  allocatedMinutes: true,
  weightSnapshot: true,
  aiPrescriptionJson: true,
  student: { select: { id: true, name: true, grade: true, algebraNodeId: true, geometryNodeId: true, statisticsNodeId: true } },
  targetNode: { select: { unitName: true, gradeLevel: true } },
} as const;

type ApprovalRow = Prisma.AssessmentGetPayload<{ select: typeof approvalSelect }>;

/** 승인 대기 처방 한 건을 무난 / 예외로 나눈다 */
export function triageRow(row: ApprovalRow) {
  const rx = parsePrescription(row.aiPrescriptionJson);
  const snapshot = parseSnapshot(row.weightSnapshot);
  if (!rx || !snapshot || row.coreWeightedScore === null) return { row, rx: null, routine: false, reasons: ["처방전을 만들지 못했습니다"] };
  // 하향 복습 시험: 채점한 시험 단원이 그 트랙의 진도 포인터가 아님 (승인 전이라 포인터는 그대로)
  const pointer = row.student[NODE_FIELD[rx.trackDomain]];
  const t = triagePrescription({
    decision: rx.decision,
    engineDecision: rx.engine.decision,
    nCore: rx.plan.nCore,
    engineNCore: rx.engine.nCore,
    sideTest: pointer !== null && pointer !== row.targetNodeId,
    score: row.coreWeightedScore,
    testDomain: DomainSchema.parse(row.domain),
    changes: snapshot.changes,
    actualMinutes: row.actualMinutes,
    allocatedMinutes: row.allocatedMinutes,
    autoRegenerated: rx.autoRegenerated ?? null,
  });
  return { row, rx, ...t };
}

/** 모든 승인 대기 처방: 낡은 것은 먼저 자동으로 다시 만들고, 무난 / 예외로 나눈다 (채점 순서) */
export async function loadPendingApprovals() {
  const where = { status: "GRADED", approvalStatus: "PENDING" } as const;
  const ids = await prisma.assessment.findMany({ where, select: { id: true }, orderBy: { gradedAt: "asc" } });
  for (const { id } of ids) await ensureFreshPrescription(id);
  const rows = await prisma.assessment.findMany({ where, select: approvalSelect, orderBy: { gradedAt: "asc" } });
  return rows.map(triageRow);
}
