import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getCurriculumOptions } from "@/lib/queries";
import { StudentForm } from "./student-form";

export default function NewStudentPage() {
  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/students" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" aria-hidden /> 학생 목록
      </Link>
      <h1 className="mt-2 text-2xl font-bold text-slate-900">신규 학생 등록</h1>
      <p className="mt-1 text-sm text-slate-500">
        기본 정보와 시작 진도, 초기 관찰을 입력하고 9대 가중치를 확정합니다. 모든 가중치의 불확실성은 Cold Start 값(0.80)에서 시작합니다.
      </p>
      <div className="mt-6">
        <Suspense fallback={<p className="text-sm text-slate-500">교육과정 단원을 불러오는 중…</p>}>
          <FormWithCurriculum />
        </Suspense>
      </div>
    </div>
  );
}

async function FormWithCurriculum() {
  const options = await getCurriculumOptions();
  return <StudentForm options={options} />;
}
