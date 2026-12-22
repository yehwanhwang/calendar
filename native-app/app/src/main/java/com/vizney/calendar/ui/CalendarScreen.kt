package com.vizney.calendar.ui

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.TextButton
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.semantics.selected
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
import com.vizney.calendar.domain.ChecklistItem
import com.vizney.calendar.domain.Dates
import com.vizney.calendar.domain.Holidays
import com.vizney.calendar.domain.Layout
import com.vizney.calendar.domain.Occurrence
import com.vizney.calendar.domain.PrepTodo
import com.vizney.calendar.domain.PrepTodos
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

private val SHEET_PEEK = 58.dp
private val BAR_TOP = 29.dp
private val BAR_H = 15.dp
private val BAR_PITCH = 17.dp
/** 칸 맨 아래 스티커 줄 높이(스티커가 있는 주는 막대를 이만큼 덜 그린다) */
private val STICKER_H = 24.dp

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
    val today = Dates.today()
    val pager = rememberPagerState(initialPage = pageOf(Nav.selected)) { PAGES }
    val scope = rememberCoroutineScope()
    LaunchedEffect(Nav.jumpTo) {
        Nav.jumpTo?.let { pager.scrollToPage(pageOf(it)); Nav.jumpTo = null }
    }
    val month = monthOf(pager.currentPage)
    val todoId = s.todoCategory?.id
    val visible = remember(s) { s.visibleEvents }
    val calEvents = remember(visible, todoId) { visible.filter { it.categoryId != todoId || todoId == null } }
    val todoLists = remember(s) { s.visibleTodoLists }
    // 일정 준비물도 그날 할 일로 같이 보인다(2026-12-22 사용자 '준비물도 할 일에 포함돼서 밖에서 같이 보여야')
    val preps = remember(s, today) { PrepTodos.byDate(calEvents, s.categories, s.myRole, s.showPartnerTodos, today) }
    var showFilter by remember { mutableStateOf(false) }
    val alone = rememberAlone(s)
    // 달력 표시: 밑줄 친 날(출근 등)은 날짜 숫자 밑줄, 스티커(이모지)는 칸 맨 아래
    val myMarks = s.me?.prefs?.marks
    val partnerMarks = s.partner?.prefs?.marks
    // 생리 기록: 칸 맨 아래 빨간 줄(예정일은 점선). 두 사람 기록을 합쳐 같이 본다. 표시하는 중이면 내 것은 고르는 중인 것
    val myPeriod = if (Nav.marking) Nav.markPeriod.toList() else myMarks?.period.orEmpty()
    val periodView = remember(myPeriod, partnerMarks, today) { Period.view(listOf(myPeriod, partnerMarks?.period), today) }
    val anniversaries = remember(s.events, today, myMarks, partnerMarks) {
        val list = Anniversaries.upcomingDays(s.events.values, today, Anniversaries.BAND_DAYS).toMutableList()
        // 생리 예정일이 일주일 안이면 띠에 같이(하트 대신 물방울)
        Period.band(listOf(myMarks?.period, partnerMarks?.period), today)?.let { (date, dday) ->
            list += com.vizney.calendar.domain.Anniversary(CalEvent(id = "~period", title = "생리 예정", startDate = date), date, dday, 0, label = "생리 예정", period = true)
        }
        bandItems(list.sortedWith(compareBy({ it.dday }, { it.period })))
    }
    val marks = MarkInput(
        mineWork = if (Nav.marking) Nav.markWork.toSet() else remember(myMarks) { myMarks?.dates.orEmpty().toSet() },
        theirWork = remember(partnerMarks) { partnerMarks?.dates.orEmpty().toSet() },
        mine = if (Nav.marking) Nav.markDays.toMap() else myMarks?.days.orEmpty(),
        theirs = partnerMarks?.days.orEmpty(),
        myName = myMarks?.name ?: "출근",
        theirName = partnerMarks?.name ?: "출근",
        // 혼자 쓸 때는 이름 없이 '출근'만
        me = if (alone) "" else s.myName,
        partner = s.partnerName,
        period = periodView,
    )

    val copying = Nav.copyFrom?.let { s.events[it] }
    LaunchedEffect(Nav.copyFrom, copying) { if (Nav.copyFrom != null && copying == null) Nav.endCopy() } // 그새 지워진 일정

    fun openDay(date: String, hasItems: Boolean) {
        if (Nav.marking) {
            // 표시하기: 고른 밑줄·스티커를 넣고, 다시 누르면 뺀다
            if (!Nav.toggleMark(date)) Repo.emitError("스티커는 하루에 ${Marks.STICKER_MAX}개까지 붙일 수 있어요.")
            if (YearMonth.from(LocalDate.parse(date)) != month) scope.launch { pager.animateScrollToPage(pageOf(date)) }
            return
        }
        if (copying != null) {
            // 복사할 날 고르기: 누를 때마다 넣고 빼기
            if (date in Nav.copyPicks) Nav.copyPicks.remove(date) else Nav.copyPicks.add(date)
            if (YearMonth.from(LocalDate.parse(date)) != month) scope.launch { pager.animateScrollToPage(pageOf(date)) }
            return
        }
        when {
            // 처음 누른 날은 고르기만. 시트가 펼쳐져 있을 때 빈 날을 고르면 시트를 접어 달력을 크게.
            date != Nav.selected -> { Nav.selected = date; if (!hasItems) Nav.sheetOpen = false }
            // 고른 빈 날을 한 번 더: 그 날짜로 일정 만들기
            !hasItems -> Nav.push(Screen.Editor(date = date))
            // 고른 날(일정 있음)을 한 번 더: 시트를 펼치거나 접기
            else -> Nav.sheetOpen = !Nav.sheetOpen
        }
        if (YearMonth.from(LocalDate.parse(date)) != month) scope.launch { pager.animateScrollToPage(pageOf(date)) }
    }
    fun goToday() { Nav.selected = today; scope.launch { pager.animateScrollToPage(pageOf(today)) } }

    // 날짜를 길게 누르면 표시하기 시작(그날에도 고른 것이 들어감)
    fun longDay(date: String) {
        if (copying != null || Nav.marking) return openDay(date, true)
        Nav.startMarking(myMarks?.dates.orEmpty(), myMarks?.days.orEmpty(), date, myMarks?.period.orEmpty())
    }

    BackHandler(enabled = Nav.sheetOpen && Nav.stack.isEmpty() && copying == null && !Nav.marking) { Nav.sheetOpen = false }
    // 펼친 시트에서 할 일을 쓰는 동안(키보드가 떠 있을 때)은 달력을 잠깐 빼고 시트가 키보드 위를 다 쓴다.
    // 화면을 키보드 위까지 줄이는 것은 AppRoot 의 Home(imePadding).
    val typing = WindowInsets.isImeVisible && Nav.sheetOpen && copying == null && !Nav.marking
    BackHandler(enabled = Nav.marking && Nav.stack.isEmpty()) { Nav.endMarking() }
    BackHandler(enabled = copying != null && Nav.stack.isEmpty()) { Nav.endCopy() }

    Column(Modifier.fillMaxSize()) {
        if (Nav.marking) Row(
            Modifier.fillMaxWidth().padding(start = 4.dp, end = 16.dp, top = 4.dp, bottom = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconBtn(Ic.close, "표시 그만두기") { Nav.endMarking() }
            Column(Modifier.weight(1f)) {
                Text("달력에 표시하기", style = T.sans(17.sp, FontWeight.Bold), maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text("밑줄·생리·스티커를 고르고 날짜를 눌러요. 다시 누르면 빠져요.", style = T.small, color = p.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            Text("${month.monthValue}월", style = T.num(20.sp, FontWeight.ExtraBold))
        } else if (copying != null) Row(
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
                if (!(alone && s.oneCategory) || s.hasPeriod || s.hidden.any { !it.startsWith("~") }) IconBtn(Ic.layers, "카테고리 보기") { showFilter = true }
                SettingsBtn()
            }
            AnniversaryBand(anniversaries) { Nav.push(Screen.Anniversaries) }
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
                    MonthGrid(monthOf(page), calEvents, todoLists, preps, s, today, marks, ::openDay, ::longDay)
                }
                if (Nav.marking) MarkBar(month, myMarks?.days.orEmpty()) else
                if (copying != null) CopyBar(copying) else
                DaySheet(
                    Nav.selected, today, calEvents, todoLists, preps[Nav.selected].orEmpty(), s, marks,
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
}


@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun MonthGrid(
    month: YearMonth,
    calEvents: List<CalEvent>,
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
    val occs = remember(calEvents, start, weeks) { Recurrence.expandAll(calEvents, start, end) }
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
        val m = HashMap<String, MutableList<String?>>()
        for (o in occs) {
            var d = o.date
            while (d <= o.endDate) { m.getOrPut(d) { ArrayList() }.add(o.event.categoryId); d = Dates.addDays(d, 1) }
        }
        m
    }
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val rowH = maxHeight / weeks
        // 막대 줄 수: 칸 높이에 맞춰. 모자라면 숫자 아래 점만 (시트를 펼쳤을 때)
        val fit = ((rowH - BAR_TOP) / BAR_PITCH).toInt()
        val dotsOnly = fit < 1
        Column(Modifier.fillMaxSize()) {
            for (w in 0 until weeks) {
                val ws = Dates.addDays(start, w * 7L)
                // 스티커가 붙은 주는 맨 아래 한 줄을 스티커 자리로 비운다
                val stickers = (0 until 7).any { marks.stickers(Dates.addDays(ws, it.toLong())).isNotEmpty() }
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
                            val todos = todoByDate[date].orEmpty().flatMap { it.checklist } + preps[date].orEmpty().map { it.item }
                            val left = todos.count { !it.done }
                            val has = (byDate[date] ?: 0) > 0 || todos.isNotEmpty()
                            val isToday = date == today
                            val picked = Nav.copyFrom != null && date in Nav.copyPicks
                            val isSel = date == Nav.selected && Nav.copyFrom == null && !Nav.marking
                            val dayStickers = marks.stickers(date)
                            // 원은 카테고리 보기에서 켰을 때(또는 표시하는 중)만. 기본 꺼짐(사용자 '원할 때만')
                            val per = if (s.showPeriod || Nav.marking) marks.period.state(date) else null
                            val myWork = date in marks.mineWork
                            val anyWork = myWork || date in marks.theirWork
                            Box(
                                Modifier.weight(1f).fillMaxSize()
                                    .background(if (isSel && !isToday) p.soft else androidx.compose.ui.graphics.Color.Transparent)
                                    .then(if (picked) Modifier.padding(1.dp).border(2.dp, p.ink, RoundedCornerShape(6.dp)) else Modifier)
                                    .combinedClickable(role = Role.Button, onLongClickLabel = "달력에 표시하기", onLongClick = { onLong(date) }) { onDay(date, has) }
                                    .semantics { contentDescription = Dates.formatDay(date) + (if (has) ", 일정 있음" else "") + marks.label(date)?.let { ", $it" }.orEmpty() },
                            ) {
                                // 생리(사용자 '삼성 헬스 방식으로'): 기록한 날은 숫자 뒤 옅은 빨간 원, 예정일은 빨간 점선 원. 오늘(검정 원)이 이긴다
                                Box(
                                    Modifier.align(Alignment.TopCenter).padding(top = 2.dp).size(26.dp).clip(CircleShape)
                                        .background(
                                            when {
                                                isToday -> p.ink
                                                per == "rec" -> p.red.copy(alpha = if (inMonth) 0.22f else 0.1f)
                                                else -> androidx.compose.ui.graphics.Color.Transparent
                                            },
                                        )
                                        .then(if (per == "pred" && !isToday) Modifier.periodRing(p.red.copy(alpha = if (inMonth) 0.85f else 0.35f)) else Modifier),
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
                                // 밑줄 친 날(출근 등): 숫자 바로 아래 짧은 줄. 내 것은 검정, 짝 것만 있으면 옅게.
                                // 오늘은 원 안에 숫자만(2026-12-16, 타임트리·삼성·아웃룩 비교 후). 오늘 출근은 아래 시트의 '나 출근'으로 보인다
                                if (anyWork && !isToday) Box(
                                    Modifier.align(Alignment.TopCenter).padding(top = 25.dp)
                                        .size(13.dp, 2.dp).clip(RoundedCornerShape(1.dp))
                                        .background(if (!myWork || !inMonth) p.faint else p.ink),
                                )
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
                                    val cats = dotsByDate[date].orEmpty()
                                    if (cats.isNotEmpty() || dayStickers.isNotEmpty()) Row(
                                        Modifier.align(Alignment.TopCenter).padding(top = if (dayStickers.isEmpty()) 30.dp else 29.dp),
                                        horizontalArrangement = Arrangement.spacedBy(3.dp), verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        for (e in dayStickers.take(2)) Text(e, style = T.sans(10.sp).copy(lineHeight = 12.sp), maxLines = 1, softWrap = false, modifier = Modifier.alpha(if (inMonth) 1f else 0.4f))
                                        for (cid in cats.take(if (dayStickers.isEmpty()) 4 else 2)) Box(Modifier.size(5.dp).clip(CircleShape).background(categoryColor(s.categories[cid]?.color, p.dark)))
                                    }
                                }
                            }
                        }
                    }
                    // 막대: 옅은 카테고리 색 바탕 + 왼쪽 진한 선 + 제목
                    if (layout != null) BoxWithConstraints(Modifier.fillMaxWidth()) {
                        val colW = maxWidth / 7
                        for (b in layout.bars) {
                            val cat = s.categories[b.occ.event.categoryId]
                            val color = categoryColor(cat?.color, p.dark)
                            val shape = RoundedCornerShape(
                                topStart = if (b.contLeft) 0.dp else 3.dp, bottomStart = if (b.contLeft) 0.dp else 3.dp,
                                topEnd = if (b.contRight) 0.dp else 3.dp, bottomEnd = if (b.contRight) 0.dp else 3.dp,
                            )
                            Row(
                                Modifier.offset(x = colW * b.col + (if (b.contLeft) 0.dp else 2.dp), y = BAR_TOP + BAR_PITCH * b.lane)
                                    .width(colW * b.span - (if (b.contLeft) 0.dp else 2.dp) - (if (b.contRight) 0.dp else 2.dp))
                                    .height(BAR_H).clip(shape).background(color.copy(alpha = if (p.dark) 0.34f else 0.20f)),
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

/** 생리 예정일: 숫자 둘레 점선 원 */
private fun Modifier.periodRing(color: androidx.compose.ui.graphics.Color): Modifier = drawBehind {
    val w = 1.5.dp.toPx()
    drawCircle(
        color, radius = size.minDimension / 2 - w / 2,
        style = androidx.compose.ui.graphics.drawscope.Stroke(w, pathEffect = androidx.compose.ui.graphics.PathEffect.dashPathEffect(floatArrayOf(3.dp.toPx(), 2.5.dp.toPx()))),
    )
}

/** 표시하는 중 아래: 밑줄·스티커 고르기 줄 + 이 달 표시한 수 + 완료 */
@Composable
private fun MarkBar(month: YearMonth, saved: Map<String, List<String>>) {
    val p = LocalPalette.current
    var custom by remember { mutableStateOf(false) }
    // 고를 스티커: 기본 몇 개 + 내가 써 본 것(많이 쓴 순)
    val choices = remember(saved) {
        (Marks.PRESETS + saved.values.flatten().groupingBy { it }.eachCount().entries.sortedByDescending { it.value }.map { it.key }).distinct()
    }
    val brush = Nav.brush
    val all = (choices + listOfNotNull(brush?.takeIf { it !in choices && it != Period.BRUSH })).distinct()
    val ym = month.toString()
    val isPeriod = brush == Period.BRUSH
    val inMonth = when {
        brush == null -> Nav.markWork.count { it.startsWith(ym) }
        isPeriod -> Nav.markPeriod.count { it.startsWith(ym) }
        else -> Nav.markDays.count { it.key.startsWith(ym) && brush in it.value }
    }
    val (addWork, removeWork) = Nav.workChanges()
    val setDays = Nav.dayChanges()
    val (addPeriod, removePeriod) = Nav.periodChanges()
    val changed = (addWork + removeWork + setDays.keys + addPeriod + removePeriod).distinct().size
    Column(Modifier.fillMaxWidth().background(p.bg).navigationBarsPadding()) {
        Divider()
        Row(
            Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, top = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically,
        ) {
            // 맨 앞: 밑줄(출근 등)
            MarkChip(on = brush == null, label = "밑줄 고르기", onClick = { Nav.brush = null }) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("1", style = T.num(15.sp, FontWeight.SemiBold).copy(lineHeight = 16.sp))
                    Box(Modifier.size(13.dp, 2.dp).clip(RoundedCornerShape(1.dp)).background(p.ink))
                }
            }
            // 그다음: 생리(시작한 날만 누르면 평균 기간만큼 채워짐)
            MarkChip(on = isPeriod, label = "생리 고르기", onClick = { Nav.brush = Period.BRUSH }) { Text("🩸", style = T.sans(21.sp)) }
            for (e in all) MarkChip(on = e == brush, label = "$e 고르기", onClick = { Nav.brush = e }) { Text(e, style = T.sans(21.sp)) }
            MarkChip(on = false, label = "다른 스티커", onClick = { custom = true }) { Icon(Ic.plus, null, tint = p.muted, modifier = Modifier.size(16.dp)) }
        }
        Row(
            Modifier.fillMaxWidth().padding(start = 20.dp, end = 16.dp, top = 10.dp, bottom = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                Text("${month.monthValue}월 ${if (isPeriod) "생리" else brush ?: "밑줄"} ${inMonth}일", style = T.bodyBold)
                Text(
                    when {
                        isPeriod -> Period.predict(Nav.markPeriod.toList(), Dates.today(), 1).firstOrNull()
                            ?.let { "다음은 ${Dates.formatDay(it.start)}쯤이에요 · 두 사람 달력에 같이 보여요" }
                            ?: "시작한 날만 누르면 ${Period.stats(Nav.markPeriod.toList()).length}일이 채워져요"
                        changed > 0 -> "${changed}일 바뀜 · 옆으로 밀면 다른 달"
                        brush == null -> "밑줄 친 날은 출근으로 계산해요"
                        else -> "스티커는 하루에 ${Marks.STICKER_MAX}개까지 붙여요"
                    },
                    style = T.small, color = p.muted, maxLines = 1, overflow = TextOverflow.Ellipsis,
                )
            }
            BigButton("완료", modifier = Modifier.padding(start = 12.dp).widthIn(min = 88.dp).height(48.dp)) {
                if (changed > 0) {
                    Repo.setMarks(add = addWork, remove = removeWork, set = setDays, periodAdd = addPeriod, periodRemove = removePeriod)
                    Repo.emitError("달력 표시를 저장했어요.")
                }
                Nav.endMarking()
            }
        }
    }
    if (custom) EmojiInputDialog(onDismiss = { custom = false }) { Nav.brush = it; custom = false }
}

/** 표시 고르기 줄의 동그라미 하나 */
@Composable
private fun MarkChip(on: Boolean, label: String, onClick: () -> Unit, content: @Composable () -> Unit) {
    val p = LocalPalette.current
    Box(
        Modifier.size(44.dp).clip(CircleShape)
            .then(if (on) Modifier.background(p.soft).border(2.dp, p.ink, CircleShape) else Modifier.border(1.dp, p.line, CircleShape))
            .clickable(role = Role.RadioButton, onClickLabel = label, onClick = onClick)
            .semantics { selected = on },
        contentAlignment = Alignment.Center,
    ) { content() }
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
private fun DaySheet(date: String, today: String, calEvents: List<CalEvent>, todoLists: List<CalEvent>, preps: List<PrepTodo>, s: Snapshot, marks: MarkInput, modifier: Modifier) {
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
    var drag by remember { mutableStateOf(0f) }
    val open = Nav.sheetOpen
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
                marks.workLabel(date)?.let {
                    Text(
                        it, style = T.sans(11.sp, FontWeight.Bold), maxLines = 1,
                        modifier = Modifier.border(1.dp, p.ink, RoundedCornerShape(999.dp)).padding(horizontal = 7.dp, vertical = 1.dp),
                    )
                }
                marks.period.label(date)?.let { Text(it, style = T.sans(12.sp, FontWeight.Medium), color = p.red, maxLines = 1, softWrap = false) }
                marks.stickers(date).takeIf { it.isNotEmpty() }?.let { Text(it.joinToString(" "), style = T.sans(16.sp), maxLines = 1, softWrap = false) }
                Text(
                    if (open) "" else summary, style = T.sans(13.sp), color = p.muted, maxLines = 1, overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f).padding(start = 4.dp),
                )
                if (!open && leftText != null) Text(leftText, style = T.sans(12.sp, FontWeight.Bold), maxLines = 1, softWrap = false)
                IconBtn(Ic.plus, "이 날 일정 추가", size = 20.dp) { Nav.push(Screen.Editor(date = date)) }
            }
        }
        if (open) LazyColumn(Modifier.fillMaxWidth().weight(1f), state = listState, contentPadding = androidx.compose.foundation.layout.PaddingValues(start = 20.dp, end = 20.dp, top = 2.dp, bottom = 16.dp)) {
        if (occs.isEmpty()) {
            item {
                Row(Modifier.fillMaxWidth().padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("일정이 없어요", style = T.body, color = p.muted, modifier = Modifier.weight(1f))
                    Pill("일정 추가") { Nav.push(Screen.Editor(date = date)) }
                }
            }
        }
        // 일정도 왼쪽으로 밀면 지운다(아래 '되돌리기'로 살린다)
        items(occs, key = { it.key }) { o ->
            SwipeToDelete(Modifier.animateItem(), onDelete = { Repo.deleteEventUndoable(o.event.id) }) { OccRow(o, date, s, commentsBy[o.event.id] ?: 0) }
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
                            text, { v -> text = v.take(200) },
                            singleLine = true,
                            textStyle = textStyle,
                            cursorBrush = SolidColor(p.ink),
                            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                            keyboardActions = KeyboardActions(onDone = { focus.clearFocus() }),
                            modifier = Modifier.weight(1f).padding(vertical = 10.dp).onFocusChanged { f ->
                                if (focused && !f.isFocused) commit()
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
                occs.isNotEmpty() && myTodos -> "일정과 할 일은 왼쪽으로 밀면 지워져요. 할 일은 눌러서 고쳐요."
                occs.isNotEmpty() -> "일정은 왼쪽으로 밀면 지워져요."
                myTodos -> "할 일은 눌러서 고치고, 왼쪽으로 밀면 지워져요."
                else -> null
            }?.let { Text(it, style = T.small, color = p.faint) }
        }
        }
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
private fun SwipeToDelete(modifier: Modifier = Modifier, onDelete: () -> Unit, content: @Composable () -> Unit) {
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
        cat?.name?.takeIf { !s.oneCategory },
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
        for (c in s.sortedCategories.filter { !it.isTodo }) {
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
        // 생리 기록이 있을 때만: 달력 숫자의 원은 켤 때만 보인다(기본 꺼짐, 내 달력에서만). 띠의 D-day 는 늘
        if (s.hasPeriod) {
            Spacer(Modifier.height(10.dp))
            Divider()
            Row(Modifier.fillMaxWidth().heightIn(min = 60.dp).padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Icon(Ic.drop, null, tint = p.red, modifier = Modifier.size(18.dp))
                Column(Modifier.weight(1f)) {
                    Text("생리 날짜 보기", style = T.body)
                    Text("달력 숫자에 원으로 보여요. 꺼도 예정일 일주일 전부터 위 띠에 떠요.", style = T.small, color = p.muted)
                }
                Switch(
                    checked = s.showPeriod,
                    onCheckedChange = { on ->
                        val hidden = s.hidden.toMutableSet()
                        if (on) hidden.add(com.vizney.calendar.data.SHOW_PERIOD) else hidden.remove(com.vizney.calendar.data.SHOW_PERIOD)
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

/** 달력 표시: 밑줄 친 날(내 것·짝 것)과 날짜 스티커(내 것·짝 것). 표시하는 중이면 내 것은 고르는 중인 것 */
private class MarkInput(
    val mineWork: Set<String>, val theirWork: Set<String>,
    val mine: Map<String, List<String>>, val theirs: Map<String, List<String>>,
    val myName: String, val theirName: String, val me: String, val partner: String,
    val period: Period.View,
) {
    /** 그날 밑줄 한 마디: '지우 출근 · 하늘 학원' (나·짝이 아니라 각자 이름) */
    fun workLabel(date: String): String? = listOfNotNull(
        if (date in mineWork) "$me $myName".trim() else null,
        if (date in theirWork) "$partner $theirName" else null,
    ).joinToString(" · ").ifEmpty { null }

    /** 그날 칸에 보일 스티커(내 것 먼저, 겹치는 것은 한 번만, 셋까지) */
    fun stickers(date: String): List<String> = (mine[date].orEmpty() + theirs[date].orEmpty()).distinct().take(Marks.STICKER_MAX)

    /** 읽어 주는 말: '지우 출근, 스티커 🍞 ❤️' */
    fun label(date: String): String? = listOfNotNull(
        workLabel(date),
        period.label(date),
        stickers(date).takeIf { it.isNotEmpty() }?.let { "스티커 " + it.joinToString(" ") },
    ).joinToString(", ").ifEmpty { null }
}
