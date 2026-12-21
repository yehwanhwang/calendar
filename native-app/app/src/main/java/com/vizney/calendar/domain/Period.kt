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
    /** 표시하기 고르기 줄에서 생리를 가리키는 값(스티커 이모지와 겹치지 않게) */
    const val BRUSH = "~period"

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

    data class Stats(val length: Int, val cycle: Int)

    private fun avg(xs: List<Long>) = (xs.sum().toDouble() / xs.size).roundToInt()

    /** 지난 기록 평균 기간(일)·주기(일). 기록이 모자라면 기본값 */
    fun stats(dates: Collection<String>?): Stats {
        val rs = runs(dates).takeLast(LOOK + 1)
        val lens = rs.takeLast(LOOK).map { Dates.diffDays(it.end, it.start) + 1 }
        val gaps = (1 until rs.size).map { Dates.diffDays(rs[it].start, rs[it - 1].start) }.filter { it in GAP_MIN..GAP_MAX }
        return Stats(
            length = if (lens.isEmpty()) LEN else avg(lens).coerceIn(2, 10),
            cycle = if (gaps.isEmpty()) CYCLE else avg(gaps),
        )
    }

    /** 다음 예정 기간 count 개. 예정 기간이 다 지났는데 기록이 없으면 다음 주기로 넘긴다 */
    fun predict(dates: Collection<String>?, today: String, count: Int = 3): List<Run> {
        val last = runs(dates).lastOrNull() ?: return emptyList()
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
            for (r in runs(dates)) {
                var d = r.start; var n = 1
                while (d <= r.end) { rec[d] = n++; d = Dates.addDays(d, 1) }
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
            if (runs(dates).any { today in it.start..it.end }) continue
            val next = predict(dates, today, 1).firstOrNull() ?: continue
            val dday = maxOf(0L, Dates.diffDays(next.start, today))
            if (dday > BAND_DAYS) continue
            if (best == null || dday < best.second) best = next.start to dday
        }
        return best
    }

    /**
     * 표시하기에서 날짜를 눌렀을 때 바뀐 기록.
     * 빈 날: 전날이 기록한 날이면 그날만 이어 붙이고, 아니면 시작일로 보고 평균 기간만큼 채운다(다른 기록에 닿으면 거기까지).
     * 기록한 날: 시작일이면 그 기간을 통째로 빼고, 마지막 날이면 그날만 빼고, 가운데면 그날을 마지막 날로(뒤를 뺀다).
     */
    fun toggle(dates: Collection<String>, date: String): List<String> {
        val set = dates.toSortedSet()
        val run = runs(dates).firstOrNull { date in it.start..it.end }
        if (run != null) {
            when (date) {
                run.start -> set.removeAll { it in run.start..run.end }
                run.end -> set.remove(date)
                else -> set.removeAll { it > date && it <= run.end }
            }
        } else if (Dates.addDays(date, -1) in set) {
            set += date
        } else {
            val len = stats(dates).length
            var d = date
            for (i in 0 until len) {
                if (d in set) break
                set += d; d = Dates.addDays(d, 1)
            }
        }
        return set.toList()
    }
}
