package com.vizney.calendar

import com.vizney.calendar.data.json
import com.vizney.calendar.domain.CalEvent
import com.vizney.calendar.domain.EventDraft
import com.vizney.calendar.domain.EventDraftResult
import com.vizney.calendar.domain.fillFrom
import org.junit.Assert.assertEquals
import org.junit.Test

class EventDraftTest {
    private val blank = CalEvent(id = "e1", title = "", categoryId = "both", startDate = "2026-12-12", startTime = "10:00", endTime = "11:00")

    @Test
    fun 서버_답을_읽는다() {
        val r = json.decodeFromString(
            EventDraftResult.serializer(),
            """{"events":[{"title":"민지 결혼식","startDate":"2027-01-16","endDate":"2027-01-16","startTime":"12:30","endTime":null,"location":"더채플 청담","categoryId":null,"memo":"장소: 더채플 청담","checklist":["축의금"]}],"note":""}""",
        )
        assertEquals("민지 결혼식", r.events[0].title)
        assertEquals(null, r.events[0].endTime)
    }

    @Test
    fun 초안을_채운다() {
        val d = EventDraft(title = "치과", startDate = "2026-12-15", startTime = "14:00", categoryId = "nope", memo = "장소: 연세치과", checklist = listOf("보험증"))
        val e = blank.fillFrom(d) { it == "a" }
        assertEquals("치과", e.title)
        assertEquals("2026-12-15", e.endDate)
        assertEquals("15:00", e.endTime)
        assertEquals("both", e.categoryId) // 모르는 카테고리면 그대로
        assertEquals("보험증", e.checklist.single().text)
        assertEquals("e1", e.id)
        val allDay = blank.fillFrom(d.copy(startTime = null, categoryId = "a")) { it == "a" }
        assertEquals(null, allDay.startTime)
        assertEquals(null, allDay.endTime)
        assertEquals("a", allDay.categoryId)
    }
}
