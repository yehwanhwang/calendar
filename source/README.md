# 캘린더: 화면과 서버

혼자 쓰거나 한 사람과 함께 쓰는 캘린더. 웹(calendar.vizney.com)과 안드로이드 앱(`native-app/`)이 같은 서버를 쓴다.
기능마다 정한 것과 까닭은 저장소 맨 위 `CLAUDE.md` 에 있다. 여기에는 구성과 돌리는 법만 적는다.

## 구성

| 부분 | 쓰는 것 |
| --- | --- |
| 웹 화면 | React + TypeScript + Vite (`src/`). 빌드 결과를 저장소 맨 위에 두면 GitHub Pages 가 보여 준다 |
| 서버 | 클라우드플레어 Workers + Durable Objects (`server/` 규칙, `cloudflare/` 일꾼) |
| 사진·PDF·동영상 | 클라우드플레어 R2. 올릴 때만 Supabase Storage 서울을 거친다 |
| 앱 | Kotlin + Jetpack Compose (`../native-app/`). GitHub Actions 가 APK 를 만들어 Releases 에 올린다 |
| 로그인 | 카카오 (이름과 프로필만) |
| 폰 알림 | 앱은 파이어베이스(FCM), 웹은 웹 푸시. 미리 알림은 폰이 스스로 울린다 |

## 폴더

| 경로 | 내용 |
| --- | --- |
| `src/` | 웹 화면. `src/lib/` 의 규칙 파일은 서버도 같이 쓴다 |
| `server/` | 서버 규칙과 테스트. `features/` 는 덧붙인 기능 |
| `cloudflare/` | 일꾼 `worker.js` 와 설정 |
| `scripts/` | 사이트로 옮기기(`deploy-site.sh`), 내 컴퓨터에서 돌리기(`dev-server.mjs`) |
| `tools/` | 크롬으로 화면 흐름을 확인하는 검사 |

맨 위 `config.js` 의 주소가 비어 있으면 예시 데이터로 도는 미리보기가 된다.

## 개발

```sh
npm ci
npm run dev      # 미리보기 (예시 데이터)
npm run build    # 타입 검사 + dist 만들기
npm run serve    # dist + 진짜 서버 규칙: http://localhost:8787 (카카오 대신 테스트 사용자, 끄면 데이터 사라짐)
npm test         # 단위·서버 테스트
```

## 배포

- **웹**: `npm run build` → `bash scripts/deploy-site.sh` → 커밋해서 main 에 올린다. 1~2분 뒤 반영된다. `웹 검사` 워크플로가 올려 둔 파일이 `source/` 와 같은지 본다.
- **서버**: `server/`, `cloudflare/`, `src/lib/` 가 main 에 올라오면 `서버(클라우드플레어)` 워크플로가 테스트하고 배포한다.
- **앱**: `native-app/` 이 main 에 올라오면 `네이티브 앱` 워크플로가 정식 APK 를 올린다. 받는 주소는 https://github.com/yehwanhwang/calendar/releases/latest/download/calendar.apk

## 비밀 값

저장소·대화·화면 코드에는 넣지 않는다. 이름만 적는다.

- GitHub 비밀 값: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `ANDROID_KEYSTORE_PASSWORD`, (선택) `PLAY_SERVICE_ACCOUNT_JSON`
- 일꾼 비밀 값(클라우드플레어 → Workers → calendar-api → 설정 → 변수 및 비밀): `KAKAO_CLIENT_SECRET`, `KAKAO_ADMIN_KEY`, `FCM_SERVICE_ACCOUNT`, `ANTHROPIC_API_KEY`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`

카카오 로그인 오류 `KOE006` 은 리다이렉트 URI 가 `https://calendar.vizney.com/` 과 한 글자라도 다른 것, `KOE010` 은 클라이언트 시크릿이 틀린 것이다.
