import { DIFFICULTIES, DIFFICULTY_LABEL, MATHFLAT_BUTTON_RATIO, type Difficulty, type Section } from "./domain";
import { distributeMix } from "./engine/prescribe";

// 매쓰플랫 학습지 가져오기 (2026-12-16 결정, CLAUDE.md §3.11). DB·파일과 분리된 순수 함수.
// 문제 본문은 그림이라 글자로는 제목·문항 수·번호·(유형명 옵션을 켜면) 유형명·출처만 읽을 수 있다.
// 문항별 난이도는 학습지에 없으므로 가져오지 않는다.

export type SheetLine = { x0: number; y0: number; x1: number; y1: number; text: string };
export type SheetPage = { width: number; height: number; lines: SheetLine[] };

const decode = (s: string) =>
  s.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&apos;", "'").replaceAll("&amp;", "&");

/** `pdftotext -bbox-layout` 결과(XHTML)를 쪽·줄 좌표로 */
export function parseBboxXhtml(xhtml: string): SheetPage[] {
  const pages: SheetPage[] = [];
  for (const pm of xhtml.matchAll(/<page width="([\d.]+)" height="([\d.]+)">([\s\S]*?)<\/page>/g)) {
    const lines: SheetLine[] = [];
    for (const lm of pm[3].matchAll(/<line xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([\s\S]*?)<\/line>/g)) {
      const words = [...lm[5].matchAll(/<word[^>]*>([\s\S]*?)<\/word>/g)].map((w) => decode(w[1]));
      lines.push({ x0: Number(lm[1]), y0: Number(lm[2]), x1: Number(lm[3]), y1: Number(lm[4]), text: words.join(" ").trim() });
    }
    pages.push({ width: Number(pm[1]), height: Number(pm[2]), lines });
  }
  return pages;
}

export type SheetQuestion = {
  /** 학습지 순서대로 매긴 번호 (여러 학습지를 병합해 번호가 다시 1부터 시작해도 이어서 센다) */
  num: number;
  /** 학습지에 인쇄된 번호 */
  printed: number;
  typeName: string | null;
  typeSource: string | null;
};

export type ParsedSheet = {
  title: string | null;
  /** 제목 끝 "(중)" 같은 난이도 버튼 */
  button: Difficulty | null;
  /** 표지의 "50문제" */
  declaredTotal: number | null;
  range: string | null;
  /** 표지 "이름" 칸에 인쇄된 학생 이름 */
  studentName: string | null;
  questions: SheetQuestion[];
  warnings: string[];
};

/** 문항 번호 글자: 두세 자리 숫자이고 본문 글자보다 크다 (쪽 번호는 작은 글자) */
const NUMBER_MIN_HEIGHT = 16;
const LABEL_TO_DIFFICULTY = new Map<string, Difficulty>(DIFFICULTIES.map((d) => [DIFFICULTY_LABEL[d], d]));

export function parseSheet(pages: SheetPage[]): ParsedSheet {
  const warnings: string[] = [];
  const all = pages.flatMap((p) => p.lines);
  const declared = all.map((l) => l.text.match(/(\d+)\s*문제/)).find(Boolean);
  const titleLine = all.find((l) => /\((하|중하|중|상|최상)\)\s*$/.test(l.text));
  const button = titleLine ? (LABEL_TO_DIFFICULTY.get(titleLine.text.match(/\((하|중하|중|상|최상)\)\s*$/)![1]) ?? null) : null;
  const rangeLine = all.find((l) => /\S\s*~\s*\S/.test(l.text) && !l.text.startsWith("|"));

  const found: { page: number; col: number; y: number; printed: number; typeName: string | null; typeSource: string | null }[] = [];
  pages.forEach((page, pi) => {
    const numbers = page.lines.filter((l) => /^\d{2,3}$/.test(l.text) && l.y1 - l.y0 >= NUMBER_MIN_HEIGHT);
    const types = page.lines.filter((l) => /^\|.*\|$/.test(l.text));
    for (const n of numbers) {
      // 바로 위, 같은 단(왼쪽 끝이 가까운) 유형명 줄 중 가장 가까운 것
      const type = types
        .filter((t) => t.y1 <= n.y0 + 1 && n.y0 - t.y1 < 40 && Math.abs(t.x0 - n.x0) < 20)
        .sort((a, b) => b.y1 - a.y1)[0];
      const source = type
        ? page.lines
            .filter((l) => l !== type && l.y0 >= type.y1 - 1 && l.y1 <= n.y0 + 1 && Math.abs(l.x0 - type.x0) < 20 && !/^\|.*\|$/.test(l.text))
            .sort((a, b) => a.y0 - b.y0)[0]
        : undefined;
      found.push({
        page: pi,
        col: n.x0 < page.width / 2 ? 0 : 1,
        y: n.y0,
        printed: Number(n.text),
        typeName: type ? type.text.slice(1, -1).trim() || null : null,
        typeSource: source?.text || null,
      });
    }
  });
  // 읽는 순서: 쪽 → 왼쪽 단 → 오른쪽 단 → 위에서 아래
  found.sort((a, b) => a.page - b.page || a.col - b.col || a.y - b.y);

  let expected = 1;
  for (const f of found) {
    if (f.printed !== expected && f.printed !== 1) warnings.push(`${expected}번 자리에 ${f.printed}번이 있습니다. 문항 번호를 확인해 주세요.`);
    expected = f.printed + 1;
  }
  const questions = found.map((f, i) => ({ num: i + 1, printed: f.printed, typeName: f.typeName, typeSource: f.typeSource }));
  const declaredTotal = declared ? Number(declared[1]) : null;
  if (declaredTotal !== null && declaredTotal !== questions.length) {
    warnings.push(`표지에는 ${declaredTotal}문제인데 문항 번호는 ${questions.length}개를 찾았습니다.`);
  }
  if (questions.length > 0 && questions.every((q) => q.typeName === null)) {
    warnings.push("유형명이 없습니다. 매쓰플랫에서 '유형명 포함'을 켜고 만들면 문항마다 유형이 기록됩니다.");
  }
  // 버튼이 없는 제목(예: 내신대비 "4. 도형의 성질 2")은 범위 줄 바로 위, 같은 왼쪽 끝의 줄
  const titleAbove = rangeLine
    ? all.filter((l) => l !== rangeLine && Math.abs(l.x0 - rangeLine.x0) < 5 && l.y1 <= rangeLine.y0 + 1 && rangeLine.y0 - l.y1 < 30).sort((a, b) => b.y1 - a.y1)[0]
    : undefined;
  // 이름: 표지의 "이름" 글자와 겹쳐 인쇄된 줄
  const nameLabel = all.find((l) => l.text === "이름");
  const nameLine = nameLabel
    ? all.find((l) => l !== nameLabel && l.text !== "이름" && Math.abs(l.y0 - nameLabel.y0) < 5 && Math.abs(l.x0 - nameLabel.x0) < 10)
    : undefined;
  return { title: titleLine?.text ?? titleAbove?.text ?? null, studentName: nameLine?.text ?? null, button, declaredTotal, range: rangeLine?.text ?? null, questions, warnings };
}

export type PlannedQuestion = { questionNum: number; section: Section; nodeId: string; difficulty: Difficulty };

export type ImportPlan = {
  questions: (PlannedQuestion & { typeName: string | null; typeSource: string | null })[];
  reviewCount: number;
  currentBefore: number;
  currentAfter: number;
  mixBefore: Record<Difficulty, number>;
  mixAfter: Record<Difficulty, number>;
  /** 현 진도 예상 난이도 구성을 무엇으로 나눴는지 */
  mixFrom: "SHEET_BUTTON" | "PLANNED";
};

/**
 * 처방된 문항 구성에 학습지를 맞춘다. 복습(결손 보강·오답지)은 그대로 두고, 병합 순서상 맨 뒤인
 * 현 진도 구간의 문항 수를 학습지에 맞춘다. 현 진도 난이도는 학습지 제목의 버튼 비율(없으면 원래 구성 비율)로 다시 나눈다.
 */
export function planImport(planned: PlannedQuestion[], sheet: ParsedSheet): ImportPlan | { error: string } {
  const review = planned.filter((q) => q.section === "REVIEW");
  const current = planned.filter((q) => q.section === "CURRENT");
  const total = sheet.questions.length;
  if (total === 0) return { error: "학습지에서 문항 번호를 찾지 못했습니다. 매쓰플랫에서 내려받은 문제지 PDF인지 확인해 주세요." };
  if (current.length === 0) return { error: "이 시험에는 현 진도 문항이 없어 학습지에 맞출 수 없습니다." };
  if (total <= review.length) {
    return { error: `학습지가 ${total}문항인데 복습만 ${review.length}문항입니다. 결손 보강·오답지·현 진도 학습지를 모두 병합한 문제지를 올려 주세요.` };
  }
  const mixBefore = countMix(current);
  const currentAfter = total - review.length;
  const mixFrom = sheet.button ? "SHEET_BUTTON" : "PLANNED";
  const mixAfter =
    currentAfter === current.length && mixFrom === "PLANNED"
      ? mixBefore
      : distributeMix(currentAfter, sheet.button ? MATHFLAT_BUTTON_RATIO[sheet.button] : toRatio(mixBefore, current.length));
  const nodeId = current[0].nodeId;
  const currentQs: PlannedQuestion[] = [];
  for (const d of DIFFICULTIES) for (let i = 0; i < mixAfter[d]; i++) currentQs.push({ questionNum: 0, section: "CURRENT", nodeId, difficulty: d });
  const merged = [...review, ...currentQs].map((q, i) => ({
    ...q,
    questionNum: i + 1,
    typeName: sheet.questions[i]?.typeName ?? null,
    typeSource: sheet.questions[i]?.typeSource ?? null,
  }));
  return { questions: merged, reviewCount: review.length, currentBefore: current.length, currentAfter, mixBefore, mixAfter, mixFrom };
}

function countMix(qs: PlannedQuestion[]) {
  const m = Object.fromEntries(DIFFICULTIES.map((d) => [d, 0])) as Record<Difficulty, number>;
  for (const q of qs) m[q.difficulty] += 1;
  return m;
}

function toRatio(mix: Record<Difficulty, number>, n: number) {
  return Object.fromEntries(DIFFICULTIES.map((d) => [d, (mix[d] / n) * 100])) as Record<Difficulty, number>;
}

/** 다른 학생·다른 날 학습지를 잘못 올린 경우를 잡는 경고 (막지는 않는다) */
export function mismatchWarnings(sheet: ParsedSheet, expected: { studentName: string; plannedTotal: number }): string[] {
  const out: string[] = [];
  const name = sheet.studentName?.replace(/\s/g, "");
  if (name && name !== expected.studentName.replace(/\s/g, "")) out.push(`학습지 이름이 '${sheet.studentName}'입니다. ${expected.studentName} 학생의 학습지가 맞는지 확인해 주세요.`);
  const diff = Math.abs(sheet.questions.length - expected.plannedTotal);
  if (diff >= Math.max(5, Math.round(expected.plannedTotal * 0.3))) {
    out.push(`처방은 ${expected.plannedTotal}문항인데 학습지는 ${sheet.questions.length}문항입니다. 이 시험의 학습지가 맞는지 확인해 주세요.`);
  }
  return out;
}
