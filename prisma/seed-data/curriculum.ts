import type { Domain } from "../../src/lib/domain";

/**
 * 중학교 1~3학년 수학 기본 교육과정 (소단원 단위)
 *
 * 근거: 교육부 고시 2022 개정 교육과정 [별책8] 수학과 교육과정, [중학교 1∼3학년] 성취기준(9수01~9수04).
 * - standards: 각 소단원이 다루는 공식 성취기준 코드. 성취기준 하나를 여러 소단원으로 나눈 경우 같은 코드를 공유한다.
 * - 공식 문서는 '중학교 1∼3학년군'으로만 제시하고 학년·학기를 지정하지 않는다.
 *   gradeLevel 은 일반적인 교과서 편성(1-1, 1-2, ...)을 따른 것이며 사용 교과서에 맞게 조정할 수 있다.
 * - chapterName 은 공식 문서의 내용 묶음 이름(예: '삼각형과 사각형의 성질')을 그대로 쓴다.
 *
 * 공식 문서의 범위 제한 반영 (성취기준 해설·적용 시 고려 사항):
 * - [9수01-02] 최대공약수·최소공배수는 소인수분해 이용 범위만, 활용 문제는 다루지 않음
 * - [9수01-06] 순환소수→분수는 '유리수임을 이해하는 정도', 유한소수→순환소수 표현은 다루지 않음
 * - [9수02-08] 지수법칙은 자연수 지수, 단항식 곱셈·나눗셈에 필요한 정도
 * - [9수02-10] 다항식÷단항식은 몫이 다항식인 경우만
 * - [9수02-20] 이차방정식은 해가 실수인 경우만, 근과 계수의 관계는 다루지 않음 (용어 목록에 '판별식' 없음)
 * - [9수02-22] 최댓값·최솟값은 x의 범위가 실수 전체인 경우만
 * - [9수03-11] 사각형의 성질은 대각선에 관한 성질 위주
 * - [9수03-15] 피타고라스 정리의 역은 직관적으로 이해하는 정도
 * - 삼각비 사이의 관계는 다루지 않음, 0°~90°만 / 원과 비례에 관한 성질은 다루지 않음
 * - [9수03-19] '원주각의 성질'까지만 명시되어 있으므로 원에 내접하는 사각형, 접선과 현이 이루는 각은 별도 단원으로 두지 않음
 * - [9수04-05] 경우의 수는 두 경우의 수의 합·곱 정도로만, 순열·조합형 복잡한 문제는 다루지 않음
 * - [9수04-04] 통계적 탐구 프로젝트(공학 도구)는 시험 출제 단원이 아니므로 노드로 만들지 않음
 *
 * 시스템 3대 영역 매핑: 수와 연산 + 변화와 관계 → ALGEBRA / 도형과 측정 → GEOMETRY / 자료와 가능성 → STATISTICS
 *
 * 작성 규칙
 * - 배열 순서 = 전체 수업 진행 순서. 영역별 orderIndex는 시드 시 이 순서대로 자동 부여된다.
 * - prereqs 는 배열상 앞에 나온 단원의 code만 참조한다 (시드에서 검증). 영역 간 선수 관계도 허용.
 * - timeMultiplier(k_unit): 1.0 = 표준. 계산 위주 0.9, 문장제/정당화/보조선 위주 1.2~1.3.
 * - rootCauseLabel: 채점 화면 하단 '오늘의 결손 선수 단원' 체크박스 문구.
 */
export type CurriculumSeed = {
  code: string;
  domain: Domain;
  gradeLevel: string;
  chapterName: string;
  unitName: string;
  standards: string[];
  timeMultiplier: number;
  rootCauseLabel: string;
  prereqs: string[];
};

/** 노드로 만들지 않은 공식 성취기준 (시드 검증에서 누락으로 보지 않음) */
export const EXCLUDED_STANDARDS = ["9수04-04"];

export const CURRICULUM: CurriculumSeed[] = [
  // ═══════════════ 중1-1 ═══════════════
  // (1) 수와 연산 — 소인수분해
  { code: "M1-ALG-01", domain: "ALGEBRA", gradeLevel: "중1-1", chapterName: "소인수분해", unitName: "소수와 합성수, 거듭제곱", standards: ["9수01-01"], timeMultiplier: 0.9, rootCauseLabel: "소수·합성수 구분 혼동", prereqs: [] },
  { code: "M1-ALG-02", domain: "ALGEBRA", gradeLevel: "중1-1", chapterName: "소인수분해", unitName: "소인수분해", standards: ["9수01-01"], timeMultiplier: 1.0, rootCauseLabel: "소인수분해 계산 막힘", prereqs: ["M1-ALG-01"] },
  { code: "M1-ALG-03", domain: "ALGEBRA", gradeLevel: "중1-1", chapterName: "소인수분해", unitName: "소인수분해를 이용한 최대공약수와 최소공배수", standards: ["9수01-02"], timeMultiplier: 1.0, rootCauseLabel: "최대공약수·최소공배수 혼동", prereqs: ["M1-ALG-02"] },
  // (1) 수와 연산 — 정수와 유리수
  { code: "M1-ALG-04", domain: "ALGEBRA", gradeLevel: "중1-1", chapterName: "정수와 유리수", unitName: "양수와 음수, 정수와 유리수의 개념", standards: ["9수01-03"], timeMultiplier: 0.9, rootCauseLabel: "음수·유리수 개념 혼동", prereqs: [] },
  { code: "M1-ALG-05", domain: "ALGEBRA", gradeLevel: "중1-1", chapterName: "정수와 유리수", unitName: "절댓값, 정수와 유리수의 대소 관계", standards: ["9수01-04"], timeMultiplier: 0.9, rootCauseLabel: "절댓값·대소 비교 혼동", prereqs: ["M1-ALG-04"] },
  { code: "M1-ALG-06", domain: "ALGEBRA", gradeLevel: "중1-1", chapterName: "정수와 유리수", unitName: "정수와 유리수의 덧셈과 뺄셈", standards: ["9수01-05"], timeMultiplier: 1.0, rootCauseLabel: "부호 있는 수 덧셈·뺄셈 실수", prereqs: ["M1-ALG-05"] },
  { code: "M1-ALG-07", domain: "ALGEBRA", gradeLevel: "중1-1", chapterName: "정수와 유리수", unitName: "정수와 유리수의 곱셈과 나눗셈", standards: ["9수01-05"], timeMultiplier: 1.0, rootCauseLabel: "부호 곱셈·나눗셈 규칙 혼동", prereqs: ["M1-ALG-06"] },
  { code: "M1-ALG-08", domain: "ALGEBRA", gradeLevel: "중1-1", chapterName: "정수와 유리수", unitName: "정수와 유리수의 혼합 계산", standards: ["9수01-05"], timeMultiplier: 1.1, rootCauseLabel: "계산 순서(괄호·거듭제곱) 혼동", prereqs: ["M1-ALG-07", "M1-ALG-01"] },
  // (2) 변화와 관계 — 문자의 사용과 식 / 일차방정식 / 좌표평면과 그래프
  { code: "M1-ALG-09", domain: "ALGEBRA", gradeLevel: "중1-1", chapterName: "문자의 사용과 식", unitName: "문자를 사용한 식과 식의 값", standards: ["9수02-01"], timeMultiplier: 0.9, rootCauseLabel: "문자식 표현·대입 실수", prereqs: ["M1-ALG-08"] },
  { code: "M1-ALG-10", domain: "ALGEBRA", gradeLevel: "중1-1", chapterName: "문자의 사용과 식", unitName: "일차식의 덧셈과 뺄셈", standards: ["9수02-02"], timeMultiplier: 1.0, rootCauseLabel: "동류항 정리·분배법칙 실수", prereqs: ["M1-ALG-09"] },
  { code: "M1-ALG-11", domain: "ALGEBRA", gradeLevel: "중1-1", chapterName: "일차방정식", unitName: "방정식과 그 해, 등식의 성질", standards: ["9수02-03"], timeMultiplier: 0.9, rootCauseLabel: "등식의 성질 이해 부족", prereqs: ["M1-ALG-10"] },
  { code: "M1-ALG-12", domain: "ALGEBRA", gradeLevel: "중1-1", chapterName: "일차방정식", unitName: "일차방정식의 풀이", standards: ["9수02-04"], timeMultiplier: 1.0, rootCauseLabel: "이항·계수 정리 실수", prereqs: ["M1-ALG-11"] },
  { code: "M1-ALG-13", domain: "ALGEBRA", gradeLevel: "중1-1", chapterName: "일차방정식", unitName: "일차방정식의 활용", standards: ["9수02-04"], timeMultiplier: 1.3, rootCauseLabel: "문장제 식 세우기 막힘", prereqs: ["M1-ALG-12"] },
  { code: "M1-ALG-14", domain: "ALGEBRA", gradeLevel: "중1-1", chapterName: "좌표평면과 그래프", unitName: "순서쌍과 좌표", standards: ["9수02-05"], timeMultiplier: 0.9, rootCauseLabel: "좌표·사분면 읽기 혼동", prereqs: ["M1-ALG-05"] },
  { code: "M1-ALG-15", domain: "ALGEBRA", gradeLevel: "중1-1", chapterName: "좌표평면과 그래프", unitName: "상황을 나타낸 그래프와 그 해석", standards: ["9수02-06"], timeMultiplier: 1.0, rootCauseLabel: "그래프 해석(증가·감소) 혼동", prereqs: ["M1-ALG-14"] },
  { code: "M1-ALG-16", domain: "ALGEBRA", gradeLevel: "중1-1", chapterName: "좌표평면과 그래프", unitName: "정비례와 반비례", standards: ["9수02-07"], timeMultiplier: 1.1, rootCauseLabel: "정비례·반비례 관계식 혼동", prereqs: ["M1-ALG-15", "M1-ALG-09"] },

  // ═══════════════ 중1-2 ═══════════════
  // (3) 도형과 측정 — 기본 도형 / 작도와 합동 / 평면도형의 성질 / 입체도형의 성질
  { code: "M1-GEO-01", domain: "GEOMETRY", gradeLevel: "중1-2", chapterName: "기본 도형", unitName: "점, 선, 면, 각", standards: ["9수03-01"], timeMultiplier: 0.9, rootCauseLabel: "점·선·면·각 용어 혼동", prereqs: [] },
  { code: "M1-GEO-02", domain: "GEOMETRY", gradeLevel: "중1-2", chapterName: "기본 도형", unitName: "점, 직선, 평면의 위치 관계", standards: ["9수03-01"], timeMultiplier: 1.0, rootCauseLabel: "위치 관계(꼬인 위치 등) 혼동", prereqs: ["M1-GEO-01"] },
  { code: "M1-GEO-03", domain: "GEOMETRY", gradeLevel: "중1-2", chapterName: "기본 도형", unitName: "평행선에서 동위각과 엇각의 성질", standards: ["9수03-02"], timeMultiplier: 1.0, rootCauseLabel: "동위각·엇각 판별 혼동", prereqs: ["M1-GEO-01"] },
  { code: "M1-GEO-04", domain: "GEOMETRY", gradeLevel: "중1-2", chapterName: "작도와 합동", unitName: "삼각형의 작도", standards: ["9수03-03"], timeMultiplier: 1.0, rootCauseLabel: "삼각형 작도 조건 혼동", prereqs: ["M1-GEO-01"] },
  { code: "M1-GEO-05", domain: "GEOMETRY", gradeLevel: "중1-2", chapterName: "작도와 합동", unitName: "삼각형의 합동 조건", standards: ["9수03-04"], timeMultiplier: 1.1, rootCauseLabel: "합동 조건(SSS·SAS·ASA) 적용 실수", prereqs: ["M1-GEO-04"] },
  { code: "M1-GEO-06", domain: "GEOMETRY", gradeLevel: "중1-2", chapterName: "평면도형의 성질", unitName: "다각형의 성질 (내각과 외각, 대각선의 개수)", standards: ["9수03-05"], timeMultiplier: 1.0, rootCauseLabel: "다각형 내각·외각·대각선 공식 혼동", prereqs: ["M1-GEO-03"] },
  { code: "M1-GEO-07", domain: "GEOMETRY", gradeLevel: "중1-2", chapterName: "평면도형의 성질", unitName: "부채꼴의 중심각과 호, 호의 길이와 넓이", standards: ["9수03-06"], timeMultiplier: 1.1, rootCauseLabel: "부채꼴 호·넓이 공식 혼동", prereqs: ["M1-GEO-06", "M1-ALG-10"] },
  { code: "M1-GEO-08", domain: "GEOMETRY", gradeLevel: "중1-2", chapterName: "입체도형의 성질", unitName: "다면체와 회전체의 성질", standards: ["9수03-07"], timeMultiplier: 1.0, rootCauseLabel: "다면체·회전체 성질 혼동", prereqs: ["M1-GEO-02"] },
  { code: "M1-GEO-09", domain: "GEOMETRY", gradeLevel: "중1-2", chapterName: "입체도형의 성질", unitName: "입체도형의 겉넓이와 부피", standards: ["9수03-08"], timeMultiplier: 1.2, rootCauseLabel: "겉넓이·부피 공식 적용 실수", prereqs: ["M1-GEO-07", "M1-GEO-08"] },

  // (4) 자료와 가능성 — 대푯값 / 도수분포표와 상대도수
  { code: "M1-STA-01", domain: "STATISTICS", gradeLevel: "중1-2", chapterName: "대푯값", unitName: "대푯값 (평균, 중앙값, 최빈값)", standards: ["9수04-01"], timeMultiplier: 1.0, rootCauseLabel: "평균·중앙값·최빈값 혼동", prereqs: ["M1-ALG-08"] },
  { code: "M1-STA-02", domain: "STATISTICS", gradeLevel: "중1-2", chapterName: "도수분포표와 상대도수", unitName: "줄기와 잎 그림, 도수분포표", standards: ["9수04-02"], timeMultiplier: 0.9, rootCauseLabel: "도수분포표 계급 읽기 혼동", prereqs: [] },
  { code: "M1-STA-03", domain: "STATISTICS", gradeLevel: "중1-2", chapterName: "도수분포표와 상대도수", unitName: "히스토그램과 도수분포다각형", standards: ["9수04-02"], timeMultiplier: 1.0, rootCauseLabel: "히스토그램 해석 혼동", prereqs: ["M1-STA-02"] },
  { code: "M1-STA-04", domain: "STATISTICS", gradeLevel: "중1-2", chapterName: "도수분포표와 상대도수", unitName: "상대도수와 그 분포", standards: ["9수04-03"], timeMultiplier: 1.1, rootCauseLabel: "상대도수 계산·해석 실수", prereqs: ["M1-STA-03"] },

  // ═══════════════ 중2-1 ═══════════════
  // (1) 수와 연산 — 유리수와 순환소수
  { code: "M2-ALG-01", domain: "ALGEBRA", gradeLevel: "중2-1", chapterName: "유리수와 순환소수", unitName: "순환소수의 뜻, 유리수와 순환소수의 관계", standards: ["9수01-06"], timeMultiplier: 1.0, rootCauseLabel: "유한소수 판별·순환소수의 분수 표현 혼동", prereqs: ["M1-ALG-02", "M1-ALG-07"] },
  // (2) 변화와 관계 — 식의 계산 / 일차부등식 / 연립일차방정식 / 일차함수와 그 그래프 / 일차함수와 일차방정식의 관계
  { code: "M2-ALG-02", domain: "ALGEBRA", gradeLevel: "중2-1", chapterName: "식의 계산", unitName: "지수법칙과 단항식의 곱셈과 나눗셈", standards: ["9수02-08"], timeMultiplier: 1.0, rootCauseLabel: "지수법칙 적용 실수", prereqs: ["M1-ALG-01", "M1-ALG-08"] },
  { code: "M2-ALG-03", domain: "ALGEBRA", gradeLevel: "중2-1", chapterName: "식의 계산", unitName: "다항식의 덧셈과 뺄셈", standards: ["9수02-09"], timeMultiplier: 1.0, rootCauseLabel: "다항식 괄호 부호·동류항 실수", prereqs: ["M2-ALG-02", "M1-ALG-10"] },
  { code: "M2-ALG-04", domain: "ALGEBRA", gradeLevel: "중2-1", chapterName: "식의 계산", unitName: "(단항식)×(다항식), (다항식)÷(단항식)", standards: ["9수02-10"], timeMultiplier: 1.1, rootCauseLabel: "단항식·다항식 곱셈 나눗셈 실수", prereqs: ["M2-ALG-03"] },
  { code: "M2-ALG-05", domain: "ALGEBRA", gradeLevel: "중2-1", chapterName: "일차부등식", unitName: "부등식과 그 해, 부등식의 성질", standards: ["9수02-11"], timeMultiplier: 0.9, rootCauseLabel: "부등식 방향(음수 곱셈) 실수", prereqs: ["M1-ALG-11"] },
  { code: "M2-ALG-06", domain: "ALGEBRA", gradeLevel: "중2-1", chapterName: "일차부등식", unitName: "일차부등식의 풀이", standards: ["9수02-12"], timeMultiplier: 1.0, rootCauseLabel: "일차부등식 풀이 실수", prereqs: ["M2-ALG-05", "M1-ALG-12"] },
  { code: "M2-ALG-07", domain: "ALGEBRA", gradeLevel: "중2-1", chapterName: "일차부등식", unitName: "일차부등식의 활용", standards: ["9수02-12"], timeMultiplier: 1.3, rootCauseLabel: "부등식 문장제 식 세우기 막힘", prereqs: ["M2-ALG-06", "M1-ALG-13"] },
  { code: "M2-ALG-08", domain: "ALGEBRA", gradeLevel: "중2-1", chapterName: "연립일차방정식", unitName: "미지수가 2개인 연립일차방정식과 그 해", standards: ["9수02-13"], timeMultiplier: 0.9, rootCauseLabel: "연립방정식 해의 의미 혼동", prereqs: ["M1-ALG-12"] },
  { code: "M2-ALG-09", domain: "ALGEBRA", gradeLevel: "중2-1", chapterName: "연립일차방정식", unitName: "연립일차방정식의 풀이 (가감법, 대입법)", standards: ["9수02-13"], timeMultiplier: 1.1, rootCauseLabel: "가감법·대입법 계산 실수", prereqs: ["M2-ALG-08", "M2-ALG-04"] },
  { code: "M2-ALG-10", domain: "ALGEBRA", gradeLevel: "중2-1", chapterName: "연립일차방정식", unitName: "연립일차방정식의 활용", standards: ["9수02-13"], timeMultiplier: 1.3, rootCauseLabel: "연립방정식 문장제 막힘", prereqs: ["M2-ALG-09", "M1-ALG-13"] },
  { code: "M2-ALG-11", domain: "ALGEBRA", gradeLevel: "중2-1", chapterName: "일차함수와 그 그래프", unitName: "함수의 개념과 함숫값", standards: ["9수02-14"], timeMultiplier: 1.0, rootCauseLabel: "함수 개념·함숫값 혼동", prereqs: ["M1-ALG-16"] },
  { code: "M2-ALG-12", domain: "ALGEBRA", gradeLevel: "중2-1", chapterName: "일차함수와 그 그래프", unitName: "일차함수의 개념과 그래프 그리기", standards: ["9수02-15"], timeMultiplier: 1.0, rootCauseLabel: "일차함수 그래프 그리기(평행이동·절편) 혼동", prereqs: ["M2-ALG-11"] },
  { code: "M2-ALG-13", domain: "ALGEBRA", gradeLevel: "중2-1", chapterName: "일차함수와 그 그래프", unitName: "일차함수의 그래프의 성질과 활용", standards: ["9수02-16"], timeMultiplier: 1.2, rootCauseLabel: "기울기·절편 해석과 식 세우기 막힘", prereqs: ["M2-ALG-12"] },
  { code: "M2-ALG-14", domain: "ALGEBRA", gradeLevel: "중2-1", chapterName: "일차함수와 일차방정식의 관계", unitName: "일차함수와 미지수가 2개인 일차방정식의 관계", standards: ["9수02-17"], timeMultiplier: 1.1, rootCauseLabel: "일차방정식을 직선으로 보는 관점 부족", prereqs: ["M2-ALG-13"] },
  { code: "M2-ALG-15", domain: "ALGEBRA", gradeLevel: "중2-1", chapterName: "일차함수와 일차방정식의 관계", unitName: "두 일차함수의 그래프와 연립일차방정식의 해", standards: ["9수02-18"], timeMultiplier: 1.2, rootCauseLabel: "그래프 교점과 연립방정식 해 연결 부족", prereqs: ["M2-ALG-14", "M2-ALG-09"] },

  // ═══════════════ 중2-2 ═══════════════
  // (3) 도형과 측정 — 삼각형과 사각형의 성질 / 도형의 닮음 / 피타고라스 정리
  { code: "M2-GEO-01", domain: "GEOMETRY", gradeLevel: "중2-2", chapterName: "삼각형과 사각형의 성질", unitName: "이등변삼각형의 성질", standards: ["9수03-09"], timeMultiplier: 1.2, rootCauseLabel: "이등변삼각형 성질·정당화 막힘", prereqs: ["M1-GEO-05"] },
  { code: "M2-GEO-02", domain: "GEOMETRY", gradeLevel: "중2-2", chapterName: "삼각형과 사각형의 성질", unitName: "삼각형의 외심과 내심", standards: ["9수03-10"], timeMultiplier: 1.3, rootCauseLabel: "외심·내심 성질 혼동", prereqs: ["M2-GEO-01"] },
  { code: "M2-GEO-03", domain: "GEOMETRY", gradeLevel: "중2-2", chapterName: "삼각형과 사각형의 성질", unitName: "평행사변형의 성질 (대각선 중심)", standards: ["9수03-11"], timeMultiplier: 1.2, rootCauseLabel: "평행사변형 성질·조건 혼동", prereqs: ["M1-GEO-03", "M1-GEO-05"] },
  { code: "M2-GEO-04", domain: "GEOMETRY", gradeLevel: "중2-2", chapterName: "삼각형과 사각형의 성질", unitName: "여러 가지 사각형의 성질과 사이의 관계", standards: ["9수03-11"], timeMultiplier: 1.1, rootCauseLabel: "사각형 대각선 성질·포함 관계 혼동", prereqs: ["M2-GEO-03"] },
  { code: "M2-GEO-05", domain: "GEOMETRY", gradeLevel: "중2-2", chapterName: "도형의 닮음", unitName: "닮음의 뜻과 닮은 도형의 성질, 닮음비", standards: ["9수03-12"], timeMultiplier: 1.1, rootCauseLabel: "닮음비와 넓이·부피의 비 혼동", prereqs: ["M1-GEO-09"] },
  { code: "M2-GEO-06", domain: "GEOMETRY", gradeLevel: "중2-2", chapterName: "도형의 닮음", unitName: "삼각형의 닮음 조건", standards: ["9수03-13"], timeMultiplier: 1.2, rootCauseLabel: "닮음 조건 적용 실수", prereqs: ["M2-GEO-05", "M1-GEO-05"] },
  { code: "M2-GEO-07", domain: "GEOMETRY", gradeLevel: "중2-2", chapterName: "도형의 닮음", unitName: "평행선 사이의 선분의 길이의 비", standards: ["9수03-14"], timeMultiplier: 1.3, rootCauseLabel: "평행선 선분 비 세우기 혼동", prereqs: ["M2-GEO-06", "M1-GEO-03"] },
  { code: "M2-GEO-08", domain: "GEOMETRY", gradeLevel: "중2-2", chapterName: "도형의 닮음", unitName: "삼각형의 중점연결정리", standards: ["9수03-14"], timeMultiplier: 1.2, rootCauseLabel: "중점연결정리 혼동", prereqs: ["M2-GEO-07"] },
  // 중선·무게중심: 성취기준 문장에는 없고 '도형과 측정' 다루는 용어 목록에 '중선, 무게중심'으로 제시됨
  { code: "M2-GEO-09", domain: "GEOMETRY", gradeLevel: "중2-2", chapterName: "도형의 닮음", unitName: "삼각형의 중선과 무게중심", standards: [], timeMultiplier: 1.2, rootCauseLabel: "중선·무게중심(2:1) 성질 혼동", prereqs: ["M2-GEO-08"] },
  { code: "M2-GEO-10", domain: "GEOMETRY", gradeLevel: "중2-2", chapterName: "피타고라스 정리", unitName: "피타고라스 정리와 그 역", standards: ["9수03-15"], timeMultiplier: 1.2, rootCauseLabel: "피타고라스 정리 식 세우기 실수", prereqs: ["M2-GEO-06"] },

  // (4) 자료와 가능성 — 경우의 수와 확률
  { code: "M2-STA-01", domain: "STATISTICS", gradeLevel: "중2-2", chapterName: "경우의 수와 확률", unitName: "경우의 수 (두 경우의 수의 합과 곱)", standards: ["9수04-05"], timeMultiplier: 1.1, rootCauseLabel: "합의 법칙·곱의 법칙 혼동", prereqs: [] },
  { code: "M2-STA-02", domain: "STATISTICS", gradeLevel: "중2-2", chapterName: "경우의 수와 확률", unitName: "확률의 개념과 기본 성질", standards: ["9수04-06"], timeMultiplier: 1.0, rootCauseLabel: "확률 정의·범위(0~1) 혼동", prereqs: ["M2-STA-01", "M1-STA-04"] },
  { code: "M2-STA-03", domain: "STATISTICS", gradeLevel: "중2-2", chapterName: "경우의 수와 확률", unitName: "확률 구하기", standards: ["9수04-06"], timeMultiplier: 1.2, rootCauseLabel: "경우의 수 비율로 확률 계산 실수", prereqs: ["M2-STA-02"] },

  // ═══════════════ 중3-1 ═══════════════
  // (1) 수와 연산 — 제곱근과 실수
  { code: "M3-ALG-01", domain: "ALGEBRA", gradeLevel: "중3-1", chapterName: "제곱근과 실수", unitName: "제곱근의 뜻과 성질, 제곱근의 대소 관계", standards: ["9수01-07"], timeMultiplier: 1.0, rootCauseLabel: "제곱근 성질(√a²=|a|) 혼동", prereqs: ["M1-ALG-02"] },
  { code: "M3-ALG-02", domain: "ALGEBRA", gradeLevel: "중3-1", chapterName: "제곱근과 실수", unitName: "무리수와 실수, 실수의 대소 관계", standards: ["9수01-08", "9수01-09"], timeMultiplier: 1.0, rootCauseLabel: "무리수·실수 대소 비교 혼동", prereqs: ["M3-ALG-01", "M2-ALG-01"] },
  { code: "M3-ALG-03", domain: "ALGEBRA", gradeLevel: "중3-1", chapterName: "제곱근과 실수", unitName: "근호를 포함한 식의 곱셈과 나눗셈 (분모의 유리화)", standards: ["9수01-10"], timeMultiplier: 1.1, rootCauseLabel: "분모의 유리화 실수", prereqs: ["M3-ALG-01"] },
  { code: "M3-ALG-04", domain: "ALGEBRA", gradeLevel: "중3-1", chapterName: "제곱근과 실수", unitName: "근호를 포함한 식의 덧셈과 뺄셈, 혼합 계산", standards: ["9수01-10"], timeMultiplier: 1.1, rootCauseLabel: "근호 동류항 계산 실수", prereqs: ["M3-ALG-03", "M1-ALG-10"] },
  // (2) 변화와 관계 — 다항식의 곱셈과 인수분해 / 이차방정식 / 이차함수와 그 그래프
  { code: "M3-ALG-05", domain: "ALGEBRA", gradeLevel: "중3-1", chapterName: "다항식의 곱셈과 인수분해", unitName: "다항식의 곱셈 (곱셈 공식)", standards: ["9수02-19"], timeMultiplier: 1.0, rootCauseLabel: "곱셈 공식 전개 실수", prereqs: ["M2-ALG-04"] },
  { code: "M3-ALG-06", domain: "ALGEBRA", gradeLevel: "중3-1", chapterName: "다항식의 곱셈과 인수분해", unitName: "인수분해", standards: ["9수02-19"], timeMultiplier: 1.2, rootCauseLabel: "인수분해 공식 적용 막힘", prereqs: ["M3-ALG-05"] },
  { code: "M3-ALG-07", domain: "ALGEBRA", gradeLevel: "중3-1", chapterName: "이차방정식", unitName: "인수분해를 이용한 이차방정식의 풀이 (중근)", standards: ["9수02-20"], timeMultiplier: 1.1, rootCauseLabel: "인수분해 풀이·중근 혼동", prereqs: ["M3-ALG-06", "M1-ALG-12"] },
  { code: "M3-ALG-08", domain: "ALGEBRA", gradeLevel: "중3-1", chapterName: "이차방정식", unitName: "완전제곱식과 근의 공식을 이용한 풀이", standards: ["9수02-20"], timeMultiplier: 1.2, rootCauseLabel: "완전제곱식·근의 공식 계산 실수", prereqs: ["M3-ALG-07", "M3-ALG-04"] },
  { code: "M3-ALG-09", domain: "ALGEBRA", gradeLevel: "중3-1", chapterName: "이차방정식", unitName: "이차방정식의 활용", standards: ["9수02-20"], timeMultiplier: 1.3, rootCauseLabel: "이차방정식 문장제 식 세우기 막힘", prereqs: ["M3-ALG-08", "M1-ALG-13"] },
  { code: "M3-ALG-10", domain: "ALGEBRA", gradeLevel: "중3-1", chapterName: "이차함수와 그 그래프", unitName: "이차함수의 개념", standards: ["9수02-21"], timeMultiplier: 0.9, rootCauseLabel: "이차함수 뜻·함숫값 혼동", prereqs: ["M2-ALG-12"] },
  { code: "M3-ALG-11", domain: "ALGEBRA", gradeLevel: "중3-1", chapterName: "이차함수와 그 그래프", unitName: "y=ax²의 그래프", standards: ["9수02-22"], timeMultiplier: 1.0, rootCauseLabel: "y=ax² 그래프 성질(폭·방향) 혼동", prereqs: ["M3-ALG-10"] },
  { code: "M3-ALG-12", domain: "ALGEBRA", gradeLevel: "중3-1", chapterName: "이차함수와 그 그래프", unitName: "y=a(x-p)²+q의 그래프 (평행이동)", standards: ["9수02-22"], timeMultiplier: 1.2, rootCauseLabel: "평행이동·꼭짓점 혼동", prereqs: ["M3-ALG-11"] },
  { code: "M3-ALG-13", domain: "ALGEBRA", gradeLevel: "중3-1", chapterName: "이차함수와 그 그래프", unitName: "y=ax²+bx+c의 그래프와 최댓값·최솟값", standards: ["9수02-22"], timeMultiplier: 1.3, rootCauseLabel: "표준형 변환(완전제곱식) 막힘", prereqs: ["M3-ALG-12", "M3-ALG-08"] },

  // ═══════════════ 중3-2 ═══════════════
  // (3) 도형과 측정 — 삼각비 / 원의 성질
  { code: "M3-GEO-01", domain: "GEOMETRY", gradeLevel: "중3-2", chapterName: "삼각비", unitName: "삼각비의 뜻과 간단한 삼각비의 값", standards: ["9수03-16"], timeMultiplier: 1.1, rootCauseLabel: "삼각비 정의(대변·빗변)·특수각 값 혼동", prereqs: ["M2-GEO-10", "M2-GEO-06", "M3-ALG-03"] },
  { code: "M3-GEO-02", domain: "GEOMETRY", gradeLevel: "중3-2", chapterName: "삼각비", unitName: "삼각비의 활용 (길이와 높이, 넓이)", standards: ["9수03-17"], timeMultiplier: 1.3, rootCauseLabel: "삼각비 활용 보조선 막힘", prereqs: ["M3-GEO-01"] },
  { code: "M3-GEO-03", domain: "GEOMETRY", gradeLevel: "중3-2", chapterName: "원의 성질", unitName: "원의 현에 관한 성질", standards: ["9수03-18"], timeMultiplier: 1.1, rootCauseLabel: "현의 수직이등분선 성질 혼동", prereqs: ["M2-GEO-10", "M2-GEO-01"] },
  { code: "M3-GEO-04", domain: "GEOMETRY", gradeLevel: "중3-2", chapterName: "원의 성질", unitName: "원의 접선에 관한 성질", standards: ["9수03-18"], timeMultiplier: 1.2, rootCauseLabel: "접선의 길이 성질 혼동", prereqs: ["M3-GEO-03"] },
  { code: "M3-GEO-05", domain: "GEOMETRY", gradeLevel: "중3-2", chapterName: "원의 성질", unitName: "원주각과 중심각, 원주각과 호", standards: ["9수03-19"], timeMultiplier: 1.2, rootCauseLabel: "원주각·중심각 관계 혼동", prereqs: ["M3-GEO-03"] },

  // (4) 자료와 가능성 — 산포도 / 상자그림과 산점도
  { code: "M3-STA-01", domain: "STATISTICS", gradeLevel: "중3-2", chapterName: "산포도", unitName: "분산과 표준편차", standards: ["9수04-07"], timeMultiplier: 1.2, rootCauseLabel: "편차·분산 계산 실수", prereqs: ["M1-STA-01", "M3-ALG-01"] },
  { code: "M3-STA-02", domain: "STATISTICS", gradeLevel: "중3-2", chapterName: "상자그림과 산점도", unitName: "사분위수와 상자그림", standards: ["9수04-08"], timeMultiplier: 1.0, rootCauseLabel: "사분위수·상자그림 해석 혼동", prereqs: ["M1-STA-01"] },
  { code: "M3-STA-03", domain: "STATISTICS", gradeLevel: "중3-2", chapterName: "상자그림과 산점도", unitName: "산점도와 상관관계", standards: ["9수04-09"], timeMultiplier: 0.9, rootCauseLabel: "산점도 상관관계 판별 혼동", prereqs: ["M1-STA-03"] },
];
