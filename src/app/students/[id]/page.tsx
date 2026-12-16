import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CheckCircle2, ChevronRight, ClipboardCheck, ClipboardPlus, FileText } from "lucide-react";
import { getStudentProfile, parseTags, type StudentProfile } from "@/lib/queries";
import { WeeklyScheduleForm, ScheduleChangeForm } from "./schedule-editor";
import { deleteScheduleChange } from "../schedule-actions";
import { SCHEDULE_CHANGE_LABEL, addMinutes, formatDateKey, toDateKey, type ScheduleChangeKind } from "@/lib/schedule";
import { DOMAINS, DOMAIN_LABEL, DomainSchema, SIGMA_COLD_START, type Domain, CONCEPT_EXPLANATION_MINUTES, MINUTES_INPUT_MAX, WEIGHT_META } from "@/lib/domain";
import { DOMAIN_STYLE, formatDate, formatPercent } from "@/lib/ui";
import { WeightVector } from "@/components/weight-vector";
import { GradingResult } from "@/components/grading-result";
import { parseSnapshot } from "@/lib/assessment-input";
import { parsePrescription } from "@/lib/prescription";
import { resolveWeakness, updateClassMinutes } from "../actions";
import { WeightAdjustForm } from "./weight-adjust-form";
import { ConceptBadge, DecisionBadge, PlanSummary, PrescriptionCard } from "@/components/prescription-card";

export default function StudentProfilePage(props: PageProps<"/students/[id]">) {
  return (
    <div>
      <Link href="/students" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" aria-hidden /> 학생 목록
      </Link>
      <Suspense fallback={<p className="mt-4 text-sm text-slate-500">학생 프로필을 불러오는 중…</p>}>
        <Profile params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function Profile({
  params,
  searchParams,
}: {
  params: PageProps<"/students/[id]">["params"];
  searchParams: PageProps<"/students/[id]">["searchParams"];
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const profile = await getStudentProfile(id);
  if (!profile) notFound();
  const { student, tracks } = profile;
  const tags = parseTags(student.intuitionTags);
  const latestGraded = student.assessments.find((a) => a.status !== "PRESCRIBED" && a.weightSnapshot);
  const latestSnapshot = latestGraded ? parseSnapshot(latestGraded.weightSnapshot) : null;
  const justGraded = typeof query.graded === "string" && query.graded === latestGraded?.id;
  const pending = student.assessments.find((a) => a.status === "GRADED" && a.approvalStatus === "PENDING");
  const pendingRx = pending ? parsePrescription(pending.aiPrescriptionJson) : null;
  const upcoming = student.assessments.find((a) => a.status === "PRESCRIBED");
  const upcomingRx = upcoming ? parsePrescription(upcoming.aiPrescriptionJson) : null;
  const justApproved = typeof query.approved === "string" && query.approved === upcoming?.id;

  return (
    <div className="mt-2 space-y-6">
      {query.created === "1" && (
        <p role="status" className="flex items-center gap-2 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800 ring-1 ring-emerald-200">
          <CheckCircle2 className="size-4" aria-hidden /> 학생이 등록되었습니다. 초기 프로필이 확정되었습니다.
        </p>
      )}
      {justGraded && (
        <p role="status" className="flex items-center gap-2 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800 ring-1 ring-emerald-200">
          <CheckCircle2 className="size-4" aria-hidden /> 채점이 저장되고 가중치·단원 숙련도가 업데이트되었습니다. 아래에서 변화량을 확인하세요.
        </p>
      )}
      {justApproved && (
        <p role="status" className="flex items-center gap-2 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800 ring-1 ring-emerald-200">
          <CheckCircle2 className="size-4" aria-hidden /> 처방전이 확정되어 진도가 갱신되고 다음 시험이 만들어졌습니다.
        </p>
      )}

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {student.name}
            <span className="ml-2 align-middle text-base font-medium text-slate-500">{student.grade}</span>
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            등록일 {formatDate(student.createdAt)} · 진급 기준 {formatPercent(student.targetMastery)} · 최대 체류 {student.maxRetryLimit}회
          </p>
          <form action={updateClassMinutes.bind(null, student.id)} className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <label htmlFor="classMinutes">수업 시간</label>
            <input
              id="classMinutes"
              name="classMinutes"
              type="number"
              min={30}
              max={MINUTES_INPUT_MAX}
              step={10}
              defaultValue={student.classMinutes}
              className="w-20 rounded-md border border-slate-300 px-2 py-1 text-right focus:border-indigo-500 focus:outline-none"
            />
            분
            <button type="submit" className="rounded-md px-2 py-1 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-300 hover:bg-indigo-50">
              저장
            </button>
            <span className="text-xs text-slate-400">이 시간 동안 풀 수 있는 만큼 문항 수를 정합니다 (지난 시험 오답이 있으면 앞 15분은 오답 복습, 1:1 개념 설명 날은 {CONCEPT_EXPLANATION_MINUTES}분 더 빼고)</span>
            {query.classMinutesSaved === "1" && <span className="text-xs font-semibold text-emerald-700">저장했습니다 · 다음 처방전부터 반영</span>}
            {query.classMinutesError === "1" && <span className="text-xs font-semibold text-red-600">30~{MINUTES_INPUT_MAX}분 사이 정수로 입력하세요</span>}
          </form>
        </div>
        <div className="flex flex-wrap gap-2">
        <Link
          href={`/students/${student.id}/report`}
          className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm ring-1 ring-slate-300 hover:bg-slate-50"
        >
          <FileText className="size-4" aria-hidden /> 학생 보고서
        </Link>
        <Link
          href={`/assessments/new?studentId=${student.id}`}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500"
        >
          <ClipboardPlus className="size-4" aria-hidden /> 시험 만들기
        </Link>
        </div>
      </header>

      {pending && (
        <div className="space-y-3">
          {pendingRx ? (
            <PrescriptionCard rx={pendingRx} title="AI 처방전 · 승인 대기" />
          ) : (
            <p className="rounded-xl bg-white p-4 text-sm text-slate-600 shadow-sm ring-1 ring-slate-200">채점은 끝났지만 처방전이 아직 없습니다.</p>
          )}
          <Link
            href={`/assessments/${pending.id}/result`}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500"
          >
            처방전 확인하고 승인/수정하기 <ChevronRight className="size-4" aria-hidden />
          </Link>
        </div>
      )}

      {upcoming && (
        <section
          aria-label="다음 시험"
          className={`space-y-3 rounded-xl bg-white p-6 shadow-sm ring-1 ${justApproved ? "ring-2 ring-emerald-400" : "ring-slate-200"}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold text-slate-900">
              다음 시험 · {upcoming.targetNode.gradeLevel} {upcoming.targetNode.unitName}
              {upcomingRx && <DecisionBadge decision={upcomingRx.decision} />}
              {upcomingRx?.needsConceptExplanation && <ConceptBadge />}
            </h2>
            <Link
              href={`/assessments/${upcoming.id}/grade`}
              className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-semibold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-50"
            >
              <ClipboardCheck className="size-4" aria-hidden /> 채점하기
            </Link>
          </div>
          {upcomingRx ? (
            <>
              <p className="rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-950 ring-1 ring-violet-200">{upcomingRx.interventionGuide}</p>
              <PlanSummary rx={upcomingRx} />
            </>
          ) : (
            <p className="text-sm text-slate-500">
              직접 만든 시험 · 총 {upcoming.coreCount}문항 / {upcoming.allocatedMinutes}분
            </p>
          )}
        </section>
      )}

      {latestSnapshot && <GradingResult snapshot={latestSnapshot} highlight={justGraded} />}

      {/* 수업 일정 (2026-12-16 결정: 요일별 고정 시간 + 날짜별 예외) */}
      <section id="schedule" aria-labelledby="schedule-heading" className="space-y-5 rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="schedule-heading" className="text-base font-semibold text-slate-900">
            수업 일정
          </h2>
          <Link href="/schedule" className="text-sm text-indigo-600 hover:text-indigo-500">
            시간표 보기
          </Link>
        </div>
        {(query.scheduleSaved === "1" || query.scheduleChanged === "1") && (
          <p role="status" className="text-sm font-semibold text-emerald-700">
            {query.scheduleSaved === "1" ? "매주 일정을 저장했습니다." : "날짜별 변경을 반영했습니다."}
          </p>
        )}
        <div>
          <h3 className="mb-2 text-sm font-semibold text-slate-700">매주 고정 수업</h3>
          <WeeklyScheduleForm
            key={student.schedules.map((x) => `${x.weekday}-${x.startTime}`).join(",")}
            studentId={student.id}
            classMinutes={student.classMinutes}
            slots={student.schedules.map((x) => ({ weekday: x.weekday, startTime: x.startTime }))}
          />
        </div>
        <div>
          <h3 className="mb-2 text-sm font-semibold text-slate-700">날짜별 변경 (결석·휴강 / 보강·추가 수업)</h3>
          <p className="mb-2 text-xs text-slate-500">수업 시간을 옮기는 날은 결석·휴강과 보강·추가 수업을 같은 날짜로 하나씩 적으세요.</p>
          {student.scheduleChanges.length > 0 && (
            <ul className="mb-3 divide-y divide-slate-100 rounded-lg ring-1 ring-slate-200">
              {student.scheduleChanges.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                  <span className="w-32 tabular-nums text-slate-700">{formatDateKey(c.date)}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-xs font-semibold ${c.kind === "CANCEL" ? "bg-slate-100 text-slate-600" : "bg-sky-100 text-sky-800"}`}
                  >
                    {SCHEDULE_CHANGE_LABEL[c.kind as ScheduleChangeKind] ?? c.kind}
                  </span>
                  {c.startTime && (
                    <span className="tabular-nums text-slate-700">
                      {c.startTime} ~ {addMinutes(c.startTime, student.classMinutes)}
                    </span>
                  )}
                  {c.note && <span className="text-slate-500">{c.note}</span>}
                  <form action={deleteScheduleChange.bind(null, c.id)} className="ml-auto">
                    <button type="submit" className="text-xs text-slate-400 hover:text-red-600">
                      지우기
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
          <ScheduleChangeForm studentId={student.id} today={toDateKey(new Date())} />
        </div>
      </section>

      {/* 영역별 진도 */}
      <section aria-labelledby="tracks-heading">
        <h2 id="tracks-heading" className="mb-3 text-base font-semibold text-slate-900">
          영역별 진도
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          {DOMAINS.map((d) => (
            <TrackCard key={d} domain={d} track={tracks[d]} maxRetryLimit={student.maxRetryLimit} concept={conceptOf(student, d)} />
          ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-5">
        {/* 8대 가중치 벡터 */}
        <section aria-labelledby="weights-heading" className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200 lg:col-span-3">
          <div className="mb-4 flex items-baseline justify-between gap-3">
            <h2 id="weights-heading" className="text-base font-semibold text-slate-900">
              8대 가중치 벡터
            </h2>
            <p className="text-xs text-slate-400">옅은 띠 = ±sigma (추정 불확실성)</p>
          </div>
          <WeightVector values={student} />
          {query.weightsAdjusted && (
            <p role="status" className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">
              가중치 {query.weightsAdjusted}개를 보정했습니다. 승인 대기 중인 처방전이 있으면 [처방전 다시 생성]을 눌러 주세요.
            </p>
          )}
          <WeightAdjustForm studentId={student.id} values={student} />
          {student.weightAdjustments.length > 0 && (
            <div className="mt-4">
              <h3 className="text-xs font-semibold text-slate-500">보정 기록 (최근 10건)</h3>
              <ul className="mt-1 space-y-1 text-xs text-slate-600">
                {student.weightAdjustments.map((w) => (
                  <li key={w.id}>
                    <span className="text-slate-400">{formatDate(w.createdAt)}</span> {WEIGHT_META.find((m) => m.key === w.key)?.label ?? w.key}{" "}
                    <span className="tabular-nums">
                      {w.before.toFixed(2)} → {w.after.toFixed(2)}
                    </span>
                    {w.sigmaAfter !== null && w.sigmaBefore !== null && (
                      <span className="text-slate-400 tabular-nums">
                        {" "}
                        (sigma {w.sigmaBefore.toFixed(2)} → {w.sigmaAfter.toFixed(2)})
                      </span>
                    )}{" "}
                    — {w.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {isColdStart(student) && (
            <p className="mt-5 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
              아직 시험 기록이 없어 모든 불확실성이 Cold Start 값({SIGMA_COLD_START.toFixed(2)})입니다. 첫 시험부터 가중치가 크게 보정됩니다.
            </p>
          )}
        </section>

        {/* 관찰 태그·메모 */}
        <section aria-labelledby="notes-heading" className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200 lg:col-span-2">
          <h2 id="notes-heading" className="mb-4 text-base font-semibold text-slate-900">
            선생님 초기 관찰
          </h2>
          <h3 className="text-xs font-medium text-slate-500">직관 태그</h3>
          {tags.length ? (
            <ul className="mt-2 flex flex-wrap gap-2">
              {tags.map((t) => (
                <li key={t} className="rounded-full bg-indigo-50 px-3 py-1 text-sm text-indigo-700 ring-1 ring-indigo-200">
                  {t}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-slate-400">입력된 태그가 없습니다.</p>
          )}
          <h3 className="mt-5 text-xs font-medium text-slate-500">자유 메모 · 진단 정보</h3>
          <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{student.intakeNote ?? <span className="text-slate-400">입력된 메모가 없습니다.</span>}</p>
          {student.teacherMemo && (
            <>
              <h3 className="mt-5 text-xs font-medium text-slate-500">누적 지도 메모</h3>
              <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{student.teacherMemo}</p>
            </>
          )}
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* 시험 기록 */}
        <section aria-labelledby="history-heading" className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
          <h2 id="history-heading" className="mb-3 text-base font-semibold text-slate-900">
            시험 기록
          </h2>
          {student.assessments.length === 0 ? (
            <p className="text-sm text-slate-400">아직 시험이 없습니다.</p>
          ) : (
            <ul className="divide-y divide-slate-50 text-sm">
              {student.assessments.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-2 py-2">
                  <span className="min-w-0">
                    <span className="block truncate text-slate-800">{a.targetNode.unitName}</span>
                    <span className="text-xs text-slate-400">
                      {formatDate(a.createdAt)} · {a.coreCount}문항
                    </span>
                  </span>
                  {a.status === "PRESCRIBED" ? (
                    <Link href={`/assessments/${a.id}/grade`} className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-500">
                      <ClipboardCheck className="size-4" aria-hidden /> 채점하기
                    </Link>
                  ) : (
                    <Link href={`/assessments/${a.id}/result`} className="shrink-0 text-right hover:text-indigo-600">
                      <span className="block font-mono text-sm tabular-nums text-slate-700">{a.coreWeightedScore === null ? "–" : formatPercent(a.coreWeightedScore)}</span>
                      <span className={`text-[11px] ${a.status === "GRADED" ? "font-semibold text-amber-600" : "text-slate-400"}`}>
                        {a.status === "GRADED" ? "승인 대기" : a.approvalStatus === "MODIFIED" ? "수정 확정" : "승인 확정"}
                      </span>
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* 단원 숙련도 */}
        <section aria-labelledby="mastery-heading" className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
          <h2 id="mastery-heading" className="mb-3 text-base font-semibold text-slate-900">
            단원 숙련도
          </h2>
          {student.nodeMasteries.length === 0 ? (
            <p className="text-sm text-slate-400">채점 기록이 쌓이면 단원별 숙련도가 표시됩니다.</p>
          ) : (
            <ul className="space-y-2.5 text-sm">
              {student.nodeMasteries.map((m) => {
                const d = DomainSchema.parse(m.node.domain);
                return (
                  <li key={m.id}>
                    <div className="flex justify-between gap-2">
                      <span className="truncate text-slate-800">
                        <span className="mr-1 text-xs text-slate-400">{m.node.gradeLevel}</span>
                        {m.node.unitName}
                      </span>
                      <span className="font-mono tabular-nums text-slate-700">{m.masteryScore.toFixed(2)}</span>
                    </div>
                    <div className="mt-1 h-1.5 rounded-full bg-slate-100" aria-hidden>
                      <div className={`h-1.5 rounded-full ${DOMAIN_STYLE[d].bar}`} style={{ width: `${m.masteryScore * 100}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* 약점 대기열 */}
        <section aria-labelledby="weak-heading" className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
          <h2 id="weak-heading" className="text-base font-semibold text-slate-900">
            약점 대기열
          </h2>
          <p className="mb-3 mt-1 text-xs text-slate-400">HIGH(결손 체크한 선수 단원)는 위에서부터 다음 시험에 단원당 3문항씩 보강합니다. NORMAL은 복습에 자동으로 나오지 않고 기록으로 남습니다. 시험에서 그 단원 성취도가 목표 이상이면 처방전에 ‘해소 예정’으로 올라와 승인 때 해소되고, 못 미치면 같은 우선순위 맨 뒤로 갑니다.</p>
          {query.weaknessResolved === "1" && (
            <p role="status" className="mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800 ring-1 ring-emerald-200">
              약점 단원을 해소했습니다.
            </p>
          )}
          {student.weaknessQueue.length === 0 ? (
            <p className="text-sm text-slate-400">등록된 약점 단원이 없습니다.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {student.weaknessQueue.map((w) => (
                <li key={w.id} className="flex items-start justify-between gap-2">
                  <span>
                    <span className="mr-1 text-xs text-slate-400">{w.node.gradeLevel}</span>
                    {w.node.unitName}
                    {w.reason && <span className="block text-xs text-slate-400">{w.reason}</span>}
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${w.priority === "HIGH" ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-600"}`}>
                      {w.priority}
                    </span>
                    <form action={resolveWeakness.bind(null, w.id)}>
                      <button type="submit" className="rounded px-1.5 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-50">
                        해소
                      </button>
                    </form>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

type Track = StudentProfile["tracks"][Domain];

function TrackCard({ domain, track, maxRetryLimit, concept }: { domain: Domain; track: Track; maxRetryLimit: number; concept: number }) {
  const style = DOMAIN_STYLE[domain];
  const { node, total, next, retryCount } = track;
  return (
    <article className="flex flex-col rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <div className="flex items-center justify-between">
        <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ${style.badge}`}>{DOMAIN_LABEL[domain]}</span>
        <span className="text-xs text-slate-500">
          개념력 <span className={`font-mono font-semibold ${style.text}`}>{concept.toFixed(2)}</span>
        </span>
      </div>

      {node ? (
        <>
          <p className="mt-3 text-xs text-slate-500">
            {node.gradeLevel} · {node.chapterName}
          </p>
          <p className="mt-0.5 font-semibold text-slate-900">{node.unitName}</p>

          <div className="mt-4">
            <div className="flex justify-between text-xs text-slate-500">
              <span>트랙 진행</span>
              <span className="font-mono tabular-nums">
                {node.orderIndex} / {total}
              </span>
            </div>
            <div className="mt-1 h-2 rounded-full bg-slate-100" role="img" aria-label={`${DOMAIN_LABEL[domain]} 트랙 ${node.orderIndex}/${total}`}>
              <div className={`h-2 rounded-full ${style.bar}`} style={{ width: `${total ? (node.orderIndex / total) * 100 : 0}%` }} />
            </div>
          </div>

          <dl className="mt-4 space-y-1.5 text-xs">
            <div className="flex justify-between">
              <dt className="text-slate-500">현 단원 보충 횟수</dt>
              <dd className="font-mono tabular-nums text-slate-800">
                {retryCount} / {maxRetryLimit}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="shrink-0 text-slate-500">다음 소단원</dt>
              <dd className="flex items-center gap-0.5 text-right text-slate-800">
                {next ? (
                  <>
                    <ChevronRight className="size-3 text-slate-400" aria-hidden />
                    {next.unitName}
                  </>
                ) : (
                  "트랙 마지막 단원"
                )}
              </dd>
            </div>
          </dl>

          {node.prerequisites.length > 0 && (
            <div className="mt-4 border-t border-slate-100 pt-3">
              <p className="text-xs text-slate-500">선수 단원 (채점 시 결손 체크 대상)</p>
              <ul className="mt-1.5 space-y-0.5 text-xs text-slate-700">
                {node.prerequisites.map((p) => (
                  <li key={p.code}>· {p.unitName}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      ) : (
        <p className="mt-4 text-sm text-slate-400">시작 진도가 설정되지 않았습니다.</p>
      )}
    </article>
  );
}

function conceptOf(s: StudentProfile["student"], d: Domain) {
  return d === "ALGEBRA" ? s.wConceptAlgebra : d === "GEOMETRY" ? s.wConceptGeometry : s.wConceptStatistics;
}

function isColdStart(s: StudentProfile["student"]) {
  return [s.sigmaConceptAlgebra, s.sigmaConceptGeometry, s.sigmaConceptStatistics, s.sigmaSpeed, s.sigmaCareless, s.sigmaStamina].every(
    (v) => v === SIGMA_COLD_START,
  );
}
