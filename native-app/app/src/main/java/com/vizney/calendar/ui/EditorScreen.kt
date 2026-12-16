package com.vizney.calendar.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDefaults
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.TimePickerDefaults
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.vizney.calendar.data.Repo
import com.vizney.calendar.domain.CalEvent
import com.vizney.calendar.domain.ChecklistItem
import com.vizney.calendar.domain.Dates
import com.vizney.calendar.domain.fillFrom
import com.vizney.calendar.domain.Labels
import com.vizney.calendar.domain.Lunar
import com.vizney.calendar.ui.theme.LocalPalette
import com.vizney.calendar.ui.theme.T
import com.vizney.calendar.ui.theme.categoryColor
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneOffset

private fun plusHour(t: String): String {
    val x = LocalTime.parse(t)
    return if (x.hour >= 23) "23:59" else x.plusHours(1).toString().take(5)
}

private fun defaultStart(date: String): String {
    if (date != Dates.today()) return "10:00"
    val now = LocalTime.parse(Dates.nowTime())
    return if (now.hour >= 23) "23:00" else "%02d:00".format(now.hour + 1)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EditorScreen(screen: Screen.Editor) {
    val p = LocalPalette.current
    val snap by Repo.data.collectAsState()
    val s = snap ?: return
    val original = screen.id?.let { s.events[it] }
    val initial = remember(screen) {
        val date = screen.date ?: Nav.selected
        val src = screen.copyOf?.let { s.events[it] }
        when {
            original != null -> original
            src != null -> {
                val span = Dates.diffDays(src.endDate, src.startDate)
                src.copy(
                    id = Dates.newId(), startDate = date, endDate = Dates.addDays(date, span),
                    checklist = src.checklist.map { it.copy(id = Dates.newId(), done = false, doneBy = null) },
                    lunarMonth = null, lunarDay = null, lunarLeap = false, createdBy = null, createdAt = "", updatedBy = null, updatedAt = "",
                )
            }
            else -> {
                val st = defaultStart(date)
                val base = CalEvent(id = Dates.newId(), title = screen.title.orEmpty(), memo = screen.memo.orEmpty(), categoryId = screen.categoryId?.takeIf { s.categories[it]?.isTodo == false } ?: s.defaultCategoryId, startDate = date, endDate = date, startTime = st, endTime = plusHour(st))
                // 기념일 화면의 '사귄 날 넣기'·'생일 넣기': 하루 종일, 매년, 기념일 켜고 종류까지
                if (screen.annKind == null) base
                else base.copy(startTime = null, endTime = null, repeat = "yearly", isAnniversary = true, annKind = screen.annKind, annFor = if (screen.annKind == "birthday") s.userId else null)
            }
        }
    }
    var e by remember(screen) { mutableStateOf(initial) }
    var checkDraft by remember { mutableStateOf("") }
    var titleFocused by remember { mutableStateOf(false) }
    var picker by remember { mutableStateOf<String?>(null) } // startDate | endDate | startTime | endTime
    val isNew = original == null
    // 자동 입력(문자·캡처를 AI 로 읽어 채우기): 공유로 받았으면 바로 연다
    var capOpen by remember(screen) { mutableStateOf(isNew && screen.capture != null) }
    // 기념일을 고르며 반복을 매년으로 바꿨는지(다른 D-day 를 고르면 되돌리려고)
    var autoYearly by remember(screen) { mutableStateOf(false) }
    var aiNote by remember(screen) { mutableStateOf("") }
    val titles = remember(s.events) { s.events.values.map { it.title }.filter { it.isNotBlank() }.groupingBy { it }.eachCount().entries.sortedByDescending { it.value }.map { it.key } }
    val suggestions = if (titleFocused && e.title.length >= 1) titles.filter { it != e.title && it.contains(e.title) }.take(5) else emptyList()

    fun setStartDate(d: String) {
        val span = Dates.diffDays(e.endDate, e.startDate)
        e = e.copy(startDate = d, endDate = Dates.addDays(d, maxOf(0, span)))
    }

    fun save() {
        if (e.title.isBlank()) { Repo.emitError("제목을 적어 주세요."); return }
        var out = e.copy(title = e.title.trim(), memo = e.memo.trim())
        if (out.endDate < out.startDate) out = out.copy(endDate = out.startDate)
        if (out.startTime != null && out.startDate == out.endDate && (out.endTime ?: "") < out.startTime!!) out = out.copy(endTime = plusHour(out.startTime!!))
        if (out.repeat != "weekly") out = out.copy(repeatDays = emptyList())
        out = out.copy(checklist = out.checklist.map { it.copy(text = it.text.trim()) }.filter { it.text.isNotEmpty() })
        if (checkDraft.isNotBlank()) out = out.copy(checklist = out.checklist + ChecklistItem(Dates.newId(), checkDraft.trim()))
        if (out.repeat == "lunar_yearly" && (original?.startDate != out.startDate)) out = out.copy(lunarMonth = null, lunarDay = null)
        Repo.saveEvent(Lunar.withLunar(out))
        if (isNew) Nav.goHome(out.startDate) else Nav.pop()
    }

    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding()) {
        TopBar({ Nav.pop() }, title = if (screen.copyOf != null) "일정 복사" else if (isNew) "새 일정" else "일정 고치기") {
            if (!isNew && original != null) {
                // 확인 창 없이 바로 지우고, 달력 아래 '되돌리기'로 살린다
                Text(
                    "삭제", style = T.label, color = p.red,
                    modifier = Modifier.clip(RoundedCornerShape(999.dp)).clickable(role = Role.Button) {
                        Repo.deleteEventUndoable(original.id); Nav.goHome(screen.date ?: original.startDate)
                    }.padding(horizontal = 14.dp, vertical = 10.dp),
                )
            }
        }
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 24.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                BasicTextField(
                    e.title, { e = e.copy(title = it.take(200)) },
                    textStyle = T.sans(28.sp, FontWeight.ExtraBold, (-0.02).em).copy(color = p.ink),
                    cursorBrush = SolidColor(p.ink),
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                    modifier = Modifier.weight(1f).padding(vertical = 10.dp).onFocusChanged { titleFocused = it.isFocused },
                    decorationBox = { inner -> Box { if (e.title.isEmpty()) Text("제목", style = T.sans(28.sp, FontWeight.ExtraBold), color = p.faint); inner() } },
                )
                // 자동 입력: 새 일정이고 아직 제목을 안 썼을 때만 제목 줄 오른쪽에
                if (isNew && screen.copyOf == null && e.title.isEmpty()) {
                    Box(
                        Modifier.size(38.dp).clip(CircleShape).background(p.soft)
                            .clickable(role = Role.Button, onClickLabel = "자동 입력") { capOpen = true },
                        contentAlignment = Alignment.Center,
                    ) { Icon(Ic.sparkle, "자동 입력", tint = p.ink, modifier = Modifier.size(20.dp)) }
                }
            }
            if (aiNote.isNotEmpty()) Text(aiNote, style = T.small, color = p.muted, modifier = Modifier.padding(bottom = 8.dp))
            if (suggestions.isNotEmpty()) {
                Row(Modifier.horizontalScroll(rememberScrollState()).padding(bottom = 8.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    for (t in suggestions) Chip(t, false) { e = e.copy(title = t) }
                }
            }
            // 카테고리
            Row(Modifier.horizontalScroll(rememberScrollState()).padding(vertical = 6.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                for (c in s.sortedCategories.filter { !it.isTodo || it.id == e.categoryId }) {
                    val on = e.categoryId == c.id
                    Row(
                        Modifier.height(36.dp).clip(RoundedCornerShape(999.dp))
                            .then(if (on) Modifier.background(p.ink) else Modifier.border(1.dp, p.line, RoundedCornerShape(999.dp)))
                            .clickable(role = Role.RadioButton) { e = e.copy(categoryId = c.id) }.padding(horizontal = 12.dp),
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        ColorBar(categoryColor(c.color, p.dark), 12.dp, 4.dp)
                        Text(c.name, style = T.sans(13.sp, FontWeight.Bold), color = if (on) p.onInk else p.ink)
                    }
                }
            }
            Spacer(Modifier.height(10.dp))
            Divider()
            // 하루 종일
            Row(Modifier.fillMaxWidth().height(56.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Ic.clock, null, tint = p.ink, modifier = Modifier.size(20.dp))
                Spacer(Modifier.width(14.dp))
                Text("하루 종일", style = T.body, modifier = Modifier.weight(1f))
                BwSwitch(e.startTime == null) { allDay ->
                    e = if (allDay) e.copy(startTime = null, endTime = null) else defaultStart(e.startDate).let { st -> e.copy(startTime = st, endTime = plusHour(st)) }
                }
            }
            WhenRow("시작", e.startDate, e.startTime, onDate = { picker = "startDate" }, onTime = { picker = "startTime" })
            WhenRow("끝", e.endDate, e.endTime, onDate = { picker = "endDate" }, onTime = { picker = "endTime" })
            Spacer(Modifier.height(6.dp))
            Divider()
            // 반복
            Row(Modifier.fillMaxWidth().padding(top = 14.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Ic.repeat, null, tint = p.ink, modifier = Modifier.size(20.dp))
                Spacer(Modifier.width(14.dp))
                Text("반복", style = T.body)
            }
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                for ((k, label) in Labels.REPEAT) Chip(label, e.repeat == k) { e = e.copy(repeat = k) }
            }
            if (e.repeat == "weekly") {
                val days = e.repeatDays.ifEmpty { listOf(Dates.weekday(e.startDate)) }
                Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Dates.WEEKDAYS.forEachIndexed { i, w ->
                        val on = i in days
                        Box(
                            Modifier.size(38.dp).clip(CircleShape).then(if (on) Modifier.background(p.ink) else Modifier.border(1.dp, p.line, CircleShape))
                                .clickable(role = Role.Checkbox) { e = e.copy(repeatDays = if (on) (days - i) else (days + i).sorted()) },
                            contentAlignment = Alignment.Center,
                        ) { Text(w, style = T.sans(13.sp, FontWeight.Bold), color = if (on) p.onInk else if (i == 0) p.red else p.ink) }
                    }
                }
            }
            if (e.repeat == "lunar_yearly") {
                val l = Lunar.withLunar(e.copy(lunarMonth = null, lunarDay = null))
                if (l.lunarMonth != null && l.lunarDay != null) Text("매년 " + Lunar.format(l.lunarMonth, l.lunarDay, l.lunarLeap), style = T.small, color = p.muted, modifier = Modifier.padding(top = 8.dp))
            }
            Spacer(Modifier.height(8.dp))
            // D-day: 기다리는 날(★)과 기념일(♥)을 반복 줄처럼 한 줄에서 고른다. 달력 위 띠에 남은 날이 보인다
            Row(Modifier.fillMaxWidth().padding(top = 14.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Ic.starLine, null, tint = p.ink, modifier = Modifier.size(20.dp))
                Spacer(Modifier.width(14.dp))
                Column(Modifier.weight(1f)) {
                    Text("D-day", style = T.body)
                    Text(if (e.isAnniversary) "기념일은 2주 전에 일정 제안, 당일에 축하 알림이 와요" else "달력 위에 남은 날이 보여요", style = T.small, color = p.muted)
                }
            }
            val dday = if (e.isAnniversary) "ann" else if (e.starred) "star" else "none"
            Row(Modifier.padding(bottom = 10.dp).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Chip("안 함", dday == "none") { e = e.copy(isAnniversary = false, starred = false, repeat = if (autoYearly && e.repeat == "yearly") "none" else e.repeat); autoYearly = false }
                Chip("기다리는 날", dday == "star", Ic.star) { e = e.copy(isAnniversary = false, starred = true, repeat = if (autoYearly && e.repeat == "yearly") "none" else e.repeat); autoYearly = false }
                Chip("기념일", dday == "ann", Ic.heart) {
                    // 기념일은 보통 매년 돌아온다: 반복이 없으면 매년으로(다른 걸 고르면 되돌린다)
                    if (!e.isAnniversary) { autoYearly = e.repeat == "none"; e = e.copy(isAnniversary = true, starred = false, repeat = if (e.repeat == "none") "yearly" else e.repeat) }
                }
            }
            if (e.isAnniversary) {
                // 기념일 종류: 사귄 날이면 100일 단위로 세고, 생일이면 누구 생일인지
                Row(Modifier.padding(start = 34.dp, bottom = 10.dp).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    for ((k, label) in com.vizney.calendar.domain.Labels.ANN_KIND) {
                        Chip(label, (e.annKind ?: "other") == k) {
                            e = e.copy(annKind = k, annFor = if (k == "birthday") e.annFor else null, countDays = if (k == "dating") e.countDays else null)
                        }
                    }
                }
                if (e.annKind == "birthday") {
                    Row(Modifier.padding(start = 34.dp, bottom = 10.dp), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text("누구 생일", style = T.small, color = p.muted, modifier = Modifier.padding(end = 4.dp))
                        for (m in s.members.values.sortedBy { it.role }) {
                            Chip(m.name.ifBlank { "이름 없음" }, e.annFor == m.userId) { e = e.copy(annFor = if (e.annFor == m.userId) null else m.userId) }
                        }
                    }
                }
                if (e.annKind == "dating" || e.countDays == true) {
                    val ctx = remember(s.events) { com.vizney.calendar.domain.Anniversaries.context(s.events.values) }
                    Row(Modifier.fillMaxWidth().padding(start = 34.dp).height(56.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text("100일 단위로 세기", style = T.body)
                            Text("100일을 챙긴 일정이 있으면 저절로 켜지고, 결혼하면 꺼져요", style = T.small, color = p.muted)
                        }
                        BwSwitch(com.vizney.calendar.domain.Anniversaries.countsDays(e, ctx)) { e = e.copy(countDays = it) }
                    }
                }
            }
            Divider()
            // 메모
            Row(Modifier.padding(top = 14.dp), verticalAlignment = Alignment.Top) {
                Icon(Ic.note, null, tint = p.ink, modifier = Modifier.padding(top = 2.dp).size(20.dp))
                Spacer(Modifier.width(14.dp))
                BasicTextField(
                    e.memo, { e = e.copy(memo = it.take(5000)) },
                    textStyle = T.body.copy(color = p.ink, lineHeight = 22.sp),
                    cursorBrush = SolidColor(p.ink),
                    modifier = Modifier.weight(1f).heightIn(min = 44.dp),
                    decorationBox = { inner -> Box { if (e.memo.isEmpty()) Text("메모", style = T.body, color = p.muted); inner() } },
                )
            }
            // 준비물
            Row(Modifier.padding(top = 10.dp), verticalAlignment = Alignment.Top) {
                Icon(Ic.list, null, tint = p.ink, modifier = Modifier.padding(top = 12.dp).size(20.dp))
                Spacer(Modifier.width(14.dp))
                Column(Modifier.weight(1f)) {
                    for (c in e.checklist) {
                        Row(Modifier.heightIn(min = 44.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            CheckBox(c.done) { e = e.copy(checklist = e.checklist.map { if (it.id == c.id) it.copy(done = !it.done, doneBy = if (!it.done) Repo.myId else null) else it }) }
                            // 글자를 누르면 바로 고친다 (비우면 저장할 때 빠진다)
                            BasicTextField(
                                c.text, { v -> e = e.copy(checklist = e.checklist.map { if (it.id == c.id) it.copy(text = v.take(200)) else it }) },
                                singleLine = true,
                                textStyle = T.body.copy(color = p.ink),
                                cursorBrush = SolidColor(p.ink),
                                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                                modifier = Modifier.weight(1f).padding(vertical = 10.dp),
                            )
                            IconBtn(Ic.close, "빼기", tint = p.muted, size = 18.dp) { e = e.copy(checklist = e.checklist.filterNot { it.id == c.id }) }
                        }
                    }
                    BasicTextField(
                        checkDraft, { checkDraft = it.take(200) },
                        singleLine = true,
                        textStyle = T.body.copy(color = p.ink),
                        cursorBrush = SolidColor(p.ink),
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                        keyboardActions = KeyboardActions(onDone = {
                            if (checkDraft.isNotBlank()) { e = e.copy(checklist = e.checklist + ChecklistItem(Dates.newId(), checkDraft.trim())); checkDraft = "" }
                        }),
                        modifier = Modifier.fillMaxWidth().heightIn(min = 44.dp).padding(vertical = 12.dp),
                        decorationBox = { inner -> Box { if (checkDraft.isEmpty()) Text("준비물·할 일 추가", style = T.body, color = p.muted); inner() } },
                    )
                }
            }
            Spacer(Modifier.height(24.dp))
        }
        Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            BigButton("취소", filled = false, modifier = Modifier.weight(1f)) { Nav.pop() }
            BigButton("저장", modifier = Modifier.weight(2f)) { save() }
        }
    }

    if (capOpen) {
        CaptureSheet(
            initial = screen.capture,
            onPick = { d, note ->
                capOpen = false
                e = e.fillFrom(d) { id -> s.categories[id]?.isTodo == false }
                aiNote = if (note.isNotBlank()) "자동으로 채웠어요. $note" else "자동으로 채웠어요. 확인하고 저장해 주세요."
            },
            onClose = { capOpen = false },
        )
    }

    when (picker) {
        "startDate", "endDate" -> {
            val cur = if (picker == "startDate") e.startDate else e.endDate
            val state = rememberDatePickerState(initialSelectedDateMillis = LocalDate.parse(cur).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli())
            DatePickerDialog(
                onDismissRequest = { picker = null },
                confirmButton = {
                    TextButton({
                        state.selectedDateMillis?.let { ms ->
                            val d = Instant.ofEpochMilli(ms).atZone(ZoneOffset.UTC).toLocalDate().toString()
                            if (picker == "startDate") setStartDate(d) else e = e.copy(endDate = if (d < e.startDate) e.startDate else d)
                        }
                        picker = null
                    }) { Text("확인", style = T.label, color = p.ink) }
                },
                dismissButton = { TextButton({ picker = null }) { Text("취소", style = T.label, color = p.muted) } },
                colors = DatePickerDefaults.colors(containerColor = p.bg),
            ) {
                DatePicker(
                    state,
                    colors = DatePickerDefaults.colors(
                        containerColor = p.bg, selectedDayContainerColor = p.ink, selectedDayContentColor = p.onInk,
                        todayDateBorderColor = p.ink, todayContentColor = p.ink, selectedYearContainerColor = p.ink, selectedYearContentColor = p.onInk,
                    ),
                )
            }
        }
        "startTime", "endTime" -> {
            val cur = LocalTime.parse((if (picker == "startTime") e.startTime else e.endTime) ?: "10:00")
            val state = rememberTimePickerState(cur.hour, cur.minute, is24Hour = false)
            AlertDialog(
                onDismissRequest = { picker = null },
                containerColor = p.bg,
                confirmButton = {
                    TextButton({
                        val t = "%02d:%02d".format(state.hour, state.minute)
                        e = if (picker == "startTime") {
                            val dur = if (e.startTime != null && e.endTime != null && e.startDate == e.endDate) Dates.toMin(e.endTime!!) - Dates.toMin(e.startTime!!) else 60
                            val endMin = (Dates.toMin(t) + maxOf(dur, 0)).coerceAtMost(23 * 60 + 59)
                            e.copy(startTime = t, endTime = if (e.startDate == e.endDate) "%02d:%02d".format(endMin / 60, endMin % 60) else e.endTime)
                        } else e.copy(endTime = t)
                        picker = null
                    }) { Text("확인", style = T.label, color = p.ink) }
                },
                dismissButton = { TextButton({ picker = null }) { Text("취소", style = T.label, color = p.muted) } },
                text = {
                    TimePicker(
                        state,
                        colors = TimePickerDefaults.colors(
                            clockDialColor = p.soft, selectorColor = p.ink, containerColor = p.bg,
                            periodSelectorSelectedContainerColor = p.ink, periodSelectorSelectedContentColor = p.onInk,
                            timeSelectorSelectedContainerColor = p.ink, timeSelectorSelectedContentColor = p.onInk,
                            timeSelectorUnselectedContainerColor = p.soft, timeSelectorUnselectedContentColor = p.ink,
                        ),
                    )
                },
            )
        }
    }
}

@Composable
private fun WhenRow(label: String, date: String, time: String?, onDate: () -> Unit, onTime: () -> Unit) {
    val p = LocalPalette.current
    Row(Modifier.fillMaxWidth().height(52.dp), verticalAlignment = Alignment.CenterVertically) {
        Spacer(Modifier.width(34.dp))
        Text(label, style = T.body, color = p.muted, modifier = Modifier.width(44.dp))
        Text(
            Dates.formatDay(date, withYear = date.take(4) != Dates.today().take(4)), style = T.sans(16.sp, FontWeight.Bold),
            modifier = Modifier.clip(RoundedCornerShape(8.dp)).clickable(onClick = onDate).padding(horizontal = 6.dp, vertical = 8.dp),
        )
        Spacer(Modifier.weight(1f))
        if (time != null) Text(
            Dates.formatTime(time), style = T.sans(16.sp, FontWeight.Bold),
            modifier = Modifier.clip(RoundedCornerShape(8.dp)).clickable(onClick = onTime).padding(horizontal = 6.dp, vertical = 8.dp),
        )
    }
}

@Composable
fun Chip(text: String, on: Boolean, icon: androidx.compose.ui.graphics.vector.ImageVector? = null, onClick: () -> Unit) {
    val p = LocalPalette.current
    Row(
        Modifier.height(36.dp).clip(RoundedCornerShape(999.dp))
            .then(if (on) Modifier.background(p.ink) else Modifier.border(1.dp, p.line, RoundedCornerShape(999.dp)))
            .clickable(role = Role.RadioButton, onClick = onClick).padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        if (icon != null) Icon(icon, null, tint = if (on) p.onInk else p.ink, modifier = Modifier.size(12.dp))
        Text(text, style = T.sans(13.sp, FontWeight.Bold), color = if (on) p.onInk else p.ink)
    }
}

@Composable
fun BwSwitch(checked: Boolean, onChange: (Boolean) -> Unit) {
    val p = LocalPalette.current
    Switch(
        checked = checked, onCheckedChange = onChange,
        colors = SwitchDefaults.colors(checkedTrackColor = p.ink, checkedThumbColor = p.onInk, checkedBorderColor = p.ink, uncheckedTrackColor = p.soft, uncheckedBorderColor = p.faint, uncheckedThumbColor = p.faint),
    )
}
