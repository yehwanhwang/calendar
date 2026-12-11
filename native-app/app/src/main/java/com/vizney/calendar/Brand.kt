package com.vizney.calendar

/**
 * 서비스 이름과 소개 문구를 한 곳에 둔다.
 * 이름 자체는 build.gradle.kts 의 brandName 에서 바꾼다(앱 이름 @string/app_name 도 같이 바뀐다).
 */
object Brand {
    val NAME: String = BuildConfig.BRAND_NAME
    /** 첫 화면 이름 아래 한 줄 */
    const val TAGLINE = "둘이 함께 쓰는 일정, 대화, 사진 일기"
    const val WEB_URL = "https://calendar.vizney.com/"
    const val WEB_HOST = "calendar.vizney.com"
    const val PRIVACY_URL = "https://calendar.vizney.com/privacy/"
    const val TERMS_URL = "https://calendar.vizney.com/terms/"
    const val DELETE_INFO_URL = "https://calendar.vizney.com/delete-account/"
    const val STORE_URL = "https://play.google.com/store/apps/details?id=com.vizney.calendar"
    /** 초대 코드 길이(서버와 같게) */
    const val INVITE_LENGTH = 6
    /** 초대 코드에 쓰는 글자: 헷갈리는 0·O·1·I 는 뺀다 */
    const val INVITE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

    /** 넣은 코드 다듬기: 띄어쓰기·하이픈은 빼고 대문자로, 쓰지 않는 글자는 버린다 */
    fun normalizeInvite(code: String): String = code.uppercase().filter { it in INVITE_CHARS }.take(INVITE_LENGTH)

    /** 짝에게 보낼 초대 문구 */
    fun inviteMessage(code: String, from: String): String =
        "${from.ifBlank { "짝" }}님이 ${NAME}에 초대했어요.\n" +
            "앱을 설치하고 카카오로 로그인한 뒤 초대 코드 $code 를 넣어 주세요.\n" +
            "앱: $STORE_URL\n" +
            "컴퓨터: ${WEB_URL}#/join?code=$code"
}
