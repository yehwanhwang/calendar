# 부부 캘린더 안드로이드 앱

calendar.vizney.com 화면을 그대로 여는 안드로이드 앱(Capacitor). 화면을 고치면 앱을 다시 깔지 않아도 바뀐다.
앱에서만 하는 일은 두 가지다: 카카오톡으로 로그인(`KakaoLoginPlugin.java`), 앱 알림(FCM).

- 빌드: `main` 에 이 폴더가 바뀌어 올라오면 GitHub Actions 가 APK 를 만들어 Releases 에 `calendar.apk` 로 올린다.
- 받는 주소: https://github.com/yehwanhwang/calendar/releases/latest/download/calendar.apk
- 카카오 네이티브 앱 키: `android/gradle.properties` 의 `KAKAO_NATIVE_APP_KEY`
- 서명 키: 저장소 비밀 값 `ANDROID_KEYSTORE_PASSWORD` 를 넣으면 첫 빌드가 키를 만들어 `android/app/release.keystore` 로 넣는다(그 암호 없이는 못 여는 파일). 비밀 값이 없으면 시험 빌드만 한다.
- 카카오에 등록할 것: 패키지명 `com.vizney.calendar`, 키 해시(빌드 기록과 릴리스 설명에 나온다).
- 앱 알림: 파이어베이스 `google-services.json` 을 `android/app/` 에 두거나 비밀 값 `GOOGLE_SERVICES_JSON` 에 넣으면 켜진다.
