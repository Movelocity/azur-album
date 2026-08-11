#!/usr/bin/env bash
# 断言 AGENTS.md 路由表与仓库实际结构一致。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

fail=0

assert_file() {
  if [ ! -f "$1" ]; then
    echo "MISSING reference: $1"
    fail=1
  fi
}

assert_make_target() {
  if ! make -n "$1" >/dev/null 2>&1; then
    echo "MISSING make target: $1"
    fail=1
  fi
}

# references/ 完整性
for ref in dev-bootstrap database cli domain-constraints coding-standards mobile; do
  assert_file "references/${ref}.md"
done

# 路由表引用的 make 目标
for target in dev dev-server dev-web build typecheck service-up up down start mobile-install; do
  assert_make_target "$target"
done

assert_file "packages/mobile/scripts/build-and-install.sh"

# 路由表引用的 pnpm script
for script in db:push; do
  if ! node -e "const s=require('./package.json').scripts; process.exit(s['$script']?0:1)"; then
    echo "MISSING pnpm script: $script"
    fail=1
  fi
done

if [ "$fail" -ne 0 ]; then
  echo "AGENTS.md consistency check failed."
  exit 1
fi

echo "AGENTS.md consistency check passed."
