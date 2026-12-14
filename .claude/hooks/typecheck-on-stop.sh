#!/bin/bash
# Stop 훅: Claude가 작업을 끝내려 할 때 타입 검사를 실행한다.
# 실패하면 exit 2로 오류를 Claude에게 돌려줘서 계속 고치게 한다.
# (CLAUDE.md §2-2 검증 규칙을 시스템이 강제)

input=$(cat)

# 이미 이 훅 때문에 다시 작업 중이면 한 번 더 막지 않는다 (무한 반복 방지)
if printf '%s' "$input" | grep -q '"stop_hook_active"[[:space:]]*:[[:space:]]*true'; then
  exit 0
fi

cd "${CLAUDE_PROJECT_DIR:-$(dirname "$0")/../..}" || exit 0

# 커밋되지 않은 TypeScript 변경이 없으면 (대화만 한 경우 등) 건너뛴다
if [ -z "$(git status --porcelain -- '*.ts' '*.tsx' 2>/dev/null)" ]; then
  exit 0
fi

if ! output=$(npm run --silent typecheck 2>&1); then
  {
    echo "타입 검사(npm run typecheck)가 실패했습니다. 작업을 끝내기 전에 아래 오류를 고치세요 (CLAUDE.md §2-2):"
    printf '%s\n' "$output" | tail -40
  } >&2
  exit 2
fi
exit 0
