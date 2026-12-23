package com.vizney.calendar.domain

import kotlin.math.roundToInt

/**
 * 생리 기록(member.prefs.marks.period = 피가 있던 날 목록)으로 기간·주기를 읽고 다음 예정일을 짐작한다.
 * 웹 src/lib/period.ts 와 같은 규칙. 설정은 없다: 지난 기록 평균, 기록이 없으면 기본값.
 */
object Period {
    /** 기록이 없을 때 기간·주기 */
    const val LEN = 5
    const val CYCLE = 28
    /** 평균에 쓰는 최근 기록 수 */
    private const val LOOK = 6
    /** 이보다 짧거나 긴 간격은 빠뜨린 기록으로 보고 주기 평균에서 뺀다 */
    private const val GAP_MIN = 15
    private const val GAP_MAX = 60
    /** 달력 위 띠에는 예정일이 이만큼 남았을 때부터 보인다 */
    const val BAND_DAYS = 7
    /** 배란은 다음 시작일 14일 전, 가임기는 배란 5일 전부터 다음 날까지로 본다 */
    private const val OVULATION = 14L
    private const val FERTILE_BEFORE = 5L
    private const val FERTILE_AFTER = 1L
    /** 예정일이 지났는데 기록이 없을 때 '늦어지고 있다'고 보는 날 수. 더 지나면 기록을 빠뜨린 것으로 본다 */
    private const val LATE_MAX = 20L

    data class Run(val start: String, val end: String)

    /** 날짜 목록 → 이어진 날끼리 묶은 기간(오래된 것부터) */
    fun runs(dates: Collection<String>?): List<Run> {
        val out = ArrayList<Run>()
        for (d in dates.orEmpty().filter { Regex("""\d{4}-\d{2}-\d{2}""").matches(it) }.toSortedSet()) {
            val last = out.lastOrNull()
            if (last != null && Dates.addDays(last.end, 1) == d) out[out.size - 1] = last.copy(end = d) else out += Run(d, d)
        }
        return out
    }

    /** 하루이틀 빈 날은 같은 생리로 본다(두 번 눌러 가운데 하루를 빼도 예정일이 흔들리지 않게) */
    private const val HOLE = 2L

    /** 이어진 기간을 생리 한 번씩으로 묶은 것: 사이가 HOLE 일 안이면 하나. 평균·예정일·지난 기록은 이것으로 센다(그리기는 runs) */
    fun terms(dates: Collection<String>?): List<Run> {
        val out = ArrayList<Run>()
        for (r in runs(dates)) {
            val last = out.lastOrNull()
            if (last != null && Dates.diffDays(r.start, last.end) <= HOLE + 1) out[out.size - 1] = last.copy(end = r.end) else out += r
        }
        return out
    }

    data class Stats(val length: Int, val cycle: Int)

    private fun avg(xs: List<Long>) = (xs.sum().toDouble() / xs.size).roundToInt()

    /** 지난 기록 평균 기간(일)·주기(일). 기록이 모자라면 기본값 */
    fun stats(dates: Collection<String>?): Stats {
        val rs = terms(dates).takeLast(LOOK + 1)
        val lens = rs.takeLast(LOOK).map { Dates.diffDays(it.end, it.start) + 1 }
        val gaps = (1 until rs.size).map { Dates.diffDays(rs[it].start, rs[it - 1].start) }.filter { it in GAP_MIN..GAP_MAX }
        return Stats(
            length = if (lens.isEmpty()) LEN else avg(lens).coerceIn(2, 10),
            cycle = if (gaps.isEmpty()) CYCLE else avg(gaps),
        )
    }

    /** 다음 예정 기간 count 개. 예정 기간이 다 지났는데 기록이 없으면 다음 주기로 넘긴다 */
    fun predict(dates: Collection<String>?, today: String, count: Int = 3): List<Run> {
        val last = terms(dates).lastOrNull() ?: return emptyList()
        val (length, cycle) = stats(dates)
        var start = Dates.addDays(last.start, cycle.toLong())
        while (start <= last.end) start = Dates.addDays(start, cycle.toLong())
        while (Dates.addDays(start, length - 1L) < today) start = Dates.addDays(start, cycle.toLong())
        return (0 until count).map {
            val s = Dates.addDays(start, cycle.toLong() * it)
            Run(s, Dates.addDays(s, length - 1L))
        }
    }

    /** 달력에 그릴 것: 기록한 날 → 며칠째, 예정일. 여러 사람 기록을 합친다 */
    class View(val rec: Map<String, Int>, val pred: Set<String>) {
        /** 'rec' | 'pred' | null */
        fun state(date: String): String? = if (date in rec) "rec" else if (date in pred) "pred" else null

        /** '생리 2일째' / '생리 예정' / null */
        fun label(date: String): String? = rec[date]?.let { "생리 ${it}일째" } ?: if (date in pred) "생리 예정" else null
    }

    fun view(lists: List<Collection<String>?>, today: String): View {
        val rec = HashMap<String, Int>()
        val pred = HashSet<String>()
        for (dates in lists) {
            val has = dates.orEmpty().toSet()
            for (r in terms(dates)) {
                var d = r.start; var n = 1
                while (d <= r.end) { if (d in has) rec[d] = n; n++; d = Dates.addDays(d, 1) }
            }
            for (r in predict(dates, today)) {
                var d = r.start
                while (d <= r.end) { pred += d; d = Dates.addDays(d, 1) }
            }
        }
        pred.removeAll(rec.keys)
        return View(rec, pred)
    }

    /** 달력 위 띠: 다음 예정일이 BAND_DAYS 안이면 (날짜, 남은 날). 지금 기록한 기간 안이면 없음 */
    fun band(lists: List<Collection<String>?>, today: String): Pair<String, Long>? {
        var best: Pair<String, Long>? = null
        for (dates in lists) {
            if (terms(dates).any { today in it.start..it.end }) continue
            val next = predict(dates, today, 1).firstOrNull() ?: continue
            val dday = maxOf(0L, Dates.diffDays(next.start, today))
            if (dday > BAND_DAYS) continue
            if (best == null || dday < best.second) best = next.start to dday
        }
        return best
    }

    /** 달력에 막대로 그릴 한 토막. kind: rec 생리 · pred 생리 예정 · fertile 가임기 · ovul 배란일 */
    data class Seg(val kind: String, val start: String, val end: String)

    val SEG_LABEL = mapOf("rec" to "생리", "pred" to "생리 예정", "fertile" to "가임기", "ovul" to "배란일")

    /**
     * 생리 달력에 그릴 막대들(날짜순, 서로 겹치지 않는다).
     * 배란·가임기는 이어진 두 시작일 사이에서 다음 시작일을 거꾸로 세어 짐작한다. 간격이 이상한 기록(빠뜨린 달)은 건너뛰고,
     * 가임기가 생리 기간과 겹치면 겹친 만큼 뺀다. 가임기는 배란일 앞뒤 두 토막으로 나온다.
     */
    fun segs(dates: Collection<String>?, today: String, count: Int = 3): List<Seg> {
        val all = runs(dates).map { Seg("rec", it.start, it.end) } + predict(dates, today, count).map { Seg("pred", it.start, it.end) }
        val out = ArrayList<Seg>()
        all.forEachIndexed { i, r ->
            out += r
            val next = all.getOrNull(i + 1) ?: return@forEachIndexed
            if (next.kind == "rec" && Dates.diffDays(next.start, r.start) !in GAP_MIN..GAP_MAX) return@forEachIndexed
            val ovul = Dates.addDays(next.start, -OVULATION)
            if (ovul <= r.end) return@forEachIndexed
            val start = maxOf(Dates.addDays(ovul, -FERTILE_BEFORE), Dates.addDays(r.end, 1))
            if (start < ovul) out += Seg("fertile", start, Dates.addDays(ovul, -1))
            out += Seg("ovul", ovul, ovul)
            out += Seg("fertile", Dates.addDays(ovul, 1), Dates.addDays(ovul, FERTILE_AFTER))
        }
        return out
    }

    /** 고른 날이 주기의 어디쯤인지: nth 생리 n일째(기록한 날만), cycleDay 주기 n일째(첫 기록 전이면 0) */
    data class Day(val nth: Int, val cycleDay: Int, val kind: String?) {
        /** '생리 2일째' / '배란 예정일 · 주기 15일째' / '생리 예정' / '주기 9일째' */
        val text: String
            get() {
                val main = when {
                    nth > 0 -> "생리 ${nth}일째"
                    kind == "ovul" -> "배란 예정일"
                    kind == "fertile" -> "가임기"
                    kind == "pred" -> "생리 예정"
                    else -> null
                }
                return listOfNotNull(main, if (cycleDay > 0 && nth == 0 && kind != "pred") "주기 ${cycleDay}일째" else null).joinToString(" · ")
            }
    }

    fun day(dates: Collection<String>?, date: String, today: String): Day {
        val all = segs(dates, today)
        val seg = all.firstOrNull { date in it.start..it.end }
        val last = (terms(dates).map { it.start } + all.filter { it.kind == "pred" }.map { it.start }).lastOrNull { it <= date }
        return Day(
            nth = if (seg?.kind == "rec" && last != null) Dates.diffDays(date, last).toInt() + 1 else 0,
            cycleDay = if (last != null) Dates.diffDays(date, last).toInt() + 1 else 0,
            kind = seg?.kind,
        )
    }

    /** next = 다음 예정일(늦어지는 중이면 지난 예정일), late = 예정일이 지난 날 수(아니면 0), fertile = 지금이거나 다가오는 가임기 */
    data class Summary(val length: Int, val cycle: Int, val next: String, val late: Long, val ovulation: String?, val fertile: Run?)

    /** 오늘 기준 한눈에. 기록이 없으면 null */
    fun summary(dates: Collection<String>?, today: String): Summary? {
        val last = terms(dates).lastOrNull() ?: return null
        val (length, cycle) = stats(dates)
        val due = Dates.addDays(last.start, cycle.toLong())
        val over = Dates.diffDays(today, due)
        val late = if (due > last.end && over in 1..LATE_MAX) over else 0
        val all = segs(dates, today)
        // 배란일 앞뒤로 나뉜 가임기를 한 기간으로 합친다
        val fertile = ArrayList<Run>()
        for (s in all.filter { it.kind == "fertile" || it.kind == "ovul" }) {
            val prev = fertile.lastOrNull()
            if (prev != null && Dates.addDays(prev.end, 1) == s.start) fertile[fertile.size - 1] = prev.copy(end = s.end) else fertile += Run(s.start, s.end)
        }
        return Summary(
            length, cycle,
            next = if (late > 0) due else predict(dates, today, 1).first().start,
            late = late,
            ovulation = all.firstOrNull { it.kind == "ovul" && it.start >= today }?.start,
            fertile = fertile.firstOrNull { it.end >= today },
        )
    }

    /** 지난 기록 한 번. cycle = 다음 기록 시작까지 며칠(마지막 기록은 null) */
    data class Record(val start: String, val end: String, val days: Int, val cycle: Int?)

    /** 지난 기록(최근 것부터) */
    fun history(dates: Collection<String>?): List<Record> {
        val rs = terms(dates)
        return rs.mapIndexed { i, r ->
            Record(r.start, r.end, Dates.diffDays(r.end, r.start).toInt() + 1, rs.getOrNull(i + 1)?.let { Dates.diffDays(it.start, r.start).toInt() })
        }.reversed()
    }

    fun runAt(dates: Collection<String>, date: String): Run? = runs(dates).firstOrNull { date in it.start..it.end }

    /** 이 날 시작: 평균 기간만큼 채운다(다른 기록에 닿으면 거기까지). 이미 기록한 날이면 그대로 */
    fun start(dates: Collection<String>, date: String): List<String> {
        val set = dates.toSortedSet()
        var d = date
        for (i in 0 until stats(dates).length) {
            if (d in set) break
            set += d
            d = Dates.addDays(d, 1)
        }
        return set.toList()
    }

    /** 이 날 끝남: 기록 안이면 뒤를 빼고, 기록 뒤면 그날까지 늘린다. 이을 기록이 없으면 그대로 */
    fun end(dates: Collection<String>, date: String): List<String> {
        val set = dates.toSortedSet()
        val run = runAt(dates, date)
        if (run != null) set.removeAll { it > date && it <= run.end }
        else extendable(dates, date)?.let {
            var d = Dates.addDays(it.end, 1)
            while (d <= date) { set += d; d = Dates.addDays(d, 1) }
        }
        return set.toList()
    }

    /** 이 날까지 늘릴 수 있는 바로 앞 기록(시작한 지 14일 안) */
    fun extendable(dates: Collection<String>, date: String): Run? =
        runs(dates).lastOrNull { it.end < date }?.takeIf { Dates.diffDays(date, it.start) < 14 }

    /** 이 날이 든 기록을 통째로 뺀다 */
    fun clear(dates: Collection<String>, date: String): List<String> {
        val run = terms(dates).firstOrNull { date in it.start..it.end } ?: return dates.toList()
        return dates.filter { it < run.start || it > run.end }
    }

    /**
     * 날짜를 두 번 눌렀을 때(2026-12-23 사용자: 삼성 헬스처럼 하루씩 더하고 빼기).
     * 기록한 날이면 그 하루만 빼고, 바로 앞 기록 옆이면(사이가 HOLE 일 안) 그날까지 잇고, 아니면 이 날 시작(평균 기간만큼 채움).
     * 아직 오지 않은 날에는 새로 시작하지 않는다(기록 옆을 하루씩 늘리는 것은 된다).
     */
    fun toggle(dates: Collection<String>, date: String, today: String): List<String> {
        if (date in dates) return dates.filter { it != date }
        val before = runs(dates).lastOrNull { it.end < date }
        if (before != null && Dates.diffDays(date, before.end) <= HOLE + 1) {
            val set = dates.toSortedSet()
            var d = Dates.addDays(before.end, 1)
            while (d <= date) { set += d; d = Dates.addDays(d, 1) }
            return set.toList()
        }
        if (date > today && Dates.addDays(date, 1) !in dates) return dates.toList()
        return start(dates, date)
    }
}
