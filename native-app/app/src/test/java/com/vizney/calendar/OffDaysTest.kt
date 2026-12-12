package com.vizney.calendar

import com.vizney.calendar.data.OffCycle
import com.vizney.calendar.data.OffPattern
import com.vizney.calendar.domain.CalEvent
import com.vizney.calendar.domain.Category
import com.vizney.calendar.domain.OffDays
import com.vizney.calendar.domain.Recurrence
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** 달력 쉬는 날 빗금: 서버 server/freetime.js 와 같은 판정인지 */
class OffDaysTest {
    private val cats = mapOf(
        "both" to Category("both", owner = "both"),
        "a" to Category("a", owner = "husband"),
        "b" to Category("b", owner = "b"),
        "todo" to Category("todo", owner = "both", kind = "todo"),
    )
    private val monday = OffPattern(weekdays = listOf(1))

    private fun range(events: List<CalEvent>, a: OffPattern?, b: OffPattern?, from: String, to: String) =
        OffDays.range(Recurrence.expandAll(events, from, to), cats, mapOf("a" to a, "b" to b), from, to)

    @Test fun titles() {
        assertEquals("off", OffDays.kindOf("연차"))
        assertEquals("off", OffDays.kindOf("휴무"))
        assertEquals("work", OffDays.kindOf("야간 근무"))
        assertNull(OffDays.kindOf("오후 반차"))
        assertNull(OffDays.kindOf("치과"))
    }

    @Test fun patterns() {
        // 2026-12-14 월, 12-15 화, 12-25 크리스마스(금)
        assertEquals(true, OffDays.isOffByPattern(monday, "2026-12-14"))
        assertEquals(false, OffDays.isOffByPattern(monday, "2026-12-15"))
        assertEquals(true, OffDays.isOffByPattern(monday, "2026-12-25"))
        assertEquals(false, OffDays.isOffByPattern(monday.copy(holidays = false), "2026-12-25"))
        assertEquals(false, OffDays.isOffByPattern(monday.copy(extraWork = listOf("2026-12-14")), "2026-12-14"))
        assertNull(OffDays.isOffByPattern(null, "2026-12-14"))
        // 교대: 12-01 부터 4일 일하고 2일 쉼 → 12-05, 12-06 쉼, 12-07 다시 일함, 11-29(시작 전)도 같은 주기로
        val cyc = OffPattern(cycle = OffCycle("2026-12-01", 4, 2), holidays = false)
        assertEquals(false, OffDays.isOffByPattern(cyc, "2026-12-04"))
        assertEquals(true, OffDays.isOffByPattern(cyc, "2026-12-05"))
        assertEquals(true, OffDays.isOffByPattern(cyc, "2026-12-06"))
        assertEquals(false, OffDays.isOffByPattern(cyc, "2026-12-07"))
        assertEquals(true, OffDays.isOffByPattern(cyc, "2026-11-30"))
    }

    @Test fun bothAndOne() {
        val events = listOf(
            CalEvent("e1", title = "연차", categoryId = "a", startDate = "2026-12-24"),
            CalEvent("e2", title = "출근", categoryId = "b", startDate = "2026-12-21"),
            CalEvent("e3", title = "강릉 여행 휴가", categoryId = "both", startDate = "2026-12-29", endDate = "2026-12-30"),
            CalEvent("e4", title = "휴무", categoryId = "todo", startDate = "2026-12-23"),
        )
        val d = range(events, monday, monday, "2026-12-20", "2026-12-31")
        // 월요일 둘 다 패턴으로 쉬지만 짝은 '출근' 일정이 있어 나만 쉼
        assertTrue(d["2026-12-21"]!!.a)
        assertFalse(d["2026-12-21"]!!.b)
        assertFalse(d["2026-12-21"]!!.both)
        // 24일 나만 연차, 25일 공휴일은 둘 다, 29~30일 함께 휴가
        assertFalse(d["2026-12-24"]!!.both)
        assertTrue(d["2026-12-25"]!!.both)
        assertTrue(d["2026-12-29"]!!.both)
        assertTrue(d["2026-12-30"]!!.both)
        // 평일·할 일은 쉬는 날이 아님
        assertNull(d["2026-12-22"])
        assertNull(d["2026-12-23"])
        assertNull(d["2026-12-31"])
    }

    @Test fun unknownPartner() {
        // 짝이 패턴을 안 정했으면 짝은 쉬는 날로 치지 않는다 → 월요일은 나만
        val d = range(emptyList(), monday, null, "2026-12-14", "2026-12-14")
        assertTrue(d["2026-12-14"]!!.a)
        assertFalse(d["2026-12-14"]!!.b)
    }
}
