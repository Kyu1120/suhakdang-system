import Link from "next/link";
import { CalendarX2, ClipboardCheck, ClipboardPlus, FileText, Hourglass, NotebookPen } from "lucide-react";
import { DIFFICULTY_LABEL } from "@/lib/domain";
import { parsePrescription, WRONG_MODE_LABEL, type Prescription } from "@/lib/prescription";
import type { ScheduleBoard, ScheduleBoardStudent } from "@/lib/queries";
import { addMinutes, nextTask, sessionsOn, type Holiday, type ScheduleChange, type Session, type TaskKind, type WeeklySlot } from "@/lib/schedule";
import { ConceptBadge } from "./prescription-card";
import { parseRetrySheet } from "@/lib/retry-sheet";

/** 학생들의 일정을 엔진 입력 모양으로 */
export function scheduleInputs({ students, holidays: hs }: ScheduleBoard) {
  const slots: WeeklySlot[] = students.flatMap((s) => s.schedules.map((x) => ({ studentId: s.id, weekday: x.weekday, startTime: x.startTime })));
  const changes: ScheduleChange[] = students.flatMap((s) =>
    s.scheduleChanges.map((c) => ({ id: c.id, studentId: s.id, date: c.date, kind: c.kind === "EXTRA" ? "EXTRA" : "CANCEL", startTime: c.startTime, note: c.note })),
  );
  const holidays: Holiday[] = hs.map((h) => ({ date: h.date, note: h.note }));
  return { slots, changes, holidays };
}

export type BoardSession = Session & { student: ScheduleBoardStudent; endTime: string };

/** 그 날짜의 수업을 학생 정보와 함께 (시각 순) */
export function boardSessions(date: string, board: ScheduleBoard): BoardSession[] {
  const { slots, changes, holidays } = scheduleInputs(board);
  const byId = new Map(board.students.map((s) => [s.id, s]));
  return sessionsOn(date, slots, changes, holidays).map((x) => {
    const student = byId.get(x.studentId)!;
    return { ...x, student, endTime: addMinutes(x.startTime, student.classMinutes) };
  });
}

/** 학생의 승인 대기·준비된 시험 */
export function studentWork(s: ScheduleBoardStudent) {
  const pending = s.assessments.find((a) => a.status === "GRADED") ?? null;
  const upcoming = s.assessments.find((a) => a.status === "PRESCRIBED") ?? null;
  return { pending, upcoming, upcomingRx: upcoming ? parsePrescription(upcoming.aiPrescriptionJson) : null };
}

const nums = (xs: number[]) => xs.map((n) => `${n}번`).join(", ");

/** 옛 처방전(2026-12-16 이전)의 숙제 */
function homeworkText(rx: Prescription) {
  const h = rx.plan.homework;
  if (!h) return "";
  const parts = [
    h.timeOut.length ? `시간부족 ${nums(h.timeOut)}` : "",
    h.calcError.length ? `계산실수 ${nums(h.calcError)}` : "",
    h.overflowWrong.length ? `시험에 넣지 않은 오답 ${nums(h.overflowWrong)}` : "",
  ].filter(Boolean);
  return parts.join(" · ");
}

/** 학생 한 명의 할 일 블록 (2026-12-16 결정: 승인 → 학습지 준비 → 수업 뒤 채점, 시험이 없으면 시험 만들기) */
export function TaskBlock({ student, phase }: { student: ScheduleBoardStudent; phase: "BEFORE" | "IN_CLASS" | "ENDED" }) {
  const { pending, upcoming, upcomingRx } = studentWork(student);
  const task: TaskKind = nextTask({ pending, upcoming }, phase);

  if (task === "APPROVE" && pending) {
    return (
      <Link href={`/assessments/${pending.id}/result`} className="block rounded-lg bg-amber-50 px-3 py-2 text-sm ring-1 ring-amber-200 hover:bg-amber-100">
        <span className="flex items-center gap-1.5 font-semibold text-amber-900">
          <Hourglass className="size-4" aria-hidden /> 처방전 승인
        </span>
        <span className="mt-0.5 block text-xs text-amber-800">
          {pending.targetNode.unitName} 채점 완료 · 승인하면 다음 시험이 만들어집니다
        </span>
      </Link>
    );
  }
  if (task === "GRADE" && upcoming) {
    return (
      <Link
        href={`/assessments/${upcoming.id}/grade`}
        className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
      >
        <ClipboardCheck className="size-4" aria-hidden /> 채점하기 · {upcoming.targetNode.unitName} {upcoming.coreCount}문항
      </Link>
    );
  }
  if (task === "PREPARE" && upcoming) {
    const p = upcomingRx?.plan;
    const wrong = p?.review.filter((r) => r.source === "WRONG").length ?? 0;
    const high = p?.review.filter((r) => r.source === "HIGH").reduce((n, r) => n + r.mix.MID, 0) ?? 0;
    const hw = upcomingRx ? homeworkText(upcomingRx) : "";
    const retry = parseRetrySheet(upcoming.retrySheet);
    return (
      <div className="space-y-1 rounded-lg bg-slate-50 px-3 py-2 text-sm ring-1 ring-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-900">
            <FileText className="size-4 text-slate-500" aria-hidden /> 매쓰플랫 학습지 준비 {upcomingRx?.needsConceptExplanation && <ConceptBadge />}
          </span>
          <Link href={`/students/${student.id}`} className="text-xs text-indigo-600 hover:text-indigo-500">
            출제 세팅 자세히
          </Link>
        </div>
        {retry && (
          <p className="text-xs text-amber-800">
            수업 앞 오답 복습 {upcoming.reviewMinutes}분 · 지난 시험 {nums(retry.items.map((q) => q.questionNum))} ({retry.items.length}문항, 매쓰플랫 오답 학습지)
          </p>
        )}
        <p className="text-slate-700">
          [본 시험 {upcoming.coreCount}문항 / {upcoming.allocatedMinutes}분] {upcoming.targetNode.gradeLevel} {upcoming.targetNode.unitName}
          {p && (
            <>
              {" "}
              · 난이도 <b>{DIFFICULTY_LABEL[p.button]}</b> {p.nCurrent}문제
            </>
          )}
        </p>
        {p && (high > 0 || wrong > 0) && (
          <p className="text-xs text-slate-600">
            {high > 0 && `결손 보강 ${high}문항`}
            {high > 0 && wrong > 0 && " · "}
            {wrong > 0 && `지난 시험 오답 ${wrong}문항 (${WRONG_MODE_LABEL[p.wrongMode]})`}
          </p>
        )}
        {hw && (
          <p className="flex items-start gap-1 text-xs text-slate-600">
            <NotebookPen className="mt-0.5 size-3.5 shrink-0" aria-hidden /> 숙제 확인: {hw}
          </p>
        )}
      </div>
    );
  }
  return (
    <Link href={`/assessments/new?studentId=${student.id}`} className="inline-flex items-center gap-1 text-sm font-medium text-indigo-600 hover:text-indigo-500">
      <ClipboardPlus className="size-4" aria-hidden /> 준비된 시험 없음 · 시험 만들기
    </Link>
  );
}

export function CancelledNote({ note }: { note: string | null }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs text-slate-500">
      <CalendarX2 className="size-3.5" aria-hidden /> 결석·휴강{note && ` · ${note}`}
    </span>
  );
}
