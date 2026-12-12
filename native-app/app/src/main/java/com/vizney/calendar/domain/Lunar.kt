package com.vizney.calendar.domain

/** 음력 날짜 */
data class LunarDate(val year: Int, val month: Int, val day: Int, val leap: Boolean)

/** 한국 음력 ↔ 양력. 표(CalendarData.lunarMonths)는 웹이 쓰는 korean-lunar-calendar 에서 만들었다. 1950~2050년. */
object Lunar {
    private val t = CalendarData.lunarMonths
    private val count = t.size / 3
    private fun start(i: Int) = t[i * 3].toLong()
    private fun ym(i: Int) = t[i * 3 + 1]
    private fun leap(i: Int) = t[i * 3 + 2] == 1
    private fun end(i: Int) = if (i + 1 < count) start(i + 1) else CalendarData.LUNAR_END_DAY.toLong()

    fun solarToLunar(date: String): LunarDate? {
        val n = Dates.dayNum(date)
        if (count == 0 || n < start(0) || n >= CalendarData.LUNAR_END_DAY) return null
        var lo = 0
        var hi = count - 1
        while (lo < hi) {
            val mid = (lo + hi + 1) / 2
            if (start(mid) <= n) lo = mid else hi = mid - 1
        }
        return LunarDate(ym(lo) / 100, ym(lo) % 100, (n - start(lo)).toInt() + 1, leap(lo))
    }

    private fun exact(year: Int, month: Int, day: Int, leapMonth: Boolean): String? {
        val key = year * 100 + month
        for (i in 0 until count) {
            if (ym(i) == key && leap(i) == leapMonth) {
                val n = start(i) + day - 1
                return if (day >= 1 && n < end(i)) Dates.fromDayNum(n) else null
            }
        }
        return null
    }

    /** 윤달이 없는 해는 평달로, 30일이 없는 작은달은 29일로 맞춘다 (웹과 같은 방식) */
    fun lunarToSolar(year: Int, month: Int, day: Int, leapMonth: Boolean = false): String? {
        val tries = listOf(day to leapMonth, day to false, day - 1 to leapMonth, day - 1 to false)
        for ((d, lp) in tries) {
            if (d < 1) continue
            exact(year, month, d, lp)?.let { return it }
        }
        return null
    }

    fun format(month: Int, day: Int, leap: Boolean) = "음력 ${if (leap) "윤" else ""}${month}월 ${day}일"

    /** 음력 반복을 고르면 시작일의 음력 날짜를 채운다 */
    fun withLunar(e: CalEvent): CalEvent {
        if (e.repeat != "lunar_yearly") return e.copy(lunarMonth = null, lunarDay = null, lunarLeap = false)
        if (e.lunarMonth != null && e.lunarDay != null) return e
        val l = solarToLunar(e.startDate) ?: return e
        return e.copy(lunarMonth = l.month, lunarDay = l.day, lunarLeap = l.leap)
    }
}

object Holidays {
    /** 그날 공휴일 이름 (없으면 null) */
    fun name(date: String): String? = CalendarData.holidays[date]
    fun isHoliday(date: String) = CalendarData.holidays.containsKey(date)
}
