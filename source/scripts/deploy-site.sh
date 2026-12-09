#!/usr/bin/env bash
# source/dist(빌드 결과)를 저장소 맨 위(GitHub Pages 사이트)로 옮긴다.
# 실제 값이 든 config.js, CNAME, .nojekyll, android-app/, source/, CLAUDE.md 는 건드리지 않는다.
set -euo pipefail
src="$(cd "$(dirname "$0")/.." && pwd)"   # source/
site="$(cd "$src/.." && pwd)"             # 저장소 맨 위
[ -f "$src/dist/index.html" ] || { echo "먼저 source 에서 npm run build 를 해 주세요."; exit 1; }
rm -rf "$site/assets" "$site/icons" "$site/index.html" "$site/manifest.webmanifest" "$site/sw.js"
(cd "$src/dist" && tar --exclude=config.js -cf - .) | (cd "$site" && tar -xf -)
echo "사이트 파일을 바꿨어요(config.js 는 그대로). 커밋하고 main 에 올리면 1~2분 뒤 calendar.vizney.com 에 반영돼요."
