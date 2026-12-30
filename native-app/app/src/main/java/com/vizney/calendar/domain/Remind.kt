package com.vizney.calendar.domain

/**
 * 일정 미리 알림(웹·서버 src/lib/remind.ts 와 같게). 알림은 서버가 보낸다.
 * 시각이 있는 일정은 시작 n분 전, 하루 종일 일정은 그날 오전 9시를 기준으로 n분 전.
 */
object Remind {
    /** 고를 수 있는 것(값, 이름) */
    val TIMED = listOf(0 to "시작할 때", 10 to "10분 전", 30 to "30분 전", 60 to "1시간 전", 1440 to "하루 전")
    val ALL_DAY = listOf(0 to "당일 오전 9시", 1440 to "하루 전 오전 9시")

    fun options(allDay: Boolean) = if (allDay) ALL_DAY else TIMED

    fun label(e: CalEvent): String {
        val m = e.remind ?: return ""
        options(e.allDay).firstOrNull { it.first == m }?.let { return it.second }
        return if (m % 1440 == 0) "${m / 1440}일 전" else if (m % 60 == 0) "${m / 60}시간 전" else "${m}분 전"
    }

    /** 하루 종일 ↔ 시간 있는 일정으로 바꿀 때: 고를 수 없는 값은 가장 가까운 것으로 */
    fun fit(remind: Int?, allDay: Boolean): Int? = if (remind != null && allDay && remind % 1440 != 0) 0 else remind
}
