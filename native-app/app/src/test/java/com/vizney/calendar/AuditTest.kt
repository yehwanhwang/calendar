package com.vizney.calendar

import com.vizney.calendar.domain.CalEvent
import com.vizney.calendar.domain.ChecklistItem
import com.vizney.calendar.domain.Recurrence
import com.vizney.calendar.domain.Remind
import com.vizney.calendar.domain.RepeatEdit
import com.vizney.calendar.data.json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** 반복의 격주·끝·뺀 날, 미리 알림(웹 audit.test.ts 와 같은 규칙) */
class AuditTest {
    private fun ev(repeat: String = "none", days: List<Int> = emptyList(), every: Int = 1, until: String? = null) =
        CalEvent(id = "e1", title = "운동", startDate = "2027-01-04", repeat = repeat, repeatDays = days, repeatEvery = every, repeatUntil = until)
    private fun dates(e: CalEvent, to: String = "2027-02-28") = Recurrence.expand(e, "2027-01-01", to).map { it.date }

    @Test fun 격주는_시작한_주부터_두_주마다() {
        assertEquals(listOf("2027-01-04", "2027-01-08", "2027-01-18", "2027-01-22", "2027-02-01", "2027-02-05"), dates(ev("weekly", listOf(1, 5), 2), "2027-02-05"))
        // 보는 범위가 중간에서 시작해도 같다
        assertEquals(listOf("2027-01-18"), Recurrence.expand(ev("weekly", every = 2), "2027-01-10", "2027-01-20").map { it.date })
    }

    @Test fun 이_날만_빼기와_이후_모두() {
        val e = ev("weekly")
        assertEquals(listOf("2027-01-04", "2027-01-18", "2027-01-25"), dates(RepeatEdit.remove(e, "2027-01-11", RepeatEdit.Scope.One)!!, "2027-01-31"))
        assertEquals(listOf("2027-01-04", "2027-01-11"), dates(RepeatEdit.remove(e, "2027-01-18", RepeatEdit.Scope.After)!!))
        assertNull(RepeatEdit.remove(e, "2027-01-04", RepeatEdit.Scope.After))
        assertNull(RepeatEdit.remove(e, "2027-01-11", RepeatEdit.Scope.All))
        // 하나 남은 회차를 빼면 통째로 지운다
        assertNull(RepeatEdit.remove(ev("weekly", until = "2027-01-05"), "2027-01-04", RepeatEdit.Scope.One))
    }

    @Test fun 떼어_낸_날은_반복_없는_새_일정() {
        val e = ev("weekly").copy(endDate = "2027-01-05", starred = true, checklist = listOf(ChecklistItem("c1", "물", true)))
        val one = RepeatEdit.detach(e, "2027-01-11")
        assertNotEquals("e1", one.id)
        assertEquals(listOf("2027-01-11", "2027-01-12", "none", false), listOf(one.startDate, one.endDate, one.repeat, one.starred))
        assertEquals(listOf("물" to true), one.checklist.map { it.text to it.done })
    }

    @Test fun 반복_글() {
        assertEquals("", RepeatEdit.text(ev()))
        assertEquals("매주 반복", RepeatEdit.text(ev("weekly", listOf(1))))
        assertEquals("매주 월·수 반복", RepeatEdit.text(ev("weekly", listOf(1, 3))))
        assertEquals("2주마다 금 반복 · 3월 31일까지", RepeatEdit.text(ev("weekly", listOf(5), 2, "2027-03-31")))
        assertEquals("매월 반복 · 2028년 1월 4일까지", RepeatEdit.text(ev("monthly", until = "2028-01-04")))
    }

    @Test fun 미리_알림_이름() {
        assertEquals("당일 오전 9시", Remind.label(ev().copy(remind = 0)))
        assertEquals("시작할 때", Remind.label(ev().copy(remind = 0, startTime = "10:00")))
        assertEquals("2시간 전", Remind.label(ev().copy(remind = 120, startTime = "10:00")))
        assertEquals("", Remind.label(ev()))
        assertEquals(0, Remind.fit(30, true))
        assertEquals(1440, Remind.fit(1440, true))
        assertEquals(30, Remind.fit(30, false))
    }

    /** 새 칸은 비어 있어도 늘 보낸다: 서버는 없는 칸을 '이 칸을 모르는 옛 앱'으로 보고 원래 값을 남긴다 */
    @Test fun 새_칸은_비어_있어도_보낸다() {
        val o = json.encodeToString(CalEvent.serializer(), ev())
        for (k in listOf("\"place\":\"\"", "\"remind\":null", "\"repeatEvery\":1", "\"repeatUntil\":null", "\"skipDates\":[]", "\"starred\":false")) assertTrue(k, k in o)
        // 옛 서버 줄(칸이 없거나 null)도 읽는다
        assertEquals(ev(), json.decodeFromString(CalEvent.serializer(), """{"id":"e1","title":"운동","startDate":"2027-01-04","endDate":"2027-01-04","place":null,"repeatEvery":null}"""))
    }
}
