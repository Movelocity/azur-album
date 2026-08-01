#!/usr/bin/env bash
# 环境预检：在任何开发/构建命令前运行，短路缺失项，避免多轮试探。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

fail=0

check() {
  if ! eval "$2" >/dev/null 2>&1; then
    echo "FAIL: $1"
    fail=1
  else
    echo "OK:   $1"
  fi
}

check "Node.js >= 20" "node -e \"process.exit(Number(process.versions.node.split('.')[0]) >= 20 ? 0 : 1)\""
check "pnpm installed" "command -v pnpm"
check "Docker available" "command -v docker"
check "Docker daemon running" "docker info"
check ".env exists" "test -f .env"
check "node_modules exists (run: pnpm install)" "test -d node_modules"

if [ "$fail" -ne 0 ]; then
  echo
  echo "Preflight failed. Fix the items above, then retry."
  echo "Bootstrap: pnpm install && make service-up && pnpm db:push"
  exit 1
fi

echo "Preflight passed."
