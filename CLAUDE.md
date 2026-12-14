# CLAUDE.md - 수학 학원 개인화 적응형 AI 시스템 개발 지침

이 문서는 AI 코딩 에이전트(Claude Code)가 본 프로젝트를 구현하고 유지보수할 때 반드시 준수해야 할 아키텍처 원칙, 도메인 규칙, 코딩 컨벤션을 정의합니다.

**관련 문서 (단일 출처 원칙):**
- 기능 명세·화면 구성: [PRD.md](PRD.md) — 새 기능을 만들기 전에 해당 F번호 항목을 먼저 읽는다.
- DB 스키마: [prisma/schema.prisma](prisma/schema.prisma)가 유일한 기준이다. 문서에 스키마를 복사해 적지 않는다.
- String 컬럼의 허용 값(영역/난이도/상태 등): [src/lib/domain.ts](src/lib/domain.ts)의 상수·Zod 스키마.
- Next.js 버전별 주의사항: @AGENTS.md

---

## 1. 프로젝트 개요 및 핵심 철학
- **목적:** 선생님 전용 수학 학원 개인화 적응형 AI 관리 시스템 (학생용 화면 없음).
- **핵심 가치:** 획일화된 커트라인이 아닌, 학생 개별 역량(대수/기하/통계 개념력, 속도, 실수율, 지구력, 버퍼 소화력)에 **과적화(Overfitting)**된 진도 및 매쓰플랫(Mathflat) 출제 처방전 제공.
- **Human-in-the-Loop:** AI의 모든 진도 및 수업 처방은 초안(Draft)으로 생성되며, 선생님의 **[승인/수정]** 액션을 통해 최종 확정되고 해당 피드백이 다시 학생의 AI 컨텍스트에 학습됨.
- **No OCR / 최소 공수 원칙:** 손글씨 시험지 스캔/OCR 기능은 배제하며, 선생님의 채점 및 관찰 입력 공수를 극한으로 줄이는 UI를 최우선으로 한다.

---

## 2. 기술 스택 (Tech Stack)
- **Framework:** Next.js 16 (App Router, `src/app`), React 19, TypeScript — 학습 데이터의 옛 Next.js 관례와 다를 수 있으므로 코드 작성 전 `node_modules/next/dist/docs/`를 확인한다.
- **Styling:** Tailwind CSS 4, Lucide React (아이콘)
- **Database:** SQLite + Prisma 6 (로컬 단일 파일 DB `prisma/dev.db`로 빠른 구동 및 백업 보장)
- **Validation:** Zod 4
- **AI Engine:** Anthropic Claude API (`@anthropic-ai/sdk`) — 기본 모델 `claude-sonnet-5-5` (초기 진단 PDF 분석 및 Structured JSON 처방전 생성용). 모델 ID는 코드에 흩어 쓰지 말고 한 곳의 상수로 관리한다. API 키는 `.env`의 `ANTHROPIC_API_KEY`.

## 2-1. 개발 명령어
- `npm run dev` — 개발 서버 (http://localhost:3000)
- `npm run typecheck` — 타입 검사 (코드 수정 후 반드시 실행)
- `npm run lint` — 린트
- `npm run db:migrate` — `schema.prisma` 변경 후 마이그레이션 생성/적용
- `npm run db:seed` — 교육과정 시드 데이터 입력 (`prisma/seed-data/curriculum.ts`)
- `npm run db:reset` — DB 초기화 후 재시드 (**로컬 데이터가 모두 지워지므로 실행 전 사용자 확인 필수**)

## 2-2. 검증 규칙
- 작업을 마쳤다고 보고하기 전에 `npm run typecheck`와 `npm run lint`를 통과시킨다.
- **수식 엔진(§3.3~3.5: 문항 수 산출, 가중치 업데이트, 역전파, 진급 판정)은 반드시 단위 테스트와 함께 작성한다.** 수식 엔진은 DB·UI와 분리된 순수 함수로 `src/lib/engine/`에 두고, 문서의 공식을 손으로 계산한 예시 값을 테스트 기대값으로 쓴다.
- 문서의 공식이 모호하거나(정의되지 않은 변수, 범위로만 주어진 값 등) 문서끼리 충돌하면 임의로 정하지 말고 사용자에게 질문한 뒤, 결정된 내용을 이 문서에 반영한다.

## 2-3. 프로젝트 전용 도구 (`.claude/`, `.mcp.json`)
- **Stop 훅** (`.claude/hooks/typecheck-on-stop.sh`): 커밋되지 않은 `.ts/.tsx` 변경이 있으면 작업 종료 시 `npm run typecheck`를 자동 실행하고, 실패하면 종료를 막고 오류를 돌려준다. 이 훅에 막히면 오류를 고친 뒤 마친다.
- **`engine-verifier` 서브 에이전트** (`.claude/agents/engine-verifier.md`): `src/lib/engine/`의 코드나 테스트를 만들거나 고친 뒤 **반드시** 호출해 §3 공식과의 일치 여부를 독립 검증받는다. 보고된 불일치를 고치고, "명세가 모호한 지점"은 사용자에게 질문한다.
- **`suhakdang-db` MCP 서버** (`scripts/mcp/db-readonly.mjs`): `prisma/dev.db`를 **읽기 전용**으로 조회한다 (`list_tables`, `describe_table`, `query`). DB 구조 확인·데이터 기반 디버깅에 쓴다. 학생 개인정보는 필요한 컬럼만 고르고 집계를 우선한다. DB를 바꿔야 하면 이 서버가 아니라 Prisma 마이그레이션·시드·앱 코드로 한다.

---

## 3. 절대 준수 도메인 규칙 (Business Rules)

### 3.1. 3대 수학 영역 분리 및 컨텍스트 스위칭 (Domain Decoupling)
- 모든 교육과정 단원(`CurriculumNode`)은 반드시 `ALGEBRA`(대수), `GEOMETRY`(기하), `STATISTICS`(통계) 중 하나의 `domain`과 선수 단원 연결(`prerequisite_ids`)을 가진다.
- 학생은 영역별로 **독립된 3개의 진도 트랙**을 가진다.
- **컨텍스트 스위칭 규칙:** 특정 단원의 시험을 분석하거나 처방전을 생성할 때, 해당 단원의 `domain`에 매칭되는 개념 가중치(`w_concept_algebra` / `w_concept_geometry` / `w_concept_statistics`)만 활성화하고 나머지 2개 영역의 개념 가중치는 프롬프트 및 연산에서 배제(Ignore)한다.
- 복합 단원 시험(누적 복습 포함)의 경우, 문항(`QuestionResult`)의 단원 `domain`을 기준으로 분리 집계하여 각 영역의 개념 가중치를 개별 업데이트한다.

### 3.2. 학생 과적화 가중치 벡터 (9대 파라미터)
각 가중치는 자신의 추정 오차 범위를 나타내는 **불확실성 지수(`sigma`, `0.15 ~ 0.80`)**를 쌍으로 가진다.
1. `w_concept_algebra` (0.1 ~ 1.0): 대수 영역 개념 이해 및 식 변형력
2. `w_concept_geometry` (0.1 ~ 1.0): 기하 영역 공간지각 및 도형 추론력
3. `w_concept_statistics` (0.1 ~ 1.0): 통계/확률 영역 독해 및 경우의 수 분류력
4. `w_speed` (0.1 ~ 1.0): 표준 풀이 시간 대비 실제 연산/풀이 속도
5. `w_careless` (0.0 ~ 1.0): 개념은 아나 부호/계산/조건 누락으로 틀리는 실수 유발 지수 (높을수록 실수 잦음)
6. `w_stamina` (0.1 ~ 1.0): 시험 후반부 집중력 및 정답률 유지력
7. `w_stretch` (0.0 ~ 1.0, 초기값 0.2): 핵심 문항을 넘어 **조기 종료 방지 버퍼(마지막 5문항)**까지 돌파해 정답을 맞히는 심화 소화력
8. `target_mastery` (0.60 ~ 0.95): 다음 소단원 진급을 위한 개인별 목표 성취도 기준
9. `max_retry_limit` (1 ~ 3 정수): 동일 소단원 연속 보충 최대 허용 횟수

### 3.3. 동적 문항 수 및 3단 시험지 구성 공식
조기 종료(다 풀고 시간 남음) 방지와 망각곡선 복습을 동시에 달성하기 위해, 매 수업 시험 문항 수($N_{\text{total}}$)를 동적으로 산출한다.
- **영역별 실효 속도 계수:** $S_{\text{effective}} = 0.6 \times w_{\text{speed}} + 0.4 \times w_{\text{concept\_\{domain\}}}$
- **문항당 예상 소요 시간(초):** $t_{\text{expected}} = \frac{k_{\text{unit}} \times (60 P_{\text{low}} + 120 P_{\text{mid}} + 210 P_{\text{high}})}{S_{\text{effective}}}$
- **핵심 평가 문항 수 ($N_{\text{core}}$):**
  $$N_{\text{core}} = \text{round}\left( \frac{T_{\text{available}}}{t_{\text{expected}}} \times (0.7 + 0.3 \times w_{\text{stamina}}) \times (1 + 0.25 \times w_{\text{stretch}}) \right)$$
  *(클램핑: 최소 5문항 ~ 최대 30문항)*
- **시험지 3단 분할 배치:**
  1. **복습 구간 ($N_{\text{review}}$):** $N_{\text{core}}$의 20~30% (누적 복습 대기열 및 망각곡선 경과 단원)
  2. **현 진도 구간 ($N_{\text{current}}$):** $N_{\text{core}} - N_{\text{review}}$ (오늘 수업 단원)
  3. **조기 종료 방지 버퍼 ($N_{\text{buffer}} = 5$):** 항상 마지막 5문항에 `상` 난이도 버퍼 배치 ($N_{\text{total}} = N_{\text{core}} + 5$)

### 3.4. 핵심/버퍼 분리 평가 및 가중치 업데이트 공식 (IRT + Glicko-2 + 역전파)
1. **구간 분리 원칙:**
   - 진급 판정(`target_mastery`) 및 기본 가중치(`w_concept`, `w_speed`, `w_careless`, `w_stamina`)는 오직 **핵심 구간(`1 ~ N_core`번)**만을 모수로 계산한다. (버퍼 5문항의 `TIME_OUT`은 정상 페이스이므로 감점하지 않음)
   - **버퍼 구간(`N_core+1 ~ N_total`번)**의 결과는 오직 **`w_stretch` 업데이트에만 독점 사용**된다.
2. **난이도 가중 성취도(`Weighted_Score`):**
   - 문항 난이도 배점(`LOW = 1.0`, `MID = 1.5`, `HIGH = 2.2`)을 적용해 성취도를 계산한다.
   - `Weighted_Score = sum(정답 문항 난이도 배점) / sum(핵심 구간 전체 난이도 배점)`
3. **불확실성(`sigma`) 기반 동적 EMA 업데이트:**
   - `New_Weight = (1 - alpha) * Old_Weight + alpha * Weighted_Score` (단, `alpha = 0.5 * sigma`)
   - 예측 오차 20% 미만 시 `sigma = max(0.15, sigma * 0.85)`로 안정화.
   - 예측 성취도 대비 **±20% 이상 벗어나는 결과가 2회 연속** 발생하면 급변(Shock)으로 간주해 `sigma = 0.60`으로 재상승시킨다.
4. **선생님 관찰 기반 역전파 (Teacher-Guided Backprop):**
   - 문항별 세부 태그는 입력하지 않으며, 채점 하단의 **[오늘의 결손 선수 단원 체크박스]**에서 선생님이 체크한 선수 단원($Node_{\text{checked}}$)이 있을 경우 역전파가 발동한다.
   - 현 단원 오답(`X`) 페널티의 **70%를 체크된 선수 단원 숙련도 차감으로 역전파**하고, 현 단원 자체 감점은 **30%만 반영**하여 불필요한 진도 정체를 방지한다.
   - 체크된 선수 단원은 `WeaknessQueue` 최상단(`priority = HIGH`)에 등록되어 다음 시험 복습 구간에 3~4문항 강제 편성된다.

### 3.5. 진도 정체 방지 규칙 (Circuit Breaker)
- 동일 소단원 체류 횟수(`retry_count`)가 학생의 `max_retry_limit`에 도달한 상태에서 핵심 구간 성취도가 `target_mastery - 0.15` 이상이면, 진도 지연을 막기 위해 **조건부 진급(다음 소단원 이동)**을 추천한다.
- 조건부 진급 시 취약 유형은 `WeaknessQueue`에 등록되어 이후 시험 복습 구간에 자동 포함된다.

---

## 4. 개발 및 코드 작성 규칙
- **Structured Outputs:** AI 응답은 반드시 Zod 스키마로 검증 가능한 순수 JSON 형태로 파싱하여 DB에 저장한다.
- **초고속 채점 UX:** 모든 문항은 초기값 `O`(정답)로 세팅되며, 틀린 문항만 클릭/단축키(`1`: O, `2`: X-오답, `3`: T-시간부족, `4`: C-계산실수)로 전환한다. 채점 하단에는 현 진도의 `prerequisite_ids`에 해당하는 선수 단원 체크박스를 자동 노출한다.
- **에러 핸들링:** AI API 호출 실패 시에도 수식 엔진 기반 폴백(Fallback) 처방전이 생성되도록 예외 처리를 구현한다.