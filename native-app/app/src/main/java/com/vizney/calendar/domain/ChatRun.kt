package com.vizney.calendar.domain

import java.time.Instant

/**
 * 일정 대화에서 짝의 말과 AI 말을 같은 모양으로 보인다(2026-12-18 사용자: 와이프가 얘기하는 거랑 AI 가 얘기하는 게 UI 가 달라).
 * 왼쪽 말(짝·AI)은 같은 사람이 이어 말하면 첫 말에만 프사·이름을 달고, 다음 말은 프사 자리만 비워 둔다.
 * 웹 source/src/lib/chatRun.ts 와 같은 규칙.
 */
object ChatRun {
    private fun dayOf(iso: String): String? =
        runCatching { Instant.parse(iso).atZone(Dates.zone).toLocalDate().toString() }.getOrNull()

    /** 같은 사람(AI 는 AI 끼리)이 같은 날 바로 앞에 말했는지 */
    fun sameRun(prev: Comment?, c: Comment): Boolean {
        if (prev == null) return false
        if (prev.bot != c.bot) return false
        if (!c.bot && (prev.authorId != c.authorId || (c.authorId == null && prev.authorName != c.authorName))) return false
        val a = dayOf(prev.createdAt) ?: return true
        val b = dayOf(c.createdAt) ?: return true
        return a == b
    }
}
