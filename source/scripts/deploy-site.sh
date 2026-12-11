#!/usr/bin/env bash
# source/dist(빌드 결과)를 저장소 맨 위(GitHub Pages 사이트)로 옮긴다.
# 실제 값이 든 config.js, CNAME, .nojekyll, android-app/, source/, CLAUDE.md 는 건드리지 않는다.
set -euo pipefail
src="$(cd "$(dirname "$0")/.." && pwd)"   # source/
site="$(cd "$src/.." && pwd)"             # 저장소 맨 위
[ -f "$src/dist/index.html" ] || { echo "먼저 source 에서 npm run build 를 해 주세요."; exit 1; }
# 처리방침·약관·삭제 안내에 빈칸({{NAME}} 등)이 남아 있으면 올리지 않는다 → node tools/fill-legal.mjs
if grep -rlE "\{\{[A-Z_]+\}\}" "$src/dist/privacy" "$src/dist/terms" "$src/dist/delete-account" 2>/dev/null; then
  echo "위 파일에 빈칸이 남아 있어요. node tools/fill-legal.mjs 로 채운 뒤 다시 빌드해 주세요."; exit 1
fi
rm -rf "$site/assets" "$site/icons" "$site/index.html" "$site/manifest.webmanifest" "$site/sw.js"
(cd "$src/dist" && tar --exclude=config.js -cf - .) | (cd "$site" && tar -xf -)
echo "사이트 파일을 바꿨어요(config.js 는 그대로). 커밋하고 main 에 올리면 1~2분 뒤 calendar.vizney.com 에 반영돼요."
