import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { prisma } from "./prisma";
import { CLAUDE_MODEL, getAnthropic, hasAnthropicCredentials } from "./ai";
import { CONCEPT_EXPLANATION_MINUTES, REVIEW_MINUTES, DIFFICULTY_LABEL, DOMAIN_LABEL, DifficultySchema, DomainSchema, N_CORE_INPUT_MAX, N_CORE_MIN, QuestionStatusSchema, type Domain } from "./domain";
import { parseSnapshot, type WeightSnapshot } from "./assessment-input";
import {
  DECISIONS,
  clampCore,
  decideProgress,
  highReviewUnits,
  weaknessOutcome,
  applyPendingWeakness,
  queueSignature,
  reviewMinutesFor,
  solvingMinutes,
  planTest,
  transition,
  weakestPrerequisite,
  type Decision,
} from "./engine/prescribe";
import { DECISION_LABEL, FOCUS_VALUES, WRONG_MODES, type WrongMode } from "./prescription-labels";

export { DECISION_LABEL, FOCUS_LABEL, FOCUS_VALUES, WRONG_MODE_LABEL, WRONG_MODES, type WrongMode } from "./prescription-labels";

/**
 * AI 수업 처방전 (PRD F2·F5, CLAUDE.md §3.7)
 * 엔진이 판정·문항 수를 먼저 계산하고, Claude가 개입 가이드를 쓰며 근거를 달아 조정을 제안한다.
 * API 키가 없거나 호출이 실패하면 엔진 값 + 규칙 기반 가이드로 폴백한다.
 */

export const NODE_FIELD: Record<Domain, "algebraNodeId" | "geometryNodeId" | "statisticsNodeId"> = {
  ALGEBRA: "algebraNodeId",
  GEOMETRY: "geometryNodeId",
  STATISTICS: "statisticsNodeId",
};
export const RETRY_FIELD: Record<Domain, "algebraRetryCount" | "geometryRetryCount" | "statisticsRetryCount"> = {
  ALGEBRA: "algebraRetryCount",
  GEOMETRY: "geometryRetryCount",
  STATISTICS: "statisticsRetryCount",
};
export const CONCEPT_FIELD: Record<Domain, "wConceptAlgebra" | "wConceptGeometry" | "wConceptStatistics"> = {
  ALGEBRA: "wConceptAlgebra",
  GEOMETRY: "wConceptGeometry",
  STATISTICS: "wConceptStatistics",
};

// ─────────────────────────────────────────────
// 저장 형식 (Assessment.aiPrescriptionJson)
// ─────────────────────────────────────────────

const MixSchema = z.object({ LOW: z.number().int(), MID_LOW: z.number().int(), MID: z.number().int(), HIGH: z.number().int(), TOP: z.number().int() });

export const WrongModeSchema = z.enum(WRONG_MODES);
const NodeRefSchema = z.object({ id: z.string(), unitName: z.string(), gradeLevel: z.string(), domain: DomainSchema });

export const PlanSchema = z.object({
  minutes: z.number().int(),
  nCore: z.number().int(),
  nReview: z.number().int(),
  nCurrent: z.number().int(),
  tExpected: z.number(),
  sEffective: z.number(),
  /** 매쓰플랫에서 누를 난이도 버튼 */
  button: DifficultySchema,
  /** 그 버튼의 난이도 비율(%) */
  ratio: MixSchema,
  current: MixSchema,
  /** 본 시험 보강 구간: HIGH = 결손 선수 단원 보강('중'). WRONG(시험 안 오답지)은 2026-12-16 이전 처방전에만 있다 */
  review: z.array(
    z.object({
      source: z.enum(["HIGH", "WRONG"]),
      nodeId: z.string(),
      unitName: z.string(),
      gradeLevel: z.string(),
      mix: MixSchema,
      questionNums: z.array(z.number().int()),
    }),
  ),
  /** 오답을 같은 문제로 낼지 쌍둥이 문제로 낼지 */
  wrongMode: WrongModeSchema,
  /** 수업 앞 오답 복습 시간(분, 2026-12-16 결정). 다시 풀 문항이 없으면 0 */
  reviewMinutes: z.number().int().default(0),
  /** 오답 복습 시간에 다시 풀 지난 시험 문항 (X·T·C, 번호 순) */
  retry: z
    .array(
      z.object({
        questionNum: z.number().int(),
        nodeId: z.string(),
        unitName: z.string(),
        gradeLevel: z.string(),
        difficulty: DifficultySchema,
        status: QuestionStatusSchema,
      }),
    )
    .default([]),
  /** 옛 처방전(2026-12-16 이전)의 숙제: 지난 시험 T·C, 칸이 모자라 못 넣은 X */
  homework: z.object({ timeOut: z.array(z.number().int()), calcError: z.array(z.number().int()), overflowWrong: z.array(z.number().int()) }).optional(),
});
export type Plan = z.infer<typeof PlanSchema>;

export const PrescriptionSchema = z.object({
  /** 2: 난이도 5단계·오답지 복습 (2026-12-15). 1(3단계 난이도) 처방전은 읽지 않는다 → [처방전 다시 생성] */
  version: z.literal(2),
  source: z.enum(["AI", "FALLBACK"]),
  model: z.string().nullable(),
  aiError: z.string().nullable(),
  generatedAt: z.string(),
  /** 이 처방이 속한 진도 트랙 (하향 복습 시험이 다른 영역 단원이어도 복귀할 트랙) */
  trackDomain: DomainSchema,
  score: z.number(),
  engine: z.object({ decision: z.enum(DECISIONS), nCore: z.number().int(), decisionReason: z.string() }),
  decision: z.enum(DECISIONS),
  decisionReason: z.string(),
  adjustmentReason: z.string().nullable(),
  remediationFocus: z.enum(FOCUS_VALUES),
  needsConceptExplanation: z.boolean(),
  interventionGuide: z.string(),
  explanationPoints: z.array(z.string()),
  transition: z.object({
    progressNode: NodeRefSchema,
    retryCountAfter: z.number().int(),
    testTargetNode: NodeRefSchema,
    weaknessNodeId: z.string().nullable(),
  }),
  plan: PlanSchema,
  /** 승인 때 확정할 약점 대기열 변경 (§3.7: 해소 예정 / 같은 우선순위 맨 뒤로). 이 기능 전 처방전은 빈 값 */
  weaknessUpdate: z
    .object({
      resolve: z.array(z.object({ id: z.string(), nodeId: z.string(), unitName: z.string(), gradeLevel: z.string(), score: z.number() })),
      requeue: z.array(z.string()),
    })
    .default({ resolve: [], requeue: [] }),
  /** 처방전을 만들 때의 미해결 약점 대기열 서명. 승인 전에 대기열이 바뀌었으면 다시 생성해야 한다 (§3.7) */
  queueSig: z.string().optional(),
  /** 확정된 시험에만: 실제로 해소 확정된 약점 단원 이름 ([수정]에서 체크를 풀면 제안과 다르다) */
  confirmedResolve: z.array(z.string()).optional(),
  /** 기준이 바뀌어 시스템이 자동으로 다시 만든 처방이면 그 이유 (§3.12). 이런 처방은 예외로 한 번 직접 확인한다 */
  autoRegenerated: z.string().optional(),
});
export type Prescription = z.infer<typeof PrescriptionSchema>;

/** 이 시험 채점 뒤에 다른 시험 채점에서 결손 체크된 단원들 (나중 관찰 우선, §3.7) */
export async function laterCheckedNodeIds(studentId: string, assessmentId: string, gradedAt: Date | null): Promise<string[]> {
  const later = await prisma.assessment.findMany({
    where: { studentId, id: { not: assessmentId }, gradedAt: { gt: gradedAt ?? new Date(0) } },
    select: { checkedPrereqIds: true },
  });
  return later.flatMap((x) => (x.checkedPrereqIds ? (JSON.parse(x.checkedPrereqIds) as string[]) : []));
}

export async function currentQueueSignature(studentId: string): Promise<string> {
  const rows = await prisma.weaknessQueue.findMany({ where: { studentId, resolved: false }, select: { id: true, priority: true, queuedAt: true } });
  return queueSignature(rows);
}

export function parsePrescription(raw: string | null): Prescription | null {
  if (!raw) return null;
  try {
    const r = PrescriptionSchema.safeParse(JSON.parse(raw));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

// ─────────────────────────────────────────────
// 학생 맥락 불러오기
// ─────────────────────────────────────────────

const nodeSelect = { id: true, domain: true, orderIndex: true, unitName: true, gradeLevel: true, timeMultiplier: true } as const;
type NodeRow = { id: string; domain: string; orderIndex: number; unitName: string; gradeLevel: string; timeMultiplier: number };

const ref = (n: NodeRow) => ({ id: n.id, unitName: n.unitName, gradeLevel: n.gradeLevel, domain: DomainSchema.parse(n.domain) });

export type PrescriptionContext = Awaited<ReturnType<typeof loadContext>>;

export async function loadContext(assessmentId: string) {
  const a = await prisma.assessment.findUnique({
    where: { id: assessmentId },
    include: { student: true, questions: { orderBy: { questionNum: "asc" } }, targetNode: { select: nodeSelect } },
  });
  if (!a) throw new Error("시험을 찾을 수 없습니다.");
  if (a.status === "PRESCRIBED") throw new Error("아직 채점하지 않은 시험입니다.");
  const snapshot = parseSnapshot(a.weightSnapshot);
  if (!snapshot || a.coreWeightedScore === null) throw new Error("채점 결과가 없습니다.");

  const student = a.student;
  // 처방전의 trackDomain은 "이 시험이 속한 진도 트랙"이다 (승인으로 만든 시험의 출제 처방이든, 채점 후 생성한 처방이든 같다).
  // 하향 복습 시험은 선수 단원이 다른 영역일 수 있으므로 시험 영역이 아니라 이 값을 쓴다.
  const sourceRx = parsePrescription(a.aiPrescriptionJson);
  const trackDomain = sourceRx?.trackDomain ?? DomainSchema.parse(a.domain);
  const pointerId = student[NODE_FIELD[trackDomain]] ?? a.targetNodeId;
  const retryCount = student[RETRY_FIELD[trackDomain]];

  const trackNode = await prisma.curriculumNode.findUniqueOrThrow({
    where: { id: pointerId },
    select: { ...nodeSelect, prerequisites: { select: nodeSelect, orderBy: { orderIndex: "asc" } } },
  });
  const nextNode = await prisma.curriculumNode.findFirst({
    where: { domain: trackNode.domain, orderIndex: { gt: trackNode.orderIndex } },
    orderBy: { orderIndex: "asc" },
    select: nodeSelect,
  });
  const masteries = await prisma.studentNodeMastery.findMany({ where: { studentId: student.id }, include: { node: { select: nodeSelect } } });
  const masteryMap = Object.fromEntries(masteries.map((m) => [m.nodeId, m.masteryScore]));
  const weakness = await prisma.weaknessQueue.findMany({
    where: { studentId: student.id, resolved: false },
    orderBy: [{ priority: "asc" }, { queuedAt: "asc" }, { createdAt: "asc" }],
    include: { node: { select: nodeSelect } },
  });
  const downgradeNode = trackNode.prerequisites.find((p) => p.id === weakestPrerequisite(trackNode.prerequisites.map((x) => x.id), masteryMap)) ?? null;
  const sideTest = a.targetNodeId !== trackNode.id;

  const [recent, feedbacks, adjustments] = await Promise.all([
    prisma.assessment.findMany({
      // §3.1: 이번 시험 영역·진도 트랙 영역의 시험만 (다른 영역 트랙 성취도는 섞지 않는다)
      where: {
        studentId: student.id,
        status: { not: "PRESCRIBED" },
        id: { not: a.id },
        targetNode: { domain: { in: [trackNode.domain, a.targetNode.domain] } },
      },
      orderBy: { gradedAt: "desc" },
      take: 5,
      include: { targetNode: { select: { unitName: true, gradeLevel: true, domain: true } } },
    }),
    prisma.teacherFeedback.findMany({ where: { studentId: student.id }, orderBy: { createdAt: "desc" }, take: 10 }),
    prisma.weightAdjustment.findMany({ where: { studentId: student.id }, orderBy: { createdAt: "desc" }, take: 10 }),
  ]);

  const checkedIds: string[] = a.checkedPrereqIds ? (JSON.parse(a.checkedPrereqIds) as string[]) : [];
  const checkedNodes = trackNode.prerequisites.filter((p) => checkedIds.includes(p.id));
  // 이 시험 채점 뒤 다른 시험에서 결손 체크된 단원은 해소·순환하지 않는다 (나중 관찰 우선, §3.7)
  // §3.7 약점 해소·순환 후보 (확정은 승인 때)
  const pendingWeakness = weaknessOutcome({
    laterCheckedNodeIds: await laterCheckedNodeIds(student.id, a.id, a.gradedAt),
    entries: weakness,
    unitScores: snapshot.masteryChanges,
    targetMastery: student.targetMastery,
    checkedNodeIds: checkedIds,
  });

  return {
    assessment: a,
    student,
    snapshot,
    score: a.coreWeightedScore,
    trackDomain,
    trackNode,
    nextNode,
    retryCount,
    sideTest,
    downgradeNode,
    masteries,
    masteryMap,
    weakness,
    recent,
    feedbacks,
    adjustments,
    checkedNodes,
    pendingWeakness,
    queueSig: queueSignature(weakness),
  };
}

// ─────────────────────────────────────────────
// 판정 → 다음 진도와 다음 시험 구성
// ─────────────────────────────────────────────

export type ResolveOptions = {
  nCoreOverride?: number;
  testTargetNodeId?: string;
  /** 풀이 시간(분)을 직접 정할 때. 생략하면 학생 수업 시간 − (개념 설명 날 30분) */
  minutes?: number;
  /** 다음 수업에 1:1 개념 설명이 필요한가 (풀이 시간 계산용) */
  needsConceptExplanation?: boolean;
  /** 선생님이 해소를 확정할 약점 항목 (생략하면 엔진 판단 그대로) */
  resolveIds?: string[];
  /** 오답 출제 방식 (생략하면 같은 문제) */
  wrongMode?: WrongMode;
};

export async function resolveNext(ctx: PrescriptionContext, decision: Decision, opts: ResolveOptions = {}) {
  const tr = transition({
    decision,
    currentNodeId: ctx.trackNode.id,
    nextNodeId: ctx.nextNode?.id ?? null,
    downgradeNodeId: ctx.downgradeNode?.id ?? null,
    retryCount: ctx.retryCount,
    sideTest: ctx.sideTest,
  });
  const nodeById = new Map<string, NodeRow>();
  for (const n of [ctx.trackNode, ctx.nextNode, ctx.downgradeNode, ...ctx.trackNode.prerequisites]) if (n) nodeById.set(n.id, n);
  for (const m of ctx.masteries) nodeById.set(m.node.id, m.node);
  for (const w of ctx.weakness) nodeById.set(w.node.id, w.node);

  const getNode = async (id: string): Promise<NodeRow> => {
    const cached = nodeById.get(id);
    if (cached) return cached;
    const n = await prisma.curriculumNode.findUniqueOrThrow({ where: { id }, select: nodeSelect });
    nodeById.set(n.id, n);
    return n;
  };

  // 선생님이 시험 단원을 직접 고르면: 진급 판정이면 진도도 그 단원으로, 아니면 진도는 그대로
  const testTargetId = opts.testTargetNodeId ?? tr.testTargetNodeId;
  const progressId = opts.testTargetNodeId && (decision === "ADVANCE" || decision === "CONDITIONAL") ? opts.testTargetNodeId : tr.progressNodeId;
  const testNode = await getNode(testTargetId);
  const progressNode = await getNode(progressId);
  const testDomain = DomainSchema.parse(testNode.domain);

  // 해소 예정 항목은 빼고, 맨 뒤로 갈 항목(해소를 선생님이 보류한 항목 포함)은 같은 우선순위의 뒤로 보낸다
  const applied = applyPendingWeakness(ctx.weakness, ctx.pendingWeakness, opts.resolveIds);
  const resolveIds = new Set(applied.resolveIds);
  // 본 시험 보강 = 결손 선수 단원(HIGH). 방금 채점한 시험의 X·T·C는 수업 앞 오답 복습 시간으로 따로 (2026-12-16 결정). NORMAL 약점·망각곡선은 쓰지 않는다.
  const highUnits = highReviewUnits({
    testNode,
    weakness: applied.ordered.map((w) => ({
      nodeId: w.nodeId,
      priority: w.priority === "HIGH" ? ("HIGH" as const) : ("NORMAL" as const),
      domain: w.node.domain,
      orderIndex: w.node.orderIndex,
    })),
  });
  const previous = ctx.assessment.questions.map((q) => ({
    questionNum: q.questionNum,
    nodeId: q.nodeId,
    difficulty: DifficultySchema.parse(q.difficulty),
    status: QuestionStatusSchema.parse(q.status),
  }));

  const s = ctx.student;
  // 지난 시험 X·T·C가 있으면 수업 앞 15분은 오답 복습, 본 시험은 남은 시간으로 (2026-12-16 결정)
  const reviewMinutes = reviewMinutesFor(previous);
  const minutes = opts.minutes ?? solvingMinutes(s.classMinutes, opts.needsConceptExplanation ?? false, reviewMinutes);
  const p = planTest({
    minutes,
    kUnit: testNode.timeMultiplier,
    wSpeed: s.wSpeed,
    wConcept: s[CONCEPT_FIELD[testDomain]],
    wStamina: s.wStamina,
    highUnits,
    previous,
    nCoreOverride: opts.nCoreOverride,
  });

  const plan: Plan = {
    minutes,
    nCore: p.nCore,
    nReview: p.nReview,
    nCurrent: p.nCurrent,
    tExpected: p.tExpected,
    sEffective: p.sEffective,
    button: p.button,
    ratio: p.ratio,
    current: p.current,
    review: await Promise.all(
      p.review.map(async (r) => {
        const n = await getNode(r.nodeId);
        return { ...r, unitName: n.unitName, gradeLevel: n.gradeLevel };
      }),
    ),
    wrongMode: opts.wrongMode ?? "SAME",
    reviewMinutes,
    retry: await Promise.all(
      p.retry.map(async (q) => {
        const n = await getNode(q.nodeId);
        return { ...q, unitName: n.unitName, gradeLevel: n.gradeLevel };
      }),
    ),
  };

  return {
    transition: { progressNode: ref(progressNode), retryCountAfter: tr.retryCountAfter, testTargetNode: ref(testNode), weaknessNodeId: tr.weaknessNodeId },
    plan,
    weaknessUpdate: {
      resolve: ctx.weakness
        .filter((w) => resolveIds.has(w.id))
        .map((w) => ({
          id: w.id,
          nodeId: w.nodeId,
          unitName: w.node.unitName,
          gradeLevel: w.node.gradeLevel,
          score: ctx.snapshot.masteryChanges.find((m) => m.nodeId === w.nodeId)?.observed ?? 0,
        })),
      requeue: applied.requeueIds,
    },
  };
}

export function allowedDecisions(ctx: PrescriptionContext): Decision[] {
  return DECISIONS.filter((d) => d !== "DOWNGRADE" || ctx.downgradeNode !== null);
}

// ─────────────────────────────────────────────
// 엔진 기본 처방 + 규칙 기반 가이드 (폴백)
// ─────────────────────────────────────────────

const pct = (v: number) => `${Math.round(v * 100)}%`;

function engineDecision(ctx: PrescriptionContext) {
  const s = ctx.student;
  const decision = decideProgress({
    score: ctx.score,
    targetMastery: s.targetMastery,
    retryCount: ctx.retryCount,
    maxRetryLimit: s.maxRetryLimit,
    hasPrerequisite: ctx.downgradeNode !== null,
    sideTest: ctx.sideTest,
  });
  const t = s.targetMastery;
  const reasons: Record<Decision, string> = {
    ADVANCE: `성취도 ${pct(ctx.score)}가 목표 ${pct(t)} 이상입니다.`,
    CONDITIONAL: `성취도 ${pct(ctx.score)}로 목표 ${pct(t)}에는 못 미치지만, 같은 단원 체류 ${ctx.retryCount}회로 한도(${s.maxRetryLimit}회)에 도달했고 목표 − 15%p(${pct(t - 0.15)}) 이상이라 진도 정체를 막기 위해 조건부로 진급합니다.`,
    REMEDIATE: ctx.sideTest
      ? `이번 시험은 현 진도(${ctx.trackNode.unitName})가 아닌 단원 시험이라 진급 판정 없이 현 진도로 돌아갑니다.`
      : `성취도 ${pct(ctx.score)}가 목표 ${pct(t)}에 못 미쳐 같은 단원을 보충합니다 (체류 ${ctx.retryCount + 1}회째 / 한도 ${s.maxRetryLimit}회).`,
    DOWNGRADE: `성취도 ${pct(ctx.score)}가 목표 − 30%p(${pct(t - 0.3)}) 미만이라, 다음 시험은 숙련도가 가장 낮은 선수 단원 ${ctx.downgradeNode?.unitName ?? ""}로 내려 기초를 다집니다.`,
  };
  return { decision, reason: reasons[decision] };
}

export function fallbackGuide(ctx: PrescriptionContext, decision: Decision, snapshot: WeightSnapshot) {
  const speedObs = snapshot.changes.wSpeed?.observed ?? null;
  const carelessObs = snapshot.changes.wCareless?.observed ?? null;
  // 하향 복습 시험 뒤 현 진도 복귀는 보충 방향을 따로 정하지 않는다
  const returning = ctx.sideTest && decision === "REMEDIATE";
  let focus: (typeof FOCUS_VALUES)[number] = "NONE";
  if (!returning && (decision === "REMEDIATE" || decision === "DOWNGRADE")) {
    if (speedObs !== null && speedObs < 0.7) focus = "SPEED";
    else if (carelessObs !== null && carelessObs >= 0.3) focus = "CARELESS";
    else focus = "CONCEPT";
  }
  const needsConceptExplanation = snapshot.backprop.applied || decision === "DOWNGRADE" || focus === "CONCEPT";

  const lines: string[] = [];
  if (ctx.checkedNodes.length > 0) {
    lines.push(`결손 체크된 선수 단원(${ctx.checkedNodes.map((n) => n.unitName).join(", ")})을 다음 수업 시작 5분 동안 화이트보드로 짚어 주세요.`);
  }
  if (returning) {
    lines.push(
      ctx.score >= ctx.student.targetMastery
        ? `선수 단원 [${ctx.assessment.targetNode.unitName}] 통과(${pct(ctx.score)}). 현 진도 [${ctx.trackNode.unitName}] 복귀 후 시험을 진행하세요.`
        : `선수 단원 [${ctx.assessment.targetNode.unitName}] 성취도 ${pct(ctx.score)}. 현 진도 [${ctx.trackNode.unitName}] 복귀 전에 선수 개념을 한 번 더 짚어 주세요.`,
    );
  }
  if (decision === "ADVANCE") lines.push(`다음 단원 ${ctx.nextNode?.unitName ?? ctx.trackNode.unitName} 도입 설명 후 시험을 진행하세요.`);
  if (decision === "CONDITIONAL") lines.push(`${ctx.trackNode.unitName}은 약점 대기열(NORMAL)에 남겨 두고, 이번 오답은 다음 수업 앞 오답 복습 시간에 다시 풉니다.`);
  if (decision === "DOWNGRADE") lines.push(`선수 단원 ${ctx.downgradeNode?.unitName ?? ""}의 핵심 개념을 1:1로 다시 설명한 뒤 시험을 보게 하세요.`);
  if (focus === "SPEED") lines.push(`시간 부족(T)이 많았습니다. 다음 시험은 문항마다 표준 풀이 시간을 의식하도록 타이머를 보여 주세요.`);
  if (focus === "CARELESS") lines.push(`계산 실수(C) 비율이 높습니다. 부호·조건 검산 습관을 1:1로 점검해 주세요.`);
  if (focus === "CONCEPT" && decision === "REMEDIATE") lines.push(`${ctx.trackNode.unitName}의 핵심 개념을 1:1로 다시 설명해 주세요.`);
  if (lines.length === 0) lines.push("특별한 개입 없이 다음 시험을 진행하세요.");

  return {
    remediationFocus: focus,
    needsConceptExplanation,
    interventionGuide: lines.join(" "),
    explanationPoints: ctx.checkedNodes.map((n) => n.unitName),
  };
}

// ─────────────────────────────────────────────
// Claude 호출
// ─────────────────────────────────────────────

const AiOutputSchema = z.object({
  decision: z.enum(DECISIONS),
  decisionReason: z.string(),
  remediationFocus: z.enum(FOCUS_VALUES),
  needsConceptExplanation: z.boolean(),
  interventionGuide: z.string(),
  explanationPoints: z.array(z.string()),
  nCore: z.number().int(),
  adjustmentReason: z.string(),
});
type AiOutput = z.infer<typeof AiOutputSchema>;

const SYSTEM_PROMPT = `당신은 중학교 수학 학원 선생님을 돕는 수업 처방 보조입니다. 학생 한 명의 최근 시험 분석을 읽고, 선생님이 승인하거나 고칠 다음 수업 처방 초안을 씁니다.

규칙:
- 진도 판정과 문항 수(nCore)는 수식 엔진이 이미 계산한 값이 기준입니다. 학생 데이터나 선생님 교정 이력에 분명한 근거가 있을 때만 다른 값을 제안하고, 그 근거를 adjustmentReason에 한두 문장으로 적습니다. 엔진 값을 그대로 쓰면 adjustmentReason은 빈 문자열입니다.
- decision은 주어진 허용 판정 중 하나, nCore는 ${N_CORE_MIN} 이상 정수입니다(상한 없음). nCore는 본 시험(결손 선수 단원 보강 + 현 진도) 문항 수입니다. 지난 시험 오답(X)·시간부족(T)·계산실수(C) 문항은 본 시험에 넣지 않고, 수업 앞 ${REVIEW_MINUTES}분 오답 복습 시간에 매쓰플랫 오답 학습지로 다시 풉니다. 복습에서 다시 틀린 문항은 숙제가 됩니다.
- 문항 수는 학생 수업 시간에서 오답 복습 시간(있으면 ${REVIEW_MINUTES}분)과 1:1 개념 설명 시간(필요한 날 ${CONCEPT_EXPLANATION_MINUTES}분)을 뺀 본 시험 풀이 시간 동안 풀 수 있는 양으로 엔진이 계산합니다. needsConceptExplanation을 바꾸면 엔진이 풀이 시간을 다시 잡아 문항 수를 다시 계산하므로, 그 차이만을 이유로 nCore를 바꾸지 않습니다.
- 시험 영역의 개념력만 보고, 다른 영역의 개념력은 판단에 쓰지 않습니다.
- 선생님 교정 이력은 이 선생님이 이 학생에게 원하는 방향입니다. 같은 실수를 반복하지 않도록 반드시 반영합니다.
- remediationFocus는 보충·하향 복습일 때 CONCEPT(개념 보강) / SPEED(속도 타임어택) / CARELESS(실수 교정) 중 하나, 진급이면 NONE입니다.
- interventionGuide는 선생님이 수업 전에 읽을 2~4문장입니다. 무엇을, 몇 분 동안, 어떻게 짚을지 구체적으로 씁니다.
- explanationPoints는 선생님이 1:1로 설명할 개념 0~3개(짧은 명사구)입니다.
- 모든 글은 한국어 존댓말로 씁니다.`;

function buildUserPrompt(ctx: PrescriptionContext, engine: { decision: Decision; reason: string; nCore: number; plan: Plan }) {
  const s = ctx.student;
  const d = DomainSchema.parse(ctx.trackNode.domain);
  const snap = ctx.snapshot;
  const statusCount = (section: string) => {
    const qs = ctx.assessment.questions.filter((q) => q.section === section);
    const c = (st: string) => qs.filter((q) => q.status === st).length;
    return `O ${c("CORRECT")} / X ${c("WRONG")} / T ${c("TIME_OUT")} / C ${c("CALC_ERROR")} (${qs.length}문항)`;
  };
  const weightLines = (["wSpeed", "wCareless", "wStamina"] as const).map((k) => {
    const c = snap.changes[k];
    return `- ${k}: ${s[k].toFixed(2)}${c ? ` (이번 시험 관측 ${c.observed === null ? "없음" : c.observed.toFixed(2)}, 변화 ${c.before.toFixed(2)}→${c.after.toFixed(2)}, sigma ${c.sigmaAfter.toFixed(2)})` : ""}`;
  });
  // §3.1: 개념력은 이번 시험 단원의 영역 것만 (하향 복습 시험은 트랙과 영역이 다를 수 있다)
  const conceptKey = CONCEPT_FIELD[DomainSchema.parse(ctx.assessment.targetNode.domain)];
  const conceptChange = snap.changes[conceptKey];

  return `## 학생 (이름 비공개)
- 학년: ${s.grade}
- 선생님 직관 태그: ${s.intuitionTags ?? "없음"}
- 초기 관찰 메모: ${s.intakeNote ?? "없음"}
- 선생님 누적 메모: ${s.teacherMemo ?? "없음"}

## 진도 트랙 (${DOMAIN_LABEL[d]})
- 현 진도 단원: ${ctx.trackNode.gradeLevel} ${ctx.trackNode.unitName}
- 다음 소단원: ${ctx.nextNode ? `${ctx.nextNode.gradeLevel} ${ctx.nextNode.unitName}` : "없음 (트랙 마지막)"}
- 같은 단원 체류 횟수: ${ctx.retryCount} / 한도 ${s.maxRetryLimit}
- 목표 성취도: ${pct(s.targetMastery)}
- 선수 단원 숙련도: ${ctx.trackNode.prerequisites.map((p) => `${p.unitName} ${(ctx.masteryMap[p.id] ?? 0.5).toFixed(2)}`).join(", ") || "없음"}

## 가중치 (시험 영역만)
- ${conceptKey}: ${s[conceptKey].toFixed(2)}${conceptChange ? ` (이번 관측 ${conceptChange.observed?.toFixed(2) ?? "없음"}, sigma ${conceptChange.sigmaAfter.toFixed(2)}${conceptChange.shock ? ", 급변 감지" : ""})` : ""}
${weightLines.join("\n")}

## 이번 시험 (${ctx.assessment.targetNode.gradeLevel} ${ctx.assessment.targetNode.unitName}${ctx.sideTest ? ", 현 진도가 아닌 단원 시험" : ""})
- 시험 시간 ${ctx.assessment.allocatedMinutes}분${ctx.assessment.actualMinutes ? `, 실제 ${ctx.assessment.actualMinutes}분` : ""}
- 가중 성취도(시험 전체): ${pct(ctx.score)} (역전파 보정 전 ${pct(snap.rawCoreWeightedScore)})
- 결손 보강·복습 구간: ${statusCount("REVIEW")}
- 현 진도 구간: ${statusCount("CURRENT")}
- 선생님이 체크한 결손 선수 단원: ${ctx.checkedNodes.map((n) => n.unitName).join(", ") || "없음"}

## 최근 시험 기록
${ctx.recent.map((r) => `- ${r.gradedAt?.toISOString().slice(0, 10) ?? "?"} ${r.targetNode.unitName}: 성취도 ${r.coreWeightedScore === null ? "?" : pct(r.coreWeightedScore)}`).join("\n") || "- 없음"}

## 미해결 약점 대기열
${ctx.weakness.map((w) => `- [${w.priority}] ${w.node.unitName} (${w.reason ?? ""})`).join("\n") || "- 없음"}

## 선생님 교정 이력 (최근 순)
${ctx.feedbacks.map((f) => `- ${f.createdAt.toISOString().slice(0, 10)} ${f.action === "MODIFIED" ? "수정" : "승인"}${f.note ? `: "${f.note}"` : ""}${f.diffJson ? ` ${f.diffJson}` : ""}`).join("\n") || "- 없음"}

## 선생님 가중치 직접 보정 이력 (최근 순)
${ctx.adjustments.map((w) => `- ${w.createdAt.toISOString().slice(0, 10)} ${w.key} ${w.before.toFixed(2)}→${w.after.toFixed(2)}: "${w.reason}"`).join("\n") || "- 없음"}

## 수식 엔진 기본 처방
- 판정: ${engine.decision} (${DECISION_LABEL[engine.decision]}) — ${engine.reason}
- 허용 판정: ${allowedDecisions(ctx).join(", ")}
- 다음 시험 문항 수 nCore: ${engine.nCore} (결손 보강 ${engine.plan.nReview}, 현 진도 ${engine.plan.nCurrent} = 매쓰플랫 '${DIFFICULTY_LABEL[engine.plan.button]}' 버튼, 본 시험 풀이 ${engine.plan.minutes}분 = 수업 ${s.classMinutes}분${engine.plan.reviewMinutes > 0 ? ` − 오답 복습 ${engine.plan.reviewMinutes}분(지난 시험 X·T·C ${engine.plan.retry.length}문항)` : ""}${engine.plan.minutes < s.classMinutes - engine.plan.reviewMinutes ? ` − 개념 설명 ${CONCEPT_EXPLANATION_MINUTES}분` : ""}, 문항당 예상 ${Math.round(engine.plan.tExpected)}초)

위 정보를 바탕으로 처방 JSON을 작성하세요.`;
}

function describeAiError(e: unknown) {
  if (e instanceof Anthropic.AuthenticationError) return "API 키 인증 실패";
  if (e instanceof Anthropic.RateLimitError) return "API 요청 한도 초과";
  if (e instanceof Anthropic.APIConnectionTimeoutError) return "AI 응답 시간 초과";
  if (e instanceof Anthropic.APIConnectionError) return "AI 서버 연결 실패";
  if (e instanceof Anthropic.APIError) return `AI API 오류 (${e.status ?? "?"})`;
  if (e instanceof Error) return e.message;
  return "알 수 없는 오류";
}

async function callClaude(ctx: PrescriptionContext, engine: { decision: Decision; reason: string; nCore: number; plan: Plan }): Promise<AiOutput> {
  const response = await getAnthropic().beta.messages.parse({
    model: CLAUDE_MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: betaZodOutputFormat(AiOutputSchema) },
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: buildUserPrompt(ctx, engine) }],
  });
  if (response.stop_reason === "refusal") throw new Error("AI가 응답을 거절했습니다");
  if (response.stop_reason === "max_tokens") throw new Error("AI 응답이 길이 한도에서 잘렸습니다");
  if (!response.parsed_output) throw new Error("AI 응답 형식이 올바르지 않습니다");
  return response.parsed_output;
}

// ─────────────────────────────────────────────
// 처방전 생성 (채점 직후 / 다시 생성)
// ─────────────────────────────────────────────

export async function generatePrescription(assessmentId: string): Promise<Prescription> {
  const ctx = await loadContext(assessmentId);
  const eng = engineDecision(ctx);
  const engGuide = fallbackGuide(ctx, eng.decision, ctx.snapshot);
  const engNext = await resolveNext(ctx, eng.decision, { needsConceptExplanation: engGuide.needsConceptExplanation });
  const base = {
    version: 2 as const,
    generatedAt: new Date().toISOString(),
    trackDomain: DomainSchema.parse(ctx.trackNode.domain),
    score: ctx.score,
    engine: { decision: eng.decision, nCore: engNext.plan.nCore, decisionReason: eng.reason },
    queueSig: ctx.queueSig,
  };
  const fallback = (aiError: string | null): Prescription => ({
    ...base,
    source: "FALLBACK",
    model: null,
    aiError,
    decision: eng.decision,
    decisionReason: eng.reason,
    adjustmentReason: null,
    ...engGuide,
    ...engNext,
  });

  if (!hasAnthropicCredentials()) return fallback("ANTHROPIC_API_KEY가 설정되지 않아 수식 엔진 처방을 사용했습니다");

  try {
    const ai = await callClaude(ctx, { decision: eng.decision, reason: eng.reason, nCore: engNext.plan.nCore, plan: engNext.plan });
    const decision = allowedDecisions(ctx).includes(ai.decision) ? ai.decision : eng.decision;
    const nCore = Math.min(N_CORE_INPUT_MAX, clampCore(ai.nCore));
    // AI가 문항 수를 엔진 값 그대로 두었다면 바뀐 판정의 시험 단원(k_unit·개념력)으로 엔진이 다시 계산한다
    const nCoreOverride = nCore !== engNext.plan.nCore ? nCore : undefined;
    const adjusted = decision !== eng.decision || nCoreOverride !== undefined;
    // 개념 설명 여부가 엔진과 다르면 풀이 시간이 달라지므로 다시 계산한다
    const conceptChanged = ai.needsConceptExplanation !== engGuide.needsConceptExplanation;
    const next =
      adjusted || conceptChanged ? await resolveNext(ctx, decision, { nCoreOverride, needsConceptExplanation: ai.needsConceptExplanation }) : engNext;
    const progressing = decision === "ADVANCE" || decision === "CONDITIONAL";
    return {
      ...base,
      source: "AI",
      model: CLAUDE_MODEL,
      aiError: null,
      decision,
      decisionReason: ai.decisionReason.trim() || eng.reason,
      adjustmentReason: adjusted ? ai.adjustmentReason.trim() || "AI가 조정을 제안했습니다." : null,
      remediationFocus: progressing ? "NONE" : ai.remediationFocus,
      needsConceptExplanation: ai.needsConceptExplanation,
      interventionGuide: ai.interventionGuide.trim(),
      explanationPoints: ai.explanationPoints.map((x) => x.trim()).filter(Boolean).slice(0, 3),
      ...next,
    };
  } catch (e) {
    console.error("[처방전] AI 호출 실패, 수식 엔진 처방으로 폴백:", describeAiError(e));
    return fallback(describeAiError(e));
  }
}

/** 처방전을 시험에 저장 (승인 대기 상태로) */
export async function savePrescription(assessmentId: string, rx: Prescription) {
  await prisma.assessment.update({
    where: { id: assessmentId },
    data: { aiPrescriptionJson: JSON.stringify(rx), prescriptionSource: rx.source, approvalStatus: "PENDING" },
  });
}

/** 수정 양식용: 허용 판정과 판정별 기본 시험 단원 */
export function approvalOptions(ctx: PrescriptionContext) {
  const current = ctx.trackNode.id;
  const forward = ctx.nextNode?.id ?? current;
  return {
    allowed: allowedDecisions(ctx),
    suggestions: { ADVANCE: forward, CONDITIONAL: forward, REMEDIATE: current, DOWNGRADE: ctx.downgradeNode?.id ?? current } satisfies Record<Decision, string>,
  };
}
