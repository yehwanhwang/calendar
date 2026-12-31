package com.vizney.calendar.domain

/** 반복 일정 펼치기 (웹 source/src/lib/recurrence.ts 와 같은 규칙) */
object Recurrence {
    private fun overlaps(s: String, e: String, rs: String, re: String) = s <= re && e >= rs

    fun expand(event: CalEvent, rangeStart: String, rangeEnd: String): List<Occurrence> {
        val span = maxOf(0L, Dates.diffDays(event.endDate, event.startDate))
        val out = ArrayList<Occurrence>()
        val until = if (event.repeat != "none") event.repeatUntil else null
        if (until != null && Dates.addDays(until, span) < rangeStart) return out
        fun push(date: String) {
            if (date < event.startDate || (until != null && date > until) || date in event.skipDates) return
            val end = Dates.addDays(date, span)
            if (overlaps(date, end, rangeStart, rangeEnd)) out.add(Occurrence(event, date, end))
        }
        when (event.repeat) {
            "daily", "weekly" -> {
                val days = if (event.repeat == "daily") (0..6).toList()
                else event.repeatDays.ifEmpty { listOf(Dates.weekday(event.startDate)) }
                val back = Dates.addDays(rangeStart, -span)
                var d = if (back > event.startDate) back else event.startDate
                // 격주: 시작한 주(일요일부터)를 첫 주로 세어 every 주마다
                val every = if (event.repeat == "weekly") maxOf(1, event.repeatEvery) else 1
                val week0 = Dates.dayNum(event.startDate) - Dates.weekday(event.startDate)
                var wd = Dates.weekday(d)
                while (d <= rangeEnd) {
                    if (wd in days && (every == 1 || (Dates.dayNum(d) - week0) / 7 % every == 0L)) push(d)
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

/** 다가오는 기념일 한 회차 (웹·서버 src/lib/anniversary.ts 와 같은 규칙) */
data class Anniversary(
    val event: CalEvent,
    val date: String,
    val dday: Long,
    /** N주년 (0이면 표시 안 함) */
    val years: Int,
    /** 날 세기 회차면 며칠째인지(100, 200 …), 아니면 0 */
    val days: Int = 0,
    /** '사귄 날 100일', '결혼기념일 3주년', '예빵 생일' */
    val label: String = event.title,
    /** 매년 돌아오는 기념일이 아닌 하트 일정(알림·제안 없음) */
    val star: Boolean = false,
    /** 생리 예정일(일정이 아니라 표시하기의 생리 기록에서 짐작, 띠에만) */
    val period: Boolean = false,
) {
    val ddayLabel get() = if (dday == 0L) "D-day" else "D-$dday"
    val title get() = label
    val kind get() = event.annKind ?: "other"
    val key get() = "${event.id}:$date"
}

object Anniversaries {
    private val DAYCOUNT = Regex("""(\d{3,4})\s*일(?!정)""")

    /** '100일', '200일 기념' 처럼 날 세기를 챙긴 일정 제목 */
    fun isDayCountTitle(title: String) = DAYCOUNT.find(title)?.groupValues?.get(1)?.toIntOrNull()?.let { it % 100 == 0 } ?: false

    /** 날 세기를 챙겨 온 커플인지(지난 일정에 '100일' 같은 제목), 결혼기념일이 있는지 */
    data class DayCountContext(val celebrates: Boolean, val married: Boolean)
    fun context(events: Collection<CalEvent>) = DayCountContext(
        celebrates = events.any { isDayCountTitle(it.title) },
        married = events.any { it.isAnniversary && it.annKind == "wedding" },
    )

    /** 직접 켜고 끈 값이 먼저, 아니면 사귄 날이면서 날 세기를 챙겨 왔고 결혼 전일 때만 (웹·서버와 같은 규칙) */
    fun countsDays(e: CalEvent, ctx: DayCountContext) = e.countDays ?: (e.annKind == "dating" && ctx.celebrates && !ctx.married)

    /** 사귄 날을 1일로 센다(한국식) */
    fun dayNumber(e: CalEvent, date: String): Long = Dates.diffDays(date, e.startDate) + 1

    /** 챙길 만한 날: 100일 단위는 1000일까지, 그 뒤는 1000일 단위 */
    fun isMilestone(n: Long) = n > 0 && ((n % 100 == 0L && n <= 1000) || n % 1000 == 0L)

    private fun yearsAt(e: CalEvent, date: String): Int {
        if (e.repeat == "lunar_yearly") {
            val a = Lunar.solarToLunar(e.startDate)
            val b = Lunar.solarToLunar(date)
            if (a != null && b != null) return b.year - a.year
        }
        return if (e.repeat == "yearly" || e.repeat == "lunar_yearly") Dates.parse(date).year - Dates.parse(e.startDate).year else 0
    }

    private fun yearlyLabel(e: CalEvent, years: Int) =
        if (e.annKind == "birthday" || years <= 0) e.title else "${e.title} ${years}주년"

    fun upcoming(events: Collection<CalEvent>, today: String, withinDays: Long = 366): List<Anniversary> {
        val out = ArrayList<Anniversary>()
        val to = Dates.addDays(today, withinDays)
        val ctx = context(events)
        for (e in events) {
            if (!e.isAnniversary) continue
            Recurrence.next(e, today, withinDays)?.let { o ->
                val dday = Dates.diffDays(o.date, today)
                if (dday <= withinDays) {
                    val y = yearsAt(e, o.date)
                    out += Anniversary(e, o.date, maxOf(0L, dday), y, 0, yearlyLabel(e, y))
                }
            }
            if (countsDays(e, ctx)) {
                val first = maxOf(1L, dayNumber(e, today))
                val last = dayNumber(e, to)
                var n = ((first + 99) / 100) * 100
                while (n <= last) {
                    if (isMilestone(n)) {
                        val d = Dates.addDays(e.startDate, n - 1)
                        if (out.none { it.event.id == e.id && it.date == d }) {
                            out += Anniversary(e, d, Dates.diffDays(d, today), 0, n.toInt(), "${e.title} ${n}일")
                        }
                    }
                    n += 100
                }
            }
        }
        return out.sortedWith(compareBy<Anniversary> { it.dday }.thenBy { it.label })
    }

    /** 하트를 켠 일정인가 (제목 옆 하트 하나로 통일: 달력 위 띠에 D-day 로 보인다) */
    fun isHearted(e: CalEvent) = e.isAnniversary || e.starred

    private val WEDDING = Regex("""결혼\s*기념""")
    private val BIRTHDAY = Regex("""생일|생신""")

    /** 제목으로 기념일 종류를 짐작한다(설정 칩을 없애서). 이미 정해 둔 종류가 있으면 그대로 */
    fun guessKind(e: CalEvent): String = e.annKind ?: when {
        WEDDING.containsMatchIn(e.title) -> "wedding"
        BIRTHDAY.containsMatchIn(e.title) -> "birthday"
        else -> "other"
    }

    /**
     * 하트를 켜고 끈 결과(웹 applyHeart 와 같다). 설정은 하트 하나뿐이고 나머지는 일정을 읽어 정한다:
     * 매년(음력 매년) 돌아오는 하트 일정 = 기념일(N주년, 2주 전·당일 알림), 그 밖의 하트 일정 = 기다리는 날(D-day 만, 알림 없음).
     */
    fun applyHeart(e: CalEvent, on: Boolean): CalEvent = when {
        !on -> e.copy(isAnniversary = false, starred = false)
        e.repeat == "yearly" || e.repeat == "lunar_yearly" -> e.copy(isAnniversary = true, starred = false, annKind = guessKind(e))
        else -> e.copy(isAnniversary = false, starred = true)
    }

    /** 하트 켠 일정 중 기념일(매년)이 아닌 것: 다가오는 회차 하나씩, 여러 날 일정은 끝날 때까지 D-day. 알림 없음 (웹 upcomingStarred 와 같다) */
    fun starred(events: Collection<CalEvent>, today: String, withinDays: Long = 366): List<Anniversary> =
        events.filter { it.starred && !it.isAnniversary }.mapNotNull { e ->
            Recurrence.next(e, today, withinDays)?.let { o ->
                val dday = maxOf(0L, Dates.diffDays(o.date, today))
                if (dday <= withinDays) Anniversary(e, o.date, dday, 0, 0, e.title, star = true) else null
            }
        }

    /** 달력 위 띠는 이만큼 남은 날부터 보인다(너무 많이 남은 D-day 는 빼기, 웹 BAND_DAYS 와 같다). 목록은 그대로 1년 넘게 */
    const val BAND_DAYS = 30L

    /** 달력 위 띠·목록: 하트 켠 일정(기념일 + 기다리는 날)을 가까운 순으로 */
    fun upcomingDays(events: Collection<CalEvent>, today: String, withinDays: Long = 366): List<Anniversary> =
        (upcoming(events, today, withinDays) + starred(events, today, withinDays)).sortedWith(compareBy<Anniversary> { it.dday }.thenBy { it.label })

    /** 두 사람 생일이 같은 날이면 '둘의 생일' 하나로(웹·서버 알림과 같은 이름). 달력 위 띠와 디데이 위젯이 같이 쓴다 */
    fun joinTwins(list: List<Anniversary>): List<Anniversary> {
        val out = ArrayList<Anniversary>()
        for (a in list) {
            val twin = if (a.kind == "birthday" && !a.star) out.indexOfFirst { it.kind == "birthday" && it.date == a.date } else -1
            if (twin >= 0) out[twin] = out[twin].copy(label = "둘의 생일") else out += a
        }
        return out
    }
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
