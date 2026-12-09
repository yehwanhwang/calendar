# 부부 캘린더 — 작업 안내 (Claude 용)

둘(남편·아내)만 쓰는 캘린더. 두 폰 모두 안드로이드라 **안드로이드 앱**으로 쓰고, 웹(calendar.vizney.com)으로도 열린다.
1단계(일정·일정 방 대화·할 일·알림·메모)는 끝났다. 2단계 원드라이브 사진, 3단계 AI(사진 거르기·일정 제안)는 아직이다.

- 답은 항상 한국어로. 코드·명령·파일 이름은 원문 그대로.
- 사용자가 할 일(카카오·파이어베이스·Apps Script·GitHub 설정)은 번호를 붙여 짧게, 가장 직관적인 방법 하나로 안내한다.
- 화면만 고친 것은 웹 배포로 끝나고 앱을 다시 받을 필요가 없다. 안드로이드 쪽(`android-app/`)을 고쳤을 때만 새 APK 를 받아야 한다. 이 차이를 사용자에게 꼭 구분해서 알린다.

## 저장소 구조

| 경로 | 내용 |
| --- | --- |
| 맨 위 (`index.html`, `assets/`, `icons/`, `sw.js`, `manifest.webmanifest`) | GitHub Pages 로 배포되는 사이트(빌드 결과). 직접 고치지 않는다 |
| `config.js` | 실제 값(Apps Script 웹 앱 URL, 카카오 REST API 키 — 둘 다 공개 값). 배포 때 덮어쓰지 않는다 |
| `CNAME`, `.nojekyll` | calendar.vizney.com 연결 |
| `source/` | 원본. 화면(`src/`, React + TypeScript + Vite), 서버 규칙(`server/`), Apps Script 빌드 결과(`apps-script/Code.gs`), 테스트(`tools/`) |
| `android-app/` | 안드로이드 앱(Capacitor 9). calendar.vizney.com 을 그대로 연다 |
| `.github/workflows/android.yml` | `android-app/**` 가 바뀌어 main 에 올라오면 APK 를 만들어 Releases(`android-N`)에 `calendar.apk` 로 올린다 |
| `ci-logs` 브랜치 | 마지막 앱 빌드 기록(`build.log`). `git fetch origin +refs/heads/ci-logs:refs/remotes/origin/ci-logs` 후 `git show origin/ci-logs:build.log` |

## 개발·테스트·배포

```bash
cd source && npm ci            # 처음 한 번
npm run build                  # tsc + vite → dist/, 그리고 apps-script/Code.gs 다시 만들기
npx vitest run                 # 단위·서버 테스트
npm run serve                  # dist + 가짜 서버(/api, 가짜 카카오 /fake-kakao) 8787 포트
node tools/flow.mjs            # 예시 데이터 화면 흐름 (puppeteer, /usr/bin/google-chrome)
node tools/e2e-sheet.mjs       # 두 폰(남편·아내)으로 실제 규칙 확인
node tools/native-sim.mjs      # 앱 흉내(가짜 window.Capacitor): 카카오톡 로그인, 앱 알림, 알림 눌러 열기
bash scripts/deploy-site.sh    # dist 를 저장소 맨 위로 옮김(config.js 등은 그대로) → 커밋하고 main 에 올리면 배포
```

- 커밋 author: `yehwanhwang <yehwanhwang@users.noreply.github.com>`.
- 이 작업 환경에서 GitHub API 중 Actions·Pages·Secrets 는 막혀 있다. 빌드 결과는 `commits/{sha}/check-runs`, Releases API, `ci-logs` 브랜치로 본다.
- 앱 빌드가 Maven 429 로 실패할 때가 있어 워크플로가 세 번까지 다시 한다.

## 서버 (구글 시트 + Apps Script)

- `source/server/core.js` 가 규칙의 원본. `npm run build` 가 `source/apps-script/Code.gs` 를 만든다.
- 서버를 고치면 사용자가 Code.gs 를 Apps Script 에 통째로 붙여 넣고 **배포 → 배포 관리 → 연필 → 버전: 새 버전 → 배포**(URL 그대로).
- 스크립트 속성: `KAKAO_REST_KEY`, `KAKAO_CLIENT_SECRET`, `SITE_URL`, `FCM_SERVICE_ACCOUNT`(파이어베이스 서비스 계정 JSON), 선택 `KAKAO_APP_ID`(기본 1683142). VAPID 키·REV 는 setup 이 만든다.
- 시트는 탭 8개(members, sessions, categories, events, comments, memos, activity, pushsubs), 열은 id|rev|지움|요약|data(JSON). **시트는 아무와도 공유하지 않는다.**
- 이 작업 환경에서는 script.google.com 에 직접 닿지 않는다. 서버 동작은 `server/test` 의 가짜 Apps Script 와 dev-server 로 확인한다.

## 앱 (android-app/)

- 패키지 `com.vizney.calendar`, `server.url` = https://calendar.vizney.com/ (오프라인이면 `www/offline.html`).
- 네이티브 코드: `KakaoLoginPlugin`(카카오톡 → 안 되면 카카오계정 로그인, 액세스 토큰을 화면에 넘김 → 서버 `loginKakaoToken`), `AppInfoPlugin`(알림 준비 여부·버전). 알림은 `@capacitor/push-notifications` + FCM(채널 `updates`).
- 카카오 네이티브 앱 키는 `android/gradle.properties`, 키 해시 `rIn/o2okwoRaDHpGhPbmfICYT98=`(카카오 콘솔에 등록됨).
- 서명 키 `android/app/release.keystore` 는 암호로 잠겨 있고 암호는 저장소 비밀 값 `ANDROID_KEYSTORE_PASSWORD` 에만 있다. 키를 바꾸면 깔린 앱 위에 업데이트가 안 되고 키 해시도 바뀐다.
- `android/app/google-services.json`(파이어베이스 couple-calendar-d9f2d)은 공개되어도 되는 설정 값이라 저장소에 있다.
- versionCode = Actions 실행 번호. 받는 주소: https://github.com/yehwanhwang/calendar/releases/latest/download/calendar.apk

## 비밀 값

카카오 클라이언트 시크릿, 파이어베이스 서비스 계정 JSON, 서명 키 암호는 **저장소·대화·화면 코드에 절대 넣지 않는다.** 사용자가 Apps Script 스크립트 속성이나 GitHub 비밀 값에 직접 넣도록 안내한다.

## 디자인 규칙

- 흰색·검은색만. 색은 카테고리 막대, 일요일·공휴일 빨강, 지우기 버튼 빨강, 알림 배지 빨강에만.
- 오늘은 숫자를 채운 원(라이트: 검정 원·흰 글씨), 고른 날은 옅은 회색. 달 제목은 `12월`(올해가 아닐 때만 `2027년 1월`).
- 앨범 탭과 일정 방의 사진 자리는 `source/src/lib/features.ts` 의 `SHOW_PHOTOS` 로 숨겨 두었다(2단계에서 켠다).
- 문구는 친근한 해요체.

## 참고 문서

- 기능 명세(Claude 문서): https://claude.ai/artifact/Um7A9N7jRH8GTBA79Gdht1
- 사용자용 배포 순서: `source/README.md`

## 달력 화면·뒤로 버튼 (2026-12-09, 삼성 캘린더처럼)

- 달력이 화면을 채운다. 위 한 줄: `12월` · 오늘(날짜 숫자 상자) · 카테고리(겹친 층 아이콘) · 검색 · 설정. 달 넘기기는 옆으로 밀기(마우스 있는 컴퓨터에서만 화살표).
- 고른 날 일정은 아래 시트(`DaySheet`): 평소엔 날짜·요약 한 줄, 같은 날을 한 번 더 누르거나 위로 끌면 펼쳐지고 달력은 숫자+점으로 줄어든다. `+` 는 시트 오른쪽. 일정 저장·삭제 후 돌아오거나 `/?d=` 로 열면 펼친다.
- 주 칸 높이에 맞춰 막대 줄 수를 정한다(`ResizeObserver`).
- 뒤로 버튼: `@capacitor/app`(android-app) + `source/src/lib/backstack.ts`. 열린 시트·확인 창·펼친 목록 → 앞 화면 → 달력 → 두 번 누르면 `minimizeApp`. 시트·창을 새로 만들면 `useBackClose(열림, 닫기)` 를 붙인다. 웹에서는 Esc 로 닫힌다.
- 느림 대책: 사본이 있으면 서버 `me` 를 기다리지 않고 바로 연다(뒤에서 확인). `backdrop-filter` 는 쓰지 않는다(안드로이드 WebView 에서 무겁다).
- 앱 안에서는 서비스 워커를 쓰지 않는다(Capacitor 가 화면에 넣는 기능이 빠진다).
