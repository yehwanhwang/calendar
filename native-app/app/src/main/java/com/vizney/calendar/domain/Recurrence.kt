package com.vizney.calendar.domain

/** 반복 일정 펼치기 (웹 source/src/lib/recurrence.ts 와 같은 규칙) */
object Recurrence {
    private fun overlaps(s: String, e: String, rs: String, re: String) = s <= re && e >= rs

    fun expand(event: CalEvent, rangeStart: String, rangeEnd: String): List<Occurrence> {
        val span = maxOf(0L, Dates.diffDays(event.endDate, event.startDate))
        val out = ArrayList<Occurrence>()
        fun push(date: String) {
            if (date < event.startDate) return
            val end = Dates.addDays(date, span)
            if (overlaps(date, end, rangeStart, rangeEnd)) out.add(Occurrence(event, date, end))
        }
        when (event.repeat) {
            "daily", "weekly" -> {
                val days = if (event.repeat == "daily") (0..6).toList()
                else event.repeatDays.ifEmpty { listOf(Dates.weekday(event.startDate)) }
                val back = Dates.addDays(rangeStart, -span)
                var d = if (back > event.startDate) back else event.startDate
                var wd = Dates.weekday(d)
                while (d <= rangeEnd) {
                    if (wd in days) push(d)
                    d = Dates.addDays(d, 1)
                    wd = (wd + 1) % 7
                }
            }
            "monthly" -> {
                val s = Dates.parse(event.startDate)
                var cur = Dates.parse(Dates.addDays(rangeStart, -span)).withDayOfMonth(1)
                val last = Dates.parse(rangeEnd)
                while (!cur.isAfter(last)) {
                    if (Dates.isValid(cur.year, cur.monthValue, s.dayOfMonth)) push(Dates.ymd(cur.year, cur.monthValue, s.dayOfMonth))
                    cur = cur.plusMonths(1)
                }
            }
            "yearly" -> {
                val s = Dates.parse(event.startDate)
                for (y in Dates.parse(Dates.addDays(rangeStart, -span)).year..Dates.parse(rangeEnd).year) {
                    if (Dates.isValid(y, s.monthValue, s.dayOfMonth)) push(Dates.ymd(y, s.monthValue, s.dayOfMonth))
                }
            }
            "lunar_yearly" -> {
                val base = Lunar.solarToLunar(event.startDate)
                val lm = event.lunarMonth ?: base?.month
                val ld = event.lunarDay ?: base?.day
                if (lm == null || ld == null) push(event.startDate)
                else {
                    for (y in Dates.parse(Dates.addDays(rangeStart, -span)).year - 1..Dates.parse(rangeEnd).year) {
                        Lunar.lunarToSolar(y, lm, ld, event.lunarLeap)?.let { push(it) }
                    }
                }
            }
            else -> push(event.startDate)
        }
        return out
    }

    fun expandAll(events: Collection<CalEvent>, rangeStart: String, rangeEnd: String): List<Occurrence> =
        events.flatMap { expand(it, rangeStart, rangeEnd) }.sortedWith(ORDER)

    /** 날짜, 하루 종일 먼저, 시작 시각, 제목 */
    val ORDER: Comparator<Occurrence> = Comparator { a, b ->
        if (a.date != b.date) return@Comparator a.date.compareTo(b.date)
        val aa = if (a.event.startTime != null) 1 else 0
        val bb = if (b.event.startTime != null) 1 else 0
        if (aa != bb) return@Comparator aa - bb
        val at = a.event.startTime ?: ""
        val bt = b.event.startTime ?: ""
        if (at != bt) return@Comparator at.compareTo(bt)
        a.event.title.compareTo(b.event.title)
    }

    fun onDay(list: List<Occurrence>, date: String): List<Occurrence> =
        list.filter { it.date <= date && it.endDate >= date }.sortedWith(ORDER)

    fun next(event: CalEvent, from: String, horizonDays: Long = 800): Occurrence? =
        expand(event, from, Dates.addDays(from, horizonDays)).filter { it.endDate >= from }.sortedWith(ORDER).firstOrNull()

    /** 그 날짜를 품은 회차 (일정 화면을 회차 날짜로 열 때) */
    fun at(event: CalEvent, date: String?): Occurrence {
        if (date != null) {
            expand(event, date, date).firstOrNull { it.date <= date && it.endDate >= date }?.let { return it }
        }
        val span = maxOf(0L, Dates.diffDays(event.endDate, event.startDate))
        return Occurrence(event, event.startDate, Dates.addDays(event.startDate, span))
    }
}

/** 다가오는 기념일 */
data class Anniversary(val event: CalEvent, val date: String, val dday: Long, val years: Int) {
    val ddayLabel get() = if (dday == 0L) "D-day" else "D-$dday"
    val title get() = if (years > 0) "${event.title} ${years}주년" else event.title
}

object Anniversaries {
    private fun yearsAt(e: CalEvent, date: String): Int {
        if (e.repeat == "lunar_yearly") {
            val a = Lunar.solarToLunar(e.startDate)
            val b = Lunar.solarToLunar(date)
            if (a != null && b != null) return b.year - a.year
        }
        return if (e.repeat == "yearly" || e.repeat == "lunar_yearly") Dates.parse(date).year - Dates.parse(e.startDate).year else 0
    }

    fun upcoming(events: Collection<CalEvent>, today: String, withinDays: Long = 366): List<Anniversary> =
        events.filter { it.isAnniversary }.mapNotNull { e ->
            val o = Recurrence.next(e, today, withinDays) ?: return@mapNotNull null
            val dday = Dates.diffDays(o.date, today)
            if (dday > withinDays) null else Anniversary(e, o.date, maxOf(0L, dday), yearsAt(e, o.date))
        }.sortedBy { it.dday }
}

/** 한 주에 놓인 막대 */
data class Bar(val occ: Occurrence, val col: Int, val span: Int, val lane: Int, val contLeft: Boolean, val contRight: Boolean)

data class WeekLayout(val bars: List<Bar>, val more: IntArray)

object Layout {
    /** 한 주(일~토)에 막대를 줄 단위로 놓는다. 여러 날 일정이 위 줄부터. (웹 layout.ts 와 같다) */
    fun week(occs: List<Occurrence>, weekStart: String, lanes: Int): WeekLayout {
        val to = Dates.addDays(weekStart, 6)
        data class It(val o: Occurrence, val col: Int, val span: Int, val multi: Boolean)
        val items = occs.filter { it.date <= to && it.endDate >= weekStart }.map { o ->
            val s = if (o.date < weekStart) weekStart else o.date
            val e = if (o.endDate > to) to else o.endDate
            It(o, Dates.diffDays(s, weekStart).toInt(), Dates.diffDays(e, s).toInt() + 1, o.multiDay)
        }.sortedWith(
            compareByDescending<It> { it.multi }.thenBy { it.col }.thenByDescending { it.span }.thenComparator { a, b -> Recurrence.ORDER.compare(a.o, b.o) },
        )
        val used = ArrayList<BooleanArray>()
        val bars = ArrayList<Bar>()
        val more = IntArray(7)
        for (it in items) {
            var lane = 0
            while (true) {
                if (used.size <= lane) used.add(BooleanArray(7))
                if ((it.col until it.col + it.span).none { c -> used[lane][c] }) break
                lane++
            }
            for (c in it.col until it.col + it.span) used[lane][c] = true
            if (lane < lanes) bars.add(Bar(it.o, it.col, it.span, lane, (it.o.date < weekStart), (it.o.endDate > to)))
            else for (c in it.col until it.col + it.span) more[c]++
        }
        return WeekLayout(bars, more)
    }
}
