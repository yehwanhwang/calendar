package com.vizney.calendar.widget

import com.vizney.calendar.data.Snapshot
import com.vizney.calendar.domain.Anniversaries
import com.vizney.calendar.domain.Anniversary
import com.vizney.calendar.domain.CalEvent
import com.vizney.calendar.domain.Dates
import com.vizney.calendar.domain.Holidays
import com.vizney.calendar.domain.Layout
import com.vizney.calendar.domain.Marks
import com.vizney.calendar.domain.PrepTodos
import com.vizney.calendar.domain.Recurrence
import com.vizney.calendar.domain.WeekLayout
import java.time.YearMonth

/** 달력 위젯의 하루 칸 */
data class DayCell(
    val date: String,
    val num: Int,
    val inMonth: Boolean,
    val red: Boolean,
    val today: Boolean,
    /** 남은 할 일·준비물 수 */
    val left: Int,
    val stickers: List<String>,
    /** 칸이 낮을 때 막대 대신 찍는 점: 그날 일정의 카테고리 색 이름 */
    val dots: List<String?>,
    val events: Int,
    /** 막대 한 줄도 안 들어가는 낮은 칸 */
    val small: Boolean,
)

data class WeekRow(val days: List<DayCell>, val layout: WeekLayout, val lanes: Int)

data class MonthGrid(val month: YearMonth, val weeks: List<WeekRow>) {
    /** 화면에 보이는 것이 같으면 같은 값(more 는 배열이라 그대로는 비교되지 않는다) */
    fun key(): Any = weeks.map { listOf(it.days, it.lanes, it.layout.bars, it.layout.more.toList()) }
}

/** 할 일 위젯 한 줄. from = 준비물이면 그 일정 이름, late = 날이 지난 것 */
data class TodoRow(val eventId: String, val itemId: String, val text: String, val done: Boolean, val date: String, val from: String?, val late: Boolean)

/** 할 일 위젯의 묶음: 같은 날 할 일끼리, 준비물은 같은 일정끼리. 날짜와 일정 이름은 줄마다 쓰지 않고 head 에 한 번만 */
data class TodoGroup(val head: String, val late: Boolean, val rows: List<TodoRow>)

/** 디데이 위젯의 모양: 가장 가까운 날 하나를 크게(한 칸 높이면 숫자와 제목만) / 가로 한 줄 / 가까운 순 목록. 설정 없이 위젯 크기만 보고 정한다 */
enum class DdayShape { ONE, SMALL, LINE, LIST }

/** 홈 화면 위젯에 그릴 것. 규칙은 일정 달력(ui/CalendarScreen.kt)과 같다. */
object WidgetData {
    /** 위젯에서 주 칸들이 쓰는 높이 = 전체 − 이만큼(위아래 여백·머리 줄·요일 줄, layout/widget_month.xml) */
    const val HEAD = 70
    /** 숫자 줄(막대가 시작하는 곳)·막대 한 줄·스티커 줄 높이(dp, layout/widget_week.xml·widget_lane.xml·widget_day.xml) */
    private const val BAR_TOP = 25
    private const val LANE = 15
    private const val STICKER = 16

    /** 일정 달력에 보이는 일정: 할 일·탭 달력(기본 달력)·가린 카테고리는 뺀다 */
    private fun calEvents(s: Snapshot): List<CalEvent> {
        val skip = s.categories.values.filter { it.isTodo || it.tab }.map { it.id }.toSet()
        return s.visibleEvents.filter { it.categoryId !in skip }
    }

    fun month(s: Snapshot, month: YearMonth, today: String, height: Int): MonthGrid {
        val first = month.atDay(1)
        val lead = first.dayOfWeek.value % 7
        val start = first.minusDays(lead.toLong()).toString()
        val weeks = (lead + month.lengthOfMonth() + 6) / 7
        val events = calEvents(s)
        val occs = Recurrence.expandAll(events, start, Dates.addDays(start, weeks * 7L - 1))
        val todos = HashMap<String, Int>()
        for (e in s.visibleTodoLists) todos.merge(e.startDate, e.checklist.count { !it.done }, Int::plus)
        for ((d, list) in PrepTodos.byDate(events, s.categories, s.myRole, s.showPartnerTodos, today)) todos.merge(d, list.count { !it.item.done }, Int::plus)
        val mine = s.me?.prefs?.marks?.days.orEmpty()
        val theirs = s.partner?.prefs?.marks?.days.orEmpty()
        val rowH = (height - HEAD) / weeks
        val fit = ((rowH - BAR_TOP) / LANE).coerceIn(0, 8)
        // 막대 한 줄도 안 들어가는 낮은 칸에는 스티커 자리도 없다
        val roomForStickers = rowH >= BAR_TOP + LANE + STICKER
        return MonthGrid(month, (0 until weeks).map { w ->
            val ws = Dates.addDays(start, w * 7L)
            val days = (0 until 7).map { c ->
                val date = Dates.addDays(ws, c.toLong())
                val on = occs.filter { it.date <= date && it.endDate >= date }
                DayCell(
                    date, Dates.parse(date).dayOfMonth,
                    inMonth = date.startsWith(month.toString()),
                    red = c == 0 || Holidays.isHoliday(date),
                    today = date == today,
                    left = todos[date] ?: 0,
                    stickers = if (roomForStickers) (mine[date].orEmpty() + theirs[date].orEmpty()).distinct().take(Marks.STICKER_MAX) else emptyList(),
                    dots = if (fit == 0) on.take(4).map { s.categories[it.event.categoryId]?.color } else emptyList(),
                    events = on.size,
                    small = fit == 0,
                )
            }
            var lanes = if (days.any { it.stickers.isNotEmpty() }) (rowH - BAR_TOP - STICKER) / LANE else fit
            lanes = lanes.coerceAtMost(8)
            var layout = Layout.week(occs, ws, lanes)
            // 넘치면 마지막 줄을 '+N' 자리로 비운다
            if (lanes > 1 && layout.more.any { it > 0 }) { lanes--; layout = Layout.week(occs, ws, lanes) }
            WeekRow(days, layout, lanes)
        })
    }

    /**
     * 아직 안 한 내 할 일과 다가오는 일정의 준비물 전부, 날짜순(지난 것이 맨 위).
     * 2026-12-30 사용자 "투두는 다른 투두리스트 참고해서 만들어줘"(구글 Tasks 위젯). 다 한 것은 빠지고, 방금 체크한 것(keep)만 잠깐 남는다.
     * 어제보다 오래된 할 일은 넣지 않는다(맨 아래 '지난 할 일 n개' 한 줄, oldTodos).
     */
    fun todos(s: Snapshot, today: String, keep: Set<String> = emptySet()): List<TodoRow> {
        val mine = myTodos(s, today).filter { !isOld(it, today) }
        val preps = PrepTodos.byDate(calEvents(s), s.categories, s.myRole, false, today)
            // 이미 시작한 여러 날 일정은 시작한 날이 지났어도 늦은 것이 아니다
            .flatMap { (d, list) -> list.map { TodoRow(it.event.id, it.item.id, it.item.text, it.item.done, d, it.event.title, false) } }
        return (mine + preps).filter { !it.done || it.itemId in keep }.sortedBy { it.date }
    }

    /**
     * 날짜와 일정 이름이 줄마다 되풀이되지 않게 묶는다(2026-12-31 사용자 "일정 제목이 너무 반복되어서 보기 안좋다").
     * 할 일은 날짜마다 '내일', 준비물은 일정마다 '내일 · 등산'
     */
    fun groups(rows: List<TodoRow>, today: String): List<TodoGroup> =
        rows.groupBy { if (it.from == null) it.date else "${it.date} ${it.eventId}" }.values.map { list ->
            val r = list.first()
            val day = dayText(r.date, today)
            TodoGroup(if (r.from.isNullOrBlank()) day else "$day · ${r.from}", r.late, list)
        }

    private fun myTodos(s: Snapshot, today: String): List<TodoRow> =
        s.visibleTodoLists.filter { it.createdBy == null || it.createdBy == s.userId }
            .flatMap { e -> e.checklist.map { TodoRow(e.id, it.id, it.text, it.done, e.startDate, null, e.startDate < today) } }

    private fun isOld(r: TodoRow, today: String) = r.date < Dates.addDays(today, -1)

    /**
     * 어제보다 오래된, 아직 안 한 내 할 일(최근 것부터). 위젯에는 '지난 할 일 n개' 한 줄로만, 누르면 앱의 지난 할 일 화면(ui/LateTodosScreen.kt).
     * 2026-12-30 사용자 "과거에 체크 안 한 할 일은 계속 따라 나오는 건가? 계속 보이면 불편한데". keep = 그 화면에서 방금 체크한 것
     */
    fun oldTodos(s: Snapshot, today: String, keep: Set<String> = emptySet()): List<TodoRow> =
        myTodos(s, today).filter { isOld(it, today) && (!it.done || it.itemId in keep) }.sortedByDescending { it.date }

    /**
     * 디데이 위젯: 하트를 켠 일정을 가까운 순으로. 달력 위 띠와 같이 한 달 안에 든 것만 보이고(탭 달력 것은 뺀다),
     * 한 달 안에 없으면 빈 위젯이 되지 않게 가장 가까운 하나만. 생리 예정은 홈 화면에 드러나지 않게 넣지 않는다
     */
    fun ddays(s: Snapshot, today: String): List<Anniversary> {
        val tabs = s.categories.values.filter { it.tab }.map { it.id }.toSet()
        val all = Anniversaries.joinTwins(Anniversaries.upcomingDays(s.events.values.filter { it.categoryId !in tabs }, today, 400))
        return all.filter { it.dday <= Anniversaries.BAND_DAYS }.ifEmpty { all.take(1) }
    }

    /** 한 칸 높이거나 두 칸 너비면 목록이 들어갈 자리가 없다. 너비·높이는 dp */
    fun ddayShape(width: Int, height: Int, count: Int): DdayShape = when {
        width < WIDE -> if (height < TALL) DdayShape.SMALL else DdayShape.ONE
        height < TALL -> DdayShape.LINE
        count < 2 -> DdayShape.ONE
        else -> DdayShape.LIST
    }

    private const val WIDE = 200
    private const val TALL = 120

    /** 목록에 들어가는 줄 수(layout/widget_dday_row.xml 의 54dp) */
    fun ddayRows(height: Int) = ((height - 10) / 54).coerceIn(2, 10)

    /** 할 일 아래 날짜: 어제·오늘·내일, 그 밖은 '1월 4일 (월)'(올해가 아니면 연도도) */
    fun dayText(date: String, today: String): String = when (Dates.diffDays(date, today)) {
        -1L -> "어제"
        0L -> "오늘"
        1L -> "내일"
        else -> Dates.formatDay(date, withYear = date.take(4) != today.take(4))
    }

    /** 넘겨 보던 달은 그날만 기억한다. 날이 바뀌면 이번 달로 */
    fun saveMonth(m: YearMonth, today: String) = "$m|$today"
    fun readMonth(saved: String?, today: String): YearMonth {
        val (m, day) = saved?.split('|')?.takeIf { it.size == 2 } ?: return YearMonth.parse(today.take(7))
        return if (day == today) YearMonth.parse(m) else YearMonth.parse(today.take(7))
    }
}
