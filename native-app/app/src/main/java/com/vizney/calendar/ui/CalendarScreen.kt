package com.vizney.calendar.ui

import androidx.compose.foundation.ExperimentalFoundationApi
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
import com.vizney.calendar.domain.Dates
import com.vizney.calendar.domain.Holidays
import com.vizney.calendar.domain.Labels
import com.vizney.calendar.domain.Layout
import com.vizney.calendar.domain.Occurrence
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

private fun weeksOf(m: YearMonth): Int {
    val lead = m.atDay(1).dayOfWeek.value % 7
    return (lead + m.lengthOfMonth() + 6) / 7
}

@OptIn(ExperimentalFoundationApi::class, ExperimentalMaterial3Api::class)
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
    val todoLists = remember(visible, todoId) { if (todoId == null) emptyList() else visible.filter { it.categoryId == todoId } }
    val anniversaries = remember(s.events, today) { Anniversaries.upcoming(s.events.values, today) }
    var showFilter by remember { mutableStateOf(false) }

    fun openDay(date: String, hasItems: Boolean) {
        if (!hasItems) {
            Nav.selected = date
            Nav.push(Screen.Editor(date = date))
        } else Nav.selected = date
        if (YearMonth.from(LocalDate.parse(date)) != month) scope.launch { pager.animateScrollToPage(pageOf(date)) }
    }

    Column(Modifier.fillMaxSize()) {
        // 머리: 2026 · 검색 · 카테고리 · 설정 / 12월 · D-day
        Column(Modifier.padding(start = 20.dp, end = 12.dp, top = 6.dp, bottom = 6.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("${month.year}", style = T.num(13.sp, FontWeight.SemiBold, 0.08.em), color = p.muted)
                Spacer(Modifier.weight(1f))
                if (month != YearMonth.from(LocalDate.parse(today))) {
                    Pill("오늘") { Nav.selected = today; scope.launch { pager.animateScrollToPage(pageOf(today)) } }
                    Spacer(Modifier.width(4.dp))
                }
                IconBtn(Ic.search, "검색") { Nav.push(Screen.Search) }
                IconBtn(Ic.layers, "카테고리 보기") { showFilter = true }
                IconBtn(Ic.settings, "설정") { Nav.push(Screen.Settings) }
            }
            Row(verticalAlignment = Alignment.Bottom) {
                Row(
                    Modifier.clip(RoundedCornerShape(8.dp)).clickable(onClickLabel = "오늘로") { Nav.selected = today; scope.launch { pager.animateScrollToPage(pageOf(today)) } },
                    verticalAlignment = Alignment.Bottom,
                ) {
                    Text("${month.monthValue}", style = T.num(60.sp, FontWeight.ExtraBold, (-0.04).em).copy(lineHeight = 58.sp))
                    Text("월", style = T.sans(26.sp, FontWeight.Bold), modifier = Modifier.padding(bottom = 6.dp, start = 2.dp))
                }
                Spacer(Modifier.weight(1f))
                anniversaries.firstOrNull()?.let { a ->
                    Row(
                        Modifier.padding(bottom = 8.dp, end = 8.dp).clip(RoundedCornerShape(999.dp)).border(1.5.dp, p.ink, RoundedCornerShape(999.dp))
                            .clickable { Nav.push(Screen.Event(a.event.id, a.date)) }.padding(horizontal = 12.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Icon(Ic.heart, null, tint = p.ink, modifier = Modifier.size(14.dp))
                        Text(a.title, style = T.sans(13.sp, FontWeight.Medium), maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.widthIn(max = 150.dp))
                        Text(a.ddayLabel, style = T.num(13.sp, FontWeight.ExtraBold))
                    }
                }
            }
        }
        // 요일
        Row(Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
            Dates.WEEKDAYS.forEachIndexed { i, w ->
                Text(w, style = T.sans(11.sp, FontWeight.Bold), color = if (i == 0) p.red else p.muted, modifier = Modifier.weight(1f), textAlign = androidx.compose.ui.text.style.TextAlign.Center)
            }
        }
        HorizontalPager(pager, Modifier.fillMaxWidth().weight(1.2f), beyondViewportPageCount = 1) { page ->
            MonthGrid(monthOf(page), calEvents, todoLists, s, today, ::openDay)
        }
        Divider(thick = true)
        DayPanel(Nav.selected, today, calEvents, todoLists, s, Modifier.weight(0.8f))
    }

    if (showFilter) {
        ModalBottomSheet(onDismissRequest = { showFilter = false }, containerColor = p.bg) {
            CategoryFilter(s)
        }
    }
}


@Composable
private fun MonthGrid(
    month: YearMonth,
    calEvents: List<CalEvent>,
    todoLists: List<CalEvent>,
    s: Snapshot,
    today: String,
    onDay: (String, Boolean) -> Unit,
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
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val rowH = maxHeight / weeks
        val lanes = (((rowH - 31.dp) / 17.dp).toInt()).coerceIn(1, 6)
        Column(Modifier.fillMaxSize()) {
            for (w in 0 until weeks) {
                val ws = Dates.addDays(start, w * 7L)
                val layout = remember(occs, ws, lanes) { Layout.week(occs, ws, lanes) }
                Box(Modifier.fillMaxWidth().height(rowH)) {
                    Divider()
                    Row(Modifier.fillMaxSize()) {
                        for (c in 0 until 7) {
                            val date = Dates.addDays(ws, c.toLong())
                            val inMonth = date.substring(0, 7) == month.toString()
                            val red = c == 0 || Holidays.isHoliday(date)
                            val todos = todoByDate[date].orEmpty().flatMap { it.checklist }
                            val left = todos.count { !it.done }
                            val has = (byDate[date] ?: 0) > 0 || todos.isNotEmpty()
                            val isToday = date == today
                            val isSel = date == Nav.selected && !isToday
                            Box(
                                Modifier.weight(1f).fillMaxSize()
                                    .clickable(role = Role.Button) { onDay(date, has || date == Nav.selected) }
                                    .semantics { contentDescription = Dates.formatDay(date) + if (has) ", 일정 있음" else "" },
                            ) {
                                Box(
                                    Modifier.align(Alignment.TopCenter).padding(top = 3.dp).size(27.dp).clip(CircleShape)
                                        .background(if (isToday) p.ink else if (isSel) p.soft else androidx.compose.ui.graphics.Color.Transparent),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text(
                                        "${LocalDate.parse(date).dayOfMonth}",
                                        style = T.num(15.sp, if (isToday) FontWeight.ExtraBold else FontWeight.SemiBold),
                                        color = when {
                                            isToday -> p.onInk
                                            !inMonth -> p.faint
                                            red -> p.red
                                            else -> p.ink
                                        },
                                    )
                                }
                                if (todos.isNotEmpty()) {
                                    Row(Modifier.align(Alignment.TopEnd).padding(top = 3.dp, end = 3.dp), verticalAlignment = Alignment.CenterVertically) {
                                        Icon(Ic.check, null, tint = if (left == 0) p.faint else p.ink, modifier = Modifier.size(9.dp))
                                        if (left > 0) Text("$left", style = T.num(9.sp, FontWeight.Bold))
                                    }
                                }
                            }
                        }
                    }
                    // 막대: 이름 + 아래 색 막대
                    for (b in layout.bars) {
                        val cat = s.categories[b.occ.event.categoryId]
                        val color = categoryColor(cat?.color, p.dark)
                        BoxWithConstraints(Modifier.fillMaxWidth()) {
                            val colW = maxWidth / 7
                            Column(
                                Modifier.offset(x = colW * b.col + 3.dp, y = 32.dp + 17.dp * b.lane).width(colW * b.span - 6.dp),
                                verticalArrangement = Arrangement.spacedBy(2.dp),
                            ) {
                                Text(
                                    if (b.contLeft) "" else b.occ.event.title,
                                    style = T.sans(10.5.sp, FontWeight.Medium).copy(lineHeight = 12.sp),
                                    maxLines = 1, softWrap = false, overflow = TextOverflow.Clip,
                                )
                                Box(Modifier.fillMaxWidth().height(3.dp).clip(RoundedCornerShape(2.dp)).background(color))
                            }
                        }
                    }
                    // 줄이 모자라 못 보여 준 수
                    BoxWithConstraints(Modifier.fillMaxSize()) {
                        val colW = maxWidth / 7
                        layout.more.forEachIndexed { c, n ->
                            if (n > 0) Text(
                                "+$n", style = T.num(10.sp, FontWeight.Bold), color = p.muted,
                                modifier = Modifier.offset(x = colW * c + 4.dp, y = 32.dp + 17.dp * lanes),
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun DayPanel(date: String, today: String, calEvents: List<CalEvent>, todoLists: List<CalEvent>, s: Snapshot, modifier: Modifier) {
    val p = LocalPalette.current
    val occs = remember(calEvents, date) { Recurrence.onDay(Recurrence.expandAll(calEvents, date, date), date) }
    val lists = todoLists.filter { it.startDate == date }
    val items = lists.flatMap { e -> e.checklist.map { e to it } }
    val holiday = Holidays.name(date)
    val commentsBy = remember(s.comments) { s.comments.values.groupingBy { it.eventId }.eachCount() }
    var adding by remember(date) { mutableStateOf("") }
    LazyColumn(modifier.fillMaxWidth(), contentPadding = androidx.compose.foundation.layout.PaddingValues(start = 20.dp, end = 20.dp, top = 14.dp, bottom = 16.dp)) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("${LocalDate.parse(date).dayOfMonth}", style = T.num(22.sp, FontWeight.ExtraBold, (-0.02).em))
                Text(Dates.WEEKDAYS_LONG[Dates.weekday(date)], style = T.sans(15.sp, FontWeight.Bold))
                if (date == today) Text(
                    "오늘", style = T.sans(11.sp, FontWeight.Bold), color = p.onInk,
                    modifier = Modifier.clip(RoundedCornerShape(999.dp)).background(p.ink).padding(horizontal = 8.dp, vertical = 2.dp),
                )
                if (holiday != null) Text(holiday, style = T.sans(12.sp, FontWeight.Medium), color = p.red, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            Spacer(Modifier.height(6.dp))
        }
        if (occs.isEmpty() && items.isEmpty()) {
            item {
                Row(Modifier.fillMaxWidth().padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("일정이 없어요", style = T.body, color = p.muted, modifier = Modifier.weight(1f))
                    Pill("일정 추가") { Nav.push(Screen.Editor(date = date)) }
                }
            }
        }
        items(occs, key = { it.key }) { o -> OccRow(o, date, s, commentsBy[o.event.id] ?: 0) }
        if (s.todoCategory != null && (items.isNotEmpty() || s.canWriteTodo) && s.todoCategory!!.id !in s.hidden) {
            item {
                Row(Modifier.fillMaxWidth().padding(top = 8.dp), verticalAlignment = Alignment.Top) {
                    Text(s.todoCategory!!.name, style = T.sans(12.sp, FontWeight.Bold), modifier = Modifier.width(56.dp).padding(top = 12.dp))
                    Column(Modifier.weight(1f)) {
                        for ((e, it) in items) {
                            Row(Modifier.heightIn(min = 40.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                CheckBox(it.done, size = 18.dp, enabled = s.canWriteTodo, onClick = if (s.canWriteTodo) ({ Repo.toggleCheck(e.id, it.id) }) else null)
                                Text(
                                    it.text, style = T.body.copy(textDecoration = if (it.done) androidx.compose.ui.text.style.TextDecoration.LineThrough else null),
                                    color = if (it.done) p.muted else p.ink,
                                )
                            }
                        }
                        if (s.canWriteTodo) {
                            BasicTextField(
                                adding, { adding = it },
                                singleLine = true,
                                textStyle = T.body.copy(color = p.ink),
                                cursorBrush = SolidColor(p.ink),
                                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                                keyboardActions = KeyboardActions(onDone = { if (adding.isNotBlank()) { Repo.addTodo(date, adding.trim()); adding = "" } }),
                                modifier = Modifier.fillMaxWidth().heightIn(min = 40.dp).padding(vertical = 10.dp),
                                decorationBox = { inner ->
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                        Icon(Ic.plus, null, tint = p.muted, modifier = Modifier.size(18.dp))
                                        Box { if (adding.isEmpty()) Text("할 일 추가", style = T.body, color = p.muted); inner() }
                                    }
                                },
                            )
                        }
                    }
                }
            }
        }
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
    val sub = listOfNotNull(
        cat?.name,
        cat?.owner?.takeIf { it != "both" }?.let { Labels.WHO[it] }?.takeIf { it != cat.name },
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
        if (e.isAnniversary) Icon(Ic.heart, "기념일", tint = p.ink, modifier = Modifier.size(14.dp))
    }
}

@Composable
private fun CategoryFilter(s: Snapshot) {
    val p = LocalPalette.current
    Column(Modifier.padding(start = 20.dp, end = 20.dp, bottom = 32.dp)) {
        Text("내 달력에 보일 카테고리", style = T.sans(17.sp, FontWeight.Bold))
        Text("가려도 상대 달력에는 그대로 보여요.", style = T.small, color = p.muted)
        Spacer(Modifier.height(12.dp))
        for (c in s.sortedCategories) {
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
    }
}
