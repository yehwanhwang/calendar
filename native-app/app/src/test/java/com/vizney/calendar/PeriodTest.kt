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

    @Test fun startEndExtendClear() {
        var d = Period.start(emptyList(), "2026-12-03")
        assertEquals(span("2026-12-03", 5), d)
        d = Period.end(d, "2026-12-05")
        assertEquals(span("2026-12-03", 3), d)
        assertEquals(span("2026-12-03", 6), Period.end(d, "2026-12-08"))
        assertNull(Period.extendable(d, "2026-12-17"))
        assertEquals(d, Period.end(d, "2026-12-17"))
        assertEquals(span("2026-12-03", 3) + span("2026-12-30", 3), Period.start(d, "2026-12-30"))
        assertEquals(span("2026-12-01", 5), Period.start(d, "2026-12-01"))
        assertEquals(span("2026-12-30", 3), Period.clear(d + span("2026-12-30", 3), "2026-12-04"))
        assertEquals(d, Period.clear(d, "2026-12-20"))
    }

    @Test fun segments() {
        assertEquals(
            listOf(
                Period.Seg("rec", "2026-12-03", "2026-12-07"),
                Period.Seg("fertile", "2026-12-12", "2026-12-16"),
                Period.Seg("ovul", "2026-12-17", "2026-12-17"),
                Period.Seg("fertile", "2026-12-18", "2026-12-18"),
                Period.Seg("pred", "2026-12-31", "2027-01-04"),
                Period.Seg("fertile", "2027-01-09", "2027-01-13"),
                Period.Seg("ovul", "2027-01-14", "2027-01-14"),
                Period.Seg("fertile", "2027-01-15", "2027-01-15"),
                Period.Seg("pred", "2027-01-28", "2027-02-01"),
            ),
            Period.segs(span("2026-12-03", 5), "2026-12-21", 2),
        )
        val short = Period.segs(span("2026-11-10", 3) + span("2026-11-28", 3), "2026-11-28", 0)
        assertEquals(
            listOf(Period.Seg("fertile", "2026-11-13", "2026-11-13"), Period.Seg("ovul", "2026-11-14", "2026-11-14"), Period.Seg("fertile", "2026-11-15", "2026-11-15")),
            short.filter { it.kind != "rec" },
        )
        assertEquals(true, Period.segs(span("2026-08-01", 5) + span("2026-10-30", 5), "2026-10-30", 0).all { it.kind == "rec" })
        assertEquals(emptyList<Period.Seg>(), Period.segs(emptyList(), "2026-12-21"))
    }

    @Test fun dayTextAndSummary() {
        val dates = span("2026-11-05", 5) + span("2026-12-03", 5)
        fun say(d: String) = Period.day(dates, d, "2026-12-21").text
        assertEquals("생리 2일째", say("2026-12-04"))
        assertEquals("", say("2026-12-10"))
        assertEquals("배란 예정일", say("2026-12-17"))
        assertEquals("생리 예정", say("2026-12-31"))
        assertEquals("", say("2026-11-01"))
        assertEquals(Period.Summary(5, 28, "2026-12-31", 0), Period.summary(dates, "2026-12-14"))
        assertEquals("2026-12-31" to 8L, Period.summary(dates, "2027-01-08")!!.let { it.next to it.late })
        assertEquals(0L, Period.summary(dates, "2027-01-25")!!.late)
        assertNull(Period.summary(emptyList(), "2026-12-21"))
    }

    @Test fun toggleByDoubleTap() {
        val t = "2026-12-23"
        fun span(from: String, n: Int) = (0 until n).map { com.vizney.calendar.domain.Dates.addDays(from, it.toLong()) }
        val five = span("2026-12-03", 5)
        assertEquals(five, Period.toggle(emptyList(), "2026-12-03", t))
        assertEquals(span("2026-12-03", 4), Period.toggle(five, "2026-12-07", t))
        assertEquals(span("2026-12-03", 6), Period.toggle(five, "2026-12-08", t))
        assertEquals(span("2026-12-02", 6), Period.toggle(five, "2026-12-02", t))
        assertEquals(span("2026-12-03", 8), Period.toggle(five, "2026-12-10", t))
        assertEquals(five, Period.toggle(five, "2026-12-28", t))
        assertEquals(span(t, 6), Period.toggle(span(t, 5), "2026-12-28", t))
        // 가운데 하루를 빼도 한 번의 생리로 본다
        val dates = span("2026-11-05", 5) + five
        val hole = Period.toggle(dates, "2026-12-05", t)
        assertEquals(3, Period.runs(hole).size)
        assertEquals(Period.stats(dates), Period.stats(hole))
        assertEquals(Period.predict(dates, "2026-12-21"), Period.predict(hole, "2026-12-21"))
        assertEquals(5, Period.day(hole, "2026-12-07", "2026-12-21").nth)
        assertEquals(2, Period.terms(hole).size)
        assertEquals(span("2026-11-05", 5), Period.clear(hole, "2026-12-03"))
        assertEquals(dates, Period.toggle(hole, "2026-12-05", t))
    }

    @Test fun oneButton() {
        val t = "2026-12-23"
        val five = span("2026-12-03", 5)
        fun act(dates: List<String>, d: String) = Period.act(dates, d, t) to Period.apply(dates, d, t)
        assertEquals(Period.Act.Start to span(t, 5), act(emptyList(), t))
        assertEquals(Period.Act.Until to span("2026-12-03", 3), act(five, "2026-12-05"))
        assertEquals(Period.Act.Until to span("2026-12-03", 6), act(five, "2026-12-08"))
        assertEquals(Period.Act.Remove to span("2026-12-03", 4), act(five, "2026-12-07"))
        assertEquals(Period.Act.Clear to emptyList<String>(), act(five, "2026-12-03"))
        assertEquals(Period.Act.Fill to five, act(five - "2026-12-05", "2026-12-05"))
        assertEquals(Period.Act.Start to span("2026-12-02", 6), act(five, "2026-12-02"))
        assertEquals(null to five, act(five, "2026-12-28"))
    }

    @Test fun marksReadsPeriod() {
        val json = Json { ignoreUnknownKeys = true }
        val m = json.decodeFromString(Marks.serializer(), """{"name":"출근","work":true,"dates":[],"period":["2026-12-03"]}""")
        assertEquals(listOf("2026-12-03"), m.period)
        assertEquals(emptyList<String>(), json.decodeFromString(Marks.serializer(), """{"dates":[]}""").period)
    }
}
