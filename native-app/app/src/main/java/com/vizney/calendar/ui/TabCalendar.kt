package com.vizney.calendar.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.vizney.calendar.data.Repo
import com.vizney.calendar.data.Snapshot
import com.vizney.calendar.domain.CalTab
import com.vizney.calendar.domain.CalTabs
import com.vizney.calendar.domain.Dates
import com.vizney.calendar.domain.Marks
import com.vizney.calendar.domain.Period
import com.vizney.calendar.domain.Recurrence
import com.vizney.calendar.ui.theme.LocalPalette
import com.vizney.calendar.ui.theme.T
import com.vizney.calendar.ui.theme.categoryColor
import java.time.YearMonth
import kotlin.math.abs

// 탭 달력(직접 만드는 달력)의 탭 줄·달력 목록·아래 칸·만들기 화면, 그리고 날짜 스티커 창.
// 달력 칸과 막대는 CalendarScreen 의 MonthGrid 가 일정과 같은 방식으로 그린다. 웹 components/TabCalendar.tsx 와 같은 문구.

/** 날짜 아래 표시(생리 달력은 원, 체크 달력은 체크)의 색: 생리 달력은 삼성 헬스처럼 분홍(생리)·옅은 분홍(예정)·파랑(가임기)·진한 파랑(배란일)·옅은 회색(빈 날), 체크 달력은 달력 색(상대 것은 회색) */
fun dotColor(kind: String, color: String, dark: Boolean): Color = when (kind) {
    "rec" -> Color(if (dark) 0xFFF26B96 else 0xFFF0628F)
    "pred" -> Color(if (dark) 0xFF7C3A50 else 0xFFF8BFD0)
    "fertile" -> Color(if (dark) 0xFF7F96EE else 0xFF7D95EC)
    "ovul" -> Color(if (dark) 0xFFAAB8FF else 0xFF4A5FD8)
    "none" -> Color(if (dark) 0xFF3A3A3C else 0xFFDEDEDE)
    "theirs" -> Color(if (dark) 0xFF636366 else 0xFFC7C7CC)
    else -> categoryColor(color, dark)
}

/** 달력 고치기 화면으로: 기본 달력은 카테고리 화면, 나머지는 탭 달력 화면. id 가 없으면 새 달력(틀 고르기부터, open = 만든 뒤 그 탭 열기) */
fun openTabEdit(tabs: List<CalTab>, id: String?, open: Boolean = false) {
    val t = tabs.firstOrNull { it.id == id }
    Nav.push(if (t?.kind == "events") Screen.CategoryEdit(t.id) else Screen.CalTabEdit(id, open = open && id == null))
}

/**
 * 달력 위 탭 줄: 일정 · (직접 만든 달력들). 칸을 나누지 않고 글자 너비만큼 왼쪽부터 놓아 달력이 하나든 열이든 같은 모양이다.
 * 넘치면 옆으로 밀고, 오른쪽 끝 목록 단추는 늘 그 자리에 있다(모든 달력 보기·새 달력·순서와 숨기기).
 */
@Composable
fun CalTabBar(tabs: List<CalTab>, value: String, onChange: (String) -> Unit, onList: () -> Unit) {
    val p = LocalPalette.current
    val all = listOf("" to "일정") + CalTabs.shown(tabs, value).map { it.id to it.name }
    val state = rememberLazyListState()
    val at = all.indexOfFirst { it.first == value }
    // 목록에서 고른 달력이 탭 줄 밖에 있으면 보이는 자리로
    LaunchedEffect(value, all.size) {
        if (at < 0) return@LaunchedEffect
        val info = state.layoutInfo
        val item = info.visibleItemsInfo.firstOrNull { it.index == at }
        if (item == null || item.offset < 0 || item.offset + item.size > info.viewportEndOffset - info.afterContentPadding) state.animateScrollToItem(at)
    }
    Column {
        Row(Modifier.fillMaxWidth().height(40.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.weight(1f).fillMaxHeight()) {
                LazyRow(
                    state = state, modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(start = 20.dp, end = 28.dp), horizontalArrangement = Arrangement.spacedBy(22.dp),
                ) {
                    items(all, key = { it.first }) { (id, name) ->
                        val on = id == value
                        Column(
                            Modifier.width(IntrinsicSize.Max).fillMaxHeight()
                                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, role = Role.Tab) { onChange(id) }
                                .semantics { selected = on },
                        ) {
                            Box(Modifier.weight(1f), contentAlignment = Alignment.Center) {
                                Text(name, style = T.sans(15.sp, if (on) FontWeight.Bold else FontWeight.Medium), color = if (on) p.ink else p.muted, maxLines = 1, softWrap = false)
                            }
                            // 고른 것만 글자 너비만큼 밑줄
                            Box(Modifier.fillMaxWidth().height(2.5.dp).background(if (on) p.ink else Color.Transparent))
                        }
                    }
                }
                // 넘치는 쪽은 흐려지게
                Box(Modifier.align(Alignment.CenterEnd).width(24.dp).fillMaxHeight().background(Brush.horizontalGradient(listOf(p.bg.copy(alpha = 0f), p.bg))))
            }
            Box(Modifier.width(1.dp).height(22.dp).background(p.line))
            Box(Modifier.width(48.dp).fillMaxHeight(), contentAlignment = Alignment.Center) { IconBtn(Ic.menu, "달력 목록", onClick = onList) }
        }
        Divider()
    }
}

@Composable
private fun ListRow(dot: Color?, name: String, sub: String, on: Boolean, dim: Boolean = false, onClick: () -> Unit) {
    val p = LocalPalette.current
    Row(
        Modifier.fillMaxWidth().heightIn(min = 52.dp).clickable(role = Role.Button, onClick = onClick).semantics { selected = on }.padding(horizontal = 20.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(Modifier.size(12.dp).clip(CircleShape).then(if (dot != null) Modifier.background(dot) else Modifier.border(1.5.dp, p.faint, CircleShape)))
        Text(name, style = T.sans(16.sp, if (on) FontWeight.Bold else FontWeight.Medium), color = if (dim) p.muted else p.ink, maxLines = 1, softWrap = false)
        Text(sub, style = T.sans(13.sp), color = p.muted, maxLines = 1, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.End, modifier = Modifier.weight(1f))
        if (on) Icon(Ic.check, "보는 중", tint = p.ink, modifier = Modifier.size(16.dp))
    }
}

/** 달력 목록(탭 줄 오른쪽 끝 단추): 모든 달력과 이 달 한 줄 요약. 고르기 · 새 달력 · 순서 바꾸기와 탭 줄에서 숨기기 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CalListSheet(s: Snapshot, value: String, month: YearMonth, today: String, onPick: (String) -> Unit, onEdit: (String?) -> Unit, onClose: () -> Unit) {
    val p = LocalPalette.current
    val tabs = s.calTabs
    var manage by remember { mutableStateOf(false) }
    fun move(i: Int, by: Int) {
        val ids = tabs.map { it.id }.toMutableList()
        ids.add(i + by, ids.removeAt(i))
        Repo.orderCalTabs(ids)
    }
    ModalBottomSheet(onDismissRequest = onClose, containerColor = p.bg) {
        Column(Modifier.verticalScroll(rememberScrollState()).padding(bottom = 28.dp)) {
            Row(Modifier.fillMaxWidth().padding(start = 20.dp, end = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("달력", style = T.sans(17.sp, FontWeight.Bold), modifier = Modifier.weight(1f))
                if (tabs.isNotEmpty()) TextButton({ manage = !manage }) { Text(if (manage) "완료" else "순서·숨기기", style = T.label, color = if (manage) p.ink else p.muted) }
            }
            if (!manage) ListRow(null, "일정", "", value == "") { onPick("") }
            tabs.forEachIndexed { i, t ->
                val dot = categoryColor(t.color, p.dark)
                if (!manage) {
                    val sum = when {
                        t.hidden -> "숨김"
                        t.kind == "events" -> eventCount(s, t.id, month).let { if (it > 0) "이 달 일정 ${it}개" else "" }
                        else -> CalTabs.summary(t, s.members.values, s.userId, month.toString(), today)
                    }
                    ListRow(dot, t.name, sum, value == t.id, dim = t.hidden) { onPick(t.id) }
                } else Row(Modifier.fillMaxWidth().heightIn(min = 52.dp).padding(start = 10.dp, end = 18.dp), verticalAlignment = Alignment.CenterVertically) {
                    IconBtn(Ic.chevronUp, "${t.name} 위로", tint = if (i == 0) p.faint else p.ink) { if (i > 0) move(i, -1) }
                    IconBtn(Ic.chevronDown, "${t.name} 아래로", tint = if (i == tabs.lastIndex) p.faint else p.ink) { if (i < tabs.lastIndex) move(i, 1) }
                    Row(
                        Modifier.weight(1f).heightIn(min = 44.dp).clip(RoundedCornerShape(8.dp)).clickable(role = Role.Button, onClickLabel = "${t.name} 고치기") { onEdit(t.id) }.padding(horizontal = 8.dp),
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Box(Modifier.size(12.dp).clip(CircleShape).background(dot))
                        Text(t.name, style = T.sans(16.sp, FontWeight.Medium), maxLines = 1, softWrap = false)
                        Icon(Ic.edit, null, tint = p.faint, modifier = Modifier.size(14.dp))
                    }
                    BwSwitch(!t.hidden) { show -> Repo.saveCalTab(t.copy(hidden = !show)) }
                }
            }
            if (!manage && tabs.size < CalTabs.MAX) Row(
                Modifier.fillMaxWidth().heightIn(min = 52.dp).clickable(role = Role.Button) { onEdit(null) }.padding(horizontal = 20.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Icon(Ic.plus, null, tint = p.ink, modifier = Modifier.size(14.dp))
                Text("새 달력", style = T.sans(16.sp, FontWeight.Bold))
            }
            Text(
                if (manage) "스위치를 끄면 탭 줄에서만 빠지고 이 목록에서는 계속 열 수 있어요." else "되풀이되는 일을 일정과 따로 모아 보는 달력이에요. 일정 달력에는 섞이지 않아요.",
                style = T.small, color = p.muted, modifier = Modifier.padding(start = 20.dp, end = 20.dp, top = 10.dp),
            )
        }
    }
}

/** 기본 달력(탭 달력)의 그 달 일정 수(반복 일정은 그 달에 든 회차만큼) */
private fun eventCount(s: Snapshot, catId: String, month: YearMonth): Int =
    Recurrence.expandAll(s.events.values.filter { it.categoryId == catId }, month.atDay(1).toString(), month.atEndOfMonth().toString()).size

/** 탭 달력 아래 칸의 틀: 날짜 + 한 마디(+ 달력 고치기) */
@Composable
private fun TabPanel(date: String, sub: String, onEdit: (() -> Unit)? = null, content: @Composable ColumnScope.() -> Unit) {
    val p = LocalPalette.current
    Column(Modifier.fillMaxWidth().background(p.bg)) {
        Divider()
        Column(Modifier.padding(start = 20.dp, end = 20.dp, top = 12.dp, bottom = 12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(Modifier.heightIn(min = 28.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(Dates.formatDay(date), style = T.sans(17.sp, FontWeight.Bold), maxLines = 1, softWrap = false)
                Text(sub, style = T.sans(13.sp), color = p.muted, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                if (onEdit != null) Icon(
                    Ic.edit, "달력 고치기", tint = p.muted,
                    modifier = Modifier.clip(CircleShape).clickable(role = Role.Button, onClick = onEdit).padding(6.dp).size(17.dp),
                )
            }
            content()
        }
    }
}

@Composable
private fun PanelChip(text: String, on: Boolean = false, danger: Boolean = false, before: ImageVector? = null, after: ImageVector? = null, dot: Color? = null, onClick: () -> Unit) {
    val p = LocalPalette.current
    val shape = RoundedCornerShape(999.dp)
    val ink = if (on) p.onInk else if (danger) p.red else p.ink
    Row(
        Modifier.heightIn(min = 40.dp).clip(shape).then(if (on) Modifier.background(p.ink) else Modifier.border(1.dp, p.line, shape))
            .clickable(role = Role.Button, onClick = onClick).semantics { selected = on }.padding(horizontal = 15.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (dot != null) Box(Modifier.size(8.dp).clip(CircleShape).background(dot))
        if (before != null) Icon(before, null, tint = ink, modifier = Modifier.size(13.dp))
        Text(text, style = T.sans(14.sp, FontWeight.Bold), color = ink, maxLines = 1)
        if (after != null) Icon(after, "빼기", tint = ink, modifier = Modifier.size(13.dp))
    }
}

/**
 * 체크 달력의 아래 칸.
 * 날짜를 두 번 누르면 찍히고, 고른 날은 여기 칩으로도 넣고 뺀다(각자 쓰는 달력을 둘이 쓰면 상대 것도).
 * 찍을 것을 여러 개 둔 예전 달력에만 고르는 칩(붓) 줄이 있다.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun MarkPanel(tab: CalTab, date: String, month: YearMonth, today: String, s: Snapshot, alone: Boolean, brush: String?, onBrush: (String) -> Unit, onEdit: () -> Unit) {
    val p = LocalPalette.current
    val members = s.members.values
    val slots = CalTabs.slots(tab)
    val multi = slots.first().item != null
    val each = !CalTabs.isTogether(tab) && !alone
    val people = listOfNotNull(s.me, s.partner.takeIf { each })
    val sum = CalTabs.summary(tab, members, s.userId, month.toString(), today)
    TabPanel(date, if (multi && sum.isNotEmpty()) "이 달 $sum" else sum, onEdit) {
        if (multi) FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            for (item in slots.mapNotNull { it.item }) {
                PanelChip(item.name, on = brush == item.id, dot = categoryColor(item.color, p.dark)) { onBrush(item.id) }
            }
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            for (m in people) {
                val slot = CalTabs.record(tab, members, m.userId)[date]
                val name = if (each) m.name.trim().ifEmpty { "상대방" } else tab.name
                val label = if (each && slot?.item != null) "$name ${slot.item.name}" else name
                PanelChip(label, slot != null, before = if (slot != null) null else Ic.plus, after = if (slot != null) Ic.close else null) {
                    val list = listOf(date)
                    if (slot != null) Repo.setCalDays(tab.id, remove = list, partner = m.userId != s.userId)
                    else Repo.setCalDays(tab.id, item = brush, add = list, partner = m.userId != s.userId)
                }
            }
        }
        Text("날짜를 두 번 누르면 체크돼요. 다시 두 번 누르면 지워져요.", style = T.small, color = p.muted)
    }
}

/** 생리 달력 아래 칸: 고른 날이 주기의 어디인지, 기록 단추, 다음 예정 세 칸 */
@OptIn(ExperimentalLayoutApi::class, ExperimentalMaterial3Api::class)
@Composable
fun PeriodPanel(days: List<String>, date: String, today: String, onPick: (String) -> Unit) {
    val p = LocalPalette.current
    val sum = remember(days, today) { Period.summary(days, today) }
    val run = Period.runAt(days, date)
    var showLog by remember { mutableStateOf(false) }
    /** 바뀐 기록을 넣을 날·뺄 날로 나눠 보낸다 */
    fun change(next: List<String>) = Repo.setCalDays(CalTabs.PERIOD, add = next - days.toSet(), remove = days - next.toSet())
    TabPanel(date, remember(days, date, today) { Period.day(days, date, today).text }) {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (run != null) {
                if (date < run.end) PanelChip("이 날 끝났어요") { change(Period.end(days, date)) }
                PanelChip("기록 지우기", danger = true) { change(Period.clear(days, date)) }
            } else if (date <= today) {
                PanelChip("이 날 시작했어요", on = true) { change(Period.start(days, date)) }
                if (Period.extendable(days, date) != null) PanelChip("이 날까지 했어요") { change(Period.end(days, date)) }
            } else Text("오늘이나 지난 날을 고르면 기록할 수 있어요.", style = T.small, color = p.muted, modifier = Modifier.padding(vertical = 10.dp))
        }
        if (sum != null) Text("날짜를 두 번 눌러도 넣고 뺄 수 있어요.", style = T.small, color = p.muted)
        // 원 색이 뜻하는 것
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp), verticalAlignment = Alignment.CenterVertically) {
            for ((kind, label) in listOf("rec" to "생리", "pred" to "예정", "fertile" to "가임기", "ovul" to "배란일")) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                Box(Modifier.size(9.dp).clip(CircleShape).background(dotColor(kind, "", p.dark)))
                Text(label, style = T.sans(12.5.sp), color = p.muted, maxLines = 1)
            }
        }
        if (sum == null) {
            Text("시작한 날을 두 번 누르면 끝나는 날까지 채워져요. 지난 기록도 넣을수록 예정일이 잘 맞아요.", style = T.small, color = p.muted)
            return@TabPanel
        }
        Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(p.soft).padding(vertical = 10.dp)) {
            Tile("다음 생리", if (sum.late > 0) "${sum.late}일 지남" else CalTabs.gap(sum.next, today), CalTabs.md(sum.next), Modifier.weight(1f))
            Tile("배란 예정일", sum.ovulation?.let { CalTabs.gap(it, today) } ?: "-", sum.ovulation?.let(CalTabs::md).orEmpty(), Modifier.weight(1f))
            val f = sum.fertile
            Tile("가임기", if (f == null) "-" else if (f.start <= today) "지금" else CalTabs.gap(f.start, today), f?.let { CalTabs.range(it.start, it.end) }.orEmpty(), Modifier.weight(1f))
        }
        Row(
            Modifier.fillMaxWidth().heightIn(min = 36.dp).clip(RoundedCornerShape(8.dp)).clickable(role = Role.Button) { showLog = true },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("평균 주기 ${sum.cycle}일 · 기간 ${sum.length}일", style = T.sans(13.sp), color = p.muted, modifier = Modifier.weight(1f))
            Text("지난 기록", style = T.sans(13.sp, FontWeight.Bold))
            Icon(Ic.chevron, null, tint = p.ink, modifier = Modifier.size(15.dp))
        }
    }
    if (showLog && sum != null) ModalBottomSheet(onDismissRequest = { showLog = false }, containerColor = p.bg) {
        Column(Modifier.verticalScroll(rememberScrollState()).padding(start = 20.dp, end = 20.dp, bottom = 32.dp)) {
            Text("지난 기록", style = T.sans(17.sp, FontWeight.Bold))
            Text("평균 주기 ${sum.cycle}일 · 기간 ${sum.length}일", style = T.small, color = p.muted, modifier = Modifier.padding(top = 2.dp, bottom = 8.dp))
            for (r in Period.history(days)) {
                Row(
                    Modifier.fillMaxWidth().heightIn(min = 48.dp).clip(RoundedCornerShape(8.dp)).clickable(role = Role.Button) { showLog = false; onPick(r.start) },
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text((if (r.start.take(4) != today.take(4)) "${r.start.take(4)}년 " else "") + CalTabs.range(r.start, r.end), style = T.body, modifier = Modifier.weight(1f))
                    Text(listOfNotNull("${r.days}일", r.cycle?.let { "주기 ${it}일" }).joinToString(" · "), style = T.sans(13.sp), color = p.muted)
                }
                Divider()
            }
            Text(
                "예정일·배란일·가임기는 최근 기록의 평균으로 셈한 예상이라 실제와 다를 수 있어요. 피임을 정하는 데에는 쓰지 마세요.",
                style = T.small, color = p.muted, modifier = Modifier.padding(top = 12.dp),
            )
        }
    }
}

@Composable
private fun Tile(title: String, value: String, sub: String, modifier: Modifier) {
    val p = LocalPalette.current
    Column(modifier, horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(title, style = T.sans(11.5.sp), color = p.muted, maxLines = 1)
        Text(value, style = T.sans(17.sp, FontWeight.Bold), maxLines = 1)
        Text(sub, style = T.sans(11.5.sp), color = p.muted, maxLines = 1, softWrap = false)
    }
}

/** 그날 스티커(날짜를 길게 누르면 열림): 붙어 있는 것을 누르면 떨어지고(상대가 붙인 것도), 아래에서 고르면 붙는다 */
@OptIn(ExperimentalLayoutApi::class, ExperimentalMaterial3Api::class)
@Composable
fun StickerSheet(date: String, s: Snapshot, onClose: () -> Unit) {
    val p = LocalPalette.current
    val mine = s.me?.prefs?.marks?.days.orEmpty()
    val theirs = s.partner?.prefs?.marks?.days.orEmpty()
    val on = (mine[date].orEmpty() + theirs[date].orEmpty()).distinct()
    val full = on.size >= Marks.STICKER_MAX
    // 고르기 줄: 가까운 날에 붙인 것 먼저, 그다음 기본. 창을 연 동안 자리가 바뀌지 않게 한 번만 정한다
    val picks = remember(date) {
        val used = (mine.entries + theirs.entries).sortedBy { abs(Dates.diffDays(it.key, date)) }.flatMap { it.value }
        (used + Marks.PRESETS).distinct().take(15)
    }
    var custom by remember { mutableStateOf(false) }
    ModalBottomSheet(onDismissRequest = onClose, containerColor = p.bg) {
        Column(Modifier.padding(start = 20.dp, end = 20.dp, bottom = 32.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Text("${Dates.formatDay(date)} 스티커", style = T.sans(17.sp, FontWeight.Bold))
            Row(Modifier.heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (on.isEmpty()) Text("붙인 스티커가 없어요. 아래에서 골라 주세요.", style = T.body, color = p.muted)
                for (e in on) Row(
                    Modifier.height(48.dp).clip(RoundedCornerShape(999.dp)).background(p.soft)
                        .clickable(role = Role.Button, onClickLabel = "$e 떼기") { Repo.setSticker(date, e, false) }.padding(start = 14.dp, end = 12.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(e, style = T.sans(24.sp))
                    Icon(Ic.close, "떼기", tint = p.ink, modifier = Modifier.size(15.dp))
                }
            }
            Divider()
            FlowRow(
                Modifier.alpha(if (full) 0.35f else 1f),
                horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                for (e in picks.filter { it !in on }) Box(
                    Modifier.size(48.dp).clip(CircleShape).border(1.dp, p.line, CircleShape)
                        .clickable(enabled = !full, role = Role.Button, onClickLabel = "$e 붙이기") { Repo.setSticker(date, e, true) },
                    contentAlignment = Alignment.Center,
                ) { Text(e, style = T.sans(23.sp)) }
                Box(
                    Modifier.size(48.dp).clip(CircleShape).border(1.dp, p.line, CircleShape)
                        .clickable(enabled = !full, role = Role.Button, onClickLabel = "다른 스티커") { custom = true },
                    contentAlignment = Alignment.Center,
                ) { Icon(Ic.plus, "다른 스티커", tint = p.muted, modifier = Modifier.size(17.dp)) }
            }
            Text(if (full) "하루에 ${Marks.STICKER_MAX}개까지 붙일 수 있어요." else "붙어 있는 스티커를 누르면 떨어져요.", style = T.small, color = p.muted)
        }
    }
    if (custom) EmojiInputDialog(onDismiss = { custom = false }) { Repo.setSticker(date, it, true); custom = false }
}

/** 새 달력의 틀 한 줄 */
@Composable
private fun TemplateRow(lead: @Composable () -> Unit, name: String, note: String, onClick: () -> Unit) {
    val p = LocalPalette.current
    Row(
        Modifier.fillMaxWidth().heightIn(min = 68.dp).clickable(role = Role.Button, onClick = onClick).padding(horizontal = 20.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Box(Modifier.size(36.dp).clip(RoundedCornerShape(10.dp)).border(1.dp, p.line, RoundedCornerShape(10.dp)), contentAlignment = Alignment.Center) { lead() }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(name, style = T.sans(16.sp, FontWeight.Bold))
            Text(note, style = T.small, color = p.muted)
        }
        Icon(Ic.chevron, null, tint = p.muted, modifier = Modifier.size(18.dp))
    }
}

/**
 * 새 달력: 틀 세 가지에서 고른다(2026-12-23 사용자: "템플릿에 기본 달력이랑 생리 주기, 원 하나 찍는 달력으로").
 * 기본 달력은 카테고리 화면(이름·색·누구 일정·상대 알림)으로, 체크 달력은 이름 화면으로 가고, 생리 주기는 정할 것이 없어 바로 만든다.
 */
@Composable
private fun TemplatePicker(screen: Screen.CalTabEdit, s: Snapshot) {
    val p = LocalPalette.current
    val tabs = s.calTabs
    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
        TopBar({ Nav.pop() }, title = "새 달력")
        TemplateRow({ Icon(Ic.calendar, null, tint = p.ink, modifier = Modifier.size(18.dp)) }, "기본 달력", "일정 달력과 똑같이 써요. 제목·시간·반복·메모까지") {
            Nav.replace(Screen.CategoryEdit(tab = true, open = screen.open))
        }
        Divider()
        TemplateRow({ Icon(Ic.check, null, tint = categoryColor("green", p.dark), modifier = Modifier.size(20.dp)) }, "체크 달력", "날짜를 두 번 눌러 체크해요. 출근·운동·약처럼") {
            Nav.replace(Screen.CalTabEdit(open = screen.open, kind = "mark"))
        }
        Divider()
        if (tabs.none { it.kind == "period" }) {
            TemplateRow({ Box(Modifier.size(12.dp).clip(CircleShape).background(dotColor("rec", "", p.dark))) }, "생리 주기", "생리·예정일·가임기·배란일을 원으로 보여 줘요") {
                CalTabs.clean(tabs, CalTabs.PERIOD, "생리", "period", emptyList(), null, false, false)?.let {
                    Repo.saveCalTab(it)
                    if (screen.open) Nav.calTab = it.id
                }
                Nav.pop()
            }
            Divider()
        }
        Text("만든 달력은 달력 위 탭에서 따로 보이고, 일정 달력에는 섞이지 않아요.", style = T.small, color = p.muted, modifier = Modifier.padding(start = 20.dp, end = 20.dp, top = 12.dp))
    }
}

/**
 * 탭 달력 만들기·고치기·지우기. 새 달력은 틀부터 고른다(TemplatePicker).
 * 체크 달력에서 정하는 것: 이름 · 누구 기록 · 쉬는 날 찾기에 쓰기(찍을 것은 예전에 만든 달력에만 남아 있다). 색은 저절로 정한다.
 * 혼자 쓰면 '누구 기록'과 '쉬는 날 찾기'는 보이지 않는다. 기본 달력은 카테고리 화면(CategoryEditScreen)에서 고친다.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun CalTabEditScreen(screen: Screen.CalTabEdit) {
    val p = LocalPalette.current
    val snap by Repo.data.collectAsState()
    val s = snap ?: return
    val alone = rememberAlone(s)
    val tabs = s.calTabs
    val members = s.members.values
    val original = remember(screen.id) { tabs.firstOrNull { it.id == screen.id } }
    if (original == null && screen.kind == null) return TemplatePicker(screen, s)
    if (original != null && original.kind == "events") {
        val catId = original.id
        LaunchedEffect(catId) { Nav.replace(Screen.CategoryEdit(catId)) }
        return
    }
    var name by remember { mutableStateOf(original?.name ?: "") }
    val kind = original?.kind ?: "mark"
    val items = remember { mutableStateListOf<CalTabs.DraftItem>().apply { addAll(original?.items.orEmpty().map { CalTabs.DraftItem(it.id, it.name, it.rest) }) } }
    // 찍을 것은 예전에 그렇게 만든 달력에서만 고친다(새 달력은 원 하나)
    val hadItems = original?.items?.isNotEmpty() == true
    var who by remember { mutableStateOf(original?.who ?: "each") }
    var busy by remember { mutableStateOf(original?.busy ?: false) }
    var confirmDelete by remember { mutableStateOf(false) }
    var confirmLost by remember { mutableStateOf(false) }
    /** 방금 추가해 커서를 둘 '찍을 것' */
    var focusItem by remember { mutableStateOf<String?>(null) }
    // 서버가 받는 id 모양(categories·events 와 같은 글자)
    val newId = remember { Dates.newId() }
    val id = original?.id ?: newId
    val draft = CalTabs.clean(tabs, id, name.ifBlank { if (kind == "period") "생리" else "" }, kind, items.toList(), who, busy, original?.hidden ?: false)
    // 없앤 '찍을 것'에 찍어 둔 날은 같이 지워진다
    val gone = original?.items.orEmpty().filter { o -> draft != null && draft.items.none { it.id == o.id } }
    val lost = if (original == null) 0 else gone.sumOf { CalTabs.allDays(members, CalTabs.itemKey(original.id, it.id)).size }
    fun save() {
        val tab = draft ?: return
        Repo.saveCalTab(tab)
        // 달력 화면에서 새로 만든 달력은 바로 연다
        if (original == null && screen.open) Nav.calTab = tab.id
        Nav.pop()
    }
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { if (original == null) focus.requestFocus() }
    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding()) {
        TopBar({ Nav.pop() }, title = if (original == null) "체크 달력" else "달력 고치기") {
            if (original != null) Text("지우기", style = T.label, color = p.red, modifier = Modifier.clip(RoundedCornerShape(999.dp)).clickable { confirmDelete = true }.padding(10.dp))
        }
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 24.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                ColorBar(categoryColor(draft?.color ?: original?.color ?: "gray", p.dark), 24.dp, 5.dp)
                val big = T.sans(26.sp, FontWeight.ExtraBold)
                BasicTextField(
                    name, { name = it.take(CalTabs.NAME_MAX) },
                    textStyle = big.copy(color = p.ink), cursorBrush = SolidColor(p.ink), singleLine = true,
                    modifier = Modifier.weight(1f).padding(vertical = 10.dp).focusRequester(focus),
                    decorationBox = { inner -> Box { if (name.isEmpty()) Text(if (kind == "period") "생리" else "이름 (예: 출근, 운동)", style = big, color = p.faint, maxLines = 1); inner() } },
                )
            }
            if (kind == "period") {
                Text(if (alone) "시작한 날을 넣으면 다음 예정일과 배란일·가임기를 원으로 보여 줘요." else "시작한 날을 넣으면 다음 예정일과 배란일·가임기를 원으로 보여 줘요. 두 사람이 한 기록을 같이 봐요.", style = T.small, color = p.muted)
            } else {
                if (!hadItems) Text("날짜를 두 번 누르면 날짜 아래에 원 하나가 찍혀요. 출근·운동·약처럼 했는지만 적을 때 좋아요.", style = T.small, color = p.muted)
                if (hadItems) SectionLabel("찍을 것", Modifier.padding(top = 6.dp))
                if (hadItems) Column {
                    items.forEachIndexed { i, item ->
                        key(item.id) {
                            val fr = remember { FocusRequester() }
                            LaunchedEffect(focusItem) { if (focusItem == item.id) { fr.requestFocus(); focusItem = null } }
                            Row(Modifier.fillMaxWidth().heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                Box(Modifier.size(10.dp).clip(CircleShape).background(categoryColor(draft?.items?.firstOrNull { it.id == item.id }?.color ?: "gray", p.dark)))
                                BasicTextField(
                                    item.name, { items[i] = item.copy(name = it.take(CalTabs.ITEM_NAME_MAX)) },
                                    textStyle = T.body.copy(color = p.ink), cursorBrush = SolidColor(p.ink), singleLine = true,
                                    modifier = Modifier.weight(1f).padding(vertical = 8.dp).focusRequester(fr),
                                    decorationBox = { inner -> Box { if (item.name.isEmpty()) Text("이름 (예: 주간, 야간)", style = T.body, color = p.faint, maxLines = 1); inner() } },
                                )
                                if (busy && !alone) Chip("쉬는 날", item.rest) { items[i] = item.copy(rest = !item.rest) }
                                IconBtn(Ic.close, "${item.name.ifEmpty { "찍을 것" }} 없애기", tint = p.muted, size = 16.dp) { items.removeAt(i) }
                            }
                            Divider()
                        }
                    }
                    if (items.size < CalTabs.ITEM_MAX) Row(
                        Modifier.fillMaxWidth().heightIn(min = 48.dp).clip(RoundedCornerShape(8.dp)).clickable(role = Role.Button) {
                            val next = CalTabs.newItemId(items.map { it.id })
                            items += CalTabs.DraftItem(next, "")
                            focusItem = next
                        },
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Icon(Ic.plus, null, tint = p.ink, modifier = Modifier.size(13.dp))
                        Text("찍을 것 추가", style = T.sans(15.sp, FontWeight.Bold))
                    }
                }
                if (hadItems) Text(
                    if (items.isEmpty()) "비워 두면 달력 이름 한 가지로 찍어요." else "하루에 하나씩, 색이 다른 원으로 찍혀요.",
                    style = T.small, color = p.muted,
                )
                if (!alone) {
                    SectionLabel("누구 기록", Modifier.padding(top = 6.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Chip("각자", who != "together") { who = "each" }
                        Chip("함께", who == "together") { who = "together" }
                    }
                    Text(if (who == "together") "함께는 누가 넣든 한 기록을 같이 써요." else "각자는 이름으로 나눠 보여요. 상대 것도 넣고 뺄 수 있어요.", style = T.small, color = p.muted)
                    Row(
                        Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(top = 6.dp).clip(RoundedCornerShape(8.dp)).clickable(role = Role.Switch) { busy = !busy },
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text("쉬는 날 찾기에 쓰기", style = T.body)
                            Text("넣은 날을 바쁜 날로 봐요", style = T.small, color = p.muted)
                        }
                        BwSwitch(busy) { busy = it }
                    }
                    if (busy && items.isNotEmpty()) Text("찍을 것 가운데 비번처럼 쉬는 날이 있으면 '쉬는 날'을 눌러 주세요.", style = T.small, color = p.muted)
                }
            }
            Spacer(Modifier.height(8.dp))
        }
        Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 12.dp)) {
            BigButton("저장", modifier = Modifier.fillMaxWidth(), enabled = draft != null) { if (lost > 0) confirmLost = true else save() }
        }
    }
    if (confirmLost) AlertDialog(
        onDismissRequest = { confirmLost = false }, containerColor = p.bg,
        title = { Text("찍어 둔 날도 지워져요", style = T.sans(18.sp, FontWeight.Bold)) },
        text = { Text("없애는 ${gone.joinToString("·") { "'${it.name}'" }}에 찍어 둔 ${lost}일도 같이 지워져요.", style = T.body, color = p.muted) },
        confirmButton = { TextButton({ confirmLost = false; save() }) { Text("저장", style = T.label, color = p.red) } },
        dismissButton = { TextButton({ confirmLost = false }) { Text("취소", style = T.label, color = p.muted) } },
    )
    if (confirmDelete && original != null) {
        val n = CalTabs.slots(original).flatMap { CalTabs.allDays(members, it.key) }.toSet().size
        AlertDialog(
            onDismissRequest = { confirmDelete = false }, containerColor = p.bg,
            title = { Text("'${original.name}' 달력을 지울까요?", style = T.sans(18.sp, FontWeight.Bold)) },
            text = { if (n > 0) Text("넣어 둔 ${n}일도 모두 지워지고 되돌릴 수 없어요.", style = T.body, color = p.muted) },
            confirmButton = { TextButton({ confirmDelete = false; Repo.deleteCalTab(original.id); Nav.pop() }) { Text("지우기", style = T.label, color = p.red) } },
            dismissButton = { TextButton({ confirmDelete = false }) { Text("취소", style = T.label, color = p.muted) } },
        )
    }
}
