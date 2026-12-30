# 캘린더 — 작업 안내 (Claude 용)

혼자 쓰거나 한 사람과 함께 쓰는 캘린더(처음엔 부부 둘만 쓰던 것을 2026-12-12 다른 커플도, 2026-12-18 혼자서도 쓰기 좋게, 함께 쓸 때는 연인·친구·가족 누구든 둘이 쓰게 넓혔다). 두 폰 모두 안드로이드라 **안드로이드 앱**으로 쓰고, 웹(calendar.vizney.com)으로도 열린다.
1단계(일정·일정 방 대화·할 일·알림·메모)는 끝났다. 앨범 대신 **사진 일기**(일기 탭)가 들어갔다(사진은 구글 드라이브). 일정 방 사진 자동 모음, 3단계 AI(사진 거르기·일정 제안)는 아직이다.

- 답은 항상 한국어로. 코드·명령·파일 이름은 원문 그대로.
- 사용자가 할 일(카카오·파이어베이스·Apps Script·GitHub 설정)은 번호를 붙여 짧게, 가장 직관적인 방법 하나로 안내한다.
- 화면만 고친 것은 웹 배포로 끝나고 앱을 다시 받을 필요가 없다. 안드로이드 쪽(`android-app/`)을 고쳤을 때만 새 APK 를 받아야 한다. 이 차이를 사용자에게 꼭 구분해서 알린다.

## 두 사람 누구나 (2026-12-12 커플, 2026-12-18 관계 자유)

- **혼자서도 쓰기 좋은 캘린더**(2026-12-18 사용자: "커플 아닌 친구·가족도 쓰게 하는 게 포인트가 아니라 그냥 혼자서도 쓰기 좋은 달력으로"). 함께 쓰기는 선택이다. 기능·문구는 혼자 쓰는 사람 기준으로 먼저 본다. '새 캘린더 만들기'는 초대 화면 없이 바로 달력으로 간다(초대는 설정 → 함께 쓸 사람 초대하기). 혼자인지는 웹 `useStore().alone`, 앱 `rememberAlone(s)`(서버 `me.couple.full`, 모르면 상대 줄 유무).
  - 기본 카테고리(사용자 "혼자 쓰는데 본인 이름의 카테고리가 필요하겠어?"): 새 캘린더는 `일정`(`SOLO_CATEGORY`, 만든 사람 것) 하나 + 숨은 할 일. 두 번째 사람이 들어올 때 서버 `addMember` 가 그 `일정`을 먼저 쓰던 사람 이름으로 바꾸고(이름을 고쳤으면 그대로) `함께`(`togetherCategory`)와 들어온 사람 이름 카테고리를 만든다. 혼자 만든 새 카테고리는 내 것(owner = 내 자리).
  - 일정 카테고리가 하나뿐이면(웹 `oneCategory`, 앱 `Snapshot.oneCategory`) 카테고리를 드러내지 않는다: 편집 화면 카테고리 줄, 하루 목록·일정 방의 카테고리 이름, 달력 위 카테고리 단추.
  - **할 일은 카테고리로 보이지 않는다**(사용자 "할 일 카테고리도 일자별로 입력하는데 여기에 필요 없지 않아?", 앱은 원래 그랬고 웹도 맞춤): 설정 목록·일정 편집·카테고리 고르기·가리기·카테고리 '모양'에서 뺐다. 날짜 시트의 할 일 카드로만 쓴다. 할 일 카테고리가 없으면 처음 적을 때 숨은 카테고리를 만든다(웹 `store.tsx` `addTodo`, 앱 `Repo.addTodo`).
  - 혼자일 때 숨기는 것: 카테고리의 '누구 일정'·'상대에게 알림', '둘 다 쉬는 날'(앱), '상대 할 일도 보기'(앱), 메모·하루 목록의 내 이름, 탭 달력 한 마디의 이름('출근'만), '두 사람이 같이 봐요'·'둘에게 같게 보여요' 같은 문구. 알림 받기는 'AI가 남긴 말'·'아침 브리핑·기념일' 둘만 고른다(`NOTIFY_ITEMS_SOLO`, 앱 `Notify.SOLO_ITEMS`, 묶음 키는 talk·suggest 그대로).
  - **알림 탭은 혼자여도 그대로 둔다**(사용자 "알림탭 유지하고 내가 일정을 추가했어요 말고 ai로 브리핑 같은 알림을 주자". 처음엔 숨겼다가 되돌림). 혼자일 때는 내가 한 일을 빼고 AI 가 남긴 것만 보인다(아래 '아침 브리핑 · 알림 탭의 AI 기록').
  - 혼자일 때 일정 방 아래 칸은 대화가 아니라 메모와 AI 에게 묻는 자리다(입력 칸 'AI 에게 묻거나 메모 남기기', AI 를 껐으면 '메모 남기기').
  - 서버: 사람이 한 일의 알림은 `queuePush(actor, …)`(상대에게), AI 말·기념일처럼 사람이 한 일이 아닌 알림은 `pushTo(member, …)`(혼자 쓰는 사람에게도 간다). 미리 챙겨요 cron·기념일 cron 은 한 사람만 있어도 돈다. 혼자면 AI 안내문에 한 줄을 덧붙여(`prep.js` 의 `SOLO_TONE`·`SOLO_JUDGE`, `ideasPrompt({ solo })`) '두 분' 대신 한 사람에게 말하고, 혼자 남긴 말은 메모이거나 AI 에게 묻는 말로 본다. 당일 축하 문구도 혼자용(`reminderText(a, plan, solo, mine)`).
- 2026-12-18 사용자: "앱 이름 캘린더로 바꾸고 커플 아니어도 쓸 수 있게" → 인원은 **두 사람 그대로**(사용자 선택), 관계는 자유. 화면·알림·AI 안내문에 커플·연인·데이트를 전제하지 않는다. 상대를 이름 없이 부를 때는 '짝' 대신 **'상대방'**(받침이 있어 '이·과·은'이 그대로 붙는다), 초대는 '함께 쓸 사람 초대하기', 해제는 '연결 해제'. AI 안내문은 '두 사람(연인·부부·친구·가족 등)', 데이트 대신 '함께 할 일'. 앱 '다가오는 날'의 결혼기념일·사귄 날 버튼은 '기념일 넣기' 하나(종류는 저장할 때 제목으로 짐작). 옛 기념일 종류 값(dating·wedding)과 서버 자리 값은 그대로.
- 화면에 남편·아내를 쓰지 않는다. 서버의 자리 값 `role`(새 서버 `a`=만든 사람/`b`=들어온 사람, 예전 `husband`/`wife`)은 화면에 안 보이고 이름으로만 보인다. 카테고리 '누구 일정'은 `ownerLabel()`(함께/나/상대 이름), 상대를 부를 때는 `partnerCall()`(이름+님, 아직 없으면 '상대방'). 사람 동그라미는 흑백(나 검정, 상대 테두리).
- 서비스 이름은 한 곳: 웹 `source/src/lib/brand.ts` 의 `BRAND_NAME`(index.html·manifest·sw.js 의 `%BRAND_NAME%` 은 vite.config.ts 가 빌드 때 채움), 앱 `native-app/app/build.gradle.kts` 의 `brandName`(앱 이름·`Brand.kt`). 지금 이름은 '캘린더'(2026-12-18 사용자, 그전 '커플 캘린더'). 바꿀 때는 둘 다 바꾼다. 옛 앱 `android-app/` 의 '부부 캘린더'는 쓰지 않는 앱이라 그대로 둔다.
- 처음 화면: 소개 세 줄 + 카카오로 시작 → '어떻게 시작할까요?'(새 캘린더 만들기 / 초대 코드로 들어가기) → 함께 쓸 사람 초대(`/#/invite`, 코드 복사·보내기). 초대 링크는 `calendar.vizney.com/?invite=코드`(카카오톡 안 화면에서 크롬으로 넘어가도 남도록 `#` 뒤가 아니라 `?` 뒤. `pendingInvite()` 가 이 기기에 하루 적어 둔다).
- 서버 약속은 프로젝트 파일 `multi-couple/api.md`(createCouple·joinCouple·newInviteCode·leaveCouple·restoreCouple·exportData·deleteAccount). 화면은 `me` 답에 `couple`·`ended` 가 있으면 여러 커플 서버로 보고(`coupleInfo().multi`) 초대·연결 해제·계정 삭제를 보인다. 예전 서버(Apps Script)에서는 그 메뉴를 숨기고 `join` 으로 남은 자리에 들어가며, 두 자리가 다 찼으면 '아직 준비하고 있어요'를 보인다.
- 아직 꺼 둔 것(`brand.ts`·`Brand.kt` 의 상수): `LEGAL_PAGES_LIVE`(이용약관·개인정보처리방침 페이지를 사이트에 올리면 true → 동의 문구·링크가 보임), `STORE_LIVE`(플레이 스토어에 공개하면 true → '앱 받기'·초대 문구가 스토어 주소로).
- 미리보기 예시 두 사람은 지우(a)·하늘(b), 저장 키 `couple-calendar-demo-v11`.
- 부르는 이름(2026-12-16 사용자 '황예환 출근 말고 예환 출근', '애칭 설정도'): 카카오 이름이 '황예환'처럼 성까지 붙어 오면 서버가 성을 빼고 저장한다(`src/lib/names.ts` 의 `givenName`, 흔한 성 + 두 글자·두 글자 성 + 두 글자만, '곰돌이' 같은 별명은 그대로). 예전 사람은 `me` 때 디렉터리 `shortenNames` 가 한 번 바꾸고 커플 저장소 `rename` 이 사람 줄과 그 이름을 딴 카테고리를 같이 바꾼다(옛 앱도 동기화로 받음). 설정에서 이름을 누르면 애칭으로 바꾼다(`saveName`, 디렉터리 함수). 직접 정한 이름은 `nameSet` 이라 다시 줄이지 않는다.

## 저장소 구조

| 경로 | 내용 |
| --- | --- |
| 맨 위 (`index.html`, `assets/`, `icons/`, `sw.js`, `manifest.webmanifest`) | GitHub Pages 로 배포되는 사이트(빌드 결과). 직접 고치지 않는다 |
| `config.js` | 실제 값(서버 주소, 카카오 REST API 키 — 둘 다 공개 값). 배포 때 덮어쓰지 않는다 |
| `CNAME`, `.nojekyll` | calendar.vizney.com 연결 |
| `source/` | 원본. 화면(`src/`, React + TypeScript + Vite), 서버 규칙(`server/`), Apps Script 빌드 결과(`apps-script/Code.gs`), 테스트(`tools/`) |
| `android-app/` | 안드로이드 앱(Capacitor 9). calendar.vizney.com 을 그대로 연다 |
| `.github/workflows/android.yml` | 옛 앱. `android-app/**` 가 바뀌어 main 에 올라오면 APK 를 만들어 Releases(`android-N`)에 `calendar.apk` 로 올린다(그러면 Latest 가 옛 앱이 되니 건드리지 않는다) |
| `ci-logs` 브랜치 | 마지막 앱 빌드 기록(`build.log`). `git fetch origin +refs/heads/ci-logs:refs/remotes/origin/ci-logs` 후 `git show origin/ci-logs:build.log` |

## 개발·테스트·배포

```bash
cd source && npm ci            # 처음 한 번
npm run build                  # tsc + vite → dist/, 그리고 apps-script/Code.gs 다시 만들기
npx vitest run                 # 단위·서버 테스트
npm run serve                  # dist + 가짜 서버(/api, 가짜 카카오 /fake-kakao) 8787 포트
node tools/flow.mjs            # 예시 데이터 화면 흐름 (puppeteer, /usr/bin/google-chrome). 2026-12-18 기준 옛 화면에 맞춰져 있어 여러 곳이 실패한다(손봐야 함). 아래 셋을 본다
node tools/e2e-sheet.mjs       # 두 폰(지우·하늘)으로 실제 규칙 확인: 캘린더 만들기 → 초대 코드로 들어가기
node tools/native-sim.mjs      # 앱 흉내(가짜 window.Capacitor): 카카오톡 로그인, 앱 알림, 알림 눌러 열기
bash scripts/deploy-site.sh    # dist 를 저장소 맨 위로 옮김(config.js 등은 그대로) → 커밋하고 main 에 올리면 배포
```

- 커밋 author: `yehwanhwang <yehwanhwang@users.noreply.github.com>`.
- 이 작업 환경에서 GitHub API 중 Actions·Pages·Secrets 는 막혀 있다. 빌드 결과는 `commits/{sha}/check-runs`, Releases API, `ci-logs` 브랜치로 본다.
- 앱 빌드가 Maven 429 로 실패할 때가 있어 워크플로가 세 번까지 다시 한다. 카카오 저장소(`devrepo.kakao.com`)가 GitHub 에서만 시간 초과로 안 열릴 때도 있어(2026-12-26), 카카오 SDK 버전을 고정하고 받은 부품을 캐시해 둔다.

## 서버 (클라우드플레어, 여러 커플) — 2026-12-12 옮김

- 2026-12-12 15:24 옛 서버(구글 시트 + Apps Script)에서 옮겼다(일정 8·일기 4·사진 14·세션 4). 웹 `config.js` 의 `apiUrl` 과 앱 `native-app/gradle.properties` 의 `API_URL` 은 `https://calendar-api.yehwan-hwang.workers.dev/`. 새 서버를 쓰는 첫 앱은 `native-34`.
- 옛 Apps Script 는 읽기 전용(스크립트 속성 `MOVED_TO`)으로 남겨 둔 백업이다. 한동안 문제없으면 아래 '옛 서버' 절과 `core.js`·`gas-entry.js`·`apps-script/` 를 지운다.
- `source/server/directory.js`: 로그인·세션·사용자·커플 목록·초대 코드(디렉터리 Durable Object 하나). `couple.js`: 커플 하나의 규칙(커플마다 Durable Object 하나, SQLite). `service.js`: 요청 나누기. `features/`: 덧붙인 기능(파일 하나 + `features/index.js` 한 줄).
- `source/cloudflare/`: 일꾼(`worker.js`, 이름 `calendar-api`), 사진은 R2 버킷 `calendar-photos` 의 `c/{커플 id}/{파일 id}`, cron 은 `CRONS`.
- 요청 형식은 옛 서버와 같다(`POST {fn, p, token}`). 역할은 `a`(만든 사람)/`b`(들어온 사람), 카테고리 owner 는 `both|a|b`.
- 서버 약속: 프로젝트 파일 `multi-couple/api.md`, 기능 붙이기: `multi-couple/extending.md`.
- 배포: `.github/workflows/server.yml` 이 main·multi-couple 에서 테스트 후 `wrangler deploy`(비밀 값 `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`). 기록은 `ci-logs-server` 브랜치의 `deploy.log`(배포 주소 포함).
- 일꾼 비밀 값(대시보드 → Workers → calendar-api → 설정 → 변수 및 비밀): `KAKAO_CLIENT_SECRET`, `KAKAO_ADMIN_KEY`(계정 삭제 때 카카오 연결 끊기), `FCM_SERVICE_ACCOUNT`, `MIGRATE_KEY`(옮기기용). 공개 값은 `wrangler.jsonc` 의 `vars`.
- 옮기기: 옛 Apps Script 에 스크립트 속성 `NEW_SERVER_URL`, `MIGRATE_KEY` 를 넣고 `migrateToCloudflare` 실행(옛 서버는 읽기 전용이 되고, 데이터·세션·알림 주소·사진을 같은 id 로 옮긴다. 사진이 많으면 여러 번 실행).
- 옮긴 뒤 옛 앱이 옛 서버에 더 저장한 것: 같은 곳에서 `migrateMissing` 실행(메뉴 '빠진 것 더 옮기기'). 새 서버에 없는 id 만 넣고(있거나 지운 줄은 그대로), 모든 줄 번호를 옛 번호보다 올려 옛 번호를 든 기기도 다 받게 한다. 일꾼 `/admin/import-missing`. 2026-12-12 옮긴 뒤 Apps Script 를 새 버전으로 배포하지 않아 옛 앱 저장이 계속 받아졌다 → 옮길 때는 꼭 배포까지.
- 확인: `cd source && npx vitest run server`, `cd source/cloudflare && npx wrangler dev --port 8799`(로컬, 카카오 로그인 대신 `/admin/import` 로 세션을 만든다).

## 옛 서버 (구글 시트 + Apps Script, 2026-12-12 부터 읽기 전용)

- `source/server/core.js` 가 규칙의 원본. `npm run build` 가 `source/apps-script/Code.gs` 를 만든다.
- 서버를 고치면 사용자가 Code.gs 를 Apps Script 에 통째로 붙여 넣고 **배포 → 배포 관리 → 연필 → 버전: 새 버전 → 배포**(URL 그대로).
- 스크립트 속성: `KAKAO_REST_KEY`, `KAKAO_CLIENT_SECRET`, `SITE_URL`, `FCM_SERVICE_ACCOUNT`(파이어베이스 서비스 계정 JSON), 선택 `KAKAO_APP_ID`(기본 1683142). VAPID 키·REV 는 setup 이 만든다.
- 시트는 탭 9개(members, sessions, categories, events, comments, memos, activity, pushsubs, diary), 열은 id|rev|지움|요약|data(JSON). 없는 탭은 처음 쓸 때 만든다. **시트는 아무와도 공유하지 않는다.**
- 이 작업 환경에서는 script.google.com 에 직접 닿지 않는다. 서버 동작은 `server/test` 의 가짜 Apps Script 와 dev-server 로 확인한다.

## 앱 (android-app/)

- 패키지 `com.vizney.calendar`, `server.url` = https://calendar.vizney.com/ (오프라인이면 `www/offline.html`).
- 네이티브 코드: `KakaoLoginPlugin`(카카오톡 → 안 되면 카카오계정 로그인, 액세스 토큰을 화면에 넘김 → 서버 `loginKakaoToken`), `AppInfoPlugin`(알림 준비 여부·버전). 알림은 `@capacitor/push-notifications` + FCM(채널 `updates`).
- 카카오 네이티브 앱 키는 `android/gradle.properties`, 키 해시 `rIn/o2okwoRaDHpGhPbmfICYT98=`(카카오 콘솔에 등록됨).
- 서명 키 `android/app/release.keystore` 는 암호로 잠겨 있고 암호는 저장소 비밀 값 `ANDROID_KEYSTORE_PASSWORD` 에만 있다. 키를 바꾸면 깔린 앱 위에 업데이트가 안 되고 키 해시도 바뀐다.
- `android/app/google-services.json`(파이어베이스 couple-calendar-d9f2d)은 공개되어도 되는 설정 값이라 저장소에 있다.
- versionCode = Actions 실행 번호. 받는 주소는 이제 네이티브 앱(아래)이다. 옛 앱 마지막 릴리스는 `android-6`.

## 비밀 값

카카오 클라이언트 시크릿, 파이어베이스 서비스 계정 JSON, 서명 키 암호는 **저장소·대화·화면 코드에 절대 넣지 않는다.** 사용자가 Apps Script 스크립트 속성이나 GitHub 비밀 값에 직접 넣도록 안내한다.

## 디자인 규칙

- 흰색·검은색만. 색은 카테고리 막대, 일요일·공휴일 빨강, 지우기 버튼 빨강, 알림 배지 빨강, 누른 일기 하트 빨강(사용자 요청, 2026-12-10), 달력 칸의 남은 할 일 숫자 빨강과 날짜 스티커(이모지) 색(사용자 요청, 2026-12-12)에만.
- 설정 톱니바퀴는 네 탭 모두 오른쪽 끝 같은 자리. 앱은 탭 머리 줄을 `ui/Components.kt` 의 `TabHeaderRow`·`SettingsBtn` 으로만 만든다(여백 한 곳). 웹은 `.cal-head` 를 `.nav` 와 같은 44px 줄·오른쪽 8px 로 맞춘다.
- 오늘은 숫자를 채운 원(라이트: 검정 원·흰 글씨), 고른 날은 옅은 회색. 달 제목은 `12월`(올해가 아닐 때만 `2027년 1월`).
- 일정 방의 '사진·동영상' 자동 모음 자리는 `source/src/lib/features.ts` 의 `SHOW_PHOTOS` 로 숨겨 두었다(대화에 직접 올리는 사진과는 다르다).
- 앱 날짜·시각 고르기 창은 `ui/Pickers.kt` 의 `DayPickerDialog`·`ClockPickerDialog` 로만 연다(2026-12-22 사용자 '팝업창이 배경과 구분이 안 돼 확인 안 누르고 밑에 저장을 누르게 돼'). 다크에서 창 바탕은 한 단계 밝은 `p.raised`, 뒤는 더 어둡게, '확인'은 채운 버튼. 창 밖을 눌러도 닫히지 않는다(고른 날짜가 말없이 사라지지 않게).
- 아래 탭은 이름 글자 없이 아이콘만(2026-12-24 사용자 "밑에 메뉴에 이름 텍스트 빼고 아이콘만 둘까?" → 시안 C, 프로젝트 파일 `tab-icon-only/`). 고른 탭은 아이콘 속을 채운다. 일기 = 하트 공책(사진 그림은 앨범처럼 보여서), 메모 = 모서리를 접은 쪽지(글 적힌 종이는 일기처럼 보여서). 대화는 반짝임이 왼쪽 위(오른쪽 위에 뜨는 알림 숫자가 반짝임을 가려서, 같은 날 사용자). 모양은 웹 `components/ui.tsx` 의 `TAB_SHAPES`, 앱 `Ic.tabCalendar`·`tabDiary`·`tabTalk`·`tabMemo` 두 곳을 같게. 이름은 화면 읽어 주기용으로만 남긴다. 앱 메뉴 높이 56dp, 가운데 + 44dp. 넓은 화면 왼쪽 메뉴는 같은 아이콘에 이름을 그대로 둔다.
- 문구는 친근한 해요체.
- 앱 아이콘(2026-12-16 사용자 선택): 먹색 그러데이션 바탕 + 흰 카드 한 장 + 먹색 하트와 달력 고리 두 개. 비상연락망(family-sos)과 같은 틀로 카드 안 기호만 다른 세트. 원본은 `native-app/art/icon-calendar.svg` 하나, `python3 native-app/tools/gen-icons.py` 로 웹 아이콘(`source/public/icons/`)과 앱 mipmap(적응형 바탕·앞그림 두 겹)을 만든다.

## 참고 문서

- 기능 명세(Claude 문서): https://claude.ai/artifact/Um7A9N7jRH8GTBA79Gdht1
- 사용자용 배포 순서: `source/README.md`

## 달력 화면·뒤로 버튼 (2026-12-09, 삼성 캘린더처럼)

- 달력이 화면을 채운다. 위 한 줄: `12월` · 오늘(날짜 숫자 상자) · 카테고리(겹친 층 아이콘) · 검색 · 설정. 달 넘기기는 옆으로 밀기(마우스 있는 컴퓨터에서만 화살표). 그 아래(탭 줄이 있으면 탭 줄 위, 어느 탭에서나) **기념일 띠**(2026-12-13, 시안 A 테두리 띠: 하트·이름·날짜·D-day, 가까운 5개가 4초마다 위로 넘어감, 오늘이 기념일이면 고정, 같은 날 두 생일은 '둘의 생일'). 띠를 누르면 기념일 목록이 먼저 열린다(앱 `ui/AnniversaryBand.kt` → `Screen.Anniversaries`, 웹 `AnniversaryTicker` → `AnniversaryListSheet`).
- 일정도 할 일도 없는 빈 날을 누르면 바로 그 날짜로 일정 만들기(`/new?date=`), 일정이 있는 날은 고르기·시트 펼치기.
- 일정 화면 위 `복사` → `/new?copy=id&date=그날`: 내용 그대로 새 id(준비물 체크 풀림), 저장하면 달력의 새 날짜로(`goHome`).
- 고른 날 일정은 아래 시트(`DaySheet`): 평소엔 날짜·요약 한 줄, 같은 날을 한 번 더 누르거나 위로 끌면 펼쳐지고 달력은 숫자+점으로 줄어든다. `+` 는 시트 오른쪽. 일정 저장·삭제 후 돌아오거나 `/?d=` 로 열면 펼친다.
- 주 칸 높이에 맞춰 막대 줄 수를 정한다(`ResizeObserver`).
- 뒤로 버튼: `@capacitor/app`(android-app) + `source/src/lib/backstack.ts`. 열린 시트·확인 창·펼친 목록 → 앞 화면 → 달력 → 두 번 누르면 `minimizeApp`. 시트·창을 새로 만들면 `useBackClose(열림, 닫기)` 를 붙인다. 웹에서는 Esc 로 닫힌다.
- 느림 대책: 사본이 있으면 서버 `me` 를 기다리지 않고 바로 연다(뒤에서 확인). `backdrop-filter` 는 쓰지 않는다(안드로이드 WebView 에서 무겁다).
- 앱 안에서는 서비스 워커를 쓰지 않는다(Capacitor 가 화면에 넣는 기능이 빠진다).

## 넓은 화면 웹 (2026-12-18)

- 사용자 말 "웹 버전이 모바일 화면으로 되어 있을 필요가 없어. 브라우저 사이즈에 맞게." 창이 900px 이상이면(`src/lib/wide.ts` 의 `WIDE_QUERY`, `useWide`) 왼쪽 메뉴 + 가운데 + 오른쪽 패널(시안 A, 프로젝트 파일 `wide-web/`). 그보다 좁으면(폰·앱·좁은 창) 예전 폰 화면 그대로라 앱(APK)과는 상관없다.
- 왼쪽 메뉴(`App.tsx` 의 `WideNav`): 서비스 이름 · 새 일정 · 일정·일기·알림·메모 · 아래에 검색·설정·두 사람. 900~1279px 은 아이콘 줄(76px).
- 일정 탭(`WideRoutes` → `CalendarView wide panel`): 큰 달력 + 오른쪽 패널. 날짜를 한 번 누르면 고르기만 하고(빈 날도) 패널에 그날 목록(`DayPanel`: 할 일 카드·일정 줄·'이 날에 일정 추가'), 두 번 누르면 새 일정. `/event`·`/edit`·`/new` 는 달력을 그대로 두고 패널 안에 연다(일정 방은 Esc 로 닫힘, 편집은 Esc 로 안 닫힘). 패널은 `transform` 이 있어 안의 fixed(편집 아래 버튼·시트)가 패널 안에 머문다.
- 달력 칸: 숫자 왼쪽 위, 공휴일 이름 옆에, 고른 날은 칸 전체를 옅게. 막대는 크게(`WIDE_BAR_TOP`·`WIDE_BAR_H`), 하루짜리 시간 일정은 바탕 없이 점 + 시각 + 제목(1279px 이하는 시각 뺌). 기념일 띠는 머리 줄 안.
- 나머지 탭은 가운데 칸(최대 720px, 일기 560px), 아래 시트는 가운데 창으로. 확인: `node tools/flow-wide.mjs`.

## 사진 일기 (2026-12-10, 앨범 탭 대신)

- 탭 이름 `일기`, 주소 `/#/diary`(`/#/album` 도 여기로). 인스타처럼 날짜순 피드: 사진 여러 장(옆으로 넘김, 대표 사진 비율 0.8~1.91) + 글, 하트(누르면 빨강)·댓글. 본문은 인스타처럼 `이름(굵게) 내용`. 댓글은 본문과 이어 보이지 않게(2026-12-17 사용자 '댓글이 댓글 같지 않아', 시안 B) 본문과 띄우고 한 단계 작은 글씨에 작은 프사 동그라미를 앞에 붙인다. 피드는 최근 댓글 2개만(두 줄까지), '모두 보기'로 펼치면 프사·시간·지우기. 글 아래 '6시간 전'. 쓴 사람만 고치고 지운다. 사진을 누르면 검은 바탕 크게 보기.
- 앱에서 사진 여러 장 고르기(일기·일정 대화·캡처→일정)는 늘 `ui/Components.kt` 의 `orderedPhotos(남은 장수)` 로 연다(2026-12-26 사용자 '카톡처럼 1,2,3 번호 붙으면서'). 폰의 사진 선택 창이 누른 순서대로 번호를 붙이고 그 순서로 돌려준다(권한 필요 없음). 웹은 브라우저의 파일 고르기 창이라 번호를 붙일 수 없고, 브라우저가 준 순서대로 올린다.
- 사진은 화면(`src/lib/photos.ts`)에서 줄여 올린다: 큰 것 긴 변 2560px JPEG 0.9, 작은 것 1080px 0.82. 첫 사진 EXIF 찍은 날을 날짜 기본값으로.
- **사진 올리기 속도**(2026-12-26 사용자 "사진 업로드가 엄청 느리고 인터넷 연결이 느리다고 떠"): 한국에서 보낸 요청이 미국(colo LAX, 왕복 약 150ms)을 거치는데 한 장씩 차례로, base64 로 부풀려(+33%) 보냈고 한 번 끊기면 전부 처음부터였다. 이제 (1) 사진 한 벌을 원본 그대로 `POST /photo`(`Authorization: Bearer 토큰`, 본문 JPEG → `{ ok, data: { id } }`, `server/photo-upload.js`)로, 세션만 확인하고 일꾼이 바로 R2 에 넣는다. (2) 세 장씩 나란히 올리되 결과는 고른 순서. (3) 일기는 고르자마자 올리기 시작하고, 빼거나 그만두면 `dropPhotos` 로 치운다(어디든 붙은 사진은 안 지움). (4) 끊기면 그 한 벌만 두 번까지 다시, 그래도 안 되면 남은 사진만 이어서 올린다. 사진 크기·화질은 그대로. 공통 규칙은 웹 `src/lib/uploads.ts`, 앱 `domain/Uploads.kt`·`data/PhotoUploads.kt`. 서버에 새 길이 없으면(`bad_request`) 예전 `uploadPhoto` 로 올린다. 확인: `node tools/flow-upload.mjs dist 사진…`(왕복 150ms·업로드 10Mbps 흉내).
- **사진은 서울에서 받는다**(2026-12-26 사용자 "왜 미국으로 가는거야? 한국 서버로 하자." → "다른 무료 한국 서버는 없어?" → 카드에서 'Supabase 서울 (무료)'). `*.workers.dev` 는 한국에서 보내도 미국(LAX)으로 들어가고 유료 요금제로도 보장되지 않는다. 그래서 큰 파일만 Supabase Storage 서울(왕복 약 20ms, 버킷 `calendar-inbox`)에서 먼저 받고 일꾼이 R2 로 옮긴 뒤 비운다. 보관은 지금처럼 R2.
  - 서버 `server/seoul.js`: `POST /photo/seoul?n=`(올리기 주소 여러 개, 파일 id 는 서버가 정함) → 화면이 그 주소로 JPEG 을 `PUT` → `POST /photo/seoul/done { ids }`(답을 먼저 주고 뒤에서 옮김). 옮기기 전에 누가 보면 `withSeoul` 이 그 자리에서 옮겨 보이고, 하루 두 번 cron `sweepSeoul` 이 남은 것을 옮긴다(무료 프로젝트가 1주 안 쓰면 멈추는 것도 이걸로 막는다). 사진인지·9MB 이하인지는 옮길 때 본다.
  - 화면은 고르기 전에 주소를 미리 받아 둔다(`warmUploads`). 규칙은 웹 `src/lib/tickets.ts`, 앱 `domain/Tickets.kt`(테스트 둘 다). 비밀 값이 없거나, 프로젝트가 멈췄거나, 한도(파일 하나 50MB, 저장 1GB, 내보내기 월 5GB)를 넘으면 저절로 `POST /photo` 로 올린다.
  - 일꾼 비밀 값 `SUPABASE_URL`(대시보드 주소창 주소도 됨)·`SUPABASE_SECRET_KEY`. 맞게 넣었는지는 `https://calendar-api.yehwan-hwang.workers.dev/photo/seoul` 을 열면 보인다. 빨라지는 것은 올릴 때뿐이고 상대가 처음 볼 때는 그대로다. PDF·동영상은 아직 예전 길. 확인: `SEOUL=1 node tools/flow-upload.mjs dist 사진…`(가짜 Supabase `server/fake-supabase.js`).
- 서버(예전 길, 옛 앱이 쓴다): `uploadPhoto`(base64 두 벌 → 파일 id `{f, t}`) → `saveDiary`. `photos`(id 최대 12개, 일기에 붙은 사진만)로 base64 를 받아 Cache Storage `couple-photos-v1` 에 넣어 둔다. 지우거나 뺀 사진은 드라이브 휴지통으로.
- 드라이브 접근은 `gas-entry.js` 의 `drivePhotos`(Drive REST v3 + `ScriptApp.getOAuthToken()`, 권한 `drive.file`). 폴더 id 는 스크립트 속성 `PHOTO_FOLDER`(setup 이 만든다). 테스트는 `server/test/fake-gas.js` 의 `fakeDrive`, dev-server 는 메모리.
- 원드라이브는 개인 계정 앱 등록이 막혀(Azure 계정 필요) 쓰지 않기로 했다.

## 네이티브 앱 (native-app/, 2026-12-11~, PR 6)

- Kotlin + Jetpack Compose 로 새로 만든 앱. 디자인은 '흑백 에디토리얼'(시안 https://claude.ai/artifact/U5szZfeTEnb5ef5mctgBxc). 서버·데이터는 그대로 쓴다.
- 패키지 `com.vizney.calendar`·서명 키가 기존 앱과 같아 깔린 앱 위에 업데이트된다. 카카오 키 해시도 같다.
- `.github/workflows/native-app.yml`: `native-app/**` 가 바뀌면 어느 브랜치든 단위 테스트 → APK·AAB → `native-N` 에 `calendar-native.apk`/`.aab`. main 빌드는 정식 릴리스(Latest, 제목 '캘린더 앱 N')로 `calendar.apk` 도 붙여, 웹의 '앱 받기'·옛 앱의 '새 버전 받기'(`releases/latest/download/calendar.apk`)가 이 앱을 받는다(2026-12-18 전까지는 Latest 가 옛 '부부 캘린더' android-6 이었다). 다른 브랜치는 prerelease '캘린더 앱 미리 보기 N'. 빌드 기록은 `ci-logs-native` 브랜치.
- 이 작업 환경에서는 안드로이드 SDK 를 받을 수 없어(dl.google.com 막힘) 빌드는 CI 로만 확인한다.
- 공휴일·음력 자료: `cd source && node ../native-app/tools/gen-data.mjs`.
- 달력: 아래 하루 일정은 접힌 한 줄 시트. 날짜는 처음 누르면 고르기만(시트가 펼쳐져 있고 빈 날이면 시트를 접음), 고른 빈 날을 다시 누르면 일정 만들기, 고른 일정 있는 날을 다시 누르면 시트 펼치기·접기. 위로 끌어도 펼친다. 공휴일 이름은 흔히 쓰는 이름(크리스마스·신정·삼일절)으로 `gen-data.mjs` 에서 바꾼다. 일정은 옅은 카테고리색 바탕 막대. 일정 복사는 달력에서 여러 날 골라 한 번에.
- 할 일(앱): 카테고리로 보이지 않는다(일정 만들기·설정·카테고리 보기에서 숨김). 날짜 시트를 펼쳐 '할 일 추가'로만 넣는다. 각자 자기 목록(그 날 `createdBy` 가 나인 할 일 일정)에 넣고 체크·지운다(왼쪽으로 밀기). 기본은 내 것만 보이고, 카테고리 보기 시트의 '상대 할 일도 보기'를 켜면 상대 것도 읽기 전용으로 보인다. 이 설정은 서버를 안 바꾸려고 `prefs.hidden` 에 `~partner-todos` 문자열로 둔다. 완료한 할 일은 아래로. 할 일 카테고리가 없으면 앱이 숨은 카테고리를 만든다. '할 일 추가' 칸에서 키보드 완료를 누르면 넣고 칸을 비운 채 키보드를 그대로 둬 다음 할 일을 연달아 쓴다(빈 칸에서 완료 = 키보드 닫기). 그러려면 `LazyColumn` 의 그 칸에 고정 키(`todo-add`)가 있어야 한다(키가 없으면 할 일이 늘 때 칸이 새로 만들어져 키보드가 닫힌다).
- 프로필 사진: 고르면 자르기 화면(`ui/AvatarCropper.kt`, 검은 바탕·동그라미, 끌어 옮기기·두 손가락 확대 최대 6배·두 번 누르면 처음대로)에서 영역을 정한다. 계산은 `domain/AvatarCrop.kt`(단위 테스트 `AvatarCropTest`). 고른 정사각형을 640px·200px 로 `uploadPhoto` 로 올린 `{f, t}` 를 서버 `saveAvatar` 로 members 에 `avatar` 로 붙인다(바꾸거나 빼면 옛 파일은 휴지통). `photos` 는 일기·일정 대화·프로필에 붙은 사진만 꺼내 준다. 웹은 아직 이름 첫 글자만.

## 앱 안에서 업데이트 (2026-12-26)

- 사용자 말 "앱에 업데이트 버튼을 만들어서 깃에 접속해서 받아서 업데이트 하는 방법은 어때? 지금 매번 카톡으로 아내한테 링크 공유하는데 너무 불편해." 새 정식판이 나오면 아래 탭 위에 검은 띠 '새 버전이 나왔어요 [업데이트] X'(`ui/UpdateBar.kt`)가 뜨고, 설정에는 늘 '앱 업데이트' 줄(`OtherScreens.kt` 의 `UpdateRow`, 열 때 바로 확인). 누르면 받아서 안드로이드 설치 창을 연다. X 는 그 버전만 다시 권하지 않는다.
- `data/Updates.kt`: `releases/latest` 가 넘기는 주소의 `native-N` 을 읽어(로그인·API 없이) `1000 + N > versionCode` 면 새 버전. 앱을 보는 동안 한 시간에 한 번. `releases/download/native-N/calendar.apk` 를 `cache/update/` 에 받아 패키지 이름을 확인하고 연다. 규칙은 `domain/AppUpdate.kt`(테스트 `AppUpdateTest`). 그래서 **저장소는 공개, main 빌드가 Latest, 태그 `native-N`, 파일 이름 `calendar.apk`** 를 바꾸면 이 기능이 멈춘다. 다른 브랜치의 시험판은 권하지 않는다.
- 플레이 스토어로 깐 앱에서는 숨긴다. 스토어에 올릴 때는 권한 `REQUEST_INSTALL_PACKAGES` 와 이 기능을 빼야 한다(정책).

## 홈 화면 위젯 (2026-12-30)

- 사용자 말 "위젯을 만들어보자. 달력이랑 투두리스트 있으면 좋겠어." 앱(APK)에만 있다. 시안 A 따로 두 개 / B 하나로 합친 것 / C 작은 한 줄은 프로젝트 파일 `widget/`, 사용자가 A 를 골랐다.
- **달력**(`MonthWidget`, 처음 4×4칸): 일정 달력과 같은 막대·스티커·빨간 할 일 숫자. 탭 달력·가린 카테고리는 안 보인다. 날짜를 누르면 그날(`./#/day?d=`), `+` 는 새 일정(`./#/new?d=`), ‹ › 로 달을 넘기고 다른 달이면 '오늘' 단추. 넘긴 달은 그날만 기억한다. 높이에 맞춰 막대 줄 수를 정하고, 한 줄도 안 들어가게 줄이면 점만 찍는다(배지·스티커 없음).
- **할 일**(`TodoWidget`, 처음 4×3칸): 2026-12-30 사용자 "투두는 다른 투두리스트 참고해서 만들어줘"(쓰고 있는 구글 Tasks 위젯 캡처를 줌) → 오늘 것만 보이던 것을 **아직 안 한 내 할 일 전부, 날짜순**으로. 지난 것이 맨 위(날짜 빨강 '어제'), 제목 아래 시계 + 날짜, 채운 `+` 단추. 일정 준비물도 그 날짜에 같이('1월 9일 (토) · 등산', 끝난 일정 것은 빠짐). **동그라미**를 누르면 앱을 열지 않고 체크(그어진 채 0.6초 뒤 빠짐. 2.5초 → 1.5초 → 같은 날 사용자 "1.5초도 느린거 아니야?". 잇달아 누르는 동안에는 줄이 밀리지 않게 마지막으로 누른 뒤 한꺼번에 빠진다. 저장 못 하면 Toast), **글자**를 누르면 그날(준비물은 그 일정)이 열린다. `+` 는 앱의 '할 일 추가' 칸에 커서(`./#/todo` → `Nav.addTodo`). 상대 할 일은 보이지 않는다. 설정은 없다.
  - 목록(ListView)의 줄은 PendingIntent 하나를 같이 써서, 체크와 열기를 가르려고 화면 없는 `WidgetTap`(Theme.NoDisplay)을 거친다.
- **빠르기**(2026-12-30 사용자 "투두 위젯 엄청 느려"): 누를 때마다 앱이 켜지고(사본 전체를 화면 쪽에서 읽느라 멈춤) 무거운 달력 위젯까지 다 다시 그린 뒤에야 체크가 보였다. 지금은 (1) 안드로이드 12 부터 동그라미가 진짜 체크 칸(`layout-v31/widget_todo_row.xml`, `setOnCheckedChangeResponse`)이라 누르는 순간 홈 화면이 바로 체크해 보이고, 앱은 뒤에서 저장한다(누른 값은 `EXTRA_CHECKED`). (2) 사본은 뒤에서 읽는다(`Repo.start`). 위젯에서 온 일은 `Repo.awaitReady()` 로 다 읽기를 기다린다. (3) 달라진 것이 없는 위젯은 홈 화면에 다시 보내지 않는다(`Widgets.drawn`, `MonthGrid.key`). 위젯에 보이는 것을 늘리면 그 값도 key 에 넣어야 다시 그려진다. (4) 할 일을 달력보다 먼저 그린다(달력은 수십 배 무겁다). 위젯 방송은 `FLAG_RECEIVER_FOREGROUND` 라 10초 안에 끝내야 한다.
- 코드 `widget/`: `WidgetData.kt`(그릴 것, 테스트 `WidgetDataTest`), `Widgets.kt`(RemoteViews), `WidgetReceivers.kt`(놓기·30분마다·체크·달 넘기기·자정). 폰의 사본(`Repo.data`)이 바뀌면 바로 다시 그린다. 앱이 꺼져 있을 때 상대가 바꾼 일정은 30분에 한 번 받아 온다(안드로이드가 정한 가장 짧은 간격. 앱이 꺼져 있으면 FCM 알림은 폰이 직접 띄워 우리 코드가 돌지 않는다).
- 위젯은 홈 화면 앱이 그린다: 앱 글꼴(Pretendard)은 쓸 수 없어 폰 글꼴이고, 쓸 수 있는 View 가 정해져 있으며(`View`·`Space` 안 됨), 너비 비율을 코드로 못 바꿔 막대는 날 수마다 레이아웃이 하나씩(`widget_bar_1`~`7`)이다. 색은 `values`·`values-night` 의 `widget_*`(Theme.kt 와 같은 값, 바꿀 때 같이).
- 확인: 안드로이드 SDK 없이도 이 환경에서 위젯을 실제로 그려 볼 수 있다. Maven Central 의 `org.robolectric:android-all`(컴파일·리소스 연결은 12.1, 그리기는 `-instrumented` 14·11)과 우분투 `aapt2` + Robolectric 네이티브 그래픽. 틀은 프로젝트 파일 `widget/render/`.

## 플레이 스토어 (2026-12-12~, 내부 테스트 트랙)

- 목적: 둘이 플레이 스토어로 자동 업데이트 받기. 공개 출시는 하지 않는다(내부 테스트 트랙, 테스터 = 두 사람 구글 계정).
- 앱 서명은 구글이 만든 키(Play 앱 서명), 올리는 키(업로드 키)는 지금 `release.keystore`. 그래서 스토어 앱과 GitHub 의 APK 는 서명이 달라 서로 위에 업데이트되지 않는다. 카카오 콘솔에는 Play 앱 서명 키의 키 해시도 등록해야 한다(SHA-1 → base64).
- `native-app.yml`: native-app·main 브랜치에서 비밀 값 `PLAY_SERVICE_ACCOUNT_JSON` 이 있으면 AAB 를 `internal` 트랙에 올린다(`r0adkll/upload-google-play`). 첫 AAB 는 플레이 콘솔에 직접 올려야 한다.

## 탭 달력: 직접 만드는 달력 (2026-12-23)

- 사용자 말 "아예 탭으로 별도의 달력들을 만들어 각각의 달력을 쓰는 방식", "일정엔 안 보이게", "생리는 배란일, 예정일 등 삼성헬스처럼 다", "아내가 입력한 것도 지울 수 있도록". 날짜 밑줄(PR 17)·생리 원(PR 57)·길게 눌러 표시하기는 없앴다(길게 누르면 밑줄이 초기값이라 다른 날로 옮기려다 밑줄이 그어지고, 스티커가 안 지워졌다).
- **미리 들어 있는 달력은 없고, 새 달력은 틀(템플릿) 셋에서 고른다**(같은 날 20:47 사용자 "템플릿에 기본 달력이랑 생리 주기, 원 하나 찍는 달력으로 해줘. 찍는 액션은 더블 탭으로. 생리 달력 색상이나 표현은 첨부 이미지(삼성 헬스 여성 건강)와 같이, 다만 원이 날짜 아래쪽으로"):
  - **기본 달력** `kind: 'events'` = 일정 달력과 똑같이 쓰는 달력("기본 일정 달력이랑 똑같이 가자"). 본체는 `tab: true` 가 붙은 일정 카테고리 하나고(달력 id = 카테고리 id, 이름·색·누구 일정·상대 알림은 카테고리 것), 일정은 보통 일정 그대로다(제목·시간·반복·메모·대화). 그 카테고리의 일정은 일정 달력에서 빠지고 제 탭에만 보인다. 상대 알림은 꺼 둔 채로 만든다(`notify: false`). 달력을 지우면(`deleteCategory`) 일정은 일정 달력의 카테고리로 옮겨진다.
  - **체크 달력** `kind: 'mark'`(21:45 사용자 "원 찍는 달력 이름을 바꿔줘. 원이 칸의 중간에 찍히는 게 낫지 않을까?" → 이름 '체크 달력', 표시는 숫자 아래 칸 한가운데에. 칸이 낮아 숫자와 겹치면 숫자 바로 아래. 생리 달력 원도 같은 자리. 23:18 "표시도 체크로 바꿀까?" → 원 대신 달력 색 체크, 웹 `.pcheck`, 앱 `Ic.check`) = 칸 가운데 체크 하나. **한 번 누르면 고르기만 하고 같은 날을 1초 안에 두 번 누르면 찍히고, 다시 두 번 누르면 지워진다**(`DOUBLE_TAP_MS`. 제한이 없으면 "1분 뒤에 눌러도 돼?"). 정하는 것은 이름 · 누구 기록 `who`(each 각자 = 내 체크 + 상대 체크 회색 / together 함께 = 누가 찍든 체크 하나) · 쉬는 날 찾기에 쓰기 `busy`. 각자 쓰는 달력은 각자 제 것만 넣고 뺀다(2026-12-24 사용자 "밑에 이름도 의미가 없는 거 아니야? 각자 더블 탭 하면 될 것 같은데" → 아래 한 줄의 사람 이름 칩을 없앰. 서버 `setCalDays` 의 `partner` 는 이미 깔린 앱 때문에 남겨 둠). 예전 출근 밑줄은 이 달력으로 이어 보인다.
  - **생리 주기** `kind: 'period'`(하나만) = 날짜마다 원: 생리 분홍 · 예정 옅은 분홍 · 가임기 파랑 · 배란일 진한 파랑(웹 `--p-rec` 등, 앱 `dotColor`. 흑백 규칙의 예외로 사용자가 고른 색). 아무것도 없는 날에는 원을 두지 않는다(2026-12-24 사용자 "지저분해"). 날짜를 누르면 고르기만 하고, 아래 한 줄의 **'생리일 입력' 단추**를 누른 동안에만 날짜를 눌러 넣고 뺀다(같은 날 사용자 "삼성헬스처럼 생리일 입력 버튼으로 해서 버튼 누르고 점 찍으면 그날부터 평균 기간이 입력되고 입력된 날을 다시 누르면 날짜가 빠지는 방식"): 빈 날은 평균 기간만큼 채움, 채워진 날은 그 하루만 빠짐, 바로 옆 날(하루이틀 건너까지)은 그날까지 이어짐(웹 `togglePeriod`, 앱 `Period.toggle`. 안 온 날에 새로 시작은 안 됨). 누를 때마다 바로 저장하고 '완료'·뒤로 버튼으로 끝낸다. 두 번 누르기와 그날그날 바뀌는 단추(여기까지·이 날 빼기)는 써 본 뒤 없앴다. 아래 한 줄에 '생리 2일째'·'배란 예정일'·'가임기'·'생리 예정', 아무 날도 아니면 '다음 생리 12월 28일 · D-4'. 두 사람 것을 합쳐 하나의 기록으로 본다. 정할 것이 없어 틀을 고르면 바로 생긴다.
  - 셈: 사이가 이틀 안으로 빈 기록은 한 번의 생리로 묶어 센다(`periodTerms`, 앱 `terms`. 그리기는 찍은 날 그대로). 최근 6번 기록의 평균 기간(2~10일)·주기(시작일 간격 15~60일만, 없으면 28일). 배란일 = 다음 시작 14일 전, 가임기 = 배란 5일 전~다음 날. 예정일이 지나면 20일까지 'n일 지남'. 삼성 헬스의 증상·기분·유량 기록은 넣지 않았다. 규칙 웹 `src/lib/period.ts`, 앱 `domain/Period.kt`(테스트 둘 다).
  - 달력 위 띠에는 예정일이 7일 안일 때만 물방울 + '생리 예정 · D-n', 누르면 생리 탭.
  - 생리 기록 날짜는 AI 에 보내지 않는다(대화 탭의 AI 에게 말로 넣으면 그 말은 간다). 삼성 헬스 생리 기록은 헬스 커넥트·Samsung Health Data SDK 어디에도 없어 가져올 수 없다.
- 거쳐 온 안(안 씀): 💼 이모지, 숫자 아래 점·줄, 일정 달력에 점으로 같이 보기 → 출근·생리 탭 고정(15:58 "확장성이 전혀 없어. 출근 달력은 공통이 아니잖아? UI 가 달력 3개에 맞춰져 있어") → 달력마다 '찍을 것' 여러 개를 막대로(PR 61 머지, 20:32 "이러면 하나의 일정밖에 못 쓰는 달력이 되는 거잖아 … 템플릿이 있던가") → 항목 칩으로 찍기·날짜마다 직접 쓰기(둘 다 안 고름). **찍을 것 `items`(주간·야간·비번, 하루에 하나, 색이 다른 체크)는 PR 61 때 만든 달력에만 남아 있고**(아래 칸 칩에서 고른 것이 두 번 누를 때 찍힌다. 고치기 화면에서 이름을 바꾸거나 없앨 수 있다) 새로 만드는 달력에는 없다. 새 기능·시안은 지금 쓰는 예 하나에 맞추지 말고 달력이 하나일 때·많을 때·다른 쓰임을 같이 본다. 시안은 프로젝트 파일 `marks-redesign/`.
- **탭 줄**(사용자가 고른 시안 '가'): 일정 + 만든 달력들을 칸을 나누지 않고 글자 너비만큼 왼쪽부터(고른 것 굵게 + 밑줄), 넘치면 옆으로 밀고 오른쪽 끝에 늘 **목록 단추(≡)**. 만든 달력이 없으면 탭 줄이 없다(설정 '탭 달력'의 '새 달력'으로 시작). 목록 시트: 모든 달력 + 이 달 한 줄 요약('이 달 일정 15개', '지우 8 · 하늘 6', '이 달 9번', '예정 D-4'), 고르기, '새 달력', '순서·숨기기'(위·아래, 탭 줄에 보이기 스위치, 이름을 누르면 고치기: 기본 달력은 카테고리 화면). 화면에서는 개수를 막지 않는다(서버 끝 `TAB_MAX` 30, 이름 8자).
- **달력 칸 크기는 어느 탭에서나 일정 달력과 같다**(2026-12-24 사용자 "3개 달력 위아래 ui가 달라서 달력 사이즈가 다 다르게 나와 … 불필요한 기능은 빼버려. 생리날짜만 디데이 나오면 되고 디데이 바는 탭 위로 해서 공통으로"). 위는 머리 줄 → D-day 띠 → 탭 줄이 모두 같고, 아래는 체크·생리 달력도 접힌 그날 시트와 같은 높이의 한 줄(웹 `--peek`, 앱 `SHEET_PEEK`)만 쓴다. 이 한 줄에 줄을 더하지 않는다. 뺀 것: 배란 예정일·가임기 타일, 원 색 풀이, 안내 문구, 평균 주기·지난 기록, 연필(고치기는 목록 → 순서·숨기기에서 이름).
- 화면: 기본 달력 탭은 일정 달력과 같은 칸·막대·아래 시트(새 일정은 그 달력으로 들어가고 편집 화면에 카테고리 줄이 없다. 할 일·준비물 숫자·스티커·카테고리 단추는 없음. 저장·삭제 뒤에도 그 탭에 머문다). 체크 달력·생리 달력 탭은 막대 없이 칸 가운데 체크(생리는 원) + 아래 한 줄. 일정 달력 칸에는 탭 달력이 보이지 않고, 고른 날 한 줄에 '근무 출근·거래처 미팅'·'지우·하늘 운동'·'생리 2일째' 로 말로만 나온다(숨긴 달력은 빼고). 기본 달력의 카테고리는 카테고리 목록·일정 편집의 카테고리 고르기·가리기·메모 카테고리에 나오지 않는다(웹 `isEventCat`, 앱 `Category.isEvent`). 뒤로 버튼은 일정 탭으로.
- 저장: 달력 목록(순서·숨기기)은 `member.prefs.calTabs = { at, list }`(둘 중 마지막에 바꾼 것). 기본 달력은 목록에 자리(id·hidden)만 두고 `calTabsOf(members, categories)`(앱 `CalTabs.of(members, cats)`)가 tab 카테고리를 끼운다(자리가 없으면 맨 뒤, 카테고리가 없어지면 빠짐). 카테고리 없이 부르면 체크 달력·생리만 나온다(날짜 찍는 규칙·쉬는 날 찾기·대화 탭 AI 의 marks 는 이것만 본다). 찍은 날은 사람마다 `prefs.marks.cals['달력 id']`(찍을 것이 여럿인 예전 달력은 둘째부터 `cals['달력 id.찍을 것 id']`), 생리는 `marks.period`(2년, 나머지 1년). **예전 출근 밑줄**(`marks.dates`)과 생리 기록이 있고 목록을 한 번도 정한 적이 없으면 id `work`(busy)·`period` 달력으로 이어 보인다(옛 앱의 `setMarks` 와 섞여도 남는다). 새로 만드는 달력에는 `work` 를 쓰지 않는다.
- 서버: `saveCategory` 가 `tab` 을 받는다(일정 카테고리만. `tab` 을 보내지 않는 옛 앱이 고쳐도 그대로 남는다). `server/features/cal-tabs.js`: `setCalDays({ id, item?, partner?, add, remove })`·`saveCalTab({ tab })`(기본 달력은 숨기기만)·`orderCalTabs({ ids })`·`deleteCalTab`(기본 달력은 `bad_input:kind`)·`setSticker`. 쉬는 날 찾기는 `busyDays`(busy 달력에 넣은 날) → `freetime.js` 의 `withMarks`. 기본 달력의 일정은 보통 일정이라 쉬는 날 찾기·아침 브리핑·미리 챙겨요가 그대로 읽는다. 규칙은 서버·웹 공용 `src/lib/calTabs.ts`, 앱 `domain/CalTabs.kt`(같은 이름: slots·record·editDays·clean·summary·dayLabel·dots, 테스트 둘 다). 화면 웹 `components/TabCalendar.tsx`(`CalTabBar`·`CalListSheet`·`MarkPanel`·`PeriodPanel`·`CalTabSheet` 틀 고르기)·`CalendarView.tsx`(`evTab`/`calTab`, `tabDots`)·`CategoryViews.tsx`(`blankTabCategory`), 앱 `ui/TabCalendar.kt`(같은 이름, `TemplatePicker`·`openTabEdit`)·`ui/CalendarScreen.kt`. 폰 알림은 없다(기본 달력은 카테고리의 상대 알림 스위치를 따른다).
- 대화 탭의 AI: "다음 달 출근은 4, 6, 11일", "7일 운동 빼 줘", "어제 생리 시작했어" 는 `askAi` 의 `marks`(`calendar`·`item`·`action`·`dates`)로 체크 달력·생리에 바로 넣고 뺀다(답 아래 '✓ 출근 · 1월 4·6·11일' + 되돌리기, 누르면 그 탭). 기본 달력은 AI 안내문에 `[따로 보는 일정 달력]` 으로 따로 적어 주고, 그 달력에 넣을 것은 `adds` 의 일정으로(category 에 달력 이름) 넣는다. 달력 이름을 말하지 않은 일정은 일정 달력의 기본 카테고리로 간다.
- **앱에서 화면 함수 안의 지역 함수를 `::openDay` 처럼 참조로 넘기지 않는다. `{ d, h -> openDay(d, h) }` 로 넘긴다.** 지역 함수 참조는 잡아 둔 값이 달라도 `equals` 가 같아서 `BoxWithConstraints` 같은 안쪽 화면이 맨 처음 함수를 계속 쓴다. 이것 때문에 탭 달력의 두 번 누르기·생리일 입력이 앱에서만 안 먹었다(2026-12-24 에 찾음. 웹 검사와 규칙 테스트로는 안 잡힌다). `UiSourceTest` 가 막는다.
- 확인: `node tools/flow-tabs.mjs dist 캡처폴더`(예시 달력 넷: 근무(기본 달력)·운동(체크, 각자)·생리·영양제(체크, 함께). 많을 때·하나일 때·없을 때·넓은 화면도 본다).

## 달력 칸: 스티커와 할 일 수 (2026-12-12, PR 17)

- 사용자는 프리랜서라 출근 요일이 그때그때 다르다. 설정·규칙을 늘리지 말고, 모양은 시안 그림을 먼저 보여 주고 고르게 한다.
- **스티커** = 일정 달력 칸 맨 아래 이모지, 하루에 둘이 합쳐 3개까지. 스티커가 붙은 주는 막대 한 줄을 비운다. 날짜를 **길게 누르면**(웹은 오른쪽 클릭도) 그날 스티커 창이 열린다: 붙은 것을 누르면 떨어지고(상대가 붙인 것도), 아래에서 고르면 붙는다. 창을 여는 것만으로는 아무것도 바뀌지 않는다.
- 오늘 원 안 자리(2026-12-16, 타임트리·삼성·아웃룩 비교): 원(앱·웹 26) 안에는 숫자만. 웹은 `.num .n` 을 `text-box: trim-both cap alphabetic` 로 글자 높이만큼 잘라 정확히 가운데. 앱 Inter Tight 의 `1` 로 시작하는 날짜는 0.5dp 왼쪽(`numNudgeX`).
- 남은 할 일 수는 날짜 오른쪽 빨간 동그라미 안 숫자(알림 배지와 같은 빨강), 다 하면 옅은 테두리 동그라미 안 체크.
- **일정 준비물도 그날 할 일에 같이 보인다**(2026-12-22 사용자 "일정의 준비물도 할 일에 포함돼서 밖에서 같이 보여야 하지 않을까? 지금 잘 안 보여서 놓치기 쉽상이야"). 빨간 숫자·접힌 한 줄의 '할 일 n개'·할 일 목록에 함께 센다. 줄 오른쪽에 일정 이름(누르면 그 일정), 체크는 여기서 바로(일정의 준비물과 같은 값), 넣기·고치기·지우기는 일정 방에서만(2026-12-26 사용자 "직전에 할 일에 포함만 시켜주고 준비물 추가는 일정 들어가서 진행하는 것으로"). 그날 목록에는 준비물을 넣는 칸을 두지 않는다. 거쳐 온 안(안 씀): 할 일 추가 칸에서 일정 칩 고르기, 일정 줄 바로 아래에 준비물과 추가 칸(일정마다 줄이 늘어 "정작 제일 중요한 일정이 밀려서 제대로 안 보일 수 있겠네"). 따로 저장하지 않고 일정 `checklist` 를 읽어 보이기만 한다. 일정이 시작하는 날에, 끝난 일정은 빼고(지난 준비물이 빨간 숫자로 남지 않게), 반복 일정은 다가오는 한 번만(체크가 모든 회차에 하나라서), 상대만의 카테고리 일정은 '상대 할 일도 보기'를 켰을 때만. 규칙 웹 `src/lib/prepTodos.ts`, 앱 `domain/PrepTodos.kt`(테스트 둘 다).
- **할 일 미루기**(2026-12-26 사용자 "할 일을 미룰 때는 어떻게 해야해? 지우고 다시 만들기 너무 번거롭다", 시안 A 밀기·B 누르면 단추·C 줄마다 화살표 중 **B**): 내 할 일을 누르면 '미루기 [내일] [다음 주] [날짜 고르기]'. 앱은 글을 고치는 동안 키보드 바로 위 한 줄(`CalendarScreen.kt` 의 `PostponeBar`, 고치던 글을 먼저 저장하고 옮긴다), 웹은 그 할 일 아래 한 줄(`.todo-move`). 첫 단추는 오늘 할 일이면 '내일', 지난 날에 남은 것이면 '오늘', 앞날의 것이면 '다음 날'. 옮긴 뒤 안내의 '되돌리기'로 처음 날·처음 자리로. 끝낸 할 일·준비물·상대 할 일은 미루지 않는다. 옮길 때는 받는 날에 먼저 넣고 원래 날에서 뺀다(항목 id 그대로). 규칙 웹 `src/lib/todoMove.ts`, 앱 `domain/TodoMove.kt`(테스트 둘 다), 확인 `node tools/flow-postpone.mjs dist`. 시안은 프로젝트 파일 `todo-postpone/`.

## 알림 받을 범위 (2026-12-13)

- 받는 사람이 고른다: `member.prefs.notify = { event, talk, todo, suggest }`(없는 묶음은 기본값). 기본은 **할 일 체크만 꺼짐**. 규칙은 웹·서버 공용 `source/src/lib/notify.ts`, 앱 `domain/Notify.kt`.
- 묶음: 일정(추가·바꿈·지움, 메모 기록) / 대화·사진 일기(일정 방 대화·반응, 일기 글·하트·댓글, AI 가 대화에 남긴 말) / 할 일 체크(할 일 목록과 일정 체크리스트의 추가·체크) / 브리핑·기념일(cron: 아침 브리핑, 기념일. 키는 `suggest`). 매주 '다음 주 둘 다 쉬는 날' 알림은 2026-12-30 사용자가 "이 알림 하지마"라고 해 서버에서 없앴다(설정 → 둘 다 쉬는 날 화면은 그대로. 앱 '쉬는 날 고치기'의 '다음 주 쉬는 날 알림' 스위치와 웹·앱 알림 묶음 이름의 '쉬는 날'은 아직 남아 있으니 다음에 화면을 고칠 때 뺀다). 짝 들어옴·연결 해제는 늘 보낸다.
- 서버 `queuePush(actor, message, group)` 가 짝의 prefs 를 보고 거른다. 끈 묶음은 알림 탭에서도 숨긴다(웹 `store.tsx` 의 `activity`, 앱 `Snapshot.shownActivity`). 기록은 그대로 남아 다시 켜면 보인다.
- 할 일 목록(할 일 카테고리)은 카테고리의 '짝에게 알림' 스위치를 쓰지 않고 이 범위로만 알린다. 알림 탭 기록은 예전처럼 남기지 않는다(옛 앱 배지가 늘지 않게). 켜면 새로 체크한(없으면 새로 넣은) 항목을 보내고 tag `todo-{일정 id}` 라 폰에서 한 목록당 한 알림으로 겹친다. 목록이 비어 지워질 때는 알리지 않는다.
- **보고 있는 대화의 새 말은 알림을 띄우지 않는다**(2026-12-30 사용자 "앱 열고 대화하고 있는데도 알림이 계속 오네?"). 앱은 화면에 켜 둔 일정 방(`comments-{id}`)과 연 일기 글(`diary-{id}`), 웹은 앞에 띄운 창의 일정 방만. 다른 방·일정 바뀜·앱을 닫았거나 폰을 껐을 때는 그대로 온다. 알림 대신 새 내용을 바로 받아 온다. 서버는 그대로 보내고 받는 쪽이 거른다: 앱 `Nav.watching`(`push/MessagingService.kt`, 규칙 `Notify.watching`), 웹 `public/sw.js`. 확인: `node tools/flow-hush.mjs dist`.
- 화면: 앱 설정 '알림' 줄 → `Screen.Notify`(이 폰에서 알림 켜기 + 스위치 4개), 웹 설정 '알림 받기' 묶음.

## 일정 방 화면 (2026-12-15)

- 위에 **요약 카드** 고정(카테고리 · 제목 · 날짜와 시간 한 줄 · 반복/메모/준비물 n/m 칩 · '자세히'), 아래는 대화만 넘긴다. 누르면 반복·메모·준비물이 펼쳐지고(바로 체크, 길면 그 안에서 넘김) '접기'로 닫힌다. 대화가 없는 일정은 펼친 채로 연다.
- 흐름: 처음 시안 A(한 줄 바)를 골라 PR 29로 머지했으나, 써 보고 '대화가 없으면 너무 허전하다'며 2026-12-16 요약 카드(시안 B)로 바꿈.
- **준비물은 편집에 들어가지 않고 일정 방에서 바로 넣고 고친다**(2026-12-24 사용자 "편집 들어가서 하나 입력하고 저장되고 다시 편집 들어가서 하나 입력하고 해야 해. 너무 불편하다"). 펼친 요약 맨 아래 '준비물 추가' 칸: 엔터(키보드 완료)를 누르면 바로 저장하고 칸만 비워 연달아 적는다('추가' 버튼은 두지 않는다, 같은 날 사용자). 적다가 칸을 벗어나거나 접어도 적은 것은 저장. 글자를 누르면 그 자리에서 고치고, 비우거나 X 면 뺀다. 준비물이 없으면 접힌 요약에 '+ 준비물' 칩(누르면 펼치며 커서). 앱은 적는 동안 대화 입력 칸을 치운다. 펼치고 접기는 머리와 '접기' 줄에서만. 웹 `components/EventChecks.tsx`, 앱 `ui/CheckEdit.kt`. 저장은 웹 `store.addCheck`, 앱 `Repo.addCheck`.
- 대화는 처음부터 맨 아래(최근 말)에서 연다. 앱은 `LazyColumn(reverseLayout = true)`(0번 = 최근 말)라 요약을 펼치거나 키보드가 떠도 최근 말이 보인다. 웹은 처음 불러올 때·펼치고 접을 때 `endRef` 로 내린다.
- 앱 `ui/EventScreen.kt` 의 `EventSummary`, 웹 `EventRoom.tsx` 의 `.room-sum`.
- 왼쪽 말(짝·AI)은 같은 모양(2026-12-18 사용자 '와이프가 얘기하는 거랑 AI 가 얘기하는 게 UI 가 달라'): 프사를 위에, 그 옆에 이름 + 말풍선. 같은 사람(AI 는 AI 끼리)이 같은 날 이어 말하면 첫 말에만 프사·이름을 달고 다음 말은 프사 자리만 비운다. 규칙 웹 `src/lib/chatRun.ts`, 앱 `domain/ChatRun.kt`. 웹 짝 프사는 `BotAvatar.tsx` 의 `Face`(프로필 사진, 없으면 첫 글자).

## 일정 대화에 사진 (2026-12-13)

- 용도: 일정 준비물 캡처를 대화에 올려 두고 챙기기. 대화 입력줄 왼쪽 `+` → 사진 → 고르면(한 번에 10장까지) 바로 올려 사진 말 하나로 보낸다(글은 따로). 말풍선에는 작은 것(`t`)을 보이고, 누르면 검은 바탕 크게 보기.
- 서버 `addComment({ id, eventId, body, photos })`: `photos` = `uploadPhoto` 로 먼저 올린 `{f, t, w, h}`(최대 10), 사진만 있으면 `body` 는 빈 글(알림·기록은 '사진 2장'). 말·일정을 지우면 사진 파일도 지운다. 옛 Apps Script(`core.js`)에는 넣지 않았다.
- 크기: 보통 사진은 일기와 같이 2560·1080px, 세로로 긴 캡처(긴 변이 짧은 변의 2배 넘게)는 글씨가 읽히게 짧은 변 1440px·긴 변 6144px(작은 것 720·2400px). 웹 `src/lib/photos.ts` 의 `chatScales`, 앱 `domain/PhotoSize.kt`(같은 값, 테스트 둘 다).
- 앱: 올리기는 `data/ChatUploads.kt`(화면을 나가도 계속, 올리는 동안 흐린 말풍선 '올리는 중 1/3'). 크게 보기 `ui/PhotoViewer.kt` 는 일기와 같이 쓰고, 두 손가락 확대·두 번 눌러 확대(긴 캡처는 너비에 맞춰 위쪽부터)·확대 중 끌어 옮기기. 사진을 길게 누르면 반응·지우기.
- 웹: `EventRoom.tsx`(숨은 파일 입력), 크게 보기는 `DiaryView.tsx` 의 `Viewer`(긴 캡처는 너비에 맞춰 위아래로 넘김), 사진을 길게 누르거나 오른쪽 클릭하면 반응·지우기.

## 일정 대화에 PDF (2026-12-26)

- 사용자 말 "그리고 pdf도 못 올린다". 화면을 말하지 않아 일정 방 대화(예약 확인서·항공권을 일정에 붙여 두기)로 읽었다. 입력 칸 왼쪽 **`+`** → 아래 창에서 사진·PDF 중에 고르기 → 폰의 고르기 창 → 고르면 바로 올린다. 시안은 프로젝트 파일 `pdf-upload/`(사용자가 A 를 고름: 사진·PDF 를 `+` 하나로 묶기. B 입력 칸 안 클립은 안 씀).
- 한 번에 5개, 하나에 20MB까지, 하나마다 말 하나. 대화에는 이름·크기 카드로 남고, 누르면 앱은 폰의 PDF 보기 앱(`ACTION_VIEW`), 웹은 새 탭(PDF 를 못 보여 주는 폰 브라우저는 내려받기). 길게 누르면 반응·지우기.
- 서버: 올리기는 사진과 같은 `POST /photo` 에 `Content-Type: application/pdf`(앞부분 `%PDF-` 로 확인), 받기는 `GET /file/{id}`(살아 있는 대화에 붙은 것만, `fileInfo`), 둘 다 `server/photo-upload.js`. 말에는 `addComment({ file: { id, name, size } })`. 파일 id 는 `photoFiles` 에 들어 있어 말·일정 지우기, 휴지통, `dropPhotos` 가 사진과 같이 다룬다.
- PDF 말의 `body` 는 서버가 늘 `PDF: 이름` 으로 넣는다(알림·검색·AI·이 화면이 없는 옛 앱이 읽는 글). 새 화면은 body 를 보이지 않는다. AI 는 이름만 알고 내용은 읽지 않으며, PDF 를 올린 말에는 AI 가 답하지 않는다.
- 규칙은 서버·웹 공용 `src/lib/pdfFile.ts`, 앱 `domain/PdfFile.kt`(테스트 둘 다). 화면은 웹 `components/PdfCard.tsx`, 앱 `data/ChatPdfs.kt`·`EventScreen.kt` 의 `PdfCard`. 확인: `node tools/flow-pdf.mjs dist 캡처폴더`.

## 일정 대화에 동영상 (2026-12-26)

- 사용자 말 "동영상도 올리고 싶은데". 화면을 말하지 않아 일정 방 대화로 읽었다(일기에는 아직 없다). `+` → '사진·동영상'에서 같이 고른다. 사진은 모아 말 하나, 동영상은 하나마다 말 하나(한 번에 5개, 하나 300MB). 시안은 프로젝트 파일 `video-upload/`.
- 동영상 말 = `photos: [첫 장면]` + `video: { id, type, size, ms }`, `body` 는 빈 글. 동영상을 모르는 옛 앱에는 첫 장면 사진으로 보인다. 알림·기록·AI 가 읽는 글은 `동영상 0:42`. AI 는 내용을 보지 않는다.
- 앱은 올리기 전에 720p·H.264(약 3.5Mbps, 1분에 약 27MB)로 줄인다(`data/ChatVideos.kt`, media3 Transformer. 30분까지, 이미 작으면 그대로, 못 줄이면 원본). 웹은 줄이지 않고 원본을 올린다. 말풍선에 '줄이는 중'·'올리는 중 45%'.
- 서버 `server/video-upload.js`: 8MB 조각으로 나눠 세 개씩 나란히(`POST /video?size=` → `/video/{id}/part` → `/done`, 그만두면 `/drop`), 끊긴 조각만 다시. 저장은 R2 멀티파트. 재생 `GET /video/{id}` 는 Range 로 받아 다 받기 전에 나온다. 웹 `<video>` 는 헤더를 못 붙여 6시간짜리 표(`videoTicket` → `?t=`)를 쓴다.
- **요금이 나오지 않게**: 저장소 전체가 9GB(`VIDEO_STORE_MAX`, R2 무료 10GB)를 넘으면 동영상만 받지 않는다(`video_full`). 디렉터리가 버킷을 한 시간에 한 번 센다.
- 파일 id 는 `photoFiles` 에 들어 있어 말·일정 지우기, 휴지통, `dropPhotos` 가 사진과 같이 다룬다.
- 규칙은 서버·웹 공용 `src/lib/videoFile.ts`, 앱 `domain/VideoFile.kt`(테스트 둘 다). 화면은 웹 `components/VideoBubble.tsx`, 앱 `EventScreen.kt` 의 `PlayMark`·`SendingVideo`, `ui/VideoViewer.kt`(ExoPlayer). 저장은 갤러리 `Movies/캘린더`(`PhotoSave.saveVideo`). 확인: `node tools/flow-video.mjs dist 캡처폴더`.

## 대화 글 복사·사진 저장 (2026-12-26)

- 사용자 말 "대화에서 내용 복사 기능이 없다. 이미지 다운로드도 안된다." 어느 대화인지 말하지 않아 일정 방 대화와 대화 탭 둘 다에 넣었다.
- 앱 일정 방: 말을 길게 누르면 뜨는 창에 반응 아래로 '글 복사'·'사진 저장'(여러 장이면 '사진 3장 저장')·'메시지 지우기'. 앱 대화 탭: 말풍선을 길게 누르면 바로 복사(고를 것이 하나라 창을 띄우지 않는다). 크게 보기(`PhotoViewer`, 일기도 같이) 오른쪽 위 내려받기 단추는 보고 있는 한 장.
- 웹: 말을 누르면 나오는 줄(`.tapback`)에 복사·내려받기 아이콘, 크게 보기에 내려받기 단추. 웹 대화 탭은 말풍선이 보통 글이라 끌거나 길게 눌러 고르면 복사된다.
- 앱 저장: `data/PhotoSave.kt` 가 큰 것(`f`) 파일을 다시 줄이지 않고 갤러리 `Pictures/캘린더` 로(MediaStore). 안드로이드 9 까지만 `WRITE_EXTERNAL_STORAGE` 를 묻는다(`rememberPhotoSaver`). 안내는 `Toast`(크게 보기는 따로 뜬 창이라 앱 안내 띠가 뒤에 가린다). 이름·문구는 앱 `domain/PhotoFile.kt`, 웹 `src/lib/savePhoto.ts`(테스트 둘 다). 글 복사 안내는 안드로이드 13 부터 폰이 직접 하므로 그 전에만 띄운다(`copyTalk`).
- 확인: `node tools/flow-talk-save.mjs dist 캡처폴더`.

## 메모 카테고리 (2026-12-13)

- 메모에도 일정과 같은 카테고리 목록(할 일 제외)을 붙인다. 새 설정은 없다. 메모 `categoryId`(없으면 null).
- 서버 `saveMemo`: `categoryId` 를 보내지 않으면(옛 앱·옛 웹) 원래 카테고리를 그대로 둔다. 없는 카테고리·할 일은 null. `deleteCategory` 는 메모도 옮길 곳으로(할 일이면 null).
- 화면: 메모 창 제목 아래 칩 줄(없음 + 카테고리, 고른 걸 다시 누르면 빠짐), 목록 왼쪽 카테고리 막대, 메모에 붙은 카테고리가 있을 때만 위에 거르기 칩(전체 + 쓰인 카테고리). 새 메모는 거르던 카테고리가 기본, '일정으로'는 그 카테고리로. 웹 `MemoView.tsx`, 앱 `ui/OtherScreens.kt`(`MemoScreen`·`MemoEditScreen`, 거르기 상태 `Nav.memoFilter`).

## 하트 D-day: 기념일 설정 없이 제목 옆 하트 하나 (2026-12-16)

- 사용자 말 "너무 복잡하다. 기념일도 없애 버리고 제목 옆 하트로 통일하고 다 하트로 보여주자." 일정 편집 화면에는 기념일 스위치·종류 칩·D-day 줄이 없다. **제목 오른쪽 하트** 하나만 있고, 켜면 달력 위 띠에 D-day 로 보인다(켰을 때만 제목 아래 한 줄 안내). 별표·기념일 구분 아이콘 없이 띠·목록·하루 목록 모두 하트.
- 설정 대신 일정을 읽어 정한다(`applyHeart`, 저장할 때 한 번 더 맞춤): 하트 + 매년/음력 매년 반복 = 기념일(`isAnniversary`: N주년, 2주 전 제안·당일 축하 알림, 종류 `annKind` 는 제목으로 짐작 — '결혼 기념' wedding, '생일·생신' birthday, 그 밖 other, 이미 있으면 그대로). 하트 + 그 밖의 일정 = 기다리는 날(`starred`: D-day 만, 알림 없음, 여러 날 일정은 끝날 때까지 D-day, 지나면 사라짐).
- 띠를 누르면 '다가오는 날' 목록. 앱에서 기념일 줄은 제안 화면, 그 밖은 그 일정으로. 앱 목록 아래 '기념일 넣기·생일 넣기' 버튼(하트 켠 매년 일정을 만든다. 2026-12-18 전에는 결혼기념일·사귄 날 버튼).
- 서버 이벤트 `starred`(boolean). `saveEvent` 에 `starred` 가 없으면(옛 앱) 원래 값을 그대로 두고, `starred` 만 바뀌면 짝에게 '일정을 바꿨어요' 알림을 보내지 않는다(`strip`).
- 규칙: 웹 `src/lib/anniversary.ts` 의 `isHearted`·`applyHeart`·`guessAnnKind`·`upcomingStarred`·`upcomingDays`, 앱 `domain/Recurrence.kt` `Anniversaries` 의 같은 이름. 화면: 웹 `EventEditor.tsx` `.ed-heart`, 앱 `ui/EditorScreen.kt`.
- 2026-12-18 사용자 '하트는 편집 안 들어가도 바로 누를 수 있게', '디데이 너무 많이 남은 거 벌써부터 봐 봤자 의미 없다': 일정 방 요약 카드 제목 오른쪽에도 하트(웹 `EventRoom.tsx` `.room-heart`, 앱 `EventScreen.kt` `EventSummary` 의 `canHeart`, 할 일 목록엔 없음). 누르면 바로 `applyHeart` 로 저장. 달력 위 띠는 `BAND_DAYS`(30일) 안에 든 날만 보이고, 띠를 눌러 여는 '다가오는 날' 목록·설정의 기념일 목록은 그대로 1년 넘게. 편집 화면 안내는 '한 달 앞부터 달력 위에 D-day 로 보여요'.
- 거쳐 온 안(안 씀): 제목 옆 별(★ 따로), 'D-day' 한 줄 칩(안 함·기다리는 날·기념일). 사용자는 선택지가 늘면 복잡하다고 본다.

## 미리 챙겨요 · 일정 대화의 AI (2026-12-16)

- 계기: 중미산 등산 때 아래 날씨만 보고 갔다가 정상이 춥고 눈이 쌓여 아이젠 없이 위험했다. 정해진 규칙 대신 AI 가 일정 값(제목·날짜·시간·카테고리·메모·준비물·대화)과 지난 기록(메모·대화가 남은 지난 2년 일정)을 읽고 판단한다. 설정 화면은 없다.
- 이름 없이 **로봇 프사를 단 대화 참여자**로 보인다(2026-12-17 사용자: "얘기를 한지도 몰랐어. 로봇 프사로 같이 대화에 참여하는 것처럼 채팅창과 알림이 오는 방식으로"). 짝의 말처럼 왼쪽 말풍선 + 동그라미 안 로봇(웹 `Icon` `robot`, 앱 `Ic.robot`), 준비물이 있으면 말풍선 아래 말풍선 너비의 검정 버튼 `+ 준비물 추가 아이젠 · 장갑`(누르면 테두리만 남은 '준비물에 추가했어요'. 2026-12-17 사용자: '준비물에 넣기'를 '준비물 추가'로, 버튼 같지 않아 보인다). 서버에 남는 작성자 이름은 `src/lib/bot.ts` 의 `BOT_NAME`('미리 챙겨요', 옛 앱에 보이는 이름).
- 아침 말도 같은 로봇 말풍선(예전 테두리 카드·PR 36 의 물음 아래 접힌 한 줄은 없앰).
- 매일 아침 9시(KST) cron `prepTips`(annReminders 다음): 앞으로 10일 회차 중 새로 생기거나 바뀐 것만 AI 판단 한 번(`prep.plan`, 구조화 출력·검색 없음) → `prep` 표에 알릴 날(notifyOn)·찾아볼 것·이어지는 교훈. 알릴 날이 되면 웹 검색으로 찾아보고(`prep.say`) 그 일정 대화에 한 마디 + 두 사람에게 알림('대화·사진 일기' 묶음). 회차마다 한 번, 하루 3개까지, 찾아봐도 챙길 게 없으면(SKIP) 남기지 않는다. 한 사람이라도 AI 에 동의해야 돈다.
- 대화 물음에 답하기(부르지 않아도): 새 말(`worthReading`: 네 글자 이상)이 올라오면 `onComment` 훅이 검색 없이 가볍게 판단(`prep.judge`, 짝에게 하는 말·약속 정하기는 false) → 도울 수 있으면 `bot-{말 id}` 로 '•••'(`pending`) 말을 두고 웹 검색 답(`prep.note`, 2~3문장)으로 채운 뒤 두 사람에게 알림(제목 `🤖 {일정 제목}`, '대화·사진 일기' 묶음). SKIP·실패면 '•••' 를 지운다. 말한 사람이 AI 에 동의했을 때만 읽고, 하루 25번(`MAX_READS`, prep 표 `reads:날짜`)까지. 화면은 그런 말을 보낸 뒤나 '•••' 가 있으면 2분까지 3초마다 받아 온다. 물은 말을 지우면 답도 지운다. 거쳐 온 안: '도우미' 낱말로 부르기(PR 34), ✦ 버튼(사용자: 버튼은 잘 안 쓴다), 물음 아래 조용한 한 줄·알림 없음(PR 36, 사용자: 얘기한 줄도 몰랐다).
- 서버 `server/features/prep.js`, 글 답(웹 검색) `server/ai.js` 의 `aiText`(web_search_20260318, pause_turn 이어 받기. 웹 검색은 인용과 섞여 JSON 스키마 출력과 같이 쓰지 않고, 답 끝 `준비물: a, b` 줄을 `splitItems` 로 뗀다). `couple.js` 의 `addComment` 뒤 훅은 `env.defer`(일꾼은 `ctx.waitUntil`)로 뒤에서 돈다. 테스트 `server/test/prep.test.js`(`settle()` 로 뒤 작업을 기다림).
- AI 말 = comments 표의 `{ authorId: null, authorName: BOT_NAME, bot: true, body, pending?, items?, itemsAdded?, replyTo?, prepFor? }`(`note` 는 PR 36 때 방식, 지금은 보통 말풍선으로 보인다). 옛 앱에는 그 이름의 보통 말로 보인다. `addPrepItems({ commentId })` 가 이미 있는 이름은 건너뛰고 준비물에 넣는다.
- AI 켜기·끄기(2026-12-17): 앱 설정 'AI' 줄(스위치, 켜면 동의 창 `AiConsentDialog`), 웹 설정 'AI' 묶음('AI 쓰기' 스위치, 켜면 동의 문구 확인 창). 그 전에는 자동 입력·쉬는 날·기념일 화면에서 처음 쓸 때만 켜졌고 끄는 곳이 없었다.
- AI 에는 이름 대신 A·B 로 보낸다. 동의 문구(`AI_CONSENT_TEXT`, 웹 `src/lib/ai.ts`, 앱 `ui/AiConsent.kt`)에 메모·일정 대화·웹 검색을 넣었다.
- 이름·프사 바꾸기(2026-12-17 사용자 요청): 설정 AI 묶음의 '대화 속 AI' 줄(웹 `BotSheet`, 앱 `BotDialog`). 서버 `setBotProfile({ name?, avatar? })` 가 바꾼 사람 `prefs.bot = { name, avatar, at }` 에 두고 짝 줄의 옛 값은 지워 둘에게 같게 보인다(`botProfile`/`BotProfile.of` = 가장 나중 `at`). 이름은 12자, 비우면 이름 없음(대화에 이름 줄 없음). 프사는 내 프로필 사진과 같은 `uploadPhoto` → 안 쓰게 된 옛 파일은 지운다. 이름이 있으면 알림 제목이 `🤖 이름 · 일정 제목`. 서버에 남는 말의 작성자 이름(`BOT_NAME`)은 그대로라 옛 앱에는 '미리 챙겨요'로 보인다.
- 화면: 웹 `EventRoom.tsx`(`li.bot`·`BotAvatar`·`.bot-add`), 공용 `src/lib/bot.ts`, 앱 `ui/EventScreen.kt` 의 `Bubble`(c.bot 이면 `BotAvatar`·이름·`AddItemsButton`)·`Bot`, `Repo.addPrepItems`. 'AI 도우미' 문구도 'AI' 로 바꿨다(동의 문구·오류 문구). 미리보기 예시에 '중미산 등산'(저장 키 v6).
- 하트와의 관계: 하트를 켠 기다리는 일정(`starred`, 여행 등)은 예약·준비할 시간이 있게 21일 앞부터 본다(보통 일정은 10일). 기념일(하트 + 매년)은 빼고 기념일 알림(2주 전 제안·당일 축하, 사용자가 2026-12-12 정한 원칙)에 맡긴다.

## 아침 브리핑 · 알림 탭의 AI 기록 (2026-12-18)

- 사용자 말 "AI가 답변하는 내용도 있잖아? 알림탭 유지하고 내가 일정을 추가했어요 말고 ai로 브리핑 같은 알림을 주자." 알림 탭은 혼자일 때도 있고, 혼자면 내가 한 일('내가 일정을 추가했어요')은 빼고 AI 가 남긴 것만 쌓인다(웹 `store.tsx` 의 `activity`, 앱 `ActivityScreen` 의 `list`. 예전에 함께 쓰던 사람이 남긴 알림은 그대로). 둘이 쓸 때는 예전처럼 두 사람이 한 일 + AI 기록.
- AI 기록 = activity 표의 `actorId: null` 줄(서버 `couple.js` 의 `logAi`). 종류: `ai_brief`(아침 브리핑, 묶음 suggest) · `ai_prep`(미리 챙겨요 한 마디, talk) · `ai_answer`(대화 물음에 한 답, talk) · `ai_ann`(기념일 2주 전·당일 알림, suggest, 제목 = 알림 제목). `prep.js` 의 `postBot`·`anniversary.js` 의 `annReminders` 가 폰 알림을 보낼 때 같이 남긴다.
- **아침 브리핑**(`prep.js` 내부 함수 `dailyBrief`, 매일 9시 cron 에서 annReminders 다음·prepTips 앞): 오늘 일정(시간·메모·아직 안 챙긴 준비물)·오늘 남은 할 일·내일 일정·7일 안의 기다리는 날/기념일을 읽고 2~4문장을 쓴다(`aiText`, 검색 없음, `BRIEF_SYSTEM`: 받은 정보에 없는 날씨 등은 지어내지 않음, 알릴 게 없으면 SKIP). 알림 탭에 남기고 `pushTo` 로 알린다(제목 `🤖 오늘 브리핑`, 누르면 `./#/activity`, tag `brief-날짜`). 하루 한 번(prep 표 `brief:날짜`), 오늘도 내일도 아무것도 없으면 AI 를 부르지 않는다. 한 사람이라도 AI 를 켜고 키가 있어야 돈다. 할 일은 각자 것이라 둘이 쓸 때는 수만, 혼자면 내용까지 읽는다.
- 화면: 로봇 프사(대화 속 AI 프로필 `botProfile`) + 이름(없으면 'AI') + '오늘 브리핑'/'미리 챙겨 봤어요'/'물음에 답했어요', 기념일은 이름 없이 제목만(AI 를 꺼도 오는 알림이라). 브리핑은 글 전부, 그 밖은 세 줄까지. 누르면 브리핑은 그 날 달력, 기념일은 기념일 제안 화면, 나머지는 일정 방. 웹 `ActivityView.tsx`, 앱 `ui/OtherScreens.kt` 의 `AiActivityRow`. 혼자이고 알림이 없으면 안내(AI 를 껐으면 '설정에서 AI 켜기').
- 옛 앱(이 종류를 모르는 APK)에는 '상대님이' + 제목·글로 보인다.
- 테스트 `server/test/prep.test.js` 의 '아침 브리핑 · 알림 탭의 AI 기록'.

## 알림 탭 = AI 와 나누는 대화 공간 (2026-12-20)

- **탭 이름 '대화'**(2026-12-23 사용자 "로봇 탭 아이콘 바꿔줘" → "비서 말고 다른 이름은?" → "대화로 하고 A안 아이콘으로 하자"): 아래 탭·제목은 '대화', 아이콘은 말풍선 + 반짝임(웹 `TabIcon` 의 activity, 앱 `Ic.tabTalk`, 시안 프로젝트 파일 `tab-icon/`). 로봇 `robot`/`Ic.robot` 은 대화 속 AI 프사에만 쓴다. 거쳐 온 이름: 알림 → 비서(2026-12-21, "알림인 것이 좀 어색하지 않아?") → 대화. 일정마다 있는 대화는 '일정 방 대화'로 가려 부른다. 주소·코드 이름(`/activity`, `ActivityView`, `Tab.Activity`)과 설정의 '알림'(폰 알림 켜기·받을 범위)은 그대로. 이 문서의 '알림 탭'·'비서 탭'·'비서에게'는 이 탭이다.

- 사용자 말 "오늘의 브리핑에 피드백을 해주고 싶은데" → "알림 창 자체가 하나의 대화 공간이 되는 방식은 어때?", "여러 상황들을 고려해서 사용성이 떨어지지 않도록". 시안 그림은 프로젝트 파일 `ai-chat-tab/`(혼자 · 둘이 A 한 흐름 · 둘이 B 위 두 칸 · AI 꺼짐). 둘이 쓸 때는 A(한 흐름, 상대 소식은 테두리 작은 카드)로 만들었다.
- 줄기: 오래된 것이 위, 새것이 아래(대화처럼, 열면 맨 아래). 날이 바뀌면 가운데 날짜 줄, 열기 전 본 시각 뒤 첫 알림 앞에 빨간 '새 알림' 줄. **내가 한 일('내가 일정을 바꿨어요')은 혼자든 둘이든 뺀다.** AI 말(브리핑·미리 챙겨요·물음 답)은 왼쪽 말풍선(브리핑은 테두리) + 아래 작은 단추('오늘 달력 보기', 일정 제목), 상대 소식·기념일은 테두리 작은 카드. 같은 사람이 같은 날 잇달아 한 같은 종류(일정 추가 여러 개 등)는 카드 한 장(대상은 단추 줄), 댓글은 묶지 않는다. 규칙 웹 `src/lib/talk.ts`, 앱 `domain/Talk.kt`(테스트 둘 다).
- 아래 입력 칸(혼자 '브리핑에 답하거나 물어보기', 둘이 'AI 에게 말하기 · 둘이 같이 봐요'). AI 를 껐거나 부를 키가 없으면 입력 칸 대신 켜는 줄 하나('켜기'/'키 넣기' → 설정). 답을 쓰는 동안 '•••', 실패하면 내 말 아래 '다시 보내기'(같은 id 로 다시 보내 이미 받은 답이면 그대로). AI 답에는 폰 알림을 보내지 않는다.
- 서버 `server/features/ai-chat.js`: `aiChat()`(나에게 보이는 말), `askAi({id, text})`(500자, 사람마다 하루 40번), `undoAiGuide({id})`. 'aichat' 표(동기화·내보내기 밖, 90일·사람마다 300줄, 연결 해제 때 지움). AI 는 앞뒤 일정(지난 3일~14일), 말한 사람의 할 일, 알림 탭의 최근 AI 말, 지금 지침, 이 대화의 지난 16줄(둘이면 A·B 로 누가 한 말인지)을 읽고 구조화 답(`reply`·`needSearch`·`saveGuide`·`newGuide`·`guideNote`). 찾아봐야 하는 물음이면 웹 검색으로 한 번 더(`chat.search`).
- **앞으로도 지킬 말은 내 지침에 담는다**: '일정 나열 말고 짧게', '내일 일정은 빼 줘', '월요일은 늘 쉬어' 같은 말이면 AI 가 지금 지침에 합쳐 다시 쓴 전체를 저장(`saveAiRow`)하고, 답 아래 '✓ 내 지침에 담았어요 · {한 마디} 되돌리기'. 되돌리면 담기 전 지침으로(그 뒤 지침이 또 바뀌었으면 `guide_changed`). 한 번 묻는 말은 담지 않는다. 담긴 지침은 설정 → 대화 속 AI → 내 지침에서 그대로 보고 고친다.
- 옛 앱(이 화면이 없는 APK)은 예전 알림 목록 그대로다(서버 기록은 같다).
- **일정·할 일 바로 넣기**(2026-12-21 사용자: "일정과 할 일을 상황에 맞춰서 알아서 추가해줘". 계기: '3월 21일에 재등록하라고 알려 줘'를 지침에 담고 '할 일에 직접 추가하라'고 답함). askAi 구조화 답의 `adds`(최대 5개)를 서버가 바로 넣는다. 정해진 때에 가거나 만나는 것 = 일정(시간·여러 날·매주/매달/매년·카테고리·메모), 그날 처리할 일(등록·결제·신청·연락) = 할 일. 넣어 달라는 말이 없어도 말 속에 날짜가 정해진 새 약속·할 일이 분명하면 묻지 않고 넣고, 날짜를 모르면 묻는다. 날짜가 정해진 한 번의 일은 지침에 담지 않는다. 넣기는 화면 함수 `saveEvent`·`saveCategory` 를 `ctx.fns` 로 그대로 불러 같은 검사·동기화·상대 알림을 탄다. 기본 카테고리는 하나뿐이면 그것, 둘이면 내 이름 카테고리 → 함께. 같은 날 같은 이름(빈칸 무시)은 건너뛴다. 답 줄에 `added = { items: [{kind, eventId, itemId?, title, date, startTime?}], undone }`, 화면은 답 아래 '✓ 할 일 · 3월 21일 (일) 수영 재등록'(누르면 일정 방/그 날 달력) + '되돌리기'(`undoAiAdd`: 일정은 지워 휴지통으로, 할 일은 그 줄만 빼고 비면 목록째). 넣은 뒤 화면이 바로 다시 받아 온다(웹 `reload`, 앱 `Repo.pull`). 줄 문구 웹 `talk.ts` 의 `addedLabel`, 앱 `AiAdded.label`.

- **AI 대화를 둘이 같이 본다**(2026-12-21 사용자: "AI 같이 쓰는 데 대화를 한 쪽에서만 보니까 어색해", 시안 그림 프로젝트 파일 `ai-news/` Ⓒ). 둘이 쓰는 동안 남긴 말·답에 `shared: true` 를 붙이고 `aiChat({ shared: true })` 가 두 사람에게 준다(shared 를 안 보내는 옛 APK 에는 내 말만, 상대 말을 내 말처럼 그리지 않게)(각 줄 `userId` = 말한 사람, 답이면 물은 사람). 그 전에 '나만 보여요'로 남긴 말(shared 없음)과 혼자일 때 한 말은 계속 쓴 사람만 본다. 상대가 한 말은 왼쪽에 프사·이름(웹 `.talk-partner`, 앱 `ChatLine`), AI 답은 물은 사람에게 한다(`pairTone(role)`). '내 지침에 담았어요' 줄은 말한 사람에게만 내려보내고(지침은 사람마다), 넣은 일정·할 일의 '되돌리기'도 말한 사람만. 상대가 AI 와 말해도 폰 알림은 없고 '새 알림' 줄 뒤로 보인다.
- **상대 소식을 AI 가 정리**(2026-12-21 사용자: "상대방이 바꾼 일정이나 댓글 등 기존의 알림 항목들도 AI가 설명해주는 방식, 너무 자잘하게 말고 적당히 정제해서", 시안 Ⓐ). 비서 탭을 열 때 화면이 `aiNews({ since: 열기 전 본 시각 })` 를 부른다. 서버는 그 뒤·지난 정리 뒤·3일 안의 상대 알림(받는 범위 안, `NEWS_LABEL` 종류)이 `NEWS_MIN`(2)개 이상이면 AI 가 1~3문장으로 정리(`kind: 'news'`, 주어 없이, 바뀐 날짜·시간과 남긴 말 위주, 체크·반응은 줄이거나 뺌, 바뀐 일정은 지금 값을 함께 보냄)하고 단추로 보일 알림(`targets`, 최대 3)을 고른다. aichat 표에 `role: 'news'`(받는 사람 것, 상대에게 안 보임, `upTo` = 정리한 마지막 알림 시각)로 남긴다. 상대가 남긴 말(댓글)은 상대도 AI 를 켰을 때만 그대로 보낸다. AI 를 껐거나 키가 없거나 하나뿐이면 정리하지 않고 지금처럼 카드. 화면은 정리한 알림을 줄기에서 빼고 '○○님 소식' 말풍선 + 단추 + '하나씩 보기 n'(펼치면 원래 카드, 같은 종류는 묶음)으로 보인다. 규칙 웹 `talk.ts` 의 `buildTalk(…, news)`·`groupNews`, 앱 `Talk.build(…, news)`·`TalkItem.Digest`. 댓글을 정리에서 빼려면(시안 Ⓑ) `NEWS_QUOTES = false`.

## 내 AI 키: 사람마다 Claude 또는 ChatGPT (2026-12-18)

- 사용자 말 "AI는 각자의 API 키 넣어서 쓰는 방식으로. 클로드든 챗지피티든 키 입력 받아서." API 키로는 Claude·ChatGPT 앱의 메모리를 읽을 수 없다(앱 안 기능)고 알렸고, 메모리를 붙여 넣는 '나에 대해' 칸 안 대신 사용자가 **각자 키만**을 골랐다(맞춤은 지금처럼 일정·대화를 읽어서).
- 화면: 웹 설정 AI 묶음 '내 AI 키'(`components/AiKeySheet.tsx`), 앱 설정 '내 AI 키'(`ui/AiKeyDialog.kt`). 키를 붙여 넣으면 모양으로 가른다(`sk-ant-…` = Claude, 그 밖의 `sk-…` = ChatGPT, `providerOfKey` 세 곳 같게). 넣을 때 모델 목록을 한 번 불러 맞는 키인지 본다(틀리면 `ai_key_invalid`).
- 서버 `server/features/ai.js`: `setAiKey({key})`(빈 값 = 지우기), `aiStatus()` → `{ ready, consent, key: {provider, hint}|null, shared }`. 키는 커플 저장소 `aikeys` 표(id = userId)에만 두고 동기화·내보내기·짝 화면에 내보내지 않는다(끝 네 글자만). 짝 해제·계정 삭제(`end`) 때 바로 지운다.
- 키 고르기 `server/ai.js` 의 `pickAiKey`/`aiEnvFor(ctx, who)`: 요청한 사람 키 → 없으면 일꾼 비밀 값 `ANTHROPIC_API_KEY`(공용). 공용 키는 **옛 서버에서 옮겨 온 첫 커플(만든 두 사람)과 일꾼 변수 `AI_SHARED_COUPLES`(쉼표로 나눈 커플 id)만** 쓴다(2026-12-18 사용자 "연결되었으면 공용 키로 묶어서 쓰고 다른 사람들은 각자의 키를"). 일꾼 `Couple.sharedAi` 가 디렉터리 `legacyCoupleId` 를 한 번 묻고, 그 밖의 커플은 `withSharedKey` 로 공용 키가 없는 것처럼 보인다(테스트는 `memoryService({ sharedAi })`). cron(미리 챙겨요·기념일·쉬는 날 프로필)은 AI 를 켜고 키를 넣은 사람이 하루씩 번갈아 낸다.
- **내 AI 지침**(2026-12-19 사용자 "내 ai 지침도 입력할 수 있도록"): 설정 '대화 속 AI' 창(웹 `SettingsView.tsx` 의 `BotSheet`, 앱 `OtherScreens.kt` 의 `BotDialog`) 아래 '내 지침' 칸(1000자, `AI_GUIDE_MAX`). 이름·프사는 둘에게 같고 지침은 사람마다(상대에게 안 보임). 서버 `setAiGuide({guide})`, `aiStatus().guide`. 키와 같은 `aikeys` 줄의 `guide`(키를 지워도 남고, 둘 다 없으면 줄을 지움). `server/ai.js` 의 `aiEnvFor` 가 `aiGuideFor(ctx, who)` 로 고르고 `aiJson`·`aiText` 가 `withGuide` 로 시스템 프롬프트 **끝에** 붙인다(답 형식이 먼저라는 말과 함께). 내가 부른 AI(물음 답·자동 입력·쉬는 날 묻기·기념일 아이디어)는 내 지침만, 함께 받는 말(cron: 아침 브리핑·미리 챙겨요·쉬는 날 프로필)은 AI 를 켠 사람들 지침을 `[A 의 지침]`·`[B 의 지침]` 으로 모은다. 캐시 키도 지침마다 따로.
- ChatGPT 는 OpenAI Responses API 를 `env.fetch` 로 직접 부른다(`OPENAI_MODEL`, JSON 은 `text.format` json_schema, 스키마가 strict 조건에 맞으면 strict, 웹 검색은 `web_search` 도구 + `max_tool_calls`, 인용 링크는 `stripLinks` 로 뗀다). 오류 코드는 Claude 와 같다. 테스트 `server/test/ai-keys.test.js`.

## 휴지통 (2026-12-18)

- 사용자 말 "설정에 휴지통 만들어줘. 삭제한 일정이나 일기, 메모가 쌓여 있으면 좋겠어." 설정 → 휴지통(앱 `Screen.Trash` → `ui/TrashScreen.kt`, 웹 `components/TrashSheet.tsx`). 최근에 지운 것부터, 줄마다 `되살리기`·`영구 삭제`(빨강). 30일이 지나면 저절로 지운다.
- 서버: `deleteEvent`·`deleteMemo`·`deleteDiary` 가 지우면서 `trash` 표에 `{ kind, itemId, rows: { events, comments | memos | diary }, deletedBy, deletedAt }` 를 넣는다(`couple.js` 의 `toTrash`). 일정은 대화·사진도 같이. **할 일 목록(할 일 카테고리 일정)은 넣지 않고** 바로 지운다. `importBundle` 의 `drop` 도 넣지 않는다.
- 사진 파일은 휴지통에 있는 동안 남겨 두고(`knownPhotos` 에 포함) 영구 삭제·30일 뒤에 지운다. `trash` 표는 동기화하지 않는다(`SYNCED` 에 없음). 화면이 `listTrash` 로 그때그때 받는다.
- `server/features/trash.js`: `listTrash`(30일 지난 것은 이때도 비움), `restoreTrash({id})`(같은 id 로 다시 넣어 번호가 올라 두 기기에 동기화로 감, 일정은 짝에게 '지운 일정을 되살렸어요' 알림 + 알림 탭 `event_created`), `purgeTrash({id})`(일기는 쓴 사람만), 매일 새벽 3시 cron `sweepTrash`. `deleteCategory` 는 휴지통 안 일정·메모의 카테고리도 옮긴다.
- 옛 앱(휴지통 화면이 없는 APK)도 지우면 서버 휴지통에 들어가므로 웹·새 앱에서 되살릴 수 있다.

## 타임트리 가져오기 없앰 (2026-12-17)

- 사용자 요청('타임트리에서 가져오기 설정은 이제 없애줘'): 옮기기가 끝나 웹 설정의 '타임트리에서 가져오기'(.ics·.json 고르기)를 없앴다. 화면 쪽 `src/lib/timetree.ts`·`ics.ts`·`tools/timetree-export.js`, 화면 저장소의 `importBundle` 도 지웠다. 앱에는 원래 없었다.
- 서버 `importBundle`(couple.js·core.js)과 그 테스트는 남겨 두었다(이미 가져온 일정의 `sourceUid`·대화 `authorName` 은 그대로). 다시 필요하면 git 기록(PR 15·16·25)에서 되살린다.
