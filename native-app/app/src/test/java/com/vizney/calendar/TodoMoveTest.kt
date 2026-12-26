package com.vizney.calendar

import com.vizney.calendar.domain.CalEvent
import com.vizney.calendar.domain.ChecklistItem
import com.vizney.calendar.domain.TodoMove
import com.vizney.calendar.domain.TodoMoved
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** 웹 src/lib/todoMove.test.ts 와 같은 경우 */
class TodoMoveTest {
    private fun list(id: String, date: String, vararg items: String, by: String = "u1") =
        CalEvent(id = id, title = "할 일", categoryId = "todo", startDate = date, endDate = date, createdBy = by, checklist = items.map { ChecklistItem(it, it) })

    private fun plan(events: List<CalEvent>, item: String, to: String, index: Int? = null): Pair<List<String>, String?>? =
        TodoMove.plan(events, events[0], item, to, "new", index)?.let { p ->
            p.saves.map { e -> "${e.id} ${e.startDate} ${e.checklist.joinToString(",") { it.id }}" } to p.remove?.id
        }

    @Test fun nextDayOrTodayForPast() {
        assertEquals("2026-12-27", TodoMove.next("2026-12-26", "2026-12-26"))
        assertEquals("2027-01-01", TodoMove.next("2026-12-31", "2026-12-26"))
        assertEquals("2026-12-26", TodoMove.next("2026-12-20", "2026-12-26"))
        assertEquals(listOf("오늘", "내일", "다음 날"), listOf("2026-12-20", "2026-12-26", "2026-12-30").map { TodoMove.nextLabel(it, "2026-12-26") })
        assertEquals(listOf("2027-01-02", "2027-01-06"), listOf("2026-12-20", "2026-12-30").map { TodoMove.nextWeek(it, "2026-12-26") })
        assertEquals(listOf("오늘로", "내일로", "12월 29일로"), listOf("2026-12-26", "2026-12-27", "2026-12-29").map { TodoMove.label(it, "2026-12-26") })
        assertEquals("내일로 미뤘어요", TodoMove.text(TodoMoved("a", "2026-12-26", "2026-12-27", 0), "2026-12-26"))
        assertEquals("오늘로 옮겼어요", TodoMove.text(TodoMoved("a", "2026-12-29", "2026-12-26", 0), "2026-12-26"))
    }

    @Test fun putsFirstThenRemoves() {
        assertEquals(listOf("new 2026-12-27 a", "A 2026-12-26 b") to null, plan(listOf(list("A", "2026-12-26", "a", "b")), "a", "2026-12-27"))
        assertEquals(
            listOf("B 2026-12-27 c,a", "A 2026-12-26 b") to null,
            plan(listOf(list("A", "2026-12-26", "a", "b"), list("B", "2026-12-27", "c")), "a", "2026-12-27"),
        )
        assertEquals(listOf("B 2026-12-27 c,a") to "A", plan(listOf(list("A", "2026-12-26", "a"), list("B", "2026-12-27", "c")), "a", "2026-12-27"))
    }

    @Test fun movesWholeListWhenAlone() {
        assertEquals(listOf("A 2026-12-27 a") to null, plan(listOf(list("A", "2026-12-26", "a")), "a", "2026-12-27"))
    }

    @Test fun undoKeepsPlaceAndSkipsPartner() {
        assertEquals("A 2026-12-26 b,a,d", plan(listOf(list("B", "2026-12-27", "c", "a"), list("A", "2026-12-26", "b", "d")), "a", "2026-12-26", 1)?.first?.first())
        assertEquals("new 2026-12-27 a", plan(listOf(list("A", "2026-12-26", "a", "b"), list("P", "2026-12-27", "x", by = "u2")), "a", "2026-12-27")?.first?.first())
    }

    @Test fun nothingToMove() {
        assertNull(plan(listOf(list("A", "2026-12-26", "a")), "a", "2026-12-26"))
        assertNull(plan(listOf(list("A", "2026-12-26", "a")), "z", "2026-12-27"))
    }
}
