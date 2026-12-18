package com.vizney.calendar

import com.vizney.calendar.domain.Anniversaries
import com.vizney.calendar.domain.CalEvent
import com.vizney.calendar.domain.Holidays
import com.vizney.calendar.domain.Layout
import com.vizney.calendar.domain.Lunar
import com.vizney.calendar.domain.LunarDate
import com.vizney.calendar.domain.Recurrence
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class DomainTest {
    @Test fun lunarMatchesWebLibrary() {
        assertEquals(LunarDate(2026, 1, 1, false), Lunar.solarToLunar("2026-02-17"))
        assertEquals(LunarDate(2026, 11, 3, false), Lunar.solarToLunar("2026-12-11"))
        assertEquals(LunarDate(2023, 3, 1, false), Lunar.solarToLunar("2023-04-20"))
        assertEquals("2026-09-25", Lunar.lunarToSolar(2026, 8, 15))
        assertEquals("2025-07-25", Lunar.lunarToSolar(2025, 6, 1, true))
        assertEquals("2020-06-01", Lunar.lunarToSolar(2020, 4, 10, true))
        assertEquals("2027-02-07", Lunar.lunarToSolar(2027, 1, 1))
        assertNull(Lunar.solarToLunar("1800-01-01"))
    }

    @Test fun holidays() {
        assertEquals("추석", Holidays.name("2026-09-25"))
        assertEquals(true, Holidays.isHoliday("2026-12-25"))
    }

    private fun ev(id: String, start: String, end: String = start, repeat: String = "none", days: List<Int> = emptyList(), time: String? = null) =
        CalEvent(id = id, title = id, startDate = start, endDate = end, repeat = repeat, repeatDays = days, startTime = time)

    @Test fun weeklyRepeat() {
        val e = ev("gym", "2026-12-01", repeat = "weekly", days = listOf(2, 4)) // 화·목
        val dates = Recurrence.expand(e, "2026-12-01", "2026-12-14").map { it.date }
        assertEquals(listOf("2026-12-01", "2026-12-03", "2026-12-08", "2026-12-10"), dates)
    }

    @Test fun monthlySkipsMissingDays() {
        val e = ev("pay", "2026-01-31", repeat = "monthly")
        val dates = Recurrence.expand(e, "2026-01-01", "2026-05-31").map { it.date }
        assertEquals(listOf("2026-01-31", "2026-03-31", "2026-05-31"), dates)
    }

    @Test fun multiDayOverlapsRange() {
        val e = ev("trip", "2026-12-24", "2026-12-26", repeat = "yearly")
        val o = Recurrence.expand(e, "2027-12-25", "2027-12-25")
        assertEquals(listOf("2027-12-24"), o.map { it.date })
    }

    @Test fun lunarYearly() {
        val e = ev("birthday", "2020-10-01", repeat = "lunar_yearly").let(Lunar::withLunar) // 음력 8월 15일
        assertEquals(8, e.lunarMonth)
        assertEquals(listOf("2026-09-25"), Recurrence.expand(e, "2026-01-01", "2026-12-31").map { it.date })
    }

    @Test fun weekLayoutPutsMultiDayFirst() {
        val occs = Recurrence.expandAll(
            listOf(ev("a", "2026-12-08"), ev("trip", "2026-12-07", "2026-12-09"), ev("b", "2026-12-08", time = "10:00")),
            "2026-12-06", "2026-12-12",
        )
        val l = Layout.week(occs, "2026-12-06", 2)
        val trip = l.bars.first { it.occ.event.id == "trip" }
        assertEquals(0, trip.lane)
        assertEquals(1, trip.col)
        assertEquals(3, trip.span)
        assertEquals(1, l.more[2]) // 8일은 줄이 모자라 하나가 넘친다
    }

    @Test fun anniversary() {
        val e = ev("met", "2025-12-28", repeat = "yearly").copy(isAnniversary = true)
        val a = Anniversaries.upcoming(listOf(e), "2026-12-11").single()
        assertEquals(17L, a.dday)
        assertEquals(1, a.years)
        assertEquals("D-17", a.ddayLabel)
    }

    @Test fun anniversaryMilestones() {
        // 웹·서버(server/test/anniversary.test.js)와 같은 값
        val e = ev("사귄 날", "2026-12-12", repeat = "yearly").copy(isAnniversary = true, annKind = "dating")
        // 100일 단위는 날 세기를 챙겨 온 커플만
        assertEquals(null, Anniversaries.upcoming(listOf(e), "2026-12-13", 400).firstOrNull { it.days == 100 })
        val counted = ev("우리 100일", "2026-09-01")
        val list = Anniversaries.upcoming(listOf(e, counted), "2026-12-13", 400)
        val hundred = list.first { it.days == 100 }
        assertEquals("2027-03-21", hundred.date)
        assertEquals("사귄 날 100일", hundred.label)
        assertEquals("사귄 날 1주년", list.first { it.years == 1 }.label)
        assertEquals(true, Anniversaries.isMilestone(2000))
        assertEquals(false, Anniversaries.isMilestone(1100))
        // 결혼기념일이 있으면 사귄 날은 날로 세지 않는다
        val wedding = ev("결혼기념일", "2025-05-04", repeat = "yearly").copy(isAnniversary = true, annKind = "wedding")
        assertEquals(null, Anniversaries.upcoming(listOf(e, counted, wedding), "2026-12-13", 400).firstOrNull { it.days == 100 })
        val bd = ev("예빵 생일", "1990-05-01", repeat = "yearly").copy(isAnniversary = true, annKind = "birthday")
        assertEquals("예빵 생일", Anniversaries.upcoming(listOf(bd), "2026-12-12").single().label)
    }
    @Test fun starredDays() {
        val bday = ev("둘의 생일", "1990-08-23", repeat = "yearly").copy(isAnniversary = true, annKind = "birthday")
        val trip = ev("가족여행 무주", "2027-01-24").copy(endDate = "2027-01-26", starred = true)
        val plain = ev("그냥 일정", "2027-01-02")
        val list = Anniversaries.upcomingDays(listOf(bday, trip, plain), "2026-12-16")
        assertEquals(listOf("가족여행 무주" to 39L, "둘의 생일" to 250L), list.map { it.label to it.dday })
        assertEquals(listOf(true, false), list.map { it.star })
        // 별표는 기념일 알림 목록(upcoming)에 섞이지 않고, 여행 중엔 D-day, 끝나면 사라진다
        assertEquals(1, Anniversaries.upcoming(listOf(bday, trip), "2026-12-16").size)
        assertEquals(0L, Anniversaries.starred(listOf(trip), "2027-01-25").single().dday)
        assertEquals(0, Anniversaries.starred(listOf(trip), "2027-01-27").size)
        assertEquals(1, Anniversaries.upcomingDays(listOf(bday.copy(starred = true)), "2026-12-16").size)
    }
    @Test fun bandOnlyWithinAMonth() {
        val trip = ev("가족여행 무주", "2027-01-24").copy(endDate = "2027-01-26", starred = true)
        assertEquals(0, Anniversaries.upcomingDays(listOf(trip), "2026-12-18", Anniversaries.BAND_DAYS).size)
        assertEquals(30L, Anniversaries.upcomingDays(listOf(trip), "2026-12-25", Anniversaries.BAND_DAYS).single().dday)
    }
    @Test fun oneHeart() {
        val trip = Anniversaries.applyHeart(ev("가족여행 무주", "2027-01-24"), true)
        assertEquals(listOf(false, true), listOf(trip.isAnniversary, trip.starred))
        val wed = Anniversaries.applyHeart(ev("결혼 기념일", "2022-09-20", repeat = "yearly"), true)
        assertEquals(listOf(true, false), listOf(wed.isAnniversary, wed.starred))
        assertEquals("wedding", wed.annKind)
        assertEquals("birthday", Anniversaries.applyHeart(ev("엄마 생신", "2026-03-01", repeat = "lunar_yearly"), true).annKind)
        assertEquals("other", Anniversaries.applyHeart(ev("처음 만난 날", "2020-05-05", repeat = "yearly"), true).annKind)
        // 정해 둔 종류는 그대로, 반복을 빼면 기다리는 날로, 끄면 둘 다 꺼진다
        assertEquals("dating", Anniversaries.applyHeart(wed.copy(title = "우리 날", annKind = "dating"), true).annKind)
        assertEquals(true, Anniversaries.applyHeart(wed.copy(repeat = "none"), true).starred)
        assertEquals(false, Anniversaries.isHearted(Anniversaries.applyHeart(wed, false)))
        assertEquals(true, Anniversaries.isHearted(trip) && Anniversaries.isHearted(wed))
    }
}
