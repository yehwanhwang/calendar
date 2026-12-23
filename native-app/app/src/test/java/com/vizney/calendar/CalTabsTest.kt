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

    private val at = "2026-12-23T00:00:00Z"
    private fun tab(id: String, name: String, items: List<String> = emptyList(), who: String? = null, busy: Boolean = false, tabs: List<CalTab> = emptyList(), rest: Set<String> = emptySet()) =
        CalTabs.clean(tabs, id, name, "mark", items.mapIndexed { i, n -> CalTabs.DraftItem(i.toString(), n, n in rest) }, who, busy, false)!!

    @Test fun onlyOldRecordsBecomeTabs() {
        assertEquals(emptyList<CalTab>(), CalTabs.of(listOf(member("a", "지우"), member("b", "하늘", Marks(days = mapOf(today to listOf("🎂")))))))
        val tabs = CalTabs.of(listOf(member("a", "지우", Marks(name = "회사", dates = listOf("2026-12-15"))), member("b", "하늘")))
        assertEquals(listOf(CalTab("work", "회사", "mark", "blue", busy = true)), tabs)
        assertEquals(listOf("work", "period"), CalTabs.of(listOf(member("a", "지우", Marks(dates = listOf("2026-12-15"))), member("b", "하늘", Marks(period = listOf("2026-12-20"))))).map { it.id })
    }

    @Test fun editMineAndPartner() {
        var list = listOf(member("a", "지우", Marks(dates = listOf("2026-12-20"))), member("b", "하늘"))
        list = list.with(CalTabs.save(list, "a", tab("tab-000001", "수영", tabs = CalTabs.of(list)), at))
        list = list.with(CalTabs.editDays(list, "a", "work", null, listOf("2026-12-26", "2026-12-24"), listOf("2026-12-20"), today))
        list = list.with(CalTabs.editDays(list, "a", "work", null, listOf("2026-12-28"), listOf("2026-12-26"), today))
        list = list.with(CalTabs.editDays(list, "b", "tab-000001", null, listOf("2026-12-25"), emptyList(), today))
        assertEquals(listOf("2026-12-24", "2026-12-28"), CalTabs.days(list[0], "work"))
        assertEquals(listOf("2026-12-25"), CalTabs.days(list[1], "tab-000001"))
        assertEquals(emptyList<Member>(), CalTabs.editDays(list, "a", "work", null, listOf("2026-12-24"), emptyList(), today))
        // 없는 달력에는 넣지 않는다
        assertEquals(emptyList<Member>(), CalTabs.editDays(list, "a", "tab-none", null, listOf("2026-12-24"), emptyList(), today))
        assertEquals("지우·하늘 수영", CalTabs.dayLabel(CalTabs.of(list)[1], list.with(CalTabs.editDays(list, "a", "tab-000001", null, listOf("2026-12-25"), emptyList(), today)), "a", "2026-12-25"))
    }

    @Test fun itemsOnePerDay() {
        var list = listOf(member("a", "지우"), member("b", "하늘"))
        val id = "tab-000002"
        // 한 가지로 쓰다가 여러 가지로 나눠도 넣어 둔 날은 첫 번째 것으로 남는다
        list = list.with(CalTabs.save(list, "a", tab(id, "근무"), at))
        list = list.with(CalTabs.editDays(list, "a", id, null, listOf("2026-12-01"), emptyList(), today))
        val shift = tab(id, "근무", listOf("주간", "야간", "비번"), busy = true, tabs = CalTabs.of(list), rest = setOf("비번"))
        assertEquals(listOf("blue", "green", "orange"), shift.items.map { it.color })
        assertEquals(listOf(false, false, true), shift.items.map { it.rest })
        list = list.with(CalTabs.save(list, "a", shift, at))
        list = list.with(CalTabs.editDays(list, "a", id, "1", listOf("2026-12-01", "2026-12-02"), emptyList(), today))
        list = list.with(CalTabs.editDays(list, "a", id, "2", listOf("2026-12-03"), emptyList(), today))
        list = list.with(CalTabs.editDays(list, "a", id, null, listOf("2026-12-04"), emptyList(), today))
        assertEquals(mapOf(id to listOf("2026-12-04"), "$id.1" to listOf("2026-12-01", "2026-12-02"), "$id.2" to listOf("2026-12-03")), list[0].prefs.marks!!.cals)
        val t = CalTabs.of(list)[0]
        val bars = CalTabs.bars(t, list, "a", today)
        assertEquals(
            listOf("04" to "주간", "01" to "야간", "02" to "야간", "03" to "비번"),
            bars.occs.map { it.date.takeLast(2) to it.event.title },
        )
        assertEquals(listOf("blue", "green", "green", "orange"), bars.occs.map { bars.style[it.key]!!.color })
        assertEquals("주간 1 · 야간 2 · 비번 1", CalTabs.summary(t, list, "a", "2026-12", today))
        assertEquals("근무 야간", CalTabs.dayLabel(t, list, "a", "2026-12-02"))
        // 빼기는 찍힌 것이 무엇이든, 야간을 없애면 그 날들도 지워진다
        list = list.with(CalTabs.editDays(list, "a", id, null, emptyList(), listOf("2026-12-02"), today))
        list = list.with(CalTabs.save(list, "a", CalTabs.clean(CalTabs.of(list), id, "근무", "mark", listOf(CalTabs.DraftItem("0", "주간"), CalTabs.DraftItem("2", "비번", true)), null, true, false)!!, at))
        assertEquals(mapOf(id to listOf("2026-12-04"), "$id.2" to listOf("2026-12-03")), list[0].prefs.marks!!.cals)
        assertEquals("1", CalTabs.newItemId(listOf("0", "2")))
    }

    @Test fun togetherIsOneRecord() {
        var list = listOf(member("a", "지우"), member("b", "하늘"))
        val id = "tab-000003"
        list = list.with(CalTabs.save(list, "a", tab(id, "당번", listOf("분리수거", "장보기"), who = "together"), at))
        list = list.with(CalTabs.editDays(list, "a", id, null, listOf("2026-12-24"), emptyList(), today))
        // 상대가 같은 날 다른 것을 찍으면 바뀐다(하루에 하나)
        list = list.with(CalTabs.editDays(list, "b", id, "1", listOf("2026-12-24", "2026-12-25"), emptyList(), today))
        assertEquals(listOf(emptyMap(), mapOf("$id.1" to listOf("2026-12-24", "2026-12-25"))), list.map { it.prefs.marks!!.cals })
        val t = CalTabs.of(list)[0]
        val bars = CalTabs.bars(t, list, "a", today)
        assertEquals(listOf("장보기" to "green", "장보기" to "green"), bars.occs.map { it.event.title to bars.style[it.key]!!.color })
        assertEquals("당번 장보기", CalTabs.dayLabel(t, list, "a", "2026-12-25"))
        // 상대가 넣은 것을 내가 뺀다
        list = list.with(CalTabs.editDays(list, "a", id, null, emptyList(), listOf("2026-12-25"), today))
        assertEquals(listOf("2026-12-24"), CalTabs.days(list[1], "$id.1"))
    }

    @Test fun orderAndHide() {
        var list = listOf(member("a", "지우"), member("b", "하늘"))
        for (i in 1..8) list = list.with(CalTabs.save(list, "a", tab("tab-00001$i", "달력$i", tabs = CalTabs.of(list)), at))
        list = list.with(CalTabs.order(list, "b", listOf("tab-000018", "tab-000011"), "2026-12-23T00:00:01Z"))
        list = list.with(CalTabs.save(list, "b", CalTabs.of(list)[2].copy(hidden = true), "2026-12-23T00:00:02Z"))
        val tabs = CalTabs.of(list)
        assertEquals(listOf("달력8", "달력1", "달력2", "달력3", "달력4", "달력5", "달력6", "달력7"), tabs.map { it.name })
        assertEquals(7, CalTabs.shown(tabs).size)
        assertEquals(8, CalTabs.shown(tabs, "tab-000012").size)
        assertEquals(8, tabs.map { it.color }.toSet().size)
    }

    @Test fun periodIsOneRecord() {
        var list = listOf(member("a", "지우"), member("b", "하늘", Marks(period = listOf("2026-12-20", "2026-12-21"))))
        list = list.with(CalTabs.editDays(list, "a", "period", null, listOf("2026-12-21", "2026-12-22"), emptyList(), today))
        assertEquals(listOf(listOf("2026-12-22"), listOf("2026-12-20", "2026-12-21")), list.map { CalTabs.days(it, "period") })
        list = list.with(CalTabs.editDays(list, "a", "period", null, emptyList(), listOf("2026-12-21", "2026-12-22"), today))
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
        list = list.with(CalTabs.save(list, "b", CalTabs.of(list)[0].copy(name = "회사"), at))
        assertEquals(listOf("회사"), CalTabs.of(list).map { it.name })
        assertEquals(listOf("회사", "회사"), list.map { it.prefs.marks!!.name })
        val bars = CalTabs.bars(CalTabs.of(list)[0], list, "a", today)
        assertEquals(listOf("지우" to "blue", "하늘" to "gray"), bars.occs.map { it.event.title to bars.style[it.key]!!.color })
        assertEquals("지우 1 · 하늘 1", CalTabs.summary(CalTabs.of(list)[0], list, "a", "2026-12", today))
        list = list.with(CalTabs.delete(list, "a", "work", at))
        assertEquals(emptyList<CalTab>(), CalTabs.of(list))
        assertEquals(emptyList<String>(), CalTabs.allDays(list, "work"))
    }

    @Test fun newTabsAndPeriodBars() {
        // 이름이 '근무'여도 보통 달력이다(이름으로 알아채지 않는다)
        val work = tab("x", "병원 근무")
        assertEquals(CalTab("x", "병원 근무", "mark", "blue"), work)
        assertEquals("green", tab("y", "수영", tabs = listOf(work)).color)
        assertEquals(null, CalTabs.clean(emptyList(), "z", "  ", "mark", emptyList(), null, false, false))
        val period = CalTabs.clean(emptyList(), "period", "생리", "period", emptyList(), "together", true, false)!!
        assertEquals(CalTab("period", "생리", "period", "red"), period)
        val list = listOf(member("a", "지우", Marks(period = listOf("2026-12-03", "2026-12-04", "2026-12-05"))))
        val bars = CalTabs.bars(period, list, "a", today)
        assertEquals(listOf("생리", "가임기", "배란일", "", "생리 예정"), bars.occs.take(5).map { it.event.title })
        assertEquals(listOf(false, false, false, false, true), bars.occs.take(5).map { bars.style[it.key]!!.soft })
        assertEquals("예정 D-8", CalTabs.summary(period, list, "a", "2026-12", today))
    }

    @Test fun words() {
        assertEquals(listOf("오늘", "D-3", "2일 지남"), listOf("2026-12-23", "2026-12-26", "2026-12-21").map { CalTabs.gap(it, today) })
        assertEquals("12월 3일~7일", CalTabs.range("2026-12-03", "2026-12-07"))
        assertEquals("11월 29일~12월 3일", CalTabs.range("2026-11-29", "2026-12-03"))
    }
}
