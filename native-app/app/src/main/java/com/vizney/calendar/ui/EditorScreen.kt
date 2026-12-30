package com.vizney.calendar.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.selection.toggleable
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
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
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
import com.vizney.calendar.domain.Anniversaries
import com.vizney.calendar.domain.CalEvent
import com.vizney.calendar.domain.ChecklistItem
import com.vizney.calendar.domain.Dates
import com.vizney.calendar.domain.fillFrom
import com.vizney.calendar.domain.Labels
import com.vizney.calendar.domain.Lunar
import com.vizney.calendar.domain.Remind
import com.vizney.calendar.domain.RepeatEdit
import com.vizney.calendar.ui.theme.LocalPalette
import com.vizney.calendar.ui.theme.T
import kotlinx.coroutines.delay
import com.vizney.calendar.ui.theme.categoryColor
import kotlinx.serialization.Serializable
import java.time.LocalTime

private fun plusHour(t: String): String {
    val x = LocalTime.parse(t)
    return if (x.hour >= 23) "23:59" else x.plusHours(1).toString().take(5)
}

private fun defaultStart(date: String): String {
    if (date != Dates.today()) return "10:00"
    val now = LocalTime.parse(Dates.nowTime())
    return if (now.hour >= 23) "23:00" else "%02d:00".format(now.hour + 1)
}

/**
 * 편집을 시작한 모습. base = 고치는 일정이 그때 어땠는지(저장할 때 같이 보내 그사이 상대가 바꾼 칸을 살린다, 새 일정이면 null).
 * 폰이 앱을 내렸다가 다시 열어도 같은 기준으로 합치게 함께 적어 둔다.
 */
@Serializable
private data class EditStart(val first: CalEvent, val base: CalEvent? = null)

/** 반복에서 고르는 것. 격주는 '매주'에 2주마다를 더한 것이라 고르는 값만 따로 둔다 */
private val REPEAT_PICKS = Labels.REPEAT.flatMap { (k, v) -> if (k == "weekly") listOf(k to v, "biweekly" to "격주") else listOf(k to v) }

@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
fun EditorScreen(screen: Screen.Editor) {
    val p = LocalPalette.current
    val snap by Repo.data.collectAsState()
    val s = snap ?: return
    val start = rememberSaveable(saver = jsonSaver(EditStart.serializer())) {
        val date = screen.date ?: Nav.selected
        val src = screen.copyOf?.let { s.events[it] }
        val opened = screen.id?.let { s.events[it] }
        when {
            // '이 날만' 고치기: 그날을 따로 된 일정으로 떼어 고친다
            opened != null && screen.one != null && opened.repeat != "none" -> EditStart(RepeatEdit.detach(opened, screen.one), opened)
            opened != null -> EditStart(opened, opened)
            src != null -> EditStart(run {
                val span = Dates.diffDays(src.endDate, src.startDate)
                src.copy(
                    id = Dates.newId(), startDate = date, endDate = Dates.addDays(date, span),
                    checklist = src.checklist.map { it.copy(id = Dates.newId(), done = false, doneBy = null) },
                    lunarMonth = null, lunarDay = null, lunarLeap = false, createdBy = null, createdAt = "", updatedBy = null, updatedAt = "",
                    skipDates = emptyList(), repeatUntil = src.repeatUntil?.takeIf { it >= date }, sourceUid = null,
                )
            })
            else -> EditStart(run {
                val st = defaultStart(date)
                val base = CalEvent(id = Dates.newId(), title = screen.title.orEmpty(), memo = screen.memo.orEmpty(), categoryId = screen.categoryId?.takeIf { s.categories[it]?.isTodo == false } ?: s.defaultCategoryId, startDate = date, endDate = date, startTime = st, endTime = plusHour(st))
                // 다가오는 날 화면의 '기념일 넣기'·'생일 넣기': 하루 종일, 매년, 하트 켜고 종류까지
                // ('other' 는 종류를 비워 두어 저장할 때 제목으로 짐작한다: '결혼기념일'이라고 쓰면 wedding)
                if (screen.annKind == null) base
                else base.copy(startTime = null, endTime = null, repeat = "yearly", isAnniversary = true, annKind = screen.annKind.takeIf { it != "other" }, annFor = if (screen.annKind == "birthday") s.userId else null)
            })
        }
    }
    val base = start.base
    /** 지금 모습(고치는 사이 상대가 지웠으면 null) */
    val original = base?.let { s.events[it.id] }
    val oneDay = screen.one?.takeIf { base != null && base.repeat != "none" }
    var e by rememberSaveable(stateSaver = jsonSaver(CalEvent.serializer())) { mutableStateOf(start.first) }
    var checkDraft by rememberSaveable { mutableStateOf("") }
    var titleFocused by remember { mutableStateOf(false) }
    var picker by remember { mutableStateOf<String?>(null) } // startDate | endDate | startTime | endTime | until
    var askRemind by remember { mutableStateOf(false) }
    var askDelete by remember { mutableStateOf(false) }
    var askGone by remember { mutableStateOf(false) }
    val isNew = base == null
    LeaveGuard(e != start.first || checkDraft.isNotBlank(), if (isNew) "작성 중인 일정을 버릴까요?" else "고친 내용을 버릴까요?")
    val hearted = Anniversaries.isHearted(e)
    // 자동 입력(문자·캡처를 AI 로 읽어 채우기): 공유로 받았으면 바로 연다
    var capOpen by rememberSaveable { mutableStateOf(isNew && screen.capture != null) }
    var aiNote by rememberSaveable { mutableStateOf("") }
    val titles = remember(s.events) { s.events.values.map { it.title }.filter { it.isNotBlank() }.groupingBy { it }.eachCount().entries.sortedByDescending { it.value }.map { it.key } }
    val suggestions = if (titleFocused && e.title.length >= 1) titles.filter { it != e.title && it.contains(e.title) }.take(5) else emptyList()

    fun setStartDate(d: String) {
        val span = Dates.diffDays(e.endDate, e.startDate)
        e = e.copy(startDate = d, endDate = Dates.addDays(d, maxOf(0, span)))
    }

    /** asNew = 고치는 사이 상대가 지운 일정을 새 일정으로 남길 때 */
    fun save(asNew: Boolean = false) {
        if (e.title.isBlank()) { Repo.emitError("제목을 적어 주세요."); return }
        var out = e.copy(title = e.title.trim(), memo = e.memo.trim(), place = e.place.trim())
        if (out.endDate < out.startDate) out = out.copy(endDate = out.startDate)
        if (out.startTime != null && out.startDate == out.endDate && (out.endTime ?: "") < out.startTime!!) out = out.copy(endTime = plusHour(out.startTime!!))
        if (out.repeat != "none" && out.repeatUntil != null && out.repeatUntil!! < out.startDate) { Repo.emitError("반복이 끝나는 날이 시작보다 빨라요."); return }
        if (base != null && original == null && !asNew) { askGone = true; return }
        if (out.repeat != "weekly") out = out.copy(repeatDays = emptyList(), repeatEvery = 1)
        if (out.repeat == "none") out = out.copy(repeatUntil = null, skipDates = emptyList())
        out = out.copy(remind = Remind.fit(out.remind, out.startTime == null))
        out = out.copy(checklist = out.checklist.map { it.copy(text = it.text.trim()) }.filter { it.text.isNotEmpty() })
        if (checkDraft.isNotBlank()) out = out.copy(checklist = out.checklist + ChecklistItem(Dates.newId(), checkDraft.trim()))
        if (out.repeat == "lunar_yearly" && (base?.startDate != out.startDate)) out = out.copy(lunarMonth = null, lunarDay = null)
        // 하트는 저장할 때 한 번 더 맞춘다(하트를 켠 뒤 반복·제목을 바꿨을 수 있다)
        out = Anniversaries.applyHeart(out, Anniversaries.isHearted(out))
        if (asNew) out = out.copy(id = Dates.newId())
        Repo.saveEvent(Lunar.withLunar(out), if (asNew || oneDay != null) null else base)
        // 이 날만 고쳤으면 원래 반복에서 그날을 뺀다
        if (oneDay != null && original != null && !asNew) Repo.saveEvent(RepeatEdit.without(original, oneDay))
        if (isNew || asNew || oneDay != null) Nav.goHome(out.startDate, s.tabOf(out.categoryId)) else Nav.pop()
    }

    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding()) {
        TopBar({ Nav.leave { Nav.pop() } }, title = if (screen.copyOf != null) "일정 복사" else if (isNew) "새 일정" else "일정 고치기") {
            if (!isNew && original != null) {
                // 확인 창 없이 바로 지우고, 달력 아래 '되돌리기'로 살린다
                Text(
                    "삭제", style = T.label, color = p.red,
                    modifier = Modifier.clip(RoundedCornerShape(999.dp)).clickable(role = Role.Button) {
                        if (original.repeat != "none") askDelete = true
                        else { Repo.deleteEventUndoable(original.id); Nav.goHome(original.startDate, s.tabOf(original.categoryId)) }
                    }.padding(horizontal = 14.dp, vertical = 10.dp),
                )
            }
        }
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 24.dp)) {
            if (oneDay != null) Text("${Dates.formatDay(oneDay)} 하루만 고쳐요. 나머지 반복은 그대로예요.", style = T.small, color = p.muted, modifier = Modifier.padding(bottom = 4.dp))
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
                // 자동 입력: 새 일정이고 아직 제목을 안 썼을 때만 제목 줄 오른쪽에.
                // 바로 옆 하트와 같은 모양(바탕 없는 선 아이콘·같은 칸·같은 옅은 색)으로 맞춘다.
                if (isNew && screen.copyOf == null && e.title.isEmpty()) {
                    Box(
                        Modifier.size(42.dp).clip(CircleShape)
                            .clickable(role = Role.Button, onClickLabel = "자동 입력") { capOpen = true },
                        contentAlignment = Alignment.Center,
                    ) { Icon(Ic.sparkle, "자동 입력", tint = p.muted, modifier = Modifier.size(28.dp)) }
                }
                // 하트: 켜면 달력 위 띠에 D-day (기념일 설정을 없애고 이 하나로 통일, 규칙은 Anniversaries.applyHeart)
                Box(
                    Modifier.size(42.dp).clip(CircleShape)
                        .toggleable(hearted, role = Role.Switch) { e = Anniversaries.applyHeart(e, it) },
                    contentAlignment = Alignment.Center,
                ) { Icon(if (hearted) Ic.heart else Ic.heartLine, "달력 위에 D-day 로 보기", tint = if (hearted) p.ink else p.muted, modifier = Modifier.size(26.dp)) }
            }
            if (hearted) {
                val yearly = e.repeat == "yearly" || e.repeat == "lunar_yearly"
                Text(if (yearly) "한 달 앞부터 달력 위에 D-day 로 보여요. 매년 2주 전과 당일에 알려 드려요." else "한 달 앞부터 달력 위에 D-day 로 보여요.", style = T.small, color = p.muted, modifier = Modifier.padding(bottom = 8.dp))
            }
            if (aiNote.isNotEmpty()) Text(aiNote, style = T.small, color = p.muted, modifier = Modifier.padding(bottom = 8.dp))
            if (suggestions.isNotEmpty()) {
                Row(Modifier.horizontalScroll(rememberScrollState()).padding(bottom = 8.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    for (t in suggestions) Chip(t, false) { e = e.copy(title = t) }
                }
            }
            // 카테고리. 고를 게 하나뿐이면(혼자 쓰기 시작한 기본 상태) 줄을 보이지 않는다.
            // 기본 달력(탭 달력)의 일정은 그 달력에 넣는 것이라 카테고리를 고르지 않는다
            val pickable = s.sortedCategories.filter { it.isEvent || it.id == e.categoryId }
            if (s.categories[e.categoryId]?.tab != true && (pickable.size > 1 || pickable.none { it.id == e.categoryId })) Row(Modifier.horizontalScroll(rememberScrollState()).padding(vertical = 6.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                for (c in pickable) {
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
                    e = if (allDay) e.copy(startTime = null, endTime = null, remind = Remind.fit(e.remind, true)) else defaultStart(e.startDate).let { st -> e.copy(startTime = st, endTime = plusHour(st)) }
                }
            }
            WhenRow("시작", e.startDate, e.startTime, onDate = { picker = "startDate" }, onTime = { picker = "startTime" })
            WhenRow("끝", e.endDate, e.endTime, onDate = { picker = "endDate" }, onTime = { picker = "endTime" })
            Spacer(Modifier.height(6.dp))
            Divider()
            // 장소: 일정 화면에서 누르면 지도
            Row(Modifier.fillMaxWidth().heightIn(min = 56.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Ic.pin, null, tint = p.ink, modifier = Modifier.size(20.dp))
                Spacer(Modifier.width(14.dp))
                BasicTextField(
                    e.place, { e = e.copy(place = it.replace("\n", " ").take(200)) },
                    singleLine = true, textStyle = T.body.copy(color = p.ink), cursorBrush = SolidColor(p.ink),
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                    modifier = Modifier.weight(1f).padding(vertical = 14.dp),
                    decorationBox = { inner -> Box { if (e.place.isEmpty()) Text("장소", style = T.body, color = p.muted); inner() } },
                )
            }
            Divider()
            // 미리 알림: 직접 켠 일정만 알린다
            Row(Modifier.fillMaxWidth().height(56.dp).clickable(role = Role.Button) { askRemind = true }, verticalAlignment = Alignment.CenterVertically) {
                Icon(Ic.bell, null, tint = p.ink, modifier = Modifier.size(20.dp))
                Spacer(Modifier.width(14.dp))
                Text("미리 알림", style = T.body, modifier = Modifier.weight(1f))
                Text(Remind.label(e).ifEmpty { "안 함" }, style = T.sans(16.sp, FontWeight.Bold), color = if (e.remind == null) p.muted else p.ink)
                Icon(Ic.chevron, null, tint = p.muted, modifier = Modifier.padding(start = 4.dp).size(16.dp))
            }
            Divider()
            // 반복
            if (oneDay == null) Row(Modifier.fillMaxWidth().padding(top = 14.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Ic.repeat, null, tint = p.ink, modifier = Modifier.size(20.dp))
                Spacer(Modifier.width(14.dp))
                Text("반복", style = T.body)
            }
            val repeatPick = if (e.repeat == "weekly" && e.repeatEvery == 2) "biweekly" else e.repeat
            if (oneDay == null) Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                for ((k, label) in REPEAT_PICKS) Chip(label, repeatPick == k) { e = e.copy(repeat = if (k == "biweekly") "weekly" else k, repeatEvery = if (k == "biweekly") 2 else 1) }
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
            // 반복 끝: 정하지 않으면 계속
            if (e.repeat != "none") Row(Modifier.fillMaxWidth().padding(top = 6.dp).heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("반복 끝", style = T.body, color = p.muted, modifier = Modifier.weight(1f))
                Text(
                    e.repeatUntil?.let { Dates.formatDay(it, withYear = it.take(4) != Dates.today().take(4)) } ?: "계속", style = T.sans(16.sp, FontWeight.Bold),
                    modifier = Modifier.clip(RoundedCornerShape(8.dp)).clickable(role = Role.Button) { picker = "until" }.padding(horizontal = 6.dp, vertical = 8.dp),
                )
                if (e.repeatUntil != null) IconBtn(Ic.close, "끝나는 날 없애기", tint = p.muted, size = 18.dp) { e = e.copy(repeatUntil = null) }
            }
            if (oneDay == null) {
                Spacer(Modifier.height(14.dp))
                Divider()
            }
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
                    // 한 줄 늘어날 때마다 적는 칸이 키보드 뒤로 숨지 않게 따라 내린다
                    val addView = remember { BringIntoViewRequester() }
                    var addFocused by remember { mutableStateOf(false) }
                    LaunchedEffect(e.checklist.size) { if (addFocused) { delay(60); addView.bringIntoView() } }
                    BasicTextField(
                        checkDraft, { checkDraft = it.take(200) },
                        singleLine = true,
                        textStyle = T.body.copy(color = p.ink),
                        cursorBrush = SolidColor(p.ink),
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                        keyboardActions = KeyboardActions(onDone = {
                            if (checkDraft.isNotBlank()) { e = e.copy(checklist = e.checklist + ChecklistItem(Dates.newId(), checkDraft.trim())); checkDraft = "" }
                        }),
                        modifier = Modifier.fillMaxWidth().bringIntoViewRequester(addView).onFocusChanged { addFocused = it.isFocused }.heightIn(min = 44.dp).padding(vertical = 12.dp),
                        decorationBox = { inner -> Box { if (checkDraft.isEmpty()) Text("준비물·할 일 추가", style = T.body, color = p.muted); inner() } },
                    )
                }
            }
            Spacer(Modifier.height(24.dp))
        }
        Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            BigButton("취소", filled = false, modifier = Modifier.weight(1f)) { Nav.leave { Nav.pop() } }
            BigButton("저장", modifier = Modifier.weight(2f)) { save() }
        }
    }

    if (capOpen) {
        CaptureSheet(
            initial = screen.capture,
            onPick = { d, note ->
                capOpen = false
                e = e.fillFrom(d) { id -> s.categories[id]?.isEvent == true }
                aiNote = if (note.isNotBlank()) "자동으로 채웠어요. $note" else "자동으로 채웠어요. 확인하고 저장해 주세요."
            },
            onAddAll = { list ->
                val blank = e.copy(checklist = emptyList(), memo = "", place = "", repeat = "none", repeatDays = emptyList(), repeatUntil = null, remind = null)
                for (d in list) Repo.saveEvent(blank.copy(id = Dates.newId()).fillFrom(d) { id -> s.categories[id]?.isEvent == true })
                capOpen = false
                Nav.goHome(list.minOf { it.startDate }, s.tabOf(e.categoryId))
                Repo.emitError("일정 ${list.size}개를 넣었어요.")
            },
            onClose = { capOpen = false },
        )
    }
    if (askRemind) {
        val list = Remind.options(e.allDay)
        // 말로 넣은 '2시간 전'처럼 목록에 없는 값도 보이게
        val more = e.remind?.takeIf { r -> list.none { it.first == r } }?.let { listOf(it to Remind.label(e)) }.orEmpty()
        ChoiceDialog("미리 알림", listOf(-1 to "안 함") + list + more, picked = e.remind ?: -1, onDismiss = { askRemind = false }) { v ->
            askRemind = false
            e = e.copy(remind = v.takeIf { it >= 0 })
        }
    }
    if (askDelete && original != null) {
        val date = oneDay ?: screen.date ?: original.startDate
        RemoveScopeDialog(original, date, onDismiss = { askDelete = false }) {
            askDelete = false
            Repo.removeEvent(original.id, date, it)
            Nav.goHome(date, s.tabOf(original.categoryId))
        }
    }
    if (askGone) ChoiceDialog(
        "고치는 사이 상대방이 지운 일정이에요. 새 일정으로 저장할까요?", listOf(true to "새 일정으로 저장"), onDismiss = { askGone = false },
    ) { askGone = false; save(asNew = true) }

    when (picker) {
        "startDate", "endDate" -> DayPickerDialog(if (picker == "startDate") e.startDate else e.endDate, onDismiss = { picker = null }) { d ->
            if (picker == "startDate") setStartDate(d) else e = e.copy(endDate = if (d < e.startDate) e.startDate else d)
        }
        "until" -> DayPickerDialog(e.repeatUntil ?: Dates.addDays(e.startDate, if (e.repeat == "yearly" || e.repeat == "lunar_yearly") 365L * 3 else 90L), onDismiss = { picker = null }) { d ->
            e = e.copy(repeatUntil = if (d < e.startDate) e.startDate else d)
        }
        "startTime", "endTime" -> ClockPickerDialog((if (picker == "startTime") e.startTime else e.endTime) ?: "10:00", onDismiss = { picker = null }) { t ->
            e = if (picker == "startTime") {
                val dur = if (e.startTime != null && e.endTime != null && e.startDate == e.endDate) Dates.toMin(e.endTime!!) - Dates.toMin(e.startTime!!) else 60
                val endMin = (Dates.toMin(t) + maxOf(dur, 0)).coerceAtMost(23 * 60 + 59)
                e.copy(startTime = t, endTime = if (e.startDate == e.endDate) "%02d:%02d".format(endMin / 60, endMin % 60) else e.endTime)
            } else e.copy(endTime = t)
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
fun Chip(text: String, on: Boolean, onClick: () -> Unit) {
    val p = LocalPalette.current
    Box(
        Modifier.height(36.dp).clip(RoundedCornerShape(999.dp))
            .then(if (on) Modifier.background(p.ink) else Modifier.border(1.dp, p.line, RoundedCornerShape(999.dp)))
            .clickable(role = Role.RadioButton, onClick = onClick).padding(horizontal = 14.dp),
        contentAlignment = Alignment.Center,
    ) { Text(text, style = T.sans(13.sp, FontWeight.Bold), color = if (on) p.onInk else p.ink) }
}

@Composable
fun BwSwitch(checked: Boolean, onChange: (Boolean) -> Unit) {
    val p = LocalPalette.current
    Switch(
        checked = checked, onCheckedChange = onChange,
        colors = SwitchDefaults.colors(checkedTrackColor = p.ink, checkedThumbColor = p.onInk, checkedBorderColor = p.ink, uncheckedTrackColor = p.soft, uncheckedBorderColor = p.faint, uncheckedThumbColor = p.faint),
    )
}
