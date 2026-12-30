package com.vizney.calendar

/**
 * 서비스 이름과 소개 문구를 한 곳에 둔다.
 * 이름 자체는 build.gradle.kts 의 brandName 에서 바꾼다(앱 이름 @string/app_name 도 같이 바뀐다).
 */
object Brand {
    val NAME: String = BuildConfig.BRAND_NAME
    /** 첫 화면 이름 아래 한 줄 */
    const val TAGLINE = "일정·할 일·메모·사진 일기를 한 곳에. 원하면 한 사람과 같이 써요."
    const val WEB_URL = "https://calendar.vizney.com/"
    const val WEB_HOST = "calendar.vizney.com"
    /** 앱을 받는 곳. 정식판은 여기 Latest 의 calendar.apk */
    const val RELEASES_URL = "https://github.com/yehwanhwang/calendar/releases"
    const val PRIVACY_URL = "https://calendar.vizney.com/privacy/"
    const val TERMS_URL = "https://calendar.vizney.com/terms/"
    /** 약관·방침 페이지가 웹에 올라가면 true 로. 그 전에는 링크와 동의 문구를 숨긴다(죽은 링크가 안 보이게). */
    val LEGAL_PAGES_LIVE: Boolean = false
    /** 초대 코드 길이(서버와 같게) */
    const val INVITE_LENGTH = 6
    /** 초대 코드에 쓰는 글자: 헷갈리는 0·O·1·I 는 뺀다 */
    const val INVITE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

    /** 넣은 코드 다듬기: 띄어쓰기·하이픈은 빼고 대문자로, 쓰지 않는 글자는 버린다 */
    fun normalizeInvite(code: String): String = code.uppercase().filter { it in INVITE_CHARS }.take(INVITE_LENGTH)

    /** 초대 링크: 앱이 깔려 있으면 앱이, 없으면 웹이 코드를 채워 연다. 카카오톡 안 화면에서도 남도록 코드는 # 뒤가 아니라 ? 뒤에 둔다(웹 brand.ts 와 같게). */
    fun inviteLink(code: String): String = "${WEB_URL}invite/?invite=$code"

    /** 짝에게 보낼 초대 문구(웹과 같은 문구) */
    fun inviteMessage(code: String, from: String): String =
        "${if (from.isBlank()) "함께 쓰자고" else "${from.trim()}님이"} ${NAME}에 초대했어요.\n" +
            "아래 주소를 열어 카카오로 로그인하면 같은 캘린더를 써요.\n" +
            "${inviteLink(code)}\n" +
            "초대 코드: $code"

    /** 이름 뒤에 '님'을 붙인다. 아직 짝이 없으면 그냥 '짝'. 둘 다 받침으로 끝나 과·은·이 를 붙일 수 있다. */
    fun partnerCall(name: String?): String = name?.trim()?.takeIf { it.isNotEmpty() }?.let { "${it}님" } ?: "상대방"
}
