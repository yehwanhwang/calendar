package com.vizney.calendar

import com.vizney.calendar.domain.CalTab
import com.vizney.calendar.domain.CalTabs
import com.vizney.calendar.domain.Marks
import com.vizney.calendar.domain.Member
import com.vizney.calendar.domain.MemberPrefs
import org.junit.Assert.assertEquals
import org.junit.Test

/** 탭 달력: 서버 server/test/cal-tabs.test.js 와 같은 경우 */
class CalTabsTest {
    private val today = "2026-12-23"
    private fun member(id: String, name: String, marks: Marks? = null) = Member(userId = id, role = id, name = name, prefs = MemberPrefs(marks = marks))
    private fun List<Member>.with(changed: List<Member>) = map { m -> changed.firstOrNull { it.userId == m.userId } ?: m }

    @Test fun oldMarksBecomeTwoTabs() {
        assertEquals(emptyList<CalTab>(), CalTabs.of(listOf(member("a", "지우"), member("b", "하늘", Marks(days = mapOf(today to listOf("🎂")))))))
        val tabs = CalTabs.of(listOf(member("a", "지우", Marks(name = "회사", dates = listOf("2026-12-15"))), member("b", "하늘")))
        assertEquals(listOf("work" to "회사", "period" to "생리"), tabs.map { it.id to it.name })
    }

    @Test fun editMineAndPartner() {
        var list = listOf(member("a", "지우"), member("b", "하늘"))
        list = list.with(CalTabs.editDays(list, "a", "work", listOf("2026-12-26", "2026-12-24"), emptyList(), today))
        list = list.with(CalTabs.editDays(list, "a", "work", listOf("2026-12-28"), listOf("2026-12-26"), today))
        list = list.with(CalTabs.editDays(list, "b", "tab-000001", listOf("2026-12-25"), emptyList(), today))
        assertEquals(listOf("2026-12-24", "2026-12-28"), CalTabs.days(list[0], "work"))
        assertEquals(listOf("2026-12-25"), CalTabs.days(list[1], "tab-000001"))
        assertEquals(emptyList<Member>(), CalTabs.editDays(list, "a", "work", listOf("2026-12-24"), emptyList(), today))
    }

    @Test fun periodIsOneRecord() {
        var list = listOf(member("a", "지우"), member("b", "하늘", Marks(period = listOf("2026-12-20", "2026-12-21"))))
        list = list.with(CalTabs.editDays(list, "a", "period", listOf("2026-12-21", "2026-12-22"), emptyList(), today))
        assertEquals(listOf(listOf("2026-12-22"), listOf("2026-12-20", "2026-12-21")), list.map { CalTabs.days(it, "period") })
        list = list.with(CalTabs.editDays(list, "a", "period", emptyList(), listOf("2026-12-21", "2026-12-22"), today))
        assertEquals(listOf("2026-12-20"), CalTabs.allDays(list, "period"))
    }

    @Test fun stickersOffForBoth() {
        val d = "2026-12-25"
        var list = listOf(member("a", "지우", Marks(days = mapOf(d to listOf("🏃", "📚")))), member("b", "하늘", Marks(days = mapOf(d to listOf("🎂")))))
        assertEquals(emptyList<Member>(), CalTabs.editSticker(list, "a", d, "🍞", true))
        list = list.with(CalTabs.editSticker(list, "a", d, "🎂", false))
        assertEquals(emptyMap<String, List<String>>(), list[1].prefs.marks!!.days)
        list = list.with(CalTabs.editSticker(list, "a", d, "🍞", true))
        assertEquals(listOf("🏃", "📚", "🍞"), list[0].prefs.marks!!.days[d])
    }

    @Test fun renameAndDelete() {
        var list = listOf(member("a", "지우", Marks(dates = listOf("2026-12-24"))), member("b", "하늘", Marks(dates = listOf("2026-12-25"))))
        list = list.with(CalTabs.save(list, "b", CalTabs.of(list)[0].copy(name = "회사"), "2026-12-23T00:00:00Z"))
        assertEquals(listOf("회사", "생리"), CalTabs.of(list).map { it.name })
        assertEquals(listOf("회사", "회사"), list.map { it.prefs.marks!!.name })
        val bars = CalTabs.bars(CalTabs.of(list)[0], list, "a", today)
        assertEquals(listOf("지우" to "blue", "하늘" to "gray"), bars.occs.map { it.event.title to bars.style[it.key]!!.color })
        list = list.with(CalTabs.delete(list, "a", "work", "2026-12-23T00:00:00Z"))
        assertEquals(listOf("period"), CalTabs.of(list).map { it.id })
        assertEquals(emptyList<String>(), CalTabs.allDays(list, "work"))
    }

    @Test fun newTabKindsAndPeriodBars() {
        assertEquals("work", CalTabs.new(emptyList(), "병원 근무", "mark", "x").id)
        val swim = CalTabs.new(listOf(CalTab("work", "출근", "mark", "blue")), "수영", "mark", "x")
        assertEquals("x" to "green", swim.id to swim.color)
        val list = listOf(member("a", "지우", Marks(period = listOf("2026-12-03", "2026-12-04", "2026-12-05"))))
        val bars = CalTabs.bars(CalTabs.new(emptyList(), "생리", "period", "x"), list, "a", today)
        assertEquals(listOf("생리", "가임기", "배란일", "", "생리 예정"), bars.occs.take(5).map { it.event.title })
        assertEquals(listOf(false, false, false, false, true), bars.occs.take(5).map { bars.style[it.key]!!.soft })
    }

    @Test fun words() {
        assertEquals(listOf("오늘", "D-3", "2일 지남"), listOf("2026-12-23", "2026-12-26", "2026-12-21").map { CalTabs.gap(it, today) })
        assertEquals("12월 3일~7일", CalTabs.range("2026-12-03", "2026-12-07"))
        assertEquals("11월 29일~12월 3일", CalTabs.range("2026-11-29", "2026-12-03"))
    }
}
