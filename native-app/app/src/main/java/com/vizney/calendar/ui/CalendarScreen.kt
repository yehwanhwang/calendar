package com.vizney.calendar.ui

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.combinedClickable
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.TextButton
import androidx.compose.ui.draw.alpha
import com.vizney.calendar.domain.CalTabs
import com.vizney.calendar.domain.Marks
import com.vizney.calendar.domain.Period
import kotlin.math.roundToInt
import kotlin.math.abs
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.activity.compose.BackHandler
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.vizney.calendar.data.Repo
import com.vizney.calendar.data.Snapshot
import com.vizney.calendar.domain.Anniversaries
import com.vizney.calendar.domain.CalEvent
import com.vizney.calendar.domain.CalTab
import com.vizney.calendar.domain.ChecklistItem
import com.vizney.calendar.domain.Dates
import com.vizney.calendar.domain.Holidays
import com.vizney.calendar.domain.Layout
import com.vizney.calendar.domain.Occurrence
import com.vizney.calendar.domain.PrepTodo
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import com.vizney.calendar.domain.PrepTodos
import com.vizney.calendar.domain.TodoMove
import com.vizney.calendar.domain.Recurrence
import com.vizney.calendar.ui.theme.LocalPalette
import com.vizney.calendar.ui.theme.T
import com.vizney.calendar.ui.theme.categoryColor
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.YearMonth
import java.time.temporal.ChronoUnit

private val BASE: YearMonth = YearMonth.of(2000, 1)
private const val PAGES = 1200
private fun pageOf(date: String) = ChronoUnit.MONTHS.between(BASE, YearMonth.from(LocalDate.parse(date))).toInt().coerceIn(0, PAGES - 1)
private fun monthOf(page: Int): YearMonth = BASE.plusMonths(page.toLong())

/** 달력에 그릴 칸: 그 달을 품는 일요일부터 5~6주 */
private fun gridStart(m: YearMonth): String {
    val first = m.atDay(1)
    return first.minusDays((first.dayOfWeek.value % 7).toLong()).toString()
}

/** 접힌 그날 시트와 체크·생리 달력의 아래 한 줄 높이. 같아야 달력 칸 크기가 탭마다 같다 */
private val SHEET_PEEK = 58.dp
private val BAR_TOP = 29.dp
private val BAR_H = 15.dp
private val BAR_PITCH = 17.dp
/** 칸 맨 아래 스티커 줄 높이(스티커가 있는 주는 막대를 이만큼 덜 그린다) */
private val STICKER_H = 24.dp
/** 생리 달력에서 칸 한가운데 원의 크기 */
private val DOT = 13.dp
/** 체크 달력에서 칸 한가운데 체크의 크기(2026-12-23 사용자 "표시도 체크로 바꿀까?") */
private val CHECK = 21.dp
/** 칸이 낮아 한가운데가 숫자와 겹칠 때 표시를 내려 두는 자리(숫자 원 바로 아래) */
private val DOT_MIN_TOP = 32.dp
/** 체크 달력: 같은 날을 이 시간 안에 두 번 누르면 체크. 0.35초는 너무 짧아 안 먹었고, 제한이 없으면 1분 뒤에 눌러도 찍힌다(2026-12-24 사용자) */
private const val DOUBLE_TAP_MS = 1_000L

/** 마지막으로 누른 날짜와 때 */
private class LastTap(var date: String = "", var at: Long = 0L)

private fun weeksOf(m: YearMonth): Int {
    val lead = m.atDay(1).dayOfWeek.value % 7
    return (lead + m.lengthOfMonth() + 6) / 7
}

@OptIn(ExperimentalFoundationApi::class, ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun CalendarScreen() {
    val p = LocalPalette.current
    val snap by Repo.data.collectAsState()
    val s = snap ?: return
    val today = Nav.today
    val pager = rememberPagerState(initialPage = pageOf(Nav.selected)) { PAGES }
    val scope = rememberCoroutineScope()
    LaunchedEffect(Nav.jumpTo) {
        Nav.jumpTo?.let { pager.scrollToPage(pageOf(it)); Nav.jumpTo = null }
    }
    val month = monthOf(pager.currentPage)
    val todoId = s.todoCategory?.id
    val visible = remember(s) { s.visibleEvents }
    var showFilter by remember { mutableStateOf(false) }
    val alone = rememberAlone(s)
    // 탭 달력(2026-12-23 사용자 '일정엔 안 보이게', "템플릿에 기본 달력이랑 생리 주기, 원 하나 찍는 달력으로")
    val calTabs = s.calTabs
    val curTab = calTabs.firstOrNull { it.id == Nav.calTab }
    // 기본 달력: 일정 달력과 똑같은 화면에 그 달력(카테고리)의 일정만
    val evTab = curTab?.takeIf { it.kind == "events" }
    // 체크 달력·생리 달력: 일정 대신 날짜 아래 원
    val calTab = curTab?.takeIf { it.kind != "events" }
    val tabCats = remember(s.categories) { s.categories.values.filter { it.tab && !it.isTodo }.map { it.id }.toSet() }
    // 일정 달력에는 기본 달력의 일정이 보이지 않는다
    val calEvents = remember(visible, todoId, evTab?.id, tabCats, s.events) {
        if (evTab != null) s.events.values.filter { it.categoryId == evTab.id }
        else visible.filter { (it.categoryId != todoId || todoId == null) && it.categoryId !in tabCats }
    }
    val todoLists = remember(s, evTab?.id) { if (evTab != null) emptyList() else s.visibleTodoLists }
    // 일정 준비물도 그날 할 일로 같이 보인다(2026-12-22 사용자 '준비물도 할 일에 포함돼서 밖에서 같이 보여야')
    val preps = remember(s, today, evTab?.id) { if (evTab != null) emptyMap() else PrepTodos.byDate(calEvents, s.categories, s.myRole, s.showPartnerTodos, today) }
    val dots = remember(calTab, s.members, today) { calTab?.let { CalTabs.dots(it, s.members.values, s.userId, today) } }
    val periodDays = remember(calTabs, s.members) { if (calTabs.any { it.kind == "period" }) CalTabs.allDays(s.members.values, CalTabs.PERIOD) else emptyList() }
    val anniversaries = remember(s.events, today, periodDays, tabCats) {
        val list = Anniversaries.upcomingDays(s.events.values.filter { it.categoryId !in tabCats }, today, Anniversaries.BAND_DAYS).toMutableList()
        // 생리 예정일이 일주일 안이면 띠에 같이(하트 대신 물방울)
        Period.band(listOf(periodDays), today)?.let { (date, dday) ->
            list += com.vizney.calendar.domain.Anniversary(CalEvent(id = "~period", title = "생리 예정", startDate = date), date, dday, 0, label = "생리 예정", period = true)
        }
        bandItems(list.sortedWith(compareBy({ it.dday }, { it.period })))
    }
    // 일정 달력 칸에는 스티커만 보인다. 탭 달력에 넣은 것은 탭에서 보고, 여기서는 고른 날 한 줄에 말로만 알린다
    val marks = remember(s, periodDays, today) { MarkInput(s, Period.view(listOf(periodDays), today)) }
    // 달력을 바꾸면 처음부터
    val lastTap = remember(calTab?.id) { LastTap() }
    // 생리일 입력 중(뒤로 버튼으로도 끝난다)
    var periodEdit by remember(calTab?.id) { mutableStateOf(false) }
    val editing = periodEdit && calTab?.kind == "period"
    var stickerDate by remember { mutableStateOf<String?>(null) }
    var showCalList by remember { mutableStateOf(false) }
    // 찍을 것이 여럿인 달력에서 지금 고른 것(달력마다 기억, 없으면 첫 번째)
    val brush = remember { mutableStateMapOf<String, String>() }
    fun brushOf(t: CalTab): String? {
        val ids = CalTabs.slots(t).map { it.item?.id }
        return brush[t.id].takeIf { it in ids } ?: ids.first()
    }

    val copying = Nav.copyFrom?.let { s.events[it] }
    LaunchedEffect(Nav.copyFrom, copying) { if (Nav.copyFrom != null && copying == null) Nav.endCopy() } // 그새 지워진 일정

    /** 바뀐 생리 기록을 넣을 날·뺄 날로 나눠 보낸다 */
    fun tapPeriod(date: String) {
        val next = Period.toggle(periodDays, date, today)
        val add = next - periodDays.toSet()
        val remove = periodDays - next.toSet()
        if (add.isNotEmpty() || remove.isNotEmpty()) Repo.setCalDays(CalTabs.PERIOD, add = add, remove = remove)
        else Repo.emitError("아직 오지 않은 날이에요. 시작한 날을 눌러 주세요.")
    }

    fun openDay(date: String, hasItems: Boolean) {
        if (copying != null) {
            // 복사할 날 고르기: 누를 때마다 넣고 빼기
            if (date in Nav.copyPicks) Nav.copyPicks.remove(date) else Nav.copyPicks.add(date)
            if (YearMonth.from(LocalDate.parse(date)) != month) scope.launch { pager.animateScrollToPage(pageOf(date)) }
            return
        }
        if (calTab != null) {
            Nav.selected = date
            // 체크 달력: 한 번 누르면 고르기만 하고, 같은 날을 두 번 누르면 찍는다(2026-12-23 사용자 "찍는 액션은 더블 탭으로". 다른 날로 옮기려다 찍히지 않게).
            // 내 것(함께 쓰는 달력이면 둘의 것)이 찍혀 있으면 지우고 없으면 찍는다. 찍을 것을 여러 개 둔 예전 달력은 고른 것으로 바꾼다. 상대 것은 건드리지 않는다
            // 생리 달력: '생리일 입력'을 누른 동안에만 날짜를 누를 때마다 넣고 뺀다. 평소에는 고르기만
            val now = android.os.SystemClock.uptimeMillis()
            val twice = calTab.kind != "period" && lastTap.date == date && now - lastTap.at <= DOUBLE_TAP_MS
            lastTap.date = if (twice) "" else date
            lastTap.at = now
            if (editing) tapPeriod(date)
            if (twice) {
                val cur = CalTabs.record(calTab, s.members.values, s.userId)[date]
                val want = brushOf(calTab)
                if (cur != null && cur.item?.id == want) Repo.setCalDays(calTab.id, remove = listOf(date))
                else Repo.setCalDays(calTab.id, item = want, add = listOf(date))
            }
            if (YearMonth.from(LocalDate.parse(date)) != month) scope.launch { pager.animateScrollToPage(pageOf(date)) }
            return
        }
        when {
            // 처음 누른 날은 고르기만. 시트가 펼쳐져 있을 때 빈 날을 고르면 시트를 접어 달력을 크게.
            date != Nav.selected -> { Nav.selected = date; if (!hasItems) Nav.sheetOpen = false }
            // 고른 빈 날을 한 번 더: 그 날짜로 일정 만들기(기본 달력을 보고 있으면 그 달력의 일정으로)
            !hasItems -> Nav.push(Screen.Editor(date = date, categoryId = evTab?.id))
            // 고른 날(일정 있음)을 한 번 더: 시트를 펼치거나 접기
            else -> Nav.sheetOpen = !Nav.sheetOpen
        }
        if (YearMonth.from(LocalDate.parse(date)) != month) scope.launch { pager.animateScrollToPage(pageOf(date)) }
    }
    fun goToday() { Nav.selected = today; scope.launch { pager.animateScrollToPage(pageOf(today)) } }

    // 날짜를 길게 누르면 그날 스티커 창(일정 달력에서만). 달력은 아무것도 바뀌지 않는다
    fun longDay(date: String) {
        if (copying != null) return openDay(date, true)
        if (curTab != null) { Nav.selected = date; return }
        stickerDate = date
    }

    BackHandler(enabled = curTab != null && Nav.stack.isEmpty() && copying == null) { Nav.calTab = "" }
    BackHandler(enabled = editing && Nav.stack.isEmpty()) { periodEdit = false }
    BackHandler(enabled = calTab == null && Nav.sheetOpen && Nav.stack.isEmpty() && copying == null) { Nav.sheetOpen = false }
    // 펼친 시트에서 할 일을 쓰는 동안(키보드가 떠 있을 때)은 달력을 잠깐 빼고 시트가 키보드 위를 다 쓴다.
    // 화면을 키보드 위까지 줄이는 것은 AppRoot 의 Home(imePadding).
    val typing = WindowInsets.isImeVisible && Nav.sheetOpen && copying == null && calTab == null && stickerDate == null
    BackHandler(enabled = copying != null && Nav.stack.isEmpty()) { Nav.endCopy() }

    Column(Modifier.fillMaxSize()) {
        if (copying != null) Row(
            Modifier.fillMaxWidth().padding(start = 4.dp, end = 16.dp, top = 4.dp, bottom = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconBtn(Ic.close, "복사 그만두기") { Nav.endCopy() }
            Column(Modifier.weight(1f)) {
                Text("‘${copying.title.ifBlank { "제목 없음" }}’ 복사", style = T.sans(17.sp, FontWeight.Bold), maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text("옮길 날을 모두 눌러 주세요. 다시 누르면 빠져요.", style = T.small, color = p.muted, maxLines = 1)
            }
            Text("${month.monthValue}월", style = T.num(20.sp, FontWeight.ExtraBold))
        } else
        // 머리 한 줄: 12월 (2026) · (빈 칸) · 오늘 · 검색 · 카테고리 · 설정. 기념일은 그 아래 띠(AnniversaryBand)
        // 아이콘 묶음은 늘 오른쪽 끝. '오늘'이 보이든 말든 설정 톱니바퀴 자리는 그대로
        Column {
            TabHeaderRow {
                Row(
                    Modifier.clip(RoundedCornerShape(8.dp)).clickable(onClickLabel = "오늘로") { goToday() },
                    verticalAlignment = Alignment.Bottom,
                ) {
                    Text("${month.monthValue}", style = T.num(34.sp, FontWeight.ExtraBold, (-0.04).em).copy(lineHeight = 36.sp))
                    Text("월", style = T.sans(18.sp, FontWeight.Bold), modifier = Modifier.padding(bottom = 3.dp, start = 1.dp))
                    if (month.year != LocalDate.parse(today).year) {
                        Text("${month.year}", style = T.num(13.sp, FontWeight.SemiBold), color = p.muted, modifier = Modifier.padding(bottom = 6.dp, start = 6.dp))
                    }
                }
                Spacer(Modifier.weight(1f))
                if (month != YearMonth.from(LocalDate.parse(today))) Pill("오늘") { goToday() }
                IconBtn(Ic.search, "검색") { Nav.push(Screen.Search) }
                // 혼자 쓰고 일정 카테고리가 하나뿐이면 가릴 것이 없어 단추를 두지 않는다(가려 둔 게 남아 있으면 풀 수 있게 둔다)
                if (curTab == null && (!(alone && s.oneCategory) || s.hidden.any { !it.startsWith("~") })) IconBtn(Ic.layers, "카테고리 보기") { showFilter = true }
                SettingsBtn()
            }
            // 띠는 탭 줄 위에 두어 어느 달력에서나 같다(2026-12-24 사용자 "디데이 바는 탭 위로 해서 공통으로"). 달력 칸 크기도 모두 같아진다
            AnniversaryBand(anniversaries) { a -> if (a.period) { Nav.calTab = CalTabs.PERIOD; Nav.sheetOpen = false } else Nav.push(Screen.Anniversaries) }
            if (calTabs.isNotEmpty()) CalTabBar(calTabs, curTab?.id ?: "", { Nav.calTab = it; Nav.sheetOpen = false }) { showCalList = true }
        }
        // 요일
        if (!typing) Row(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
            Dates.WEEKDAYS.forEachIndexed { i, w ->
                Text(w, style = T.sans(11.sp, FontWeight.Bold), color = if (i == 0) p.red else p.muted, modifier = Modifier.weight(1f), textAlign = androidx.compose.ui.text.style.TextAlign.Center)
            }
        }
        BoxWithConstraints(Modifier.fillMaxWidth().weight(1f)) {
            val full = maxHeight
            // 접힌 시트는 한 줄, 펼치면 아래 절반 남짓
            val sheetH by animateDpAsState(if (Nav.sheetOpen) (full * 0.56f) else SHEET_PEEK, tween(240), label = "sheet")
            Column(Modifier.fillMaxSize()) {
                if (!typing) HorizontalPager(pager, Modifier.fillMaxWidth().weight(1f), beyondViewportPageCount = 1) { page ->
                    MonthGrid(
                        monthOf(page), calEvents, dots, calTab?.kind == "period", curTab != null, todoLists, preps, s, today, marks,
                        // ::openDay 로 넘기면 안 된다: 지역 함수 참조는 잡아 둔 값이 달라도 서로 같다(equals)고 나와서
                        // 날짜 칸이 맨 처음 것(일정 달력용)을 계속 쓴다. 탭 달력에서 두 번 누르기·생리일 입력이 안 먹던 까닭(2026-12-24)
                        { date, has -> openDay(date, has) }, { longDay(it) },
                    )
                }
                if (copying != null) CopyBar(copying) else
                if (calTab?.kind == "period") PeriodPanel(periodDays, Nav.selected, today, editing, Modifier.fillMaxWidth().height(SHEET_PEEK)) { periodEdit = it } else
                if (calTab != null) MarkPanel(calTab, Nav.selected, month, today, s, Modifier.fillMaxWidth().height(SHEET_PEEK)) { item ->
                    lastTap.date = ""
                    brush[calTab.id] = item
                } else
                DaySheet(
                    Nav.selected, today, calEvents, todoLists, preps[Nav.selected].orEmpty(), s, marks, evTab?.id,
                    if (typing) Modifier.fillMaxWidth().weight(1f) else Modifier.fillMaxWidth().height(sheetH),
                )
            }
        }
    }

    if (showFilter) {
        ModalBottomSheet(onDismissRequest = { showFilter = false }, containerColor = p.bg) {
            CategoryFilter(s)
        }
    }
    stickerDate?.let { StickerSheet(it, s) { stickerDate = null } }
    // 달력 목록: 고르기 · 새 달력 · 순서와 숨기기
    if (showCalList) CalListSheet(
        s, curTab?.id ?: "", month, today,
        onPick = { showCalList = false; Nav.calTab = it; Nav.sheetOpen = false },
        onEdit = { id -> showCalList = false; openTabEdit(calTabs, id, open = true) },
        onClose = { showCalList = false },
    )
}


@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun MonthGrid(
    month: YearMonth,
    calEvents: List<CalEvent>,
    /** 체크 달력·생리 달력을 보고 있으면 날짜마다 그 아래에 그릴 원(일정 막대는 그리지 않는다). 일정 달력·기본 달력이면 null */
    dots: Map<String, List<CalTabs.Dot>>?,
    /** 생리 달력(원으로 그린다). 아니면 체크 */
    periodTab: Boolean,
    /** 탭 달력을 보고 있으면 할 일 숫자·스티커를 그리지 않는다 */
    plain: Boolean,
    todoLists: List<CalEvent>,
    preps: Map<String, List<PrepTodo>>,
    s: Snapshot,
    today: String,
    marks: MarkInput,
    onDay: (String, Boolean) -> Unit,
    onLong: (String) -> Unit,
) {
    val p = LocalPalette.current
    val start = gridStart(month)
    val weeks = weeksOf(month)
    val end = Dates.addDays(start, weeks * 7L - 1)
    val occs = remember(calEvents, dots != null, start, weeks) { if (dots != null) emptyList() else Recurrence.expandAll(calEvents, start, end) }
    val byDate = remember(occs) {
        val m = HashMap<String, Int>()
        for (o in occs) {
            var d = o.date
            while (d <= o.endDate) { m[d] = (m[d] ?: 0) + 1; d = Dates.addDays(d, 1) }
        }
        m
    }
    val todoByDate = remember(todoLists) { todoLists.groupBy { it.startDate } }
    val dotsByDate = remember(occs) {
        val m = HashMap<String, MutableList<Occurrence>>()
        for (o in occs) {
            var d = o.date
            while (d <= o.endDate) { m.getOrPut(d) { ArrayList() }.add(o); d = Dates.addDays(d, 1) }
        }
        m
    }
    fun colorOf(o: Occurrence) = categoryColor(s.categories[o.event.categoryId]?.color, p.dark)
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val rowH = maxHeight / weeks
        // 막대 줄 수: 칸 높이에 맞춰. 모자라면 숫자 아래 점만 (시트를 펼쳤을 때)
        val fit = ((rowH - BAR_TOP) / BAR_PITCH).toInt()
        val dotsOnly = fit < 1
        Column(Modifier.fillMaxSize()) {
            for (w in 0 until weeks) {
                val ws = Dates.addDays(start, w * 7L)
                // 스티커가 붙은 주는 맨 아래 한 줄을 스티커 자리로 비운다
                val stickers = !plain && (0 until 7).any { marks.stickers(Dates.addDays(ws, it.toLong())).isNotEmpty() }
                val wfit = if (stickers && !dotsOnly) ((rowH - BAR_TOP - STICKER_H) / BAR_PITCH).toInt().coerceAtLeast(1) else fit
                val layout = remember(occs, ws, wfit) {
                    if (dotsOnly) null else {
                        val l = Layout.week(occs, ws, wfit.coerceAtMost(8))
                        // 넘치면 마지막 줄을 '+N' 자리로 비운다
                        if (wfit > 1 && l.more.any { it > 0 }) Layout.week(occs, ws, wfit.coerceAtMost(8) - 1) else l
                    }
                }
                val lanes = if (layout == null) 0 else if (layout.more.any { it > 0 } && wfit > 1) wfit.coerceAtMost(8) - 1 else wfit
                Box(Modifier.fillMaxWidth().height(rowH).clipToBounds()) {
                    Divider()
                    Row(Modifier.fillMaxSize()) {
                        for (c in 0 until 7) {
                            val date = Dates.addDays(ws, c.toLong())
                            val inMonth = date.substring(0, 7) == month.toString()
                            val red = c == 0 || Holidays.isHoliday(date)
                            val todos = if (plain) emptyList() else todoByDate[date].orEmpty().flatMap { it.checklist } + preps[date].orEmpty().map { it.item }
                            val left = todos.count { !it.done }
                            val has = (byDate[date] ?: 0) > 0 || todos.isNotEmpty()
                            val isToday = date == today
                            val picked = Nav.copyFrom != null && date in Nav.copyPicks
                            val isSel = date == Nav.selected && Nav.copyFrom == null
                            val dayStickers = if (plain) emptyList() else marks.stickers(date)
                            val dayDots = dots?.get(date).orEmpty()
                            Box(
                                Modifier.weight(1f).fillMaxSize()
                                    .background(if (isSel && !isToday) p.soft else androidx.compose.ui.graphics.Color.Transparent)
                                    .then(if (picked) Modifier.padding(1.dp).border(2.dp, p.ink, RoundedCornerShape(6.dp)) else Modifier)
                                    .combinedClickable(role = Role.Button, onLongClickLabel = if (plain) null else "스티커 붙이기", onLongClick = { onLong(date) }) { onDay(date, has) }
                                    .semantics { contentDescription = Dates.formatDay(date) +
                                            if (dots != null) dayDots.joinToString("") { ", " + it.label }
                                            else (if (has) ", 일정 있음" else "") + (if (plain) null else marks.label(date))?.let { ", $it" }.orEmpty()
                                    },
                            ) {
                                Box(
                                    Modifier.align(Alignment.TopCenter).padding(top = 2.dp).size(26.dp).clip(CircleShape)
                                        .background(if (isToday) p.ink else androidx.compose.ui.graphics.Color.Transparent),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    val dayNum = LocalDate.parse(date).dayOfMonth
                                    Text(
                                        "$dayNum",
                                        modifier = Modifier.offset(x = numNudgeX(dayNum)),
                                        style = T.num(14.sp, if (isToday) FontWeight.ExtraBold else FontWeight.SemiBold),
                                        color = when {
                                            isToday -> p.onInk
                                            !inMonth -> p.faint
                                            red -> p.red
                                            else -> p.ink
                                        },
                                    )
                                }
                                // 체크 달력은 체크, 생리 달력은 원. 날짜 아래, 칸 한가운데(2026-12-23 사용자 "원이 날짜 아래쪽으로" → "원이 칸의 중간에 찍히는 게 낫지 않을까?")
                                if (dayDots.isNotEmpty()) Row(
                                    Modifier.align(Alignment.TopCenter).padding(top = if (periodTab) maxOf(DOT_MIN_TOP, (rowH - DOT) / 2) else maxOf(DOT_MIN_TOP - 3.dp, (rowH - CHECK) / 2)).alpha(if (inMonth) 1f else 0.4f),
                                    horizontalArrangement = Arrangement.spacedBy(if (periodTab) 3.dp else 0.dp),
                                ) {
                                    for (d in dayDots) {
                                        val c = dotColor(d.kind, d.color, p.dark)
                                        if (periodTab) Box(Modifier.size(DOT).clip(CircleShape).background(c))
                                        else Icon(Ic.check, null, tint = c, modifier = Modifier.size(CHECK))
                                    }
                                }
                                if (picked) Box(
                                    Modifier.align(Alignment.BottomEnd).padding(4.dp).size(16.dp).clip(CircleShape).background(p.ink),
                                    contentAlignment = Alignment.Center,
                                ) { Icon(Ic.check, "고름", tint = p.onInk, modifier = Modifier.size(11.dp)) }
                                // 스티커: 칸 맨 아래 가운데(여럿이면 나란히 조금 작게). 시트를 펼쳐 칸이 낮으면 점 줄에 작게
                                if (dayStickers.isNotEmpty() && !dotsOnly) Row(
                                    Modifier.align(Alignment.BottomCenter).padding(bottom = 3.dp).alpha(if (inMonth) 1f else 0.4f),
                                    horizontalArrangement = Arrangement.spacedBy(1.dp), verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    for (e in dayStickers) Text(
                                        e, style = T.sans(when (dayStickers.size) { 1 -> 17.sp; 2 -> 14.sp; else -> 12.sp }).copy(lineHeight = 20.sp),
                                        maxLines = 1, softWrap = false,
                                    )
                                }
                                // 오른쪽 할 일: 남은 수를 알림 배지처럼 빨간 동그라미 안에(사용자 요청, 2026-12-12), 다 했으면 테두리 동그라미 안 체크
                                if (todos.isNotEmpty()) Box(
                                    Modifier.align(Alignment.TopEnd).padding(top = 8.dp, end = 2.dp).size(14.dp).clip(CircleShape)
                                        .then(if (left > 0) Modifier.background(if (inMonth) p.red else p.faint) else Modifier.border(1.dp, p.faint, CircleShape)),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    if (left > 0) Text(
                                        if (left > 9) "9+" else "$left",
                                        style = T.num(if (left > 9) 7.5.sp else 9.sp, FontWeight.ExtraBold).copy(lineHeight = 10.sp),
                                        color = androidx.compose.ui.graphics.Color.White, maxLines = 1, softWrap = false,
                                    ) else Icon(Ic.check, null, tint = p.faint, modifier = Modifier.size(8.dp))
                                }
                                if (dotsOnly) {
                                    val dots = dotsByDate[date].orEmpty()
                                    if (dots.isNotEmpty() || dayStickers.isNotEmpty()) Row(
                                        Modifier.align(Alignment.TopCenter).padding(top = if (dayStickers.isEmpty()) 30.dp else 29.dp),
                                        horizontalArrangement = Arrangement.spacedBy(3.dp), verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        for (e in dayStickers.take(2)) Text(e, style = T.sans(10.sp).copy(lineHeight = 12.sp), maxLines = 1, softWrap = false, modifier = Modifier.alpha(if (inMonth) 1f else 0.4f))
                                        for (o in dots.take(if (dayStickers.isEmpty()) 4 else 2)) Box(Modifier.size(5.dp).clip(CircleShape).background(colorOf(o)))
                                    }
                                }
                            }
                        }
                    }
                    // 막대: 옅은 카테고리 색 바탕 + 왼쪽 진한 선 + 제목
                    if (layout != null) BoxWithConstraints(Modifier.fillMaxWidth()) {
                        val colW = maxWidth / 7
                        for (b in layout.bars) {
                            val color = colorOf(b.occ)
                            val shape = RoundedCornerShape(
                                topStart = if (b.contLeft) 0.dp else 3.dp, bottomStart = if (b.contLeft) 0.dp else 3.dp,
                                topEnd = if (b.contRight) 0.dp else 3.dp, bottomEnd = if (b.contRight) 0.dp else 3.dp,
                            )
                            Row(
                                Modifier.offset(x = colW * b.col + (if (b.contLeft) 0.dp else 2.dp), y = BAR_TOP + BAR_PITCH * b.lane)
                                    .width(colW * b.span - (if (b.contLeft) 0.dp else 2.dp) - (if (b.contRight) 0.dp else 2.dp))
                                    .height(BAR_H).clip(shape)
                                    .background(color.copy(alpha = if (p.dark) 0.34f else 0.20f)),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                if (!b.contLeft) Box(Modifier.width(2.5.dp).fillMaxHeight().background(color))
                                Text(
                                    b.occ.event.title,
                                    style = T.sans(10.5.sp, FontWeight.Medium).copy(lineHeight = 12.sp),
                                    maxLines = 1, softWrap = false, overflow = TextOverflow.Clip,
                                    modifier = Modifier.padding(start = 3.dp, end = 1.dp),
                                )
                            }
                        }
                        // 줄이 모자라 못 보여 준 수
                        layout.more.forEachIndexed { c, n ->
                            if (n > 0) Text(
                                "+$n", style = T.num(10.sp, FontWeight.Bold), color = p.muted,
                                modifier = Modifier.offset(x = colW * c + 5.dp, y = BAR_TOP + BAR_PITCH * lanes + 1.dp),
                            )
                        }
                    }
                }
            }
        }
    }
}

/** 이모지 직접 넣기: 키보드의 이모지(또는 글자) 하나 */
@Composable
fun EmojiInputDialog(onDismiss: () -> Unit, onPick: (String) -> Unit) {
    val p = LocalPalette.current
    var text by remember { mutableStateOf("") }
    val picked = firstGrapheme(text)
    AlertDialog(
        onDismissRequest = onDismiss, containerColor = p.bg,
        title = { Text("다른 스티커", style = T.sans(18.sp, FontWeight.Bold)) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("키보드에서 이모지 하나를 골라 주세요.", style = T.body, color = p.muted)
                BasicTextField(
                    text, { text = firstGrapheme(it.trim()) ?: "" },
                    textStyle = T.sans(28.sp).copy(color = p.ink), cursorBrush = SolidColor(p.ink), singleLine = true,
                    modifier = Modifier.fillMaxWidth().border(1.dp, p.line, RoundedCornerShape(10.dp)).padding(horizontal = 12.dp, vertical = 8.dp),
                )
            }
        },
        confirmButton = { TextButton({ picked?.let(onPick) }, enabled = picked != null) { Text("고르기", style = T.label, color = if (picked != null) p.ink else p.faint) } },
        dismissButton = { TextButton(onDismiss) { Text("취소", style = T.label, color = p.muted) } },
    )
}

/** 글자 하나(이모지 묶음 포함). 없으면 null */
fun firstGrapheme(s: String): String? {
    if (s.isBlank()) return null
    val it = android.icu.text.BreakIterator.getCharacterInstance()
    it.setText(s)
    val end = it.next()
    return if (end <= 0) null else s.substring(0, end).takeIf { g -> g.isNotBlank() }
}

/** 복사 중 아래 막대: 고른 날 수 + 복사하기 */
@Composable
private fun CopyBar(src: CalEvent) {
    val p = LocalPalette.current
    val n = Nav.copyPicks.size
    Row(
        Modifier.fillMaxWidth().background(p.bg).navigationBarsPadding().padding(start = 20.dp, end = 16.dp, top = 10.dp, bottom = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(if (n == 0) "고른 날이 없어요" else "${n}일 골랐어요", style = T.bodyBold)
            if (n > 0) Text(
                Nav.copyPicks.sorted().joinToString(", ") { val d = LocalDate.parse(it); "${d.monthValue}/${d.dayOfMonth}" },
                style = T.small, color = p.muted, maxLines = 1, overflow = TextOverflow.Ellipsis,
            )
        }
        BigButton("복사하기", modifier = Modifier.padding(start = 12.dp).widthIn(min = 88.dp).height(48.dp), enabled = n > 0) {
            val dates = Nav.copyPicks.toList()
            val done = Repo.copyEventTo(src.id, dates)
            Nav.endCopy()
            dates.minOrNull()?.let { Nav.selected = it }
            Repo.emitError("${done}일에 복사했어요.")
        }
    }
}

/** 오늘 원 안 숫자 자리(2026-12-16): Inter Tight 의 '1' 은 왼쪽 깃발 때문에 글자 무게가 오른쪽으로 쏠려 보인다. 1로 시작하는 날짜(1, 10~19)만 살짝 왼쪽으로 */
private fun numNudgeX(day: Int) = if (day == 1 || day in 10..19) (-0.5).dp else 0.dp

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun DaySheet(
    date: String, today: String, calEvents: List<CalEvent>, todoLists: List<CalEvent>, preps: List<PrepTodo>, s: Snapshot, marks: MarkInput,
    /** 기본 달력(탭 달력)을 보고 있으면 그 카테고리 id: 새 일정은 그 달력에 넣고, 할 일·스티커·다른 탭 달력의 한 마디는 보이지 않는다 */
    tabCat: String?,
    modifier: Modifier,
) {
    val p = LocalPalette.current
    val occs = remember(calEvents, date) { Recurrence.onDay(Recurrence.expandAll(calEvents, date, date), date) }
    val lists = todoLists.filter { it.startDate == date }
    // 그날 일정의 준비물도 같은 목록에(오른쪽에 일정 이름, 누르면 그 일정으로)
    val rawTodos = lists.flatMap { e -> e.checklist.map { e to it } } + preps.map { it.event to it.item }
    val prepIds = preps.map { it.event.id }.toSet()
    fun isPrep(e: CalEvent) = e.id in prepIds
    // 완료한 할 일은 아래로 가되, 연달아 누르는 동안은 자리를 그대로 두었다가 손을 뗀 뒤 옮긴다
    // (바로 옮기면 손가락 아래 항목이 바뀌어 다른 걸 누르게 된다)
    val doneKey = rawTodos.joinToString(",") { it.second.id + ":" + it.second.done }
    var settledDone by remember(date) { mutableStateOf(rawTodos.associate { it.second.id to it.second.done }) }
    LaunchedEffect(doneKey) {
        kotlinx.coroutines.delay(900)
        settledDone = rawTodos.associate { it.second.id to it.second.done }
    }
    val todoItems = rawTodos.sortedWith(
        compareBy({ !isPrep(it.first) && it.first.createdBy != null && it.first.createdBy != s.userId }, { settledDone[it.second.id] ?: it.second.done }),
    )
    val holiday = Holidays.name(date)
    val commentsBy = remember(s.comments) { s.comments.values.groupingBy { it.eventId }.eachCount() }
    var adding by remember(date) { mutableStateOf("") }
    // 글자를 누르고 있는(고치는 중인) 내 할 일. 있으면 키보드 위에 미루기 단추가 뜬다
    var editing by remember(date) { mutableStateOf<EditingTodo?>(null) }
    // '날짜 고르기'로 미룰 할 일 id
    var pickFor by remember(date) { mutableStateOf<String?>(null) }
    // '할 일 추가' 칸을 누르면 키보드가 다 올라온 뒤 맨 아래(그 칸)까지 내리고, 하나 넣을 때마다 다시 내린다
    val listState = rememberLazyListState()
    var addFocused by remember { mutableStateOf(false) }
    val addRequester = remember { androidx.compose.ui.focus.FocusRequester() }
    val imeOpen = WindowInsets.isImeVisible
    LaunchedEffect(addFocused, imeOpen, todoItems.size) {
        if (!addFocused || !imeOpen) return@LaunchedEffect
        kotlinx.coroutines.delay(300)
        val last = listState.layoutInfo.totalItemsCount - 1
        if (last >= 0) listState.animateScrollToItem(last)
    }
    // 반복 일정을 밀어서 지울 때는 어디까지 지울지 먼저 고른다
    var askRemove by remember(date) { mutableStateOf<Occurrence?>(null) }
    askRemove?.let { o ->
        RemoveScopeDialog(o.event, o.date, onDismiss = { askRemove = null }) { askRemove = null; Repo.removeEvent(o.event.id, o.date, it) }
    }
    var drag by remember { mutableStateOf(0f) }
    val open = Nav.sheetOpen
    // 홈 화면 위젯의 할 일 '+' 로 열렸으면 '할 일 추가' 칸에 바로 커서를 둔다(시트가 펼쳐져 칸이 생긴 뒤에)
    val keyboard = androidx.compose.ui.platform.LocalSoftwareKeyboardController.current
    LaunchedEffect(Nav.addTodo, open) {
        if (!Nav.addTodo || !open || tabCat != null) return@LaunchedEffect
        kotlinx.coroutines.delay(400)
        listState.layoutInfo.totalItemsCount.let { if (it > 0) listState.scrollToItem(it - 1) }
        kotlinx.coroutines.delay(100)
        runCatching { addRequester.requestFocus() }
        keyboard?.show()
        Nav.addTodo = false
    }
    val summary = when {
        occs.isEmpty() && todoItems.isEmpty() -> "일정이 없어요"
        occs.isEmpty() -> "할 일 ${todoItems.count { !it.second.done }}개"
        occs.size == 1 -> occs[0].event.title
        else -> "${occs[0].event.title} 외 ${occs.size - 1}개"
    }
    // 접어 둔 한 줄에도 남은 할 일·준비물 수 (일정 제목이 길어도 잘리지 않게 따로 그린다)
    val leftText = todoItems.count { !it.second.done }.takeIf { it > 0 && occs.isNotEmpty() }?.let { "할 일 ${it}개" }
    Column(
        modifier.clip(RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp)).background(p.bg)
            .border(1.dp, p.line, RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp)),
    ) {
        // 손잡이 + 날짜 한 줄: 누르거나 위로 끌면 펼치고, 아래로 끌면 접는다
        Column(
            Modifier.fillMaxWidth()
                .draggable(
                    rememberDraggableState { drag += it },
                    Orientation.Vertical,
                    onDragStarted = { drag = 0f },
                    onDragStopped = { if (drag < -30f) Nav.sheetOpen = true else if (drag > 30f) Nav.sheetOpen = false },
                )
                .clickable(onClickLabel = if (open) "접기" else "펼치기") { Nav.sheetOpen = !open },
        ) {
            Box(Modifier.align(Alignment.CenterHorizontally).padding(top = 6.dp).size(32.dp, 4.dp).clip(RoundedCornerShape(2.dp)).background(p.line))
            Row(
                Modifier.fillMaxWidth().height(44.dp).padding(start = 20.dp, end = 8.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text("${LocalDate.parse(date).dayOfMonth}", style = T.num(20.sp, FontWeight.ExtraBold, (-0.02).em))
                Text(Dates.WEEKDAYS_LONG[Dates.weekday(date)], style = T.sans(14.sp, FontWeight.Bold))
                if (date == today) Text(
                    "오늘", style = T.sans(11.sp, FontWeight.Bold), color = p.onInk,
                    modifier = Modifier.clip(RoundedCornerShape(999.dp)).background(p.ink).padding(horizontal = 7.dp, vertical = 1.dp),
                )
                if (holiday != null) Text(holiday, style = T.sans(12.sp, FontWeight.Medium), color = p.red, maxLines = 1)
                if (tabCat == null) marks.tabLabels(date).forEach { (text, period) ->
                    Text(text, style = T.sans(12.sp, FontWeight.Medium), color = if (period) p.red else p.muted, maxLines = 1, softWrap = false)
                }
                if (tabCat == null) marks.stickers(date).takeIf { it.isNotEmpty() }?.let { Text(it.joinToString(" "), style = T.sans(16.sp), maxLines = 1, softWrap = false) }
                Text(
                    if (open) "" else summary, style = T.sans(13.sp), color = p.muted, maxLines = 1, overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f).padding(start = 4.dp),
                )
                if (!open && leftText != null) Text(leftText, style = T.sans(12.sp, FontWeight.Bold), maxLines = 1, softWrap = false)
                IconBtn(Ic.plus, "이 날 일정 추가", size = 20.dp) { Nav.push(Screen.Editor(date = date, categoryId = tabCat)) }
            }
        }
        if (open) LazyColumn(Modifier.fillMaxWidth().weight(1f), state = listState, contentPadding = androidx.compose.foundation.layout.PaddingValues(start = 20.dp, end = 20.dp, top = 2.dp, bottom = 16.dp)) {
        if (occs.isEmpty()) {
            item {
                Row(Modifier.fillMaxWidth().padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("일정이 없어요", style = T.body, color = p.muted, modifier = Modifier.weight(1f))
                    Pill("일정 추가") { Nav.push(Screen.Editor(date = date, categoryId = tabCat)) }
                }
            }
        }
        // 일정도 왼쪽으로 밀면 지운다(아래 '되돌리기'로 살린다)
        items(occs, key = { it.key }) { o ->
            SwipeToDelete(Modifier.animateItem(), onDelete = { if (o.event.repeat == "none") Repo.deleteEventUndoable(o.event.id) else askRemove = o }) { OccRow(o, date, s, commentsBy[o.event.id] ?: 0) }
        }
        // 기본 달력(탭 달력)에는 할 일이 없다
        if (tabCat != null) {
            if (occs.isNotEmpty()) item(key = "swipe-hint") { Text("일정은 왼쪽으로 밀면 지워져요.", style = T.small, color = p.faint, modifier = Modifier.padding(top = 10.dp)) }
            return@LazyColumn
        }
        // 할 일: 제목·시간 없이 이 날의 체크 목록. 옆으로 밀면 지운다.
        item(key = "todo-head") {
            Text("할 일", style = T.sans(12.sp, FontWeight.Bold), color = p.muted, modifier = Modifier.padding(top = 14.dp, bottom = 2.dp))
        }
        items(todoItems, key = { "todo-" + it.first.id + it.second.id }) { (e, it) ->
            if (isPrep(e)) {
                PrepRow(e, it, date, Modifier.animateItem())
                return@items
            }
            val mine = e.createdBy == null || e.createdBy == s.userId
            val row: @Composable () -> Unit = {
                Row(Modifier.fillMaxWidth().heightIn(min = 44.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    CheckBox(it.done, size = 18.dp, enabled = mine, onClick = if (mine) ({ Repo.toggleCheck(e.id, it.id) }) else null)
                    val textStyle = T.body.copy(
                        textDecoration = if (it.done) androidx.compose.ui.text.style.TextDecoration.LineThrough else null,
                        color = if (it.done || !mine) p.muted else p.ink,
                    )
                    if (mine) {
                        // 내 할 일은 글자를 누르면 바로 고친다. 완료·포커스가 빠질 때 저장, 비우면 지운다.
                        var text by remember(it.id, it.text) { mutableStateOf(it.text) }
                        var focused by remember { mutableStateOf(false) }
                        val commit: () -> Unit = { if (text.trim() != it.text) Repo.renameTodo(e.id, it.id, text) }
                        val focus = androidx.compose.ui.platform.LocalFocusManager.current
                        BasicTextField(
                            text, { v ->
                                text = v.take(200)
                                if (focused) editing = EditingTodo(e.id, it.id, text)
                            },
                            singleLine = true,
                            textStyle = textStyle,
                            cursorBrush = SolidColor(p.ink),
                            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                            keyboardActions = KeyboardActions(onDone = { focus.clearFocus() }),
                            modifier = Modifier.weight(1f).padding(vertical = 10.dp).onFocusChanged { f ->
                                if (focused && !f.isFocused) {
                                    commit()
                                    if (editing?.itemId == it.id) editing = null
                                }
                                if (!focused && f.isFocused) editing = EditingTodo(e.id, it.id, text)
                                focused = f.isFocused
                            },
                        )
                    } else Text(it.text, style = textStyle, modifier = Modifier.weight(1f))
                    if (!mine) Text(s.nameOf(e.createdBy), style = T.small, color = p.muted)
                }
            }
            // 내 할 일만 밀어서 지운다
            if (mine) SwipeToDelete(Modifier.animateItem(), onDelete = { Repo.removeTodo(e.id, it.id) }) { row() }
            else Box(Modifier.animateItem()) { row() }
        }
        // 키를 고정해 둔다: 키가 없으면 자리 번호가 키라, 할 일이 하나 늘면 이 칸이 새로 만들어져
        // 포커스가 풀리고 키보드가 닫혔다(2026-12-17). 이제 완료를 눌러도 키보드를 둔 채 다음 할 일을 바로 쓴다.
        item(key = "todo-add") {
            val addFocus = androidx.compose.ui.platform.LocalFocusManager.current
            BasicTextField(
                adding, { adding = it },
                singleLine = true,
                textStyle = T.body.copy(color = p.ink),
                cursorBrush = SolidColor(p.ink),
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                keyboardActions = KeyboardActions(onDone = {
                    // 쓴 게 있으면 넣고 칸을 비워 그대로 다음 할 일을 받는다. 빈 칸에서 완료를 누르면 키보드를 닫는다.
                    if (adding.isNotBlank()) {
                        Repo.addTodo(date, adding.trim())
                        adding = ""
                        runCatching { addRequester.requestFocus() }
                    } else addFocus.clearFocus()
                }),
                modifier = Modifier.fillMaxWidth().heightIn(min = 44.dp).padding(vertical = 12.dp)
                    .focusRequester(addRequester)
                    .onFocusChanged { addFocused = it.isFocused },
                decorationBox = { inner ->
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Icon(Ic.plus, null, tint = p.muted, modifier = Modifier.size(18.dp))
                        Box { if (adding.isEmpty()) Text("할 일 추가", style = T.body, color = p.muted); inner() }
                    }
                },
            )
            val myTodos = todoItems.any { (e, _) -> !isPrep(e) && (e.createdBy == null || e.createdBy == s.userId) }
            when {
                occs.isNotEmpty() && myTodos -> "일정과 할 일은 왼쪽으로 밀면 지워져요. 할 일은 눌러서 고치거나 미뤄요."
                occs.isNotEmpty() -> "일정은 왼쪽으로 밀면 지워져요."
                myTodos -> "할 일은 눌러서 고치거나 미루고, 왼쪽으로 밀면 지워져요."
                else -> null
            }?.let { Text(it, style = T.small, color = p.faint) }
        }
        }
        // 고치는 중인 할 일 미루기(2026-12-26 시안 B). 다 한 할 일이나 글을 비운 때는 미룰 것이 없다
        val target = editing?.takeIf { t -> open && imeOpen && t.text.isNotBlank() && rawTodos.any { (_, c) -> c.id == t.itemId && !c.done } }
        if (target != null) {
            val focus = LocalFocusManager.current
            // 고치던 글을 먼저 저장하고 옮긴다(옮긴 뒤에는 원래 목록에 그 줄이 없어 고친 글이 사라진다)
            fun finish(then: () -> Unit) {
                Repo.renameTodo(target.eventId, target.itemId, target.text)
                then()
                editing = null
                focus.clearFocus()
            }
            PostponeBar(
                TodoMove.nextLabel(date, today),
                onNext = { finish { Repo.moveTodo(target.itemId, TodoMove.next(date, today)) } },
                onWeek = { finish { Repo.moveTodo(target.itemId, TodoMove.nextWeek(date, today)) } },
                onPick = { finish { pickFor = target.itemId } },
            )
        }
    }
    pickFor?.let { id -> DayPickerDialog(TodoMove.next(date, today), onDismiss = { pickFor = null }) { d -> Repo.moveTodo(id, d) } }
}

/** 고치는 중인 할 일과 지금 칸에 적힌 글 */
private data class EditingTodo(val eventId: String, val itemId: String, val text: String)

/** 키보드 바로 위 한 줄: 미루기 [내일] [다음 주] [날짜 고르기] */
@Composable
private fun PostponeBar(nextLabel: String, onNext: () -> Unit, onWeek: () -> Unit, onPick: () -> Unit) {
    val p = LocalPalette.current
    Column(Modifier.fillMaxWidth().background(p.bg)) {
        Box(Modifier.fillMaxWidth().height(1.dp).background(p.line))
        PostponeRow(nextLabel, Modifier.padding(horizontal = 16.dp, vertical = 10.dp), onNext, onWeek, onPick)
    }
}

/** 미루기 단추들. 지난 할 일 화면(LateTodosScreen)도 같이 쓴다 */
@Composable
internal fun PostponeRow(nextLabel: String, modifier: Modifier, onNext: () -> Unit, onWeek: () -> Unit, onPick: () -> Unit) {
    val p = LocalPalette.current
    Row(
        Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).then(modifier),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text("미루기", style = T.sans(13.sp), color = p.muted, maxLines = 1, softWrap = false, modifier = Modifier.padding(end = 4.dp))
        Pill(nextLabel, filled = true, onClick = onNext)
        Pill("다음 주", onClick = onWeek)
        Pill("날짜 고르기", onClick = onPick)
    }
}

/** 할 일 목록 속 일정 준비물 한 줄: 여기서 바로 체크하고, 글을 누르면 그 일정으로 간다. 고치기·지우기는 일정에서 */
@Composable
private fun PrepRow(e: CalEvent, item: ChecklistItem, date: String, modifier: Modifier) {
    val p = LocalPalette.current
    Row(modifier.fillMaxWidth().heightIn(min = 44.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        CheckBox(item.done, size = 18.dp, onClick = { Repo.toggleCheck(e.id, item.id) })
        Row(
            Modifier.weight(1f).heightIn(min = 44.dp).clickable(onClickLabel = "일정 열기") { Nav.push(Screen.Event(e.id, date)) },
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text(
                item.text, modifier = Modifier.weight(1f),
                style = T.body.copy(textDecoration = if (item.done) androidx.compose.ui.text.style.TextDecoration.LineThrough else null),
                color = if (item.done) p.muted else p.ink,
            )
            Text(e.title, style = T.small, color = p.muted, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.widthIn(max = 150.dp))
        }
    }
}

/**
 * 왼쪽으로 밀어 지우기: 너비의 35% 넘게 밀거나 왼쪽으로 휙 밀고 놓으면 밀려 나가며 지운다. 뒤에는 빨간 바탕과 휴지통.
 *
 * 가로 밀기는 이 줄이 먼저 가져간다(PointerEventPass.Initial). 안에 든 할 일 글자 칸(BasicTextField)은 글이 칸보다 길면
 * 가로로 넘기는 스크롤을 갖고 있어서, 예전 draggable 로는 그 칸이 밀기를 먼저 먹어 긴 할 일이 안 지워졌다(2026-12-17).
 * 세로로 먼저 움직이면 손을 떼 목록 스크롤에 맡긴다.
 */
@Composable
internal fun SwipeToDelete(modifier: Modifier = Modifier, onDelete: () -> Unit, content: @Composable () -> Unit) {
    val p = LocalPalette.current
    val scope = rememberCoroutineScope()
    val offset = remember { Animatable(0f) }
    var width by remember { mutableStateOf(1f) }
    val delete by rememberUpdatedState(onDelete)
    val focus = LocalFocusManager.current
    // 지우기로 넘어간 뒤에는 다시 밀리지 않게
    var gone by remember { mutableStateOf(false) }
    Box(
        modifier.fillMaxWidth().onSizeChanged { width = it.width.toFloat().coerceAtLeast(1f) }.clipToBounds()
            .pointerInput(Unit) {
                val fling = 600.dp.toPx() // 이보다 빠르게 왼쪽으로 휙 밀면 짧게 밀어도 지운다
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
                    if (gone) return@awaitEachGesture
                    val slop = viewConfiguration.touchSlop
                    val base = offset.value
                    var dx = 0f
                    var dy = 0f
                    var dragging = false
                    val tracker = VelocityTracker()
                    while (true) {
                        val ev = awaitPointerEvent(PointerEventPass.Initial)
                        val c = ev.changes.firstOrNull { it.id == down.id } ?: break
                        if (!c.pressed) {
                            if (dragging) {
                                c.consume()
                                val x = offset.value
                                val vx = tracker.calculateVelocity().x
                                val out = x < -width * 0.35f || (vx < -fling && x < 0f)
                                scope.launch {
                                    if (out) {
                                        gone = true
                                        try { offset.animateTo(-width, tween(160)) } finally { delete() }
                                        // 지웠는데도 줄이 남아 있으면(이미 지워진 것 등) 제자리로
                                        kotlinx.coroutines.delay(800)
                                        gone = false
                                        offset.snapTo(0f)
                                    } else offset.animateTo(0f, tween(160))
                                }
                            }
                            break
                        }
                        val d = c.positionChange()
                        dx += d.x
                        dy += d.y
                        if (!dragging) {
                            if (c.isConsumed) break
                            if (abs(dy) > slop && abs(dy) >= abs(dx)) break // 세로: 목록 스크롤
                            if (abs(dx) > slop && abs(dx) > abs(dy) && (dx < 0f || base < 0f)) {
                                dragging = true
                                focus.clearFocus() // 고치던 글자 칸·키보드를 닫고 민다
                                dx = if (dx < 0f) dx + slop else dx - slop
                            } else continue
                        }
                        c.consume()
                        tracker.addPosition(c.uptimeMillis, Offset(dx, 0f))
                        val x = (base + dx).coerceIn(-width, 0f)
                        scope.launch { offset.snapTo(x) }
                    }
                }
            },
    ) {
        if (offset.value < 0f) Row(
            Modifier.matchParentSize().background(p.red).padding(end = 18.dp),
            horizontalArrangement = Arrangement.End, verticalAlignment = Alignment.CenterVertically,
        ) { Icon(Ic.trash, "지우기", tint = androidx.compose.ui.graphics.Color.White, modifier = Modifier.size(18.dp)) }
        Box(Modifier.fillMaxWidth().offset { IntOffset(offset.value.roundToInt(), 0) }.background(p.bg)) { content() }
    }
}

@Composable
private fun OccRow(o: Occurrence, date: String, s: Snapshot, comments: Int) {
    val p = LocalPalette.current
    val e = o.event
    val cat = s.categories[e.categoryId]
    val time = when {
        e.startTime == null -> "종일"
        o.date < date -> "이어서"
        else -> e.startTime
    }
    // 혼자면 누구 일정인지, 카테고리가 하나뿐이면 카테고리 이름도 적지 않는다
    val alone = rememberAlone(s)
    val sub = listOfNotNull(
        cat?.name?.takeIf { !s.oneCategory && !cat.tab },
        cat?.owner?.takeIf { it != "both" && !alone }?.let { s.ownerLabel(it) }?.takeIf { it != cat.name },
        if (o.multiDay) "${Dates.formatDay(o.date).substringBefore(" (")} – ${Dates.formatDay(o.endDate).substringBefore(" (")}" else null,
        if (comments > 0) "대화 $comments" else null,
    ).joinToString(" · ")
    Row(
        Modifier.fillMaxWidth().heightIn(min = 52.dp).clip(RoundedCornerShape(10.dp)).clickable { Nav.push(Screen.Event(e.id, o.date)) }.padding(vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(time, style = if (e.startTime == null || o.date < date) T.sans(12.sp, FontWeight.Bold) else T.num(13.sp, FontWeight.SemiBold), modifier = Modifier.width(44.dp))
        ColorBar(categoryColor(cat?.color, p.dark), 3.dp, 34.dp)
        Column(Modifier.weight(1f)) {
            Text(e.title, style = T.bodyBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (sub.isNotEmpty()) Text(sub, style = T.small, color = p.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        if (Anniversaries.isHearted(e)) Icon(Ic.heart, "D-day 로 보는 일정", tint = p.ink, modifier = Modifier.size(14.dp))
    }
}

@Composable
private fun CategoryFilter(s: Snapshot) {
    val p = LocalPalette.current
    Column(Modifier.padding(start = 20.dp, end = 20.dp, bottom = 32.dp)) {
        Text("내 달력에 보일 카테고리", style = T.sans(17.sp, FontWeight.Bold))
        val alone = rememberAlone(s)
        Text(if (alone) "끈 카테고리는 달력에서 가려져요." else "가려도 ${s.partnerCall} 달력에는 그대로 보여요.", style = T.small, color = p.muted)
        Spacer(Modifier.height(12.dp))
        for (c in s.sortedCategories.filter { it.isEvent }) {
            val on = c.id !in s.hidden
            Row(Modifier.fillMaxWidth().height(52.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                ColorBar(categoryColor(c.color, p.dark), 18.dp, 4.dp)
                Text(c.name, style = T.body, modifier = Modifier.weight(1f))
                Switch(
                    checked = on,
                    onCheckedChange = {
                        val hidden = s.hidden.toMutableSet()
                        if (on) hidden.add(c.id) else hidden.remove(c.id)
                        s.me?.let { me -> Repo.savePrefs(me.prefs.copy(hidden = hidden.toList())) }
                    },
                    colors = SwitchDefaults.colors(checkedTrackColor = p.ink, checkedThumbColor = p.onInk, uncheckedTrackColor = p.soft, uncheckedBorderColor = p.faint, uncheckedThumbColor = p.faint),
                )
            }
        }
        // 할 일: 기본은 내 것만. 상대 할 일도 볼지 여기서 고른다(혼자일 때는 없음).
        if (!alone) {
        Spacer(Modifier.height(10.dp))
        Divider()
        Row(Modifier.fillMaxWidth().heightIn(min = 60.dp).padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Icon(Ic.check, null, tint = p.ink, modifier = Modifier.size(18.dp))
            Column(Modifier.weight(1f)) {
                Text("${s.partnerName}의 할 일도 보기", style = T.body)
                Text("끄면 내 할 일만 보여요.", style = T.small, color = p.muted)
            }
            Switch(
                checked = s.showPartnerTodos,
                onCheckedChange = { on ->
                    val hidden = s.hidden.toMutableSet()
                    if (on) hidden.add(com.vizney.calendar.data.PARTNER_TODOS) else hidden.remove(com.vizney.calendar.data.PARTNER_TODOS)
                    s.me?.let { me -> Repo.savePrefs(me.prefs.copy(hidden = hidden.toList())) }
                },
                colors = SwitchDefaults.colors(checkedTrackColor = p.ink, checkedThumbColor = p.onInk, uncheckedTrackColor = p.soft, uncheckedBorderColor = p.faint, uncheckedThumbColor = p.faint),
            )
        }
        }
    }
}

/** 일정 달력에 보일 날짜 스티커(내 것·상대 것)와, 고른 날 한 줄에 적을 탭 달력 한 마디 */
private class MarkInput(private val s: Snapshot, private val period: Period.View) {
    private val mine = s.me?.prefs?.marks?.days.orEmpty()
    private val theirs = s.partner?.prefs?.marks?.days.orEmpty()
    /** 달력마다 날짜 → 한 마디(칸마다 다시 찾지 않게 한 번에). 숨긴 달력은 뺀다 */
    private val labels = s.calTabs.filter { it.kind == "mark" && !it.hidden }.map { CalTabs.dayLabels(it, s.members.values, s.userId) }
    /** 기본 달력(탭 달력)과 그 일정. 일정 달력 칸에는 안 보여서 고른 날 한 줄에 '근무 출근·거래처 미팅' 으로 알린다 */
    private val eventTabs = s.calTabs.filter { it.kind == "events" && !it.hidden }.map { t -> t to s.events.values.filter { it.categoryId == t.id } }.filter { it.second.isNotEmpty() }

    private fun marked(date: String): List<Pair<String, Boolean>> =
        labels.mapNotNull { m -> m[date]?.let { it to false } } + listOfNotNull(period.label(date)?.let { it to true })

    /** '근무 출근·거래처 미팅', '지우·하늘 운동', '생리 2일째'. 뒤 값은 생리인지(빨간 글씨). 고른 날 하루만 묻는다(기본 달력 일정을 그날로 편다) */
    fun tabLabels(date: String): List<Pair<String, Boolean>> =
        eventTabs.mapNotNull { (t, list) ->
            Recurrence.onDay(Recurrence.expandAll(list, date, date), date).map { it.event.title.ifBlank { "일정" } }.takeIf { it.isNotEmpty() }?.let { "${t.name} ${it.joinToString("·")}" to false }
        } + marked(date)

    /** 그날 칸에 보일 스티커(내 것 먼저, 겹치는 것은 한 번만, 셋까지) */
    fun stickers(date: String): List<String> = (mine[date].orEmpty() + theirs[date].orEmpty()).distinct().take(Marks.STICKER_MAX)

    /** 읽어 주는 말: '지우 출근, 스티커 🍞 ❤️' */
    fun label(date: String): String? = (
        marked(date).map { it.first } + listOfNotNull(stickers(date).takeIf { it.isNotEmpty() }?.let { "스티커 " + it.joinToString(" ") })
    ).joinToString(", ").ifEmpty { null }
}
