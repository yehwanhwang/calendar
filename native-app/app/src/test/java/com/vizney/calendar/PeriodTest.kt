package com.vizney.calendar

import com.vizney.calendar.domain.Dates
import com.vizney.calendar.domain.Marks
import com.vizney.calendar.domain.Period
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** 생리 기록: 웹 src/lib/period.test.ts 와 같은 경우 */
class PeriodTest {
    private fun span(from: String, n: Int) = (0 until n).map { Dates.addDays(from, it.toLong()) }

    @Test fun groupsRuns() {
        assertEquals(
            listOf(Period.Run("2026-11-05", "2026-11-05"), Period.Run("2026-12-03", "2026-12-05")),
            Period.runs(listOf("2026-12-05", "2026-12-03", "2026-12-04", "2026-11-05")),
        )
        assertEquals(emptyList<Period.Run>(), Period.runs(null))
    }

    @Test fun statsAverageOrDefault() {
        assertEquals(Period.Stats(5, 28), Period.stats(emptyList()))
        assertEquals(Period.Stats(4, 28), Period.stats(span("2026-12-03", 4)))
        val dates = span("2026-09-10", 6) + span("2026-10-09", 5) + span("2026-11-07", 5) + span("2026-12-03", 4)
        assertEquals(Period.Stats(5, 28), Period.stats(dates))
        assertEquals(30, Period.stats(span("2026-06-01", 5) + span("2026-09-10", 5) + span("2026-10-10", 5)).cycle)
    }

    @Test fun predictsNext() {
        val dates = span("2026-12-03", 5)
        assertEquals(
            listOf(Period.Run("2026-12-31", "2027-01-04"), Period.Run("2027-01-28", "2027-02-01")),
            Period.predict(dates, "2026-12-21", 2),
        )
        assertEquals("2026-12-31", Period.predict(dates, "2027-01-02", 1)[0].start)
        assertEquals("2027-01-28", Period.predict(dates, "2027-01-05", 1)[0].start)
        assertEquals(emptyList<Period.Run>(), Period.predict(emptyList(), "2026-12-21"))
    }

    @Test fun viewAndLabel() {
        val v = Period.view(listOf(span("2026-12-03", 5), null), "2026-12-21")
        assertEquals("생리 2일째", v.label("2026-12-04"))
        assertEquals("생리 예정", v.label("2027-01-01"))
        assertNull(v.label("2026-12-30"))
        assertEquals("pred", v.state("2026-12-31"))
        assertEquals("rec", v.state("2026-12-07"))
    }

    @Test fun bandWithinAWeek() {
        val dates = span("2026-12-03", 5)
        assertNull(Period.band(listOf(dates), "2026-12-21"))
        assertEquals("2026-12-31" to 7L, Period.band(listOf(dates), "2026-12-24"))
        assertEquals("2026-12-31" to 0L, Period.band(listOf(dates), "2027-01-01"))
        assertNull(Period.band(listOf(dates + span("2026-12-31", 3)), "2027-01-01"))
    }

    @Test fun tapToggles() {
        var d = Period.toggle(emptyList(), "2026-12-03")
        assertEquals(span("2026-12-03", 5), d)
        d = Period.toggle(d, "2026-12-05")
        assertEquals(span("2026-12-03", 3), d)
        assertEquals(span("2026-12-03", 2), Period.toggle(d, "2026-12-05"))
        assertEquals(span("2026-12-03", 4), Period.toggle(d, "2026-12-06"))
        assertEquals(emptyList<String>(), Period.toggle(d, "2026-12-03"))
        assertEquals(span("2026-12-03", 3) + span("2026-12-30", 3), Period.toggle(d, "2026-12-30"))
        assertEquals(listOf("2026-11-30", "2026-12-01", "2026-12-02") + span("2026-12-03", 3), Period.toggle(d, "2026-11-30"))
    }

    @Test fun marksReadsPeriod() {
        val json = Json { ignoreUnknownKeys = true }
        val m = json.decodeFromString(Marks.serializer(), """{"name":"출근","work":true,"dates":[],"period":["2026-12-03"]}""")
        assertEquals(listOf("2026-12-03"), m.period)
        assertEquals(emptyList<String>(), json.decodeFromString(Marks.serializer(), """{"dates":[]}""").period)
    }
}
