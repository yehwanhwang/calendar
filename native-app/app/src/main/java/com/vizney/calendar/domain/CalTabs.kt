package com.vizney.calendar.domain

/**
 * 탭 달력(2026-12-23 사용자: "아예 탭으로 별도의 달력들을 만들어 각각의 달력을 쓰는 방식", "일정엔 안 보이게", "일정처럼 항목을 표시").
 * 되풀이되는 날을 일정 달력에 섞지 않고 달력 위 탭에서 따로 넣고 본다. 웹 src/lib/calTabs.ts(서버도 같은 파일)와 같은 규칙.
 * 미리 들어 있는 달력은 없다(같은 날 사용자: "확장성이 전혀 없어. 출근 달력은 공통이 아니잖아? 더 생길 수도 있으니").
 * 종류는 셋(같은 날 사용자: "템플릿에 기본 달력이랑 생리 주기, 원 하나 찍는 달력으로"):
 *   events 기본 달력 = 일정 달력과 똑같이 쓰는 달력(tab 표시가 붙은 카테고리 하나. 일정은 보통 일정 그대로)
 *   mark 원 찍는 달력 = 날짜 아래 원 하나(두 번 눌러 찍고 지운다). 누구 기록(who: 각자/함께) · 쉬는 날 찾기에 쓰기(busy)
 *   period 생리 주기 = 날짜마다 원(생리·예정·가임기·배란일)
 * 찍을 것(items: 주간·야간·비번)은 예전에 만든 달력에만 남아 있다(하루에 하나).
 *
 * 넣은 날은 사람마다 prefs.marks 에 둔다: cals[달력 id] (찍을 것이 여럿이면 둘째부터 cals["달력 id.찍을 것 id"]), 생리는 period.
 * 예전 출근 밑줄(marks.dates)은 id 'work' 인 달력으로 이어 보인다. 누구 것이든 둘 다 넣고 뺄 수 있다.
 */
object CalTabs {
    /** 예전 출근 밑줄(marks.dates)을 잇는 달력 id. 새로 만드는 달력에는 쓰지 않는다 */
    const val WORK = "work"
    const val PERIOD = "period"
    const val NAME_MAX = 8
    const val ITEM_NAME_MAX = 6
    /** 달력 하나에 둘 수 있는 '찍을 것' 수 */
    const val ITEM_MAX = 8
    /** 달력 수는 화면에서 막지 않는다. 저장 크기를 지키는 넉넉한 끝만 둔다 */
    const val MAX = 30
    /** 첫 '찍을 것'의 id. 달력의 원래 자리(cals[달력 id])를 그대로 쓴다 */
    const val BASE_ITEM = "0"
    private const val KEEP = 366L
    private const val KEEP_PERIOD = 731L
    private val PALETTE = listOf("blue", "green", "orange", "purple", "teal", "pink", "brown", "indigo", "mint", "yellow")
    private val ITEM_ID = Regex("^[0-9a-z]{1,8}$")

    /**
     * 지금 쓰는 탭 달력(순서대로).
     * cats(카테고리)를 주면 기본 달력(tab 표시가 붙은 카테고리)을 끼운다: 저장해 둔 순서·숨기기 자리에, 아직 자리가 없으면 맨 뒤에. 이름·색은 늘 카테고리 것.
     * cats 를 주지 않으면 원 찍는 달력·생리 달력만 돌려준다(날짜를 찍는 규칙은 이것만 본다).
     */
    fun of(members: Collection<Member>, cats: Collection<Category>? = null): List<CalTab> {
        val list = stored(members)
        if (cats == null) return list.filter { it.kind != "events" }
        val tabCats = cats.filter { it.tab && !it.isTodo }.sortedBy { it.sort }
        fun asTab(c: Category, old: CalTab?) = CalTab(c.id, c.name, "events", c.color, hidden = old?.hidden ?: false)
        val out = ArrayList<CalTab>()
        for (t in list) {
            if (t.kind != "events") out += t else tabCats.firstOrNull { it.id == t.id }?.let { out += asTab(it, t) }
        }
        for (c in tabCats) if (out.none { it.id == c.id }) out += asTab(c, null)
        return out
    }

    /** 저장해 둔 목록. 한 번도 정한 적이 없으면 예전에 해 둔 출근 밑줄·생리 기록이 있는 것만 달력으로 보인다 */
    private fun stored(members: Collection<Member>): List<CalTab> {
        members.mapNotNull { it.prefs.calTabs }.maxByOrNull { it.at }?.let { return it.list }
        val marks = members.mapNotNull { it.prefs.marks }
        val work = marks.filter { it.dates.isNotEmpty() }
        val out = ArrayList<CalTab>()
        if (work.isNotEmpty()) out += CalTab(WORK, work.first().name.trim().take(NAME_MAX).ifEmpty { "출근" }, "mark", "blue", busy = work.any { it.work })
        if (marks.any { it.period.isNotEmpty() }) out += CalTab(PERIOD, "생리", "period", "red")
        return out
    }

    /** 탭 줄에 보이는 달력(숨긴 것 빼고). 지금 보고 있는 달력은 숨긴 것이어도 제자리에 보인다 */
    fun shown(tabs: List<CalTab>, current: String = ""): List<CalTab> = tabs.filter { !it.hidden || it.id == current }

    /** 두 사람이 한 기록을 같이 쓰는 달력인지(생리는 늘 함께) */
    fun isTogether(tab: CalTab): Boolean = tab.kind == "period" || tab.who == "together"

    /** 날짜를 두는 자리 하나: 찍을 것이 없으면 달력 자체 */
    data class Slot(val key: String, val item: CalTabItem?)

    fun itemKey(tabId: String, itemId: String?): String = if (itemId.isNullOrEmpty() || itemId == BASE_ITEM) tabId else "$tabId.$itemId"

    fun slots(tab: CalTab): List<Slot> {
        val items = if (tab.kind == "period") emptyList() else tab.items
        return if (items.isEmpty()) listOf(Slot(tab.id, null)) else items.map { Slot(itemKey(tab.id, it.id), it) }
    }

    /** 한 사람이 그 자리(달력 id 또는 '달력 id.찍을 것 id')에 넣은 날 */
    fun days(m: Member?, key: String): List<String> {
        val marks = m?.prefs?.marks ?: return emptyList()
        return when (key) { WORK -> marks.dates; PERIOD -> marks.period; else -> marks.cals[key].orEmpty() }
    }

    /** 두 사람 것을 합친 날(생리는 누가 넣었든 하나의 기록으로 본다) */
    fun allDays(members: Collection<Member>, key: String): List<String> = members.flatMap { days(it, key) }.toSortedSet().toList()

    /** 한 기록(각자면 who 의 것, 함께면 두 사람 것을 합쳐)에서 날짜마다 찍힌 것 */
    fun record(tab: CalTab, members: Collection<Member>, who: String?): Map<String, Slot> {
        val out = LinkedHashMap<String, Slot>()
        val people = if (isTogether(tab)) members else members.filter { it.userId == who }
        for (s in slots(tab)) for (m in people) for (d in days(m, s.key)) if (d !in out) out[d] = s
        return out
    }

    private fun Member.withDays(key: String, dates: List<String>): Member {
        val marks = prefs.marks ?: Marks()
        return copy(
            prefs = prefs.copy(
                marks = when (key) {
                    WORK -> marks.copy(dates = dates)
                    PERIOD -> marks.copy(period = dates)
                    else -> marks.copy(cals = if (dates.isEmpty()) marks.cals - key else marks.cals + (key to dates))
                },
            ),
        )
    }

    /**
     * 날짜 넣고 빼기 → 바뀐 사람들.
     * 각자 쓰는 달력은 who 의 것에만. 함께 쓰는 달력(생리 포함)은 넣기는 who 줄에, 빼기는 두 사람 모두에게서.
     * 하루에 하나: item 을 넣으면 그 기록의 그날 다른 '찍을 것'은 빠진다. item 이 없으면 넣기는 첫 번째 것에, 빼기는 늘 모든 것에서.
     */
    fun editDays(members: Collection<Member>, who: String, id: String, item: String?, add: List<String>, remove: List<String>, today: String): List<Member> {
        val tab = of(members).firstOrNull { it.id == id } ?: return emptyList()
        val all = slots(tab)
        val target = all.firstOrNull { it.item != null && it.item.id == item } ?: all.first()
        val together = isTogether(tab)
        val put = add.toSet()
        val gone = remove.toSet()
        val oldest = Dates.addDays(today, -(if (tab.kind == "period") KEEP_PERIOD else KEEP))
        // 함께 쓰는 기록에서 상대 줄에 이미 같은 것으로 들어 있는 날은 내 줄에 또 넣지 않는다
        val theirs = if (together) members.filter { it.userId != who }.flatMap { days(it, target.key) }.toSet() else emptySet()
        return members.mapNotNull { m ->
            val mine = m.userId == who
            if (!mine && !together) return@mapNotNull null
            var next = m
            for (s in all) {
                val now = days(next, s.key)
                val kept = when {
                    s != target -> now.filter { it !in put }
                    mine -> now + put.filter { it !in theirs }
                    else -> now
                }.toSortedSet().filter { it !in gone && it >= oldest }
                if (kept != now) next = next.withDays(s.key, kept)
            }
            if (next == m) null else next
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

    /** 화면에서 고친 '찍을 것' 하나(색은 고르지 않는다) */
    data class DraftItem(val id: String, val name: String, val rest: Boolean = false)

    private fun nextColor(used: Collection<String>, n: Int): String = PALETTE.firstOrNull { it !in used } ?: PALETTE[n % PALETTE.size]

    /** 아직 안 쓴 '찍을 것' id: "0", "1", "2" … (첫 번째는 달력의 원래 자리를 이어 쓴다) */
    fun newItemId(ids: Collection<String>): String = generateSequence(0) { it + 1 }.map { it.toString() }.first { it !in ids }

    /**
     * 저장할 모양으로 다듬는다: 이름 자르기, 찍을 것 정리(빈 이름·같은 이름 빼기), 색 정하기. 이름이 비면 null.
     * 이미 있는 달력이면 종류와 색은 그대로. 서버(cleanTab)와 같은 규칙이라 먼저 보인 모양과 저장된 모양이 같다.
     */
    fun clean(tabs: List<CalTab>, id: String, name: String, kind: String, items: List<DraftItem>, who: String?, busy: Boolean, hidden: Boolean): CalTab? {
        val old = tabs.firstOrNull { it.id == id }
        // 기본 달력은 카테고리가 본체라 여기서는 탭 줄에서 숨기기만 바꾼다(이름·색은 카테고리에서)
        if (old?.kind == "events") return CalTab(old.id, old.name, "events", old.color, hidden = hidden)
        if (kind == "events") return null
        val k = old?.kind ?: if (kind == "period") "period" else "mark"
        val n = name.trim().take(NAME_MAX)
        if (n.isEmpty()) return null
        val color = old?.color ?: if (k == "period") "red" else nextColor(tabs.map { it.color }, tabs.size)
        if (k == "period") return CalTab(id, n, k, color, hidden = hidden)
        val out = ArrayList<CalTabItem>()
        for (it in items) {
            val itemName = it.name.trim().take(ITEM_NAME_MAX)
            if (!ITEM_ID.matches(it.id) || itemName.isEmpty() || out.size >= ITEM_MAX || out.any { x -> x.id == it.id || x.name == itemName }) continue
            val was = old?.items?.firstOrNull { x -> x.id == it.id }
            out += CalTabItem(it.id, itemName, was?.color ?: if (out.isEmpty()) color else nextColor(out.map { x -> x.color } + color, out.size), rest = busy && it.rest)
        }
        return CalTab(id, n, k, color, items = out, who = if (who == "together") "together" else null, busy = busy, hidden = hidden)
    }

    /** 달력 목록을 내 줄에 두고 상대 줄의 옛 목록은 지운다(시계가 조금 달라도 마지막에 바꾼 것이 남게) → 바뀐 사람들 */
    private fun withTabs(before: Collection<Member>, after: Collection<Member>, me: String, list: List<CalTab>, at: String): List<Member> =
        after.map { m -> m.copy(prefs = m.prefs.copy(calTabs = if (m.userId == me) SavedTabs(at, list) else null)) }.filter { m -> before.none { it == m } }

    /**
     * 달력 만들기·고치기(같은 id 면 갈아 끼운다). tab 은 clean 을 거친 것.
     * 없앤 '찍을 것'에 넣어 둔 날은 같이 지운다. 옛 출근 달력의 이름·쉬는 날 스위치는 옛 앱이 읽는 marks 에도 넣는다.
     */
    fun save(members: Collection<Member>, me: String, tab: CalTab, at: String, cats: Collection<Category> = emptyList()): List<Member> {
        val tabs = of(members, cats)
        val old = tabs.firstOrNull { it.id == tab.id }
        val list = if (old != null) tabs.map { if (it.id == tab.id) tab else it } else tabs + tab
        val keep = slots(tab).map { it.key }.toSet()
        val gone = old?.let { o -> slots(o).map { it.key }.filter { it !in keep } }.orEmpty()
        val next = members.map { m ->
            var x = m
            for (k in gone) if (days(x, k).isNotEmpty()) x = x.withDays(k, emptyList())
            val marks = x.prefs.marks
            if (tab.id == WORK && marks != null) x.copy(prefs = x.prefs.copy(marks = marks.copy(name = tab.name, work = tab.busy))) else x
        }
        return withTabs(members, next, me, list, at)
    }

    /** 달력 지우기: 두 사람이 넣은 날도 같이 지운다 */
    fun delete(members: Collection<Member>, me: String, id: String, at: String, cats: Collection<Category> = emptyList()): List<Member> {
        val tabs = of(members, cats)
        val keys = tabs.filter { it.id == id }.flatMap { t -> slots(t).map { it.key } }
        val next = members.map { m -> keys.fold(m) { x, k -> if (days(x, k).isEmpty()) x else x.withDays(k, emptyList()) } }
        return withTabs(members, next, me, tabs.filter { it.id != id }, at)
    }

    /** 달력 순서 바꾸기: ids 순서대로, 빠진 것은 원래 순서로 뒤에 */
    fun order(members: Collection<Member>, me: String, ids: List<String>, at: String, cats: Collection<Category> = emptyList()): List<Member> {
        val tabs = of(members, cats)
        return withTabs(members, members, me, tabs.sortedBy { t -> ids.indexOf(t.id).let { if (it < 0) ids.size + tabs.indexOf(t) else it } }, at)
    }

    /** 막대 하나의 모양. soft = 예정(짐작)이라 점선 테두리로 */
    data class Style(val color: String, val soft: Boolean = false)

    /** 일정 막대와 같은 자리에 그리려고 만든 가짜 일정과 그 모양(occ.key → Style) */
    class Bars(val occs: List<Occurrence>, val style: Map<String, Style>)

    private val SEG_COLOR = mapOf("rec" to "red", "pred" to "red", "fertile" to "teal", "ovul" to "purple")

    private fun nameOf(m: Member) = m.name.trim().ifEmpty { "상대방" }

    /**
     * 그 달력에 그릴 막대. 날짜를 찍는 달력은 하루에 하나씩, 글자는 찍은 것 이름(한 가지면 달력 이름).
     * 각자 쓰는 달력을 둘 다 쓰면 사람 이름을 붙이고(내 것은 제 색, 상대 것은 회색), 함께 쓰는 달력은 누가 넣었든 같은 막대.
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
        // 기본 달력은 보통 일정을 그대로 그린다
        if (tab.kind == "events") return Bars(occs, style)
        if (tab.kind == "period") {
            val segs = Period.segs(allDays(members, tab.id), today)
            segs.forEachIndexed { i, s ->
                // 배란일 뒤 하루짜리 가임기에는 글자를 또 쓰지 않는다
                val tail = s.kind == "fertile" && segs.getOrNull(i - 1)?.kind == "ovul"
                add("~${s.kind}", if (tail) "" else Period.SEG_LABEL.getValue(s.kind), s.start, s.end, Style(SEG_COLOR.getValue(s.kind), s.kind == "pred"))
            }
            return Bars(occs, style)
        }
        val all = slots(tab)
        val together = isTogether(tab)
        val both = !together && members.count { m -> all.any { days(m, it.key).isNotEmpty() } } > 1
        val seen = HashSet<String>()
        for (m in members.sortedByDescending { it.userId == me }) {
            val who = if (together) "" else m.userId
            for (s in all) for (d in days(m, s.key)) {
                if (!seen.add("$who:$d")) continue
                val title = if (s.item != null) (if (both) "${nameOf(m)} ${s.item.name}" else s.item.name) else if (both) nameOf(m) else tab.name
                add("~${tab.id}-${s.item?.id.orEmpty()}-$who", title, d, d, Style(if (together || m.userId == me) s.item?.color ?: tab.color else "gray"))
            }
        }
        return Bars(occs, style)
    }

    /** 날짜 아래 원 하나. kind = rec·pred·fertile·ovul(생리 달력) | mine·theirs(원 찍는 달력: 내 것·상대 것) */
    data class Dot(val kind: String, val color: String, val label: String)

    /**
     * 원 찍는 달력·생리 달력의 날짜마다 그릴 원(2026-12-23 사용자: 삼성 헬스 여성 건강 달력처럼 날짜마다 원, "다만 원이 날짜 아래쪽으로").
     * 원 찍는 달력은 하루에 원 하나(각자 쓰는 달력을 둘 다 쓰면 내 것 + 상대 것 회색). 막대(bars)와 같은 기록을 날짜별로 편 것이다.
     */
    fun dots(tab: CalTab, members: Collection<Member>, me: String?, today: String): Map<String, List<Dot>> {
        val out = LinkedHashMap<String, MutableList<Dot>>()
        val b = bars(tab, members, me, today)
        for (o in b.occs) {
            val seg = o.event.id.drop(1)
            val color = b.style[o.key]?.color ?: tab.color
            val kind = if (tab.kind == "period") seg else if (color == "gray") "theirs" else "mine"
            var d = o.date
            while (d <= o.endDate) {
                val list = out.getOrPut(d) { ArrayList() }
                if (tab.kind != "period" || list.isEmpty()) list += Dot(kind, color, if (tab.kind == "period") Period.SEG_LABEL.getValue(seg) else o.event.title)
                d = Dates.addDays(d, 1)
            }
        }
        return out
    }

    /** 한 기록의 이 달 셈: 찍을 것마다 몇 번 */
    fun monthCounts(tab: CalTab, members: Collection<Member>, who: String?, ym: String): List<Pair<Slot, Int>> {
        val rec = record(tab, members, who)
        return slots(tab).map { s -> s to rec.count { (d, x) -> x.key == s.key && d.startsWith(ym) } }
    }

    /**
     * 달력 목록과 아래 칸에 쓰는 이 달 한 줄.
     * 찍을 것이 여럿이면 '주간 11 · 야간 8', 각자 쓰는 달력을 둘 다 쓰면 '지우 9 · 하늘 6', 그 밖에는 '이 달 9번', 생리는 '생리 2일째'·'예정 D-4'.
     */
    fun summary(tab: CalTab, members: Collection<Member>, me: String?, ym: String, today: String): String {
        // 기본 달력은 화면이 그 달 일정 수를 센다
        if (tab.kind == "events") return ""
        if (tab.kind == "period") {
            val days = allDays(members, tab.id)
            val sum = Period.summary(days, today) ?: return ""
            val now = Period.day(days, today, today)
            return if (now.nth > 0) now.text else if (sum.late > 0) "예정일 ${sum.late}일 지남" else "예정 ${gap(sum.next, today)}"
        }
        val all = slots(tab)
        if (all.first().item != null) return monthCounts(tab, members, me, ym).filter { it.second > 0 }.joinToString(" · ") { (s, n) -> "${s.item?.name ?: tab.name} $n" }
        if (isTogether(tab)) return monthCounts(tab, members, me, ym).first().second.let { if (it > 0) "이 달 ${it}번" else "" }
        val each = members.sortedByDescending { it.userId == me }.map { m -> m to days(m, tab.id).count { it.startsWith(ym) } }.filter { it.second > 0 }
        return when {
            each.size > 1 -> each.joinToString(" · ") { (m, n) -> "${nameOf(m)} $n" }
            each.size == 1 -> "이 달 ${each[0].second}번"
            else -> ""
        }
    }

    /**
     * 일정 달력의 고른 날 한 줄에 말로 알릴 것(날짜 → 한 마디): '지우·하늘 운동', '근무 야간', '지우 야간 · 하늘 비번'.
     * 일정 달력 칸에는 탭 달력이 보이지 않아서 이 줄로만 알린다. 생리는 Period.label 을 쓴다.
     */
    fun dayLabels(tab: CalTab, members: Collection<Member>, me: String?): Map<String, String> {
        if (tab.kind != "mark") return emptyMap()
        fun one(s: Slot) = if (s.item != null) "${tab.name} ${s.item.name}" else tab.name
        if (isTogether(tab) || members.size < 2) return record(tab, members, me).mapValues { one(it.value) }
        val recs = members.sortedByDescending { it.userId == me }.map { it to record(tab, members, it.userId) }
        return recs.flatMap { it.second.keys }.toSet().associateWith { d ->
            val hits = recs.mapNotNull { (m, r) -> r[d]?.let { m to it } }
            when {
                hits[0].second.item == null -> "${hits.joinToString("·") { nameOf(it.first) }} ${tab.name}"
                // 내 것만 있으면 '근무 야간', 상대 것이 끼면 이름으로 '지우 야간 · 하늘 비번'
                hits.size == 1 && hits[0].first.userId == me -> one(hits[0].second)
                else -> hits.joinToString(" · ") { (m, s) -> "${nameOf(m)} ${s.item?.name}" }
            }
        }
    }

    fun dayLabel(tab: CalTab, members: Collection<Member>, me: String?, date: String): String = dayLabels(tab, members, me)[date].orEmpty()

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
