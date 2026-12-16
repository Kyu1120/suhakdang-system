"use server";

import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { DifficultySchema, SectionSchema } from "@/lib/domain";
import { mismatchWarnings, parseBboxXhtml, parseSheet, planImport, type ImportPlan, type ParsedSheet } from "@/lib/mathflat-sheet";

// 매쓰플랫 학습지 가져오기 (CLAUDE.md §3.11): [미리 보기] → [적용]. 채점 전(PRESCRIBED) 시험에만.

const run = promisify(execFile);
const MAX_BYTES = 30 * 1024 * 1024;

export type SheetPreviewState = {
  message?: string;
  preview?: {
    title: string | null;
    buttonLabel: string | null;
    range: string | null;
    found: number;
    typed: number;
    warnings: string[];
    plan: Pick<ImportPlan, "reviewCount" | "currentBefore" | "currentAfter" | "mixBefore" | "mixAfter" | "mixFrom">;
    /** [적용]에 그대로 넘길 학습지 내용 */
    payload: string;
  };
};

const PayloadSchema = z.object({
  title: z.string().max(200).nullable(),
  button: DifficultySchema.nullable(),
  questions: z
    .array(z.object({ typeName: z.string().max(300).nullable(), typeSource: z.string().max(300).nullable() }))
    .min(1)
    .max(300),
});

async function plannedQuestions(assessmentId: string) {
  const a = await prisma.assessment.findUnique({
    where: { id: assessmentId },
    select: { status: true, student: { select: { name: true } }, questions: { orderBy: { questionNum: "asc" }, select: { questionNum: true, section: true, nodeId: true, difficulty: true } } },
  });
  if (!a) return { error: "시험을 찾을 수 없습니다." } as const;
  if (a.status !== "PRESCRIBED") return { error: "이미 채점한 시험에는 학습지를 가져올 수 없습니다." } as const;
  return {
    studentName: a.student.name,
    questions: a.questions.map((q) => ({ ...q, section: SectionSchema.parse(q.section), difficulty: DifficultySchema.parse(q.difficulty) })),
  } as const;
}

async function readPdf(file: File): Promise<ParsedSheet | { error: string }> {
  const dir = await mkdtemp(join(tmpdir(), "suhakdang-sheet-"));
  try {
    const path = join(dir, "sheet.pdf");
    await writeFile(path, Buffer.from(await file.arrayBuffer()));
    const { stdout } = await run("pdftotext", ["-bbox-layout", path, "-"], { maxBuffer: 100 * 1024 * 1024 });
    return parseSheet(parseBboxXhtml(stdout));
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return { error: "PDF를 읽는 프로그램(pdftotext)이 없습니다. 터미널에서 brew install poppler 로 설치해 주세요." };
    console.error("[학습지] PDF 읽기 실패:", e);
    return { error: "PDF를 읽지 못했습니다. 매쓰플랫에서 내려받은 문제지 PDF인지 확인해 주세요." };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** [미리 보기]: PDF를 읽어 바뀔 구성을 보여 준다 (저장하지 않음) */
export async function previewSheet(_prev: SheetPreviewState, formData: FormData): Promise<SheetPreviewState> {
  const assessmentId = String(formData.get("assessmentId") ?? "");
  const file = formData.get("sheet");
  if (!(file instanceof File) || file.size === 0) return { message: "문제지 PDF 파일을 골라 주세요." };
  if (file.size > MAX_BYTES) return { message: "파일이 너무 큽니다 (30MB까지)." };
  if (!file.name.toLowerCase().endsWith(".pdf")) return { message: "PDF 파일만 올릴 수 있습니다." };
  const planned = await plannedQuestions(assessmentId);
  if ("error" in planned) return { message: planned.error };
  const sheet = await readPdf(file);
  if ("error" in sheet) return { message: sheet.error };
  const plan = planImport(planned.questions, sheet);
  if ("error" in plan) return { message: plan.error };
  return {
    preview: {
      title: sheet.title,
      buttonLabel: sheet.button,
      range: sheet.range,
      found: sheet.questions.length,
      typed: sheet.questions.filter((q) => q.typeName).length,
      warnings: [...mismatchWarnings(sheet, { studentName: planned.studentName, plannedTotal: planned.questions.length }), ...sheet.warnings],
      plan: { reviewCount: plan.reviewCount, currentBefore: plan.currentBefore, currentAfter: plan.currentAfter, mixBefore: plan.mixBefore, mixAfter: plan.mixAfter, mixFrom: plan.mixFrom },
      payload: JSON.stringify({
        title: sheet.title,
        button: sheet.button,
        questions: sheet.questions.map((q) => ({ typeName: q.typeName, typeSource: q.typeSource })),
      } satisfies z.infer<typeof PayloadSchema>),
    },
  };
}

/** [적용]: 문항 구성을 학습지에 맞추고 유형명을 저장한다 */
export async function applySheet(_prev: SheetPreviewState, formData: FormData): Promise<SheetPreviewState> {
  const assessmentId = String(formData.get("assessmentId") ?? "");
  let raw: unknown;
  try {
    raw = JSON.parse(String(formData.get("payload") ?? ""));
  } catch {
    return { message: "학습지 내용을 읽을 수 없습니다. 다시 올려 주세요." };
  }
  const payload = PayloadSchema.safeParse(raw);
  if (!payload.success) return { message: "학습지 내용이 올바르지 않습니다. 다시 올려 주세요." };
  const planned = await plannedQuestions(assessmentId);
  if ("error" in planned) return { message: planned.error };
  const sheet: ParsedSheet = {
    title: payload.data.title,
    button: payload.data.button,
    declaredTotal: null,
    range: null,
    studentName: null,
    warnings: [],
    questions: payload.data.questions.map((q, i) => ({ num: i + 1, printed: i + 1, ...q })),
  };
  const plan = planImport(planned.questions, sheet);
  if ("error" in plan) return { message: plan.error };

  const done = await prisma.$transaction(async (tx) => {
    // 미리 보기와 적용 사이에 채점됐으면 바꾸지 않는다
    const a = await tx.assessment.updateMany({
      where: { id: assessmentId, status: "PRESCRIBED" },
      data: {
        coreCount: plan.questions.length,
        reviewCount: plan.reviewCount,
        currentCount: plan.currentAfter,
        sheetTitle: sheet.title,
        sheetImportedAt: new Date(),
      },
    });
    if (a.count === 0) return false;
    await tx.questionResult.deleteMany({ where: { assessmentId } });
    await tx.questionResult.createMany({
      data: plan.questions.map((q) => ({
        assessmentId,
        questionNum: q.questionNum,
        section: q.section,
        nodeId: q.nodeId,
        difficulty: q.difficulty,
        typeName: q.typeName,
        typeSource: q.typeSource,
      })),
    });
    return true;
  });
  if (!done) return { message: "이미 채점한 시험에는 학습지를 가져올 수 없습니다." };
  redirect(`/assessments/${assessmentId}/grade?sheet=1`);
}
