import { describe, expect, it } from "vitest";
import { mismatchWarnings, parseBboxXhtml, parseSheet, planImport, type PlannedQuestion, type SheetLine, type SheetPage } from "./mathflat-sheet";

const L = (x0: number, y0: number, text: string, h = 8): SheetLine => ({ x0, y0, x1: x0 + 100, y1: y0 + h, text });
/** 문항 번호 (큰 글자, 높이 24) */
const N = (x0: number, y0: number, n: string) => L(x0, y0, n, 24);
const page = (lines: SheetLine[]): SheetPage => ({ width: 595, height: 842, lines });

describe("parseBboxXhtml", () => {
  it("쪽과 줄 좌표, 단어를 읽고 특수문자를 되돌린다", () => {
    const xhtml = `<doc><page width="595.0" height="842.0"><flow><block>
      <line xMin="38.5" yMin="208.0" xMax="236.0" yMax="216.0"><word xMin="38.5" yMin="208" xMax="40" yMax="216">|</word><word xMin="41" yMin="208" xMax="80" yMax="216">A&amp;B</word><word xMin="81" yMin="208" xMax="83" yMax="216">|</word></line>
      <line xMin="38.0" yMin="229.0" xMax="59.0" yMax="253.0"><word xMin="38" yMin="229" xMax="59" yMax="253">01</word></line>
    </block></flow></page></doc>`;
    expect(parseBboxXhtml(xhtml)).toEqual([
      {
        width: 595,
        height: 842,
        lines: [
          { x0: 38.5, y0: 208, x1: 236, y1: 216, text: "| A&B |" },
          { x0: 38, y0: 229, x1: 59, y1: 253, text: "01" },
        ],
      },
    ]);
  });
});

describe("parseSheet", () => {
  it("유형명 학습지: 번호 바로 위 같은 단의 유형명·출처를 붙이고, 왼쪽 단 → 오른쪽 단 순서로 읽는다", () => {
    const sheet = parseSheet([
      page([
        L(18, 107, "4문제 | 과학당 아카데미"),
        L(161, 81, "4. 도형의 성질 2", 22),
        L(161, 109, "평행사변형 ~ 여러 가지 사각형"),
        // 오른쪽 단을 먼저 적어도 순서는 좌표로 정한다
        L(315, 208, "| 평행사변형의 성질 |"),
        L(315, 218, "교과서 - 비상, 180p"),
        N(315, 229, "03"),
        L(38, 208, "| 평행사변형의 성질 |"),
        L(38, 218, "교과서 - 비상, 180p"),
        N(38, 229, "01"),
        L(38, 509, "| 직사각형의 뜻과 성질 |"),
        N(38, 531, "02"),
        L(31, 812, "01", 12), // 쪽 번호(작은 글자)는 문항이 아니다
      ]),
      page([L(315, 94, "| 마름모의 뜻과 성질 |"), L(315, 104, "교과서 - 비상, 181p"), N(315, 115, "04")]),
    ]);
    expect(sheet.declaredTotal).toBe(4);
    expect(sheet.range).toBe("평행사변형 ~ 여러 가지 사각형");
    expect(sheet.title).toBe("4. 도형의 성질 2");
    expect(sheet.button).toBeNull();
    expect(sheet.questions).toEqual([
      { num: 1, printed: 1, typeName: "평행사변형의 성질", typeSource: "교과서 - 비상, 180p" },
      { num: 2, printed: 2, typeName: "직사각형의 뜻과 성질", typeSource: null },
      { num: 3, printed: 3, typeName: "평행사변형의 성질", typeSource: "교과서 - 비상, 180p" },
      { num: 4, printed: 4, typeName: "마름모의 뜻과 성질", typeSource: "교과서 - 비상, 181p" },
    ]);
    expect(sheet.warnings).toEqual([]);
  });

  it("유형명 없는 학습지: 제목의 난이도 버튼을 읽고, 유형명이 없다고 알린다", () => {
    const sheet = parseSheet([
      page([L(40, 156, "김준수"), L(40, 157, "이름"), L(255, 89, "3문제"), L(311, 127, "경우의 수와 확률 (중)"), L(311, 154, "경우의 수 ~ 확률의 계산"), N(27, 226, "01"), N(27, 401, "02"), N(315, 226, "03"), L(298, 791, "1", 12)]),
    ]);
    expect(sheet.title).toBe("경우의 수와 확률 (중)");
    expect(sheet.button).toBe("MID");
    expect(sheet.studentName).toBe("김준수");
    expect(sheet.questions.map((q) => [q.num, q.typeName])).toEqual([
      [1, null],
      [2, null],
      [3, null],
    ]);
    expect(sheet.warnings).toEqual(["유형명이 없습니다. 매쓰플랫에서 '유형명 포함'을 켜고 만들면 문항마다 유형이 기록됩니다."]);
  });

  it("병합한 학습지처럼 번호가 다시 1부터 시작해도 이어서 세고, 표지 문항 수와 다르면 알린다", () => {
    const sheet = parseSheet([page([L(18, 100, "5문제"), N(27, 200, "01"), N(27, 400, "02")]), page([N(27, 200, "01"), N(27, 400, "02")])]);
    expect(sheet.questions.map((q) => [q.num, q.printed])).toEqual([
      [1, 1],
      [2, 2],
      [3, 1],
      [4, 2],
    ]);
    expect(sheet.warnings[0]).toBe("표지에는 5문제인데 문항 번호는 4개를 찾았습니다.");
  });

  it("번호가 건너뛰면 알린다", () => {
    const sheet = parseSheet([page([N(27, 200, "01"), N(27, 400, "03")])]);
    expect(sheet.warnings[0]).toBe("2번 자리에 3번이 있습니다. 문항 번호를 확인해 주세요.");
  });
});

/** 복습 3(중, 단원 p) + 현 진도 5 (하1·중하2·중2, 단원 c) */
const planned: PlannedQuestion[] = [
  ...[1, 2, 3].map((n) => ({ questionNum: n, section: "REVIEW" as const, nodeId: "p", difficulty: "MID" as const })),
  { questionNum: 4, section: "CURRENT", nodeId: "c", difficulty: "LOW" },
  { questionNum: 5, section: "CURRENT", nodeId: "c", difficulty: "MID_LOW" },
  { questionNum: 6, section: "CURRENT", nodeId: "c", difficulty: "MID_LOW" },
  { questionNum: 7, section: "CURRENT", nodeId: "c", difficulty: "MID" },
  { questionNum: 8, section: "CURRENT", nodeId: "c", difficulty: "MID" },
];
const sheetOf = (n: number, button: "MID" | null = null) =>
  parseSheet([page([...(button ? [L(311, 127, "단원 (중)")] : []), ...Array.from({ length: n }, (_, i) => N(27, 100 + i * 30, String(i + 1).padStart(2, "0")))])]);

describe("planImport", () => {
  it("문항 수가 같고 버튼을 모르면 구성은 그대로, 유형명만 붙인다", () => {
    const sheet = sheetOf(8);
    sheet.questions[3].typeName = "유형 A";
    const r = planImport(planned, sheet);
    if ("error" in r) throw new Error(r.error);
    expect(r.currentBefore).toBe(5);
    expect(r.currentAfter).toBe(5);
    expect(r.questions.map((q) => q.difficulty)).toEqual(["MID", "MID", "MID", "LOW", "MID_LOW", "MID_LOW", "MID", "MID"]);
    expect(r.questions[3].typeName).toBe("유형 A");
    expect(r.mixFrom).toBe("PLANNED");
  });

  it("학습지가 더 많으면 현 진도만 늘리고, 제목 버튼(중 10/30/40/20/0) 비율로 다시 나눈다", () => {
    // 현 진도 10 − 3 = 7문항: 0.7 / 2.1 / 2.8 / 1.4 / 0 → 내림 0/2/2/1/0 = 5, 남은 2문항은 소수부 큰 하(0.7)·중(0.8)… 중(0.8) → 하(0.7)
    const r = planImport(planned, sheetOf(10, "MID"));
    if ("error" in r) throw new Error(r.error);
    expect(r.reviewCount).toBe(3);
    expect(r.currentAfter).toBe(7);
    expect(r.mixAfter).toEqual({ LOW: 1, MID_LOW: 2, MID: 3, HIGH: 1, TOP: 0 });
    expect(r.mixFrom).toBe("SHEET_BUTTON");
    expect(r.questions.map((q) => q.questionNum)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(r.questions.slice(0, 3).every((q) => q.section === "REVIEW" && q.nodeId === "p")).toBe(true);
    expect(r.questions.slice(3).every((q) => q.section === "CURRENT" && q.nodeId === "c")).toBe(true);
  });

  it("버튼을 모르고 문항 수가 줄면 원래 현 진도 비율(20/40/40)로 다시 나눈다", () => {
    // 4문항: 0.8 / 1.6 / 1.6 → 내림 0/1/1, 남은 2문항은 소수부 큰 하(0.8) → 중하(0.6, 같으면 쉬운 쪽)
    const r = planImport(planned, sheetOf(7));
    if ("error" in r) throw new Error(r.error);
    expect(r.mixAfter).toEqual({ LOW: 1, MID_LOW: 2, MID: 1, HIGH: 0, TOP: 0 });
  });

  it("복습보다 적거나 문항이 없으면 거절한다", () => {
    expect(planImport(planned, sheetOf(3))).toEqual({ error: "학습지가 3문항인데 복습만 3문항입니다. 결손 보강·오답지·현 진도 학습지를 모두 병합한 문제지를 올려 주세요." });
    expect("error" in planImport(planned, sheetOf(0))).toBe(true);
  });
});

describe("mismatchWarnings", () => {
  it("이름이 다르거나 문항 수가 크게 다르면 알린다", () => {
    const sheet = { ...sheetOf(50), studentName: "김 준수" };
    expect(mismatchWarnings(sheet, { studentName: "김준수", plannedTotal: 46 })).toEqual([]); // 공백 무시, 차이 4 < 5
    expect(mismatchWarnings(sheet, { studentName: "이영희", plannedTotal: 31 })).toEqual([
      "학습지 이름이 '김 준수'입니다. 이영희 학생의 학습지가 맞는지 확인해 주세요.",
      "처방은 31문항인데 학습지는 50문항입니다. 이 시험의 학습지가 맞는지 확인해 주세요.", // 차이 19 ≥ max(5, 9)
    ]);
  });
});
