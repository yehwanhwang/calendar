package com.vizney.calendar

import com.vizney.calendar.domain.CalEvent
import com.vizney.calendar.domain.Category
import com.vizney.calendar.domain.ChecklistItem
import com.vizney.calendar.domain.PrepTodos
import org.junit.Assert.assertEquals
import org.junit.Test

/** 할 일에 같이 보이는 일정 준비물: 웹 src/lib/prepTodos.test.ts 와 같은 경우 */
class PrepTodosTest {
    private val today = "2026-12-22"
    private val cats = listOf(
        Category("both", owner = "both"), Category("mine", owner = "a"), Category("theirs", owner = "b"), Category("todo", kind = "todo"),
    ).associateBy { it.id }

    private fun ev(id: String, date: String, end: String = date, cat: String? = "both", repeat: String = "none", vararg items: String = arrayOf("난로")) =
        CalEvent(id = id, title = id, categoryId = cat, startDate = date, endDate = end, repeat = repeat, checklist = items.map { ChecklistItem("$id-$it", it) })

    private fun view(vararg events: CalEvent, partner: Boolean = false) =
        PrepTodos.byDate(events.toList(), cats, "a", partner, today).mapValues { (_, v) -> v.map { it.item.id } }

    @Test fun showsOnStartDay() {
        assertEquals(
            mapOf("2026-12-28" to listOf("송년회-등유난로", "송년회-캠핑용품")),
            view(ev("송년회", "2026-12-28", items = arrayOf("등유난로", "캠핑용품")), ev("빈일정", "2026-12-28", items = arrayOf())),
        )
        assertEquals(setOf("2026-12-21"), view(ev("캠핑", "2026-12-21", "2026-12-23")).keys)
    }

    @Test fun skipsPastAndTodoLists() {
        assertEquals(emptyMap<String, List<String>>(), view(ev("지난", "2026-12-21"), ev("할일", "2026-12-28", cat = "todo")))
    }

    @Test fun repeatOnlyNext() {
        assertEquals(setOf("2026-12-24"), view(ev("수영", "2026-12-03", repeat = "weekly")).keys)
    }

    @Test fun partnersOwnOnlyWhenOn() {
        val list = arrayOf(ev("내것", "2026-12-28", cat = "mine"), ev("상대것", "2026-12-28", cat = "theirs"))
        assertEquals(mapOf("2026-12-28" to listOf("내것-난로")), view(*list))
        assertEquals(2, view(*list, partner = true)["2026-12-28"]?.size)
    }

    @Test fun targetsIncludeEventsWithoutItems() {
        val list = listOf(
            ev("저녁", "2026-12-28", items = arrayOf()).copy(startTime = "18:00"), ev("아침", "2026-12-28").copy(startTime = "08:00"),
            ev("지난", "2026-12-21", items = arrayOf()), ev("할일", "2026-12-28", cat = "todo"),
        )
        assertEquals(mapOf("2026-12-28" to listOf("아침", "저녁")), PrepTodos.eventsByDate(list, cats, "a", false, today).mapValues { (_, v) -> v.map { it.event.id } })
    }
}
