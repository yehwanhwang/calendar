package com.vizney.calendar.domain

/**
 * 알림 받을 범위: 받는 사람이 고른다(웹 source/src/lib/notify.ts, 서버 couple.js 와 같은 규칙).
 * 끈 묶음은 폰 알림이 오지 않고 대화 탭에도 보이지 않는다. 짝이 들어옴·연결 해제 알림은 늘 온다.
 */
object Notify {
    data class Item(val key: String, val label: String, val sub: String)

    val DEFAULT = mapOf("event" to true, "talk" to true, "todo" to false, "suggest" to true)

    val ITEMS = listOf(
        Item("event", "일정", "추가하거나 바꾸거나 지울 때"),
        Item("talk", "대화·사진 일기", "일정 방 대화, 일기 글·하트·댓글"),
        Item("todo", "할 일 체크", "할 일·체크리스트를 추가하거나 체크할 때"),
        Item("suggest", "브리핑·기념일·쉬는 날", "아침 브리핑, 기념일 2주 전·당일, 둘 다 쉬는 날"),
    )

    /** 혼자 쓸 때 오는 알림은 AI 가 남긴 말과 아침 브리핑·기념일뿐이라 그 둘만 고른다(같은 묶음 키) */
    val SOLO_ITEMS = listOf(
        Item("talk", "AI가 남긴 말", "미리 챙겨 주는 말, 내 물음에 찾아본 답"),
        Item("suggest", "아침 브리핑·기념일", "오늘 일정 브리핑, 기념일 2주 전·당일"),
    )

    /** 알림 탭 기록 종류 → 묶음(없으면 null = 늘 보임) */
    fun groupOf(kind: String): String? = when {
        kind == "checklist" -> "todo"
        kind.startsWith("event_") || kind.startsWith("memo_") -> "event"
        kind == "comment" || kind == "reaction" || kind.startsWith("diary_") -> "talk"
        // AI 가 남긴 기록: 일정 대화에 남긴 말은 대화 묶음, 아침 브리핑·기념일은 제안 묶음
        kind == "ai_prep" || kind == "ai_answer" -> "talk"
        kind == "ai_brief" || kind == "ai_ann" -> "suggest"
        else -> null
    }

    fun wants(prefs: MemberPrefs?, group: String?): Boolean =
        if (group == null) true else prefs?.notify?.get(group) ?: DEFAULT[group] ?: true

    /**
     * 앱을 열고 지금 보고 있는 대화에 온 알림인지: 새 말이 화면에 바로 보이니 알림을 띄우지 않는다.
     * [tag] 는 서버가 단 알림 꼬리표(일정 방 대화 'comments-{일정 id}', 일기 하트·댓글 'diary-{일기 id}').
     * 일정이 바뀌었다는 알림('event-…')처럼 대화가 아닌 것은 그 방을 보고 있어도 띄운다.
     */
    fun watching(tag: String?, eventId: String?, diaryId: String?): Boolean =
        (eventId != null && tag == "comments-$eventId") || (diaryId != null && tag == "diary-$diaryId")

    /** 지금 값 전부(기본값 채움)에 하나를 바꾼 것 */
    fun with(prefs: MemberPrefs?, group: String, on: Boolean): Map<String, Boolean> =
        ITEMS.associate { it.key to wants(prefs, it.key) } + (group to on)
}
