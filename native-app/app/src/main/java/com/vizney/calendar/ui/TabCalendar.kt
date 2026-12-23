package com.vizney.calendar.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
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
import com.vizney.calendar.ui.theme.LocalPalette
import com.vizney.calendar.ui.theme.T
import com.vizney.calendar.ui.theme.categoryColor
import java.time.YearMonth
import kotlin.math.abs

// 탭 달력(출근·생리·직접 만든 달력)의 탭 줄과 아래 칸, 만들기 화면, 날짜 스티커 창.
// 달력 칸과 막대는 CalendarScreen 의 MonthGrid 가 일정과 같은 방식으로 그린다. 웹 components/TabCalendar.tsx 와 같은 문구.

/** 달력 위 탭: 일정 · 출근 · 생리 … 너비를 똑같이 나누고, 많으면 옆으로 넘긴다 */
@Composable
fun CalTabBar(tabs: List<CalTab>, value: String, onChange: (String) -> Unit) {
    val p = LocalPalette.current
    val all = listOf("" to "일정") + tabs.map { it.id to it.name }
    val scroll = all.size > 4
    Row(
        Modifier.padding(start = 16.dp, end = 16.dp, top = 2.dp, bottom = 6.dp).fillMaxWidth()
            .clip(RoundedCornerShape(11.dp)).background(p.soft)
            .then(if (scroll) Modifier.horizontalScroll(rememberScrollState()) else Modifier).padding(3.dp),
    ) {
        for ((id, name) in all) {
            val on = id == value
            Box(
                (if (scroll) Modifier.widthIn(min = 72.dp) else Modifier.weight(1f)).height(34.dp).clip(RoundedCornerShape(8.dp))
                    .then(if (on) Modifier.background(p.raised).border(1.dp, p.line, RoundedCornerShape(8.dp)) else Modifier)
                    .clickable(role = Role.Tab) { onChange(id) }.semantics { selected = on }.padding(horizontal = 10.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(name, style = T.sans(14.sp, if (on) FontWeight.Bold else FontWeight.Medium), color = if (on) p.ink else p.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

/** 탭 달력 아래 칸의 틀: 날짜 + 한 마디 */
@Composable
private fun TabPanel(date: String, sub: String, content: @Composable ColumnScope.() -> Unit) {
    val p = LocalPalette.current
    Column(Modifier.fillMaxWidth().background(p.bg)) {
        Divider()
        Column(Modifier.padding(start = 20.dp, end = 20.dp, top = 12.dp, bottom = 12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(Dates.formatDay(date), style = T.sans(17.sp, FontWeight.Bold), maxLines = 1, softWrap = false)
                Text(sub, style = T.sans(13.sp), color = p.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            content()
        }
    }
}

@Composable
private fun PanelChip(text: String, on: Boolean = false, danger: Boolean = false, before: ImageVector? = null, after: ImageVector? = null, onClick: () -> Unit) {
    val p = LocalPalette.current
    val shape = RoundedCornerShape(999.dp)
    val ink = if (on) p.onInk else if (danger) p.red else p.ink
    Row(
        Modifier.heightIn(min = 40.dp).clip(shape).then(if (on) Modifier.background(p.ink) else Modifier.border(1.dp, p.line, shape))
            .clickable(role = Role.Button, onClick = onClick).padding(horizontal = 15.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (before != null) Icon(before, null, tint = ink, modifier = Modifier.size(13.dp))
        Text(text, style = T.sans(14.sp, FontWeight.Bold), color = ink, maxLines = 1)
        if (after != null) Icon(after, "빼기", tint = ink, modifier = Modifier.size(13.dp))
    }
}

/** 날짜를 모으는 달력의 아래 칸: 고른 날에 누구 것이 있는지, 넣고 빼는 칩(상대 것도) */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun MarkPanel(tab: CalTab, date: String, month: YearMonth, s: Snapshot, alone: Boolean) {
    val p = LocalPalette.current
    val people = listOfNotNull(s.me, s.partner.takeIf { !alone })
    val counts = people.map { m -> m to CalTabs.days(m, tab.id).count { it.startsWith(month.toString()) } }.filter { it.second > 0 }
    val sub = if (counts.size > 1) counts.joinToString(" · ") { "${it.first.name} ${it.second}일" } else counts.firstOrNull()?.let { "이 달 ${it.second}일" }.orEmpty()
    TabPanel(date, sub) {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            for (m in people) {
                val on = date in CalTabs.days(m, tab.id)
                val name = if (alone) tab.name else m.name.trim().ifEmpty { "상대방" }
                PanelChip(name, on, before = if (on) null else Ic.plus, after = if (on) Ic.close else null) {
                    val list = listOf(date)
                    Repo.setCalDays(tab.id, add = if (on) emptyList() else list, remove = if (on) list else emptyList(), partner = m.userId != s.userId)
                }
            }
        }
        Text("날짜를 누르면 ${if (alone) "" else "내 것이 "}들어가고, 다시 누르면 빠져요.", style = T.small, color = p.muted)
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
        if (sum == null) {
            Text("시작한 날을 고르고 단추를 누르면 끝나는 날까지 채워져요. 지난 기록도 넣을수록 예정일이 잘 맞아요.", style = T.small, color = p.muted)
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

/** 탭 달력 만들기·이름 바꾸기·지우기(설정 → 탭 달력) */
@Composable
fun CalTabEditScreen(screen: Screen.CalTabEdit) {
    val p = LocalPalette.current
    val snap by Repo.data.collectAsState()
    val s = snap ?: return
    val tabs = s.calTabs
    val original = remember(screen.id) { tabs.firstOrNull { it.id == screen.id } }
    var name by remember { mutableStateOf(original?.name ?: "") }
    var kind by remember { mutableStateOf(original?.kind ?: "mark") }
    var confirmDelete by remember { mutableStateOf(false) }
    // 서버가 받는 id 모양(categories·events 와 같은 글자)
    val id = remember { Dates.newId() }
    val clean = name.trim().ifEmpty { if (kind == "period") "생리" else "" }.take(CalTabs.NAME_MAX)
    val color = original?.color ?: CalTabs.new(tabs, clean, kind, id).color
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { if (original == null) focus.requestFocus() }
    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding()) {
        TopBar({ Nav.pop() }, title = if (original == null) "새 달력" else "달력") {
            if (original != null) Text("지우기", style = T.label, color = p.red, modifier = Modifier.clip(RoundedCornerShape(999.dp)).clickable { confirmDelete = true }.padding(10.dp))
        }
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 24.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                ColorBar(categoryColor(color, p.dark), 24.dp, 5.dp)
                val big = T.sans(26.sp, FontWeight.ExtraBold)
                BasicTextField(
                    name, { name = it.take(CalTabs.NAME_MAX) },
                    textStyle = big.copy(color = p.ink), cursorBrush = SolidColor(p.ink), singleLine = true,
                    modifier = Modifier.weight(1f).padding(vertical = 10.dp).focusRequester(focus),
                    decorationBox = { inner -> Box { if (name.isEmpty()) Text(if (kind == "period") "생리" else "이름 (예: 출근, 수영)", style = big, color = p.faint, maxLines = 1); inner() } },
                )
            }
            if (original == null && tabs.none { it.kind == "period" }) Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Chip("날짜 모으기", kind == "mark") { kind = "mark" }
                Chip("생리", kind == "period") { kind = "period" }
            }
            Text(
                if (kind == "period") "시작한 날을 넣으면 다음 예정일과 배란일·가임기를 보여 줘요." else "되풀이되는 날을 일정과 따로 모아 보는 달력이에요. 일정 달력에는 보이지 않아요.",
                style = T.small, color = p.muted,
            )
            Spacer(Modifier.height(8.dp))
        }
        Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 12.dp)) {
            BigButton("저장", modifier = Modifier.fillMaxWidth(), enabled = clean.isNotEmpty()) {
                Repo.saveCalTab(original?.copy(name = clean) ?: CalTabs.new(tabs, clean, kind, id))
                Nav.pop()
            }
        }
    }
    if (confirmDelete && original != null) {
        val n = CalTabs.allDays(s.members.values, original.id).size
        AlertDialog(
            onDismissRequest = { confirmDelete = false }, containerColor = p.bg,
            title = { Text("'${original.name}' 달력을 지울까요?", style = T.sans(18.sp, FontWeight.Bold)) },
            text = { if (n > 0) Text("넣어 둔 ${n}일도 모두 지워지고 되돌릴 수 없어요.", style = T.body, color = p.muted) },
            confirmButton = { TextButton({ confirmDelete = false; Repo.deleteCalTab(original.id); Nav.pop() }) { Text("지우기", style = T.label, color = p.red) } },
            dismissButton = { TextButton({ confirmDelete = false }) { Text("취소", style = T.label, color = p.muted) } },
        )
    }
}
