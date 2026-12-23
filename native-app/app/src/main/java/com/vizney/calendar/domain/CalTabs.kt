package com.vizney.calendar.domain

/**
 * 탭 달력(2026-12-23 사용자: "아예 탭으로 별도의 달력들을 만들어 각각의 달력을 쓰는 방식", "일정엔 안 보이게", "일정처럼 항목을 표시").
 * 출근·생리처럼 되풀이되는 날을 일정 달력에 섞지 않고 달력 위 탭에서 따로 넣고 본다. 웹 src/lib/calTabs.ts(서버도 같은 파일)와 같은 규칙.
 *
 * 넣은 날은 사람마다 prefs.marks 에 둔다: 출근 dates, 생리 period, 그 밖 cals[id]. 누구 것이든 둘 다 넣고 뺄 수 있다.
 */
object CalTabs {
    const val WORK = "work"
    const val PERIOD = "period"
    const val NAME_MAX = 8
    /** 일정 말고 만들 수 있는 달력 수 */
    const val MAX = 6
    private const val KEEP = 366L
    private const val KEEP_PERIOD = 731L
    private val PALETTE = listOf("blue", "green", "orange", "purple", "teal", "brown")
    private val WORK_NAME = Regex("출근|근무")

    private fun workTab(name: String) = CalTab(WORK, name, "mark", "blue")
    private fun periodTab(name: String = "생리") = CalTab(PERIOD, name, "period", "red")

    /** 지금 쓰는 탭 달력. 한 번도 정한 적이 없으면 예전에 해 둔 출근 밑줄·생리 기록이 있을 때만 두 달력을 보인다 */
    fun of(members: Collection<Member>): List<CalTab> {
        members.mapNotNull { it.prefs.calTabs }.maxByOrNull { it.at }?.let { return it.list }
        val old = members.mapNotNull { it.prefs.marks }.filter { it.dates.isNotEmpty() || it.period.isNotEmpty() }
        if (old.isEmpty()) return emptyList()
        return listOf(workTab(old.firstOrNull { it.dates.isNotEmpty() }?.name?.trim()?.ifEmpty { null } ?: "출근"), periodTab())
    }

    /** 새 달력. 이름이 출근·근무면 쉬는 날 계산이 읽는 출근 달력으로 만든다(없을 때만) */
    fun new(tabs: List<CalTab>, name: String, kind: String, id: String): CalTab {
        if (kind == "period") return periodTab(name)
        if (WORK_NAME.containsMatchIn(name) && tabs.none { it.id == WORK }) return workTab(name)
        return CalTab(id, name, "mark", PALETTE.firstOrNull { c -> tabs.none { it.color == c } } ?: "blue")
    }

    /** 한 사람이 그 달력에 넣은 날 */
    fun days(m: Member?, id: String): List<String> {
        val marks = m?.prefs?.marks ?: return emptyList()
        return when (id) { WORK -> marks.dates; PERIOD -> marks.period; else -> marks.cals[id].orEmpty() }
    }

    /** 두 사람 것을 합친 날(생리는 누가 넣었든 하나의 기록으로 본다) */
    fun allDays(members: Collection<Member>, id: String): List<String> = members.flatMap { days(it, id) }.toSortedSet().toList()

    private fun Member.withDays(id: String, dates: List<String>): Member {
        val marks = prefs.marks ?: Marks()
        return copy(
            prefs = prefs.copy(
                marks = when (id) {
                    WORK -> marks.copy(dates = dates)
                    PERIOD -> marks.copy(period = dates)
                    else -> marks.copy(cals = if (dates.isEmpty()) marks.cals - id else marks.cals + (id to dates))
                },
            ),
        )
    }

    /**
     * 날짜 넣고 빼기 → 바뀐 사람들.
     * who 의 것에 넣고 뺀다. 생리는 넣기는 who 에게, 빼기는 두 사람 모두에게서(하나의 기록이라).
     */
    fun editDays(members: Collection<Member>, who: String, id: String, add: List<String>, remove: List<String>, today: String): List<Member> {
        val oldest = Dates.addDays(today, -(if (id == PERIOD) KEEP_PERIOD else KEEP))
        val others = if (id == PERIOD) members.filter { it.userId != who }.flatMap { days(it, id) }.toSet() else emptySet()
        val gone = remove.toSet()
        return members.mapNotNull { m ->
            val mine = m.userId == who
            if (!mine && id != PERIOD) return@mapNotNull null
            val now = days(m, id)
            val next = (now + if (mine) add.filter { it !in others } else emptyList()).toSortedSet().filter { it !in gone && it >= oldest }
            if (next == now) null else m.withDays(id, next)
        }
    }

    /** 날짜 스티커 하나 붙이고 떼기. 떼기는 누가 붙였든 떨어진다. 하루에 두 사람 합쳐 STICKER_MAX 개까지 */
    fun editSticker(members: Collection<Member>, me: String, date: String, emoji: String, on: Boolean): List<Member> {
        val all = members.flatMap { it.prefs.marks?.days?.get(date).orEmpty() }.toSet()
        if (on && (emoji in all || all.size >= Marks.STICKER_MAX)) return emptyList()
        return members.mapNotNull { m ->
            val marks = m.prefs.marks ?: Marks()
            val now = marks.days[date].orEmpty()
            val next = if (!on) now - emoji else if (m.userId == me) now + emoji else now
            if (next == now) null
            else m.copy(prefs = m.prefs.copy(marks = marks.copy(days = if (next.isEmpty()) marks.days - date else marks.days + (date to next))))
        }
    }

    /** 달력 목록을 내 줄에 두고 상대 줄의 옛 목록은 지운다(시계가 조금 달라도 마지막에 바꾼 것이 남게) → 바뀐 사람들 */
    private fun withTabs(before: Collection<Member>, after: Collection<Member>, me: String, list: List<CalTab>, at: String): List<Member> =
        after.map { m -> m.copy(prefs = m.prefs.copy(calTabs = if (m.userId == me) SavedTabs(at, list) else null)) }.filter { m -> before.none { it == m } }

    /** 달력 만들기·이름 바꾸기(같은 id 면 이름만). 출근 달력 이름은 옛 앱이 읽는 marks.name 에도 넣는다 */
    fun save(members: Collection<Member>, me: String, tab: CalTab, at: String): List<Member> {
        val tabs = of(members)
        val list = if (tabs.any { it.id == tab.id }) tabs.map { if (it.id == tab.id) it.copy(name = tab.name) else it } else tabs + tab
        val next = members.map { m ->
            val marks = m.prefs.marks
            if (tab.id == WORK && marks != null) m.copy(prefs = m.prefs.copy(marks = marks.copy(name = tab.name))) else m
        }
        return withTabs(members, next, me, list, at)
    }

    /** 달력 지우기: 두 사람이 넣은 날도 같이 지운다 */
    fun delete(members: Collection<Member>, me: String, id: String, at: String): List<Member> =
        withTabs(members, members.map { if (days(it, id).isEmpty()) it else it.withDays(id, emptyList()) }, me, of(members).filter { it.id != id }, at)

    /** 막대 하나의 모양. soft = 예정(짐작)이라 점선 테두리로 */
    data class Style(val color: String, val soft: Boolean = false)

    /** 일정 막대와 같은 자리에 그리려고 만든 가짜 일정과 그 모양(occ.key → Style) */
    class Bars(val occs: List<Occurrence>, val style: Map<String, Style>)

    private val SEG_COLOR = mapOf("rec" to "red", "pred" to "red", "fertile" to "teal", "ovul" to "purple")

    /**
     * 그 달력에 그릴 막대. 날짜를 넣는 달력은 하루에 하나씩: 한 사람만 쓰면 달력 이름, 둘 다 쓰면 사람 이름(내 것은 달력 색, 상대 것은 회색).
     * 생리 달력은 이어진 막대: 생리 · 생리 예정(점선) · 가임기 · 배란일.
     */
    fun bars(tab: CalTab, members: Collection<Member>, me: String?, today: String): Bars {
        val occs = ArrayList<Occurrence>()
        val style = HashMap<String, Style>()
        fun add(id: String, title: String, start: String, end: String, st: Style) {
            val o = Occurrence(CalEvent(id = id, title = title, startDate = start, endDate = end), start, end)
            occs += o
            style[o.key] = st
        }
        if (tab.kind == "period") {
            val segs = Period.segs(allDays(members, tab.id), today)
            segs.forEachIndexed { i, s ->
                // 배란일 뒤 하루짜리 가임기에는 글자를 또 쓰지 않는다
                val tail = s.kind == "fertile" && segs.getOrNull(i - 1)?.kind == "ovul"
                add("~${s.kind}", if (tail) "" else Period.SEG_LABEL.getValue(s.kind), s.start, s.end, Style(SEG_COLOR.getValue(s.kind), s.kind == "pred"))
            }
            return Bars(occs, style)
        }
        val both = members.count { days(it, tab.id).isNotEmpty() } > 1
        for (m in members.sortedByDescending { it.userId == me }) for (d in days(m, tab.id)) {
            add("~${tab.id}-${m.userId}", if (both) m.name.trim().ifEmpty { "상대방" } else tab.name, d, d, Style(if (m.userId == me) tab.color else "gray"))
        }
        return Bars(occs, style)
    }

    /** 'D-3' · '오늘' · '2일 지남' */
    fun gap(date: String, today: String): String {
        val n = Dates.diffDays(date, today)
        return if (n == 0L) "오늘" else if (n > 0) "D-$n" else "${-n}일 지남"
    }

    /** '12월 3일' */
    fun md(d: String): String = "${d.substring(5, 7).toInt()}월 ${d.substring(8).toInt()}일"

    /** '12월 3일~7일', 달이 다르면 '11월 29일~12월 3일' */
    fun range(a: String, b: String): String = when {
        a == b -> md(a)
        a.take(7) == b.take(7) -> "${md(a)}~${b.substring(8).toInt()}일"
        else -> "${md(a)}~${md(b)}"
    }

    /** 날짜 목록을 짧게: '1월 4·6·11일', 이어진 날은 '12월 3~7일', 달이 바뀌면 ', 2월 1일' (웹 talk.ts 의 daysText) */
    fun daysText(dates: Collection<String>): String {
        val months = LinkedHashMap<String, MutableList<String>>()
        fun day(d: String) = d.substring(8).toInt()
        fun month(d: String) = d.substring(5, 7).toInt()
        for (r in Period.runs(dates)) {
            val list = generateSequence(r.start) { Dates.addDays(it, 1) }.takeWhile { it <= r.end }.toList()
            val sameMonth = r.start.take(7) == r.end.take(7)
            val bits = if (list.size > 2) listOf(if (sameMonth) "${day(r.start)}~${day(r.end)}" else "${day(r.start)}일~${month(r.end)}월 ${day(r.end)}")
            else list.map { if (it.take(7) == r.start.take(7)) "${day(it)}" else "${month(it)}월 ${day(it)}" }
            months.getOrPut(r.start.take(7)) { ArrayList() } += bits
        }
        return months.entries.joinToString(", ") { (m, bits) -> "${m.substring(5).toInt()}월 ${bits.joinToString("·")}일" }
    }
}
