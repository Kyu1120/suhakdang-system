import type { Domain } from "../../src/lib/domain";

/**
 * 중학교 1~3학년 수학 기본 교육과정 (2022 개정 교육과정 기준, 소단원 단위)
 *
 * - 배열 순서 = 전체 수업 진행 순서. 영역별 orderIndex는 시드 시 이 순서대로 자동 부여된다.
 * - prereqs 는 반드시 배열상 앞에 나온 단원의 code만 참조할 수 있다 (시드에서 검증).
 * - 영역 간(cross-domain) 선수 관계도 허용한다. 예: 대푯값(통계) ← 정수·유리수 혼합 계산(대수)
 * - timeMultiplier(k_unit): 1.0 = 표준. 계산 위주 0.9, 문장제/증명/보조선 위주 1.2~1.3.
 * - rootCauseLabel: 채점 화면 하단 '오늘의 결손 선수 단원' 체크박스에 노출될 문구.
 *
 * 2022 개정 교육과정의 4개 영역은 시스템의 3대 영역으로 다음과 같이 매핑한다.
 *   수와 연산 + 변화와 관계 → ALGEBRA / 도형과 측정 → GEOMETRY / 자료와 가능성 → STATISTICS
 */
export type CurriculumSeed = {
  code: string;
  domain: Domain;
  gradeLevel: string;
  chapterName: string;
  unitName: string;
  timeMultiplier: number;
  rootCauseLabel: string;
  prereqs: string[];
};

export const CURRICULUM: CurriculumSeed[] = [
  // ═══════════════ 중1-1 ═══════════════
  { code: "M1-ALG-01", domain: "ALGEBRA", gradeLevel: "중1-1", chapterName: "소인수분해", unitName: "소수와 합성수, 거듭제곱", timeMultiplier: 0.9, rootCauseLabel: "소수·합성수 구분 혼동", prereqs: [] },
  { code: "M1-ALG-02", domain: "ALGEBRA", gradeLevel: "중1-1", chapterName: "소인수분해", unitName: "소인수분해", timeMultiplier: 1.0, rootCauseLabel: "소인수분해 계산 막힘", prereqs: ["M1-ALG-01"] },
  { code: "M1-ALG-03", domain: "ALGEBRA", gradeLevel: "중1-1", chapterName: "소인수분해", unitName: "최대공약수와 최소공배수", timeMultiplier: 1.1, rootCauseLabel: "최대공약수·최소공배수 혼동", prereqs: ["M1-ALG-02"] },
  { code: "M1-ALG-04", domain: "ALGEBRA", gradeLevel: "중1-1", chapterName: "정수와 유리수", unitName: "정수와 유리수, 절댓값과 대소 관계", timeMultiplier: 0.9, rootCauseLabel: "절댓값·대소 비교 혼동", prereqs: [] },
  { code: "M1-ALG-05", domain: "ALGEBRA", gradeLevel: "중1-1", chapterName: "정수와 유리수", unitName: "정수와 유리수의 덧셈과 뺄셈", timeMultiplier: 1.0, rootCauseLabel: "부호 있는 수 덧셈·뺄셈 실수", prereqs: ["M1-ALG-04"] },
  { code: "M1-ALG-06", domain: "ALGEBRA", gradeLevel: "중1-1", chapterName: "정수와 유리수", unitName: "정수와 유리수의 곱셈과 나눗셈", timeMultiplier: 1.0, rootCauseLabel: "부호 곱셈·나눗셈 규칙 혼동", prereqs: ["M1-ALG-05"] },
  { code: "M1-ALG-07", domain: "ALGEBRA", gradeLevel: "중1-1", chapterName: "정수와 유리수", unitName: "정수와 유리수의 혼합 계산", timeMultiplier: 1.1, rootCauseLabel: "계산 순서(괄호·거듭제곱) 혼동", prereqs: ["M1-ALG-06", "M1-ALG-01"] },
  { code: "M1-ALG-08", domain: "ALGEBRA", gradeLevel: "중1-1", chapterName: "문자의 사용과 식", unitName: "문자의 사용과 식의 값", timeMultiplier: 0.9, rootCauseLabel: "문자식 표현·대입 실수", prereqs: ["M1-ALG-07"] },
  { code: "M1-ALG-09", domain: "ALGEBRA", gradeLevel: "중1-1", chapterName: "문자의 사용과 식", unitName: "일차식의 덧셈과 뺄셈", timeMultiplier: 1.0, rootCauseLabel: "동류항 정리·분배법칙 실수", prereqs: ["M1-ALG-08"] },
  { code: "M1-ALG-10", domain: "ALGEBRA", gradeLevel: "중1-1", chapterName: "일차방정식", unitName: "방정식과 항등식, 등식의 성질", timeMultiplier: 0.9, rootCauseLabel: "등식의 성질 이해 부족", prereqs: ["M1-ALG-09"] },
  { code: "M1-ALG-11", domain: "ALGEBRA", gradeLevel: "중1-1", chapterName: "일차방정식", unitName: "일차방정식의 풀이", timeMultiplier: 1.0, rootCauseLabel: "이항·계수 정리 실수", prereqs: ["M1-ALG-10"] },
  { code: "M1-ALG-12", domain: "ALGEBRA", gradeLevel: "중1-1", chapterName: "일차방정식", unitName: "일차방정식의 활용", timeMultiplier: 1.3, rootCauseLabel: "문장제 식 세우기 막힘", prereqs: ["M1-ALG-11"] },
  { code: "M1-ALG-13", domain: "ALGEBRA", gradeLevel: "중1-1", chapterName: "좌표평면과 그래프", unitName: "순서쌍과 좌표, 그래프의 해석", timeMultiplier: 0.9, rootCauseLabel: "좌표·사분면 읽기 혼동", prereqs: ["M1-ALG-04"] },
  { code: "M1-ALG-14", domain: "ALGEBRA", gradeLevel: "중1-1", chapterName: "좌표평면과 그래프", unitName: "정비례와 반비례", timeMultiplier: 1.1, rootCauseLabel: "정비례·반비례 관계식 혼동", prereqs: ["M1-ALG-13", "M1-ALG-08"] },

  // ═══════════════ 중1-2 ═══════════════
  { code: "M1-GEO-01", domain: "GEOMETRY", gradeLevel: "중1-2", chapterName: "기본 도형", unitName: "점, 선, 면, 각", timeMultiplier: 0.9, rootCauseLabel: "점·선·면·각 용어 혼동", prereqs: [] },
  { code: "M1-GEO-02", domain: "GEOMETRY", gradeLevel: "중1-2", chapterName: "기본 도형", unitName: "점, 직선, 평면의 위치 관계", timeMultiplier: 1.0, rootCauseLabel: "위치 관계(꼬인 위치 등) 혼동", prereqs: ["M1-GEO-01"] },
  { code: "M1-GEO-03", domain: "GEOMETRY", gradeLevel: "중1-2", chapterName: "기본 도형", unitName: "동위각과 엇각, 평행선의 성질", timeMultiplier: 1.0, rootCauseLabel: "동위각·엇각 판별 혼동", prereqs: ["M1-GEO-01"] },
  { code: "M1-GEO-04", domain: "GEOMETRY", gradeLevel: "중1-2", chapterName: "작도와 합동", unitName: "간단한 도형의 작도, 삼각형의 작도", timeMultiplier: 1.0, rootCauseLabel: "삼각형 작도 조건 혼동", prereqs: ["M1-GEO-01"] },
  { code: "M1-GEO-05", domain: "GEOMETRY", gradeLevel: "중1-2", chapterName: "작도와 합동", unitName: "삼각형의 합동 조건", timeMultiplier: 1.1, rootCauseLabel: "합동 조건(SSS·SAS·ASA) 적용 실수", prereqs: ["M1-GEO-04"] },
  { code: "M1-GEO-06", domain: "GEOMETRY", gradeLevel: "중1-2", chapterName: "평면도형의 성질", unitName: "다각형의 내각과 외각", timeMultiplier: 1.0, rootCauseLabel: "다각형 내각·외각 공식 혼동", prereqs: ["M1-GEO-03"] },
  { code: "M1-GEO-07", domain: "GEOMETRY", gradeLevel: "중1-2", chapterName: "평면도형의 성질", unitName: "원과 부채꼴 (호의 길이와 넓이)", timeMultiplier: 1.1, rootCauseLabel: "부채꼴 호·넓이 공식 혼동", prereqs: ["M1-GEO-06", "M1-ALG-09"] },
  { code: "M1-GEO-08", domain: "GEOMETRY", gradeLevel: "중1-2", chapterName: "입체도형의 성질", unitName: "다면체와 회전체", timeMultiplier: 1.0, rootCauseLabel: "다면체·회전체 성질 혼동", prereqs: ["M1-GEO-02"] },
  { code: "M1-GEO-09", domain: "GEOMETRY", gradeLevel: "중1-2", chapterName: "입체도형의 성질", unitName: "입체도형의 겉넓이와 부피", timeMultiplier: 1.2, rootCauseLabel: "겉넓이·부피 공식 적용 실수", prereqs: ["M1-GEO-07", "M1-GEO-08"] },

  { code: "M1-STA-01", domain: "STATISTICS", gradeLevel: "중1-2", chapterName: "자료의 정리와 해석", unitName: "대푯값 (평균, 중앙값, 최빈값)", timeMultiplier: 1.0, rootCauseLabel: "평균·중앙값·최빈값 혼동", prereqs: ["M1-ALG-07"] },
  { code: "M1-STA-02", domain: "STATISTICS", gradeLevel: "중1-2", chapterName: "자료의 정리와 해석", unitName: "줄기와 잎 그림, 도수분포표", timeMultiplier: 0.9, rootCauseLabel: "도수분포표 계급 읽기 혼동", prereqs: [] },
  { code: "M1-STA-03", domain: "STATISTICS", gradeLevel: "중1-2", chapterName: "자료의 정리와 해석", unitName: "히스토그램과 도수분포다각형", timeMultiplier: 1.0, rootCauseLabel: "히스토그램 해석 혼동", prereqs: ["M1-STA-02"] },
  { code: "M1-STA-04", domain: "STATISTICS", gradeLevel: "중1-2", chapterName: "자료의 정리와 해석", unitName: "상대도수와 그 분포", timeMultiplier: 1.1, rootCauseLabel: "상대도수 계산·해석 실수", prereqs: ["M1-STA-03"] },

  // ═══════════════ 중2-1 ═══════════════
  { code: "M2-ALG-01", domain: "ALGEBRA", gradeLevel: "중2-1", chapterName: "유리수와 순환소수", unitName: "유리수와 순환소수", timeMultiplier: 1.0, rootCauseLabel: "유한소수 판별(분모 소인수) 혼동", prereqs: ["M1-ALG-02", "M1-ALG-06"] },
  { code: "M2-ALG-02", domain: "ALGEBRA", gradeLevel: "중2-1", chapterName: "식의 계산", unitName: "지수법칙", timeMultiplier: 1.0, rootCauseLabel: "지수법칙 적용 실수", prereqs: ["M1-ALG-01", "M1-ALG-07"] },
  { code: "M2-ALG-03", domain: "ALGEBRA", gradeLevel: "중2-1", chapterName: "식의 계산", unitName: "단항식의 곱셈과 나눗셈", timeMultiplier: 1.0, rootCauseLabel: "단항식 계수·지수 계산 실수", prereqs: ["M2-ALG-02"] },
  { code: "M2-ALG-04", domain: "ALGEBRA", gradeLevel: "중2-1", chapterName: "식의 계산", unitName: "다항식의 덧셈·뺄셈과 곱셈·나눗셈", timeMultiplier: 1.1, rootCauseLabel: "다항식 전개·괄호 부호 실수", prereqs: ["M2-ALG-03", "M1-ALG-09"] },
  { code: "M2-ALG-05", domain: "ALGEBRA", gradeLevel: "중2-1", chapterName: "일차부등식", unitName: "부등식과 그 성질", timeMultiplier: 0.9, rootCauseLabel: "부등식 방향(음수 곱셈) 실수", prereqs: ["M1-ALG-10"] },
  { code: "M2-ALG-06", domain: "ALGEBRA", gradeLevel: "중2-1", chapterName: "일차부등식", unitName: "일차부등식의 풀이", timeMultiplier: 1.0, rootCauseLabel: "일차부등식 풀이 실수", prereqs: ["M2-ALG-05", "M1-ALG-11"] },
  { code: "M2-ALG-07", domain: "ALGEBRA", gradeLevel: "중2-1", chapterName: "일차부등식", unitName: "일차부등식의 활용", timeMultiplier: 1.3, rootCauseLabel: "부등식 문장제 식 세우기 막힘", prereqs: ["M2-ALG-06", "M1-ALG-12"] },
  { code: "M2-ALG-08", domain: "ALGEBRA", gradeLevel: "중2-1", chapterName: "연립일차방정식", unitName: "미지수가 2개인 연립일차방정식", timeMultiplier: 0.9, rootCauseLabel: "연립방정식 해의 의미 혼동", prereqs: ["M1-ALG-11"] },
  { code: "M2-ALG-09", domain: "ALGEBRA", gradeLevel: "중2-1", chapterName: "연립일차방정식", unitName: "연립일차방정식의 풀이 (가감법, 대입법)", timeMultiplier: 1.1, rootCauseLabel: "가감법·대입법 계산 실수", prereqs: ["M2-ALG-08", "M2-ALG-04"] },
  { code: "M2-ALG-10", domain: "ALGEBRA", gradeLevel: "중2-1", chapterName: "연립일차방정식", unitName: "연립일차방정식의 활용", timeMultiplier: 1.3, rootCauseLabel: "연립방정식 문장제 막힘", prereqs: ["M2-ALG-09", "M1-ALG-12"] },
  { code: "M2-ALG-11", domain: "ALGEBRA", gradeLevel: "중2-1", chapterName: "일차함수와 그래프", unitName: "함수와 일차함수", timeMultiplier: 1.0, rootCauseLabel: "함수 개념·함숫값 혼동", prereqs: ["M1-ALG-14"] },
  { code: "M2-ALG-12", domain: "ALGEBRA", gradeLevel: "중2-1", chapterName: "일차함수와 그래프", unitName: "일차함수의 그래프 (기울기와 절편)", timeMultiplier: 1.1, rootCauseLabel: "기울기·절편 해석 혼동", prereqs: ["M2-ALG-11"] },
  { code: "M2-ALG-13", domain: "ALGEBRA", gradeLevel: "중2-1", chapterName: "일차함수와 그래프", unitName: "일차함수의 식 구하기와 활용", timeMultiplier: 1.2, rootCauseLabel: "일차함수 식 세우기 막힘", prereqs: ["M2-ALG-12"] },
  { code: "M2-ALG-14", domain: "ALGEBRA", gradeLevel: "중2-1", chapterName: "일차함수와 일차방정식의 관계", unitName: "일차함수와 일차방정식, 연립방정식의 해와 그래프", timeMultiplier: 1.2, rootCauseLabel: "그래프 교점과 연립방정식 해 연결 부족", prereqs: ["M2-ALG-13", "M2-ALG-09"] },

  // ═══════════════ 중2-2 ═══════════════
  { code: "M2-GEO-01", domain: "GEOMETRY", gradeLevel: "중2-2", chapterName: "삼각형의 성질", unitName: "이등변삼각형의 성질, 직각삼각형의 합동 조건", timeMultiplier: 1.2, rootCauseLabel: "이등변삼각형 성질·RHA/RHS 혼동", prereqs: ["M1-GEO-05"] },
  { code: "M2-GEO-02", domain: "GEOMETRY", gradeLevel: "중2-2", chapterName: "삼각형의 성질", unitName: "삼각형의 외심과 내심", timeMultiplier: 1.3, rootCauseLabel: "외심·내심 성질 혼동", prereqs: ["M2-GEO-01"] },
  { code: "M2-GEO-03", domain: "GEOMETRY", gradeLevel: "중2-2", chapterName: "사각형의 성질", unitName: "평행사변형의 성질", timeMultiplier: 1.2, rootCauseLabel: "평행사변형 조건 혼동", prereqs: ["M1-GEO-03", "M1-GEO-05"] },
  { code: "M2-GEO-04", domain: "GEOMETRY", gradeLevel: "중2-2", chapterName: "사각형의 성질", unitName: "여러 가지 사각형", timeMultiplier: 1.1, rootCauseLabel: "사각형 포함 관계 혼동", prereqs: ["M2-GEO-03"] },
  { code: "M2-GEO-05", domain: "GEOMETRY", gradeLevel: "중2-2", chapterName: "도형의 닮음", unitName: "닮은 도형, 닮음비와 넓이·부피의 비", timeMultiplier: 1.1, rootCauseLabel: "닮음비와 넓이·부피비 혼동", prereqs: ["M1-GEO-09"] },
  { code: "M2-GEO-06", domain: "GEOMETRY", gradeLevel: "중2-2", chapterName: "도형의 닮음", unitName: "삼각형의 닮음 조건", timeMultiplier: 1.2, rootCauseLabel: "닮음 조건 적용 실수", prereqs: ["M2-GEO-05", "M1-GEO-05"] },
  { code: "M2-GEO-07", domain: "GEOMETRY", gradeLevel: "중2-2", chapterName: "평행선과 선분의 길이의 비", unitName: "삼각형과 평행선, 평행선 사이의 선분의 길이의 비", timeMultiplier: 1.3, rootCauseLabel: "평행선 선분 비 세우기 혼동", prereqs: ["M2-GEO-06", "M1-GEO-03"] },
  { code: "M2-GEO-08", domain: "GEOMETRY", gradeLevel: "중2-2", chapterName: "평행선과 선분의 길이의 비", unitName: "삼각형 두 변의 중점을 연결한 선분의 성질", timeMultiplier: 1.2, rootCauseLabel: "중점연결 정리 혼동", prereqs: ["M2-GEO-07"] },
  { code: "M2-GEO-09", domain: "GEOMETRY", gradeLevel: "중2-2", chapterName: "평행선과 선분의 길이의 비", unitName: "삼각형의 무게중심", timeMultiplier: 1.2, rootCauseLabel: "중선·무게중심(2:1) 성질 혼동", prereqs: ["M2-GEO-08"] },
  { code: "M2-GEO-10", domain: "GEOMETRY", gradeLevel: "중2-2", chapterName: "피타고라스 정리", unitName: "피타고라스 정리와 그 활용", timeMultiplier: 1.2, rootCauseLabel: "피타고라스 정리 식 세우기 실수", prereqs: ["M2-GEO-06"] },

  { code: "M2-STA-01", domain: "STATISTICS", gradeLevel: "중2-2", chapterName: "경우의 수", unitName: "경우의 수 (합의 법칙, 곱의 법칙)", timeMultiplier: 1.1, rootCauseLabel: "합의 법칙·곱의 법칙 혼동", prereqs: [] },
  { code: "M2-STA-02", domain: "STATISTICS", gradeLevel: "중2-2", chapterName: "경우의 수", unitName: "여러 가지 경우의 수 (줄 세우기, 대표 뽑기)", timeMultiplier: 1.3, rootCauseLabel: "순서 고려 여부 혼동", prereqs: ["M2-STA-01"] },
  { code: "M2-STA-03", domain: "STATISTICS", gradeLevel: "중2-2", chapterName: "확률", unitName: "확률의 뜻과 성질", timeMultiplier: 1.0, rootCauseLabel: "확률 정의·범위 혼동", prereqs: ["M2-STA-01", "M1-STA-04"] },
  { code: "M2-STA-04", domain: "STATISTICS", gradeLevel: "중2-2", chapterName: "확률", unitName: "확률의 계산 (덧셈과 곱셈)", timeMultiplier: 1.3, rootCauseLabel: "확률 덧셈·곱셈 적용 혼동", prereqs: ["M2-STA-03", "M2-STA-02"] },

  // ═══════════════ 중3-1 ═══════════════
  { code: "M3-ALG-01", domain: "ALGEBRA", gradeLevel: "중3-1", chapterName: "제곱근과 실수", unitName: "제곱근의 뜻과 성질", timeMultiplier: 1.0, rootCauseLabel: "제곱근 성질(√a²=|a|) 혼동", prereqs: ["M1-ALG-02"] },
  { code: "M3-ALG-02", domain: "ALGEBRA", gradeLevel: "중3-1", chapterName: "제곱근과 실수", unitName: "무리수와 실수, 실수의 대소 관계", timeMultiplier: 1.0, rootCauseLabel: "무리수·실수 대소 비교 혼동", prereqs: ["M3-ALG-01", "M2-ALG-01"] },
  { code: "M3-ALG-03", domain: "ALGEBRA", gradeLevel: "중3-1", chapterName: "근호를 포함한 식의 계산", unitName: "제곱근의 곱셈과 나눗셈, 분모의 유리화", timeMultiplier: 1.1, rootCauseLabel: "분모의 유리화 실수", prereqs: ["M3-ALG-01"] },
  { code: "M3-ALG-04", domain: "ALGEBRA", gradeLevel: "중3-1", chapterName: "근호를 포함한 식의 계산", unitName: "제곱근의 덧셈과 뺄셈, 혼합 계산", timeMultiplier: 1.1, rootCauseLabel: "근호 동류항 계산 실수", prereqs: ["M3-ALG-03", "M1-ALG-09"] },
  { code: "M3-ALG-05", domain: "ALGEBRA", gradeLevel: "중3-1", chapterName: "다항식의 곱셈과 인수분해", unitName: "곱셈 공식", timeMultiplier: 1.0, rootCauseLabel: "곱셈 공식 전개 실수", prereqs: ["M2-ALG-04"] },
  { code: "M3-ALG-06", domain: "ALGEBRA", gradeLevel: "중3-1", chapterName: "다항식의 곱셈과 인수분해", unitName: "인수분해와 인수분해 공식", timeMultiplier: 1.2, rootCauseLabel: "인수분해 공식 적용 막힘", prereqs: ["M3-ALG-05"] },
  { code: "M3-ALG-07", domain: "ALGEBRA", gradeLevel: "중3-1", chapterName: "이차방정식", unitName: "이차방정식의 뜻과 인수분해를 이용한 풀이", timeMultiplier: 1.1, rootCauseLabel: "인수분해 풀이·중근 혼동", prereqs: ["M3-ALG-06", "M1-ALG-11"] },
  { code: "M3-ALG-08", domain: "ALGEBRA", gradeLevel: "중3-1", chapterName: "이차방정식", unitName: "완전제곱식과 근의 공식", timeMultiplier: 1.2, rootCauseLabel: "근의 공식·판별식 계산 실수", prereqs: ["M3-ALG-07", "M3-ALG-04"] },
  { code: "M3-ALG-09", domain: "ALGEBRA", gradeLevel: "중3-1", chapterName: "이차방정식", unitName: "이차방정식의 활용", timeMultiplier: 1.3, rootCauseLabel: "이차방정식 문장제 식 세우기 막힘", prereqs: ["M3-ALG-08", "M1-ALG-12"] },
  { code: "M3-ALG-10", domain: "ALGEBRA", gradeLevel: "중3-1", chapterName: "이차함수와 그래프", unitName: "이차함수의 뜻과 y=ax²의 그래프", timeMultiplier: 1.0, rootCauseLabel: "y=ax² 그래프 성질 혼동", prereqs: ["M2-ALG-12"] },
  { code: "M3-ALG-11", domain: "ALGEBRA", gradeLevel: "중3-1", chapterName: "이차함수와 그래프", unitName: "y=a(x-p)²+q의 그래프 (평행이동)", timeMultiplier: 1.2, rootCauseLabel: "평행이동·꼭짓점 혼동", prereqs: ["M3-ALG-10"] },
  { code: "M3-ALG-12", domain: "ALGEBRA", gradeLevel: "중3-1", chapterName: "이차함수와 그래프", unitName: "y=ax²+bx+c의 그래프", timeMultiplier: 1.3, rootCauseLabel: "표준형 변환(완전제곱식) 막힘", prereqs: ["M3-ALG-11", "M3-ALG-08"] },

  // ═══════════════ 중3-2 ═══════════════
  { code: "M3-GEO-01", domain: "GEOMETRY", gradeLevel: "중3-2", chapterName: "삼각비", unitName: "삼각비의 뜻", timeMultiplier: 1.1, rootCauseLabel: "삼각비 정의(대변·빗변) 혼동", prereqs: ["M2-GEO-10", "M2-GEO-06"] },
  { code: "M3-GEO-02", domain: "GEOMETRY", gradeLevel: "중3-2", chapterName: "삼각비", unitName: "특수각의 삼각비와 삼각비의 값", timeMultiplier: 1.0, rootCauseLabel: "특수각 삼각비 값 혼동", prereqs: ["M3-GEO-01", "M3-ALG-03"] },
  { code: "M3-GEO-03", domain: "GEOMETRY", gradeLevel: "중3-2", chapterName: "삼각비", unitName: "삼각비의 활용 (길이와 넓이)", timeMultiplier: 1.3, rootCauseLabel: "삼각비 활용 보조선 막힘", prereqs: ["M3-GEO-02"] },
  { code: "M3-GEO-04", domain: "GEOMETRY", gradeLevel: "중3-2", chapterName: "원의 성질", unitName: "원과 현", timeMultiplier: 1.1, rootCauseLabel: "현의 수직이등분선 성질 혼동", prereqs: ["M2-GEO-10", "M2-GEO-01"] },
  { code: "M3-GEO-05", domain: "GEOMETRY", gradeLevel: "중3-2", chapterName: "원의 성질", unitName: "원의 접선", timeMultiplier: 1.2, rootCauseLabel: "접선의 길이 성질 혼동", prereqs: ["M3-GEO-04"] },
  { code: "M3-GEO-06", domain: "GEOMETRY", gradeLevel: "중3-2", chapterName: "원의 성질", unitName: "원주각과 중심각", timeMultiplier: 1.2, rootCauseLabel: "원주각·중심각 관계 혼동", prereqs: ["M3-GEO-04"] },
  { code: "M3-GEO-07", domain: "GEOMETRY", gradeLevel: "중3-2", chapterName: "원의 성질", unitName: "원주각의 활용 (원에 내접하는 사각형, 접선과 현이 이루는 각)", timeMultiplier: 1.3, rootCauseLabel: "내접사각형·접현각 혼동", prereqs: ["M3-GEO-06", "M3-GEO-05"] },

  { code: "M3-STA-01", domain: "STATISTICS", gradeLevel: "중3-2", chapterName: "산포도", unitName: "편차, 분산과 표준편차", timeMultiplier: 1.2, rootCauseLabel: "편차·분산 계산 실수", prereqs: ["M1-STA-01", "M3-ALG-01"] },
  { code: "M3-STA-02", domain: "STATISTICS", gradeLevel: "중3-2", chapterName: "자료의 해석", unitName: "상자그림", timeMultiplier: 1.0, rootCauseLabel: "사분위수·상자그림 해석 혼동", prereqs: ["M1-STA-01"] },
  { code: "M3-STA-03", domain: "STATISTICS", gradeLevel: "중3-2", chapterName: "자료의 해석", unitName: "산점도와 상관관계", timeMultiplier: 0.9, rootCauseLabel: "산점도 상관관계 판별 혼동", prereqs: ["M1-STA-03"] },
];
