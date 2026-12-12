package com.vizney.calendar.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDefaults
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.vizney.calendar.data.ApiError
import com.vizney.calendar.data.FreeAnswer
import com.vizney.calendar.data.FreeDay
import com.vizney.calendar.data.FreeDays
import com.vizney.calendar.data.FreeTime
import com.vizney.calendar.data.OffCycle
import com.vizney.calendar.data.OffPattern
import com.vizney.calendar.data.Repo
import com.vizney.calendar.domain.Dates
import com.vizney.calendar.ui.theme.LocalPalette
import com.vizney.calendar.ui.theme.T
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

/** 서버 자리 이름: 새 서버는 a/b, 옛 데이터는 husband/wife */
private fun seat(role: String?): String = when (role) {
    "husband", "a" -> "a"
    "wife", "b" -> "b"
    else -> "a"
}

/** 오늘부터 다음 달 말까지 */
private fun range(today: String): Pair<String, String> {
    val t = LocalDate.parse(today)
    return today to t.plusMonths(2).withDayOfMonth(1).minusDays(1).toString()
}

/** '월·화요일 쉼 (일정에서)' 같은 한 줄 */
private fun describe(pt: OffPattern?): String {
    if (pt == null) return "아직 모르겠어요"
    val what = when {
        pt.source == "marks" -> "일하는 날 이모지 찍은 날 말고는 쉼"
        pt.markedOnly -> "출근 일정이 없는 날 쉼"
        pt.cycle != null -> "${pt.cycle.work}일 일하고 ${pt.cycle.off}일 쉼"
        pt.weekdays.isNotEmpty() -> pt.weekdays.sortedBy { (it + 6) % 7 }.joinToString("·") { Dates.WEEKDAYS[it] } + "요일 쉼"
        else -> "정해진 쉬는 요일 없음"
    } + if (pt.holidays && !pt.markedOnly) ", 공휴일 쉼" else ""
    val from = when (pt.source) { "ai" -> "AI 가 일정을 보고"; "events" -> "일정에서"; "marks" -> "달력 날짜 이모지로 계산"; else -> "직접 고친 값" }
    return "$what ($from)"
}

private val QUICK = listOf("이번 달 둘 다 쉬는 날 언제야?", "다음 주에 데이트 언제 할까?", "이번 달 주말에 둘 다 쉬는 날 있어?")

/** 둘 다 쉬는 날 목록 + 물어보기 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun FreeTimeScreen() {
    val p = LocalPalette.current
    val scope = rememberCoroutineScope()
    val snap by Repo.data.collectAsState()
    val s = snap ?: return
    val mySeat = seat(s.me?.role)
    val partnerSeat = if (mySeat == "a") "b" else "a"
    val myName = s.me?.name?.ifBlank { null } ?: "나"
    val partnerName = s.partner?.name?.ifBlank { null } ?: "짝"
    val today = remember { Dates.today() }
    var data by remember { mutableStateOf<FreeDays?>(null) }
    var loadError by remember { mutableStateOf<String?>(null) }
    var reload by remember { mutableIntStateOf(0) }
    var q by remember { mutableStateOf("") }
    var asking by remember { mutableStateOf(false) }
    var answer by remember { mutableStateOf<FreeAnswer?>(null) }
    var needConsent by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(reload) {
        loadError = null
        val (from, to) = range(today)
        try {
            data = FreeTime.days(from, to)
        } catch (e: CancellationException) {
            throw e
        } catch (e: ApiError) {
            loadError = e.message
        }
    }

    fun ask(text: String) {
        val question = text.trim()
        if (question.isEmpty() || asking) return
        scope.launch {
            asking = true
            try {
                answer = FreeTime.ask(question)
                q = ""
            } catch (e: CancellationException) {
                throw e
            } catch (e: ApiError) {
                if (e.code == "ai_consent_required") needConsent = question else Repo.emitError(e.message ?: "")
            } finally {
                asking = false
            }
        }
    }

    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding()) {
        TopBar({ Nav.pop() }, title = "둘 다 쉬는 날")
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) {
            val d = data
            // 일정에서 알아서 파악한 것: 사람별 쉬는 요일, 둘이 자주 한 것
            if (d != null) {
                Card {
                    Text("일정을 보고 이렇게 파악했어요", style = T.bodyBold)
                    for ((seatKey, name) in listOf(mySeat to myName, partnerSeat to partnerName)) {
                        val pt = d.patterns[seatKey]
                        Text("$name · ${describe(pt)}", style = T.body, modifier = Modifier.padding(top = 6.dp))
                    }
                    val prof = d.profile
                    if (prof != null && prof.likes.isNotEmpty()) {
                        Text(
                            "둘이 자주 한 것 · " + prof.likes.take(4).joinToString(", ") { "${it.what} ${it.count}번" },
                            style = T.body, modifier = Modifier.padding(top = 6.dp),
                        )
                    }
                    if (prof != null && prof.summary.isNotBlank()) Text(prof.summary, style = T.small, color = p.muted, modifier = Modifier.padding(top = 4.dp))
                    Text(
                        "틀렸으면 고치기",
                        style = T.label, color = p.muted,
                        modifier = Modifier.padding(top = 10.dp).clip(RoundedCornerShape(8.dp)).clickable { Nav.push(Screen.OffPattern) }.padding(vertical = 4.dp),
                    )
                }
                if (d.missing.isNotEmpty()) {
                    val who = d.missing.joinToString("·") { if (it == mySeat) myName else partnerName }
                    Text(
                        "아직 일정이 적어서 ${who}님이 쉬는 날을 모르겠어요. '휴무'·'연차' 같은 일정이나 쉬는 날 약속이 쌓이면 알아서 파악해요.",
                        style = T.small, color = p.muted, modifier = Modifier.padding(horizontal = 20.dp, vertical = 6.dp),
                    )
                }
                val ideas = d.profile?.ideas.orEmpty()
                if (ideas.isNotEmpty()) {
                    SectionLabel("둘에게 맞춘 제안", Modifier.padding(start = 20.dp, top = 14.dp, bottom = 6.dp))
                    val next = d.days.firstOrNull { it.free != "planned" }
                    for (idea in ideas) {
                        Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(idea, style = T.body, modifier = Modifier.weight(1f))
                            if (next != null) Pill(Dates.formatDay(next.date).substringBefore(" (") + " 잡기") { Nav.push(Screen.Editor(date = next.date, title = idea)) }
                        }
                    }
                }
            }

            // 물어보기
            SectionLabel("물어보기", Modifier.padding(start = 20.dp, top = 18.dp, bottom = 8.dp))
            Row(
                Modifier.padding(horizontal = 20.dp).fillMaxWidth().heightIn(min = 48.dp).clip(RoundedCornerShape(14.dp)).border(1.5.dp, p.ink, RoundedCornerShape(14.dp)).padding(start = 14.dp, end = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                BasicTextField(
                    q, { q = it.take(300) },
                    textStyle = T.body.copy(color = p.ink), cursorBrush = SolidColor(p.ink), singleLine = true,
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                    keyboardActions = KeyboardActions(onSend = { ask(q) }),
                    modifier = Modifier.weight(1f),
                    decorationBox = { inner -> Box { if (q.isEmpty()) Text("이번 달 둘 다 쉬는 날 언제야?", style = T.body, color = p.muted); inner() } },
                )
                if (asking) CircularProgressIndicator(color = p.ink, strokeWidth = 2.dp, modifier = Modifier.padding(12.dp).size(20.dp))
                else IconBtn(Ic.send, "물어보기") { ask(q.ifBlank { QUICK[0] }) }
            }
            FlowRow(Modifier.padding(horizontal = 20.dp, vertical = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                for (x in QUICK) Pill(x, enabled = !asking) { ask(x) }
            }
            answer?.let { a ->
                Card {
                    Text(a.answer, style = T.body)
                    for (pick in a.picks) {
                        Row(Modifier.fillMaxWidth().padding(top = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(Dates.formatDay(pick.date), style = T.label)
                                Text(pick.idea, style = T.small, color = p.muted)
                            }
                            Pill("일정 만들기") { Nav.push(Screen.Editor(date = pick.date, title = pick.idea)) }
                        }
                    }
                    if (!a.ai && a.reason != null) Text("AI 없이 계산만으로 답했어요.", style = T.small, color = p.muted, modifier = Modifier.padding(top = 8.dp))
                }
            }

            // 목록
            Divider(Modifier.padding(top = 12.dp))
            when {
                loadError != null -> Column(Modifier.fillMaxWidth().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(loadError ?: "", style = T.body, color = p.muted, textAlign = TextAlign.Center)
                    Pill("다시 해 보기", modifier = Modifier.padding(top = 12.dp)) { reload++ }
                }
                d == null -> Box(Modifier.fillMaxWidth().padding(40.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = p.ink, strokeWidth = 2.dp, modifier = Modifier.size(24.dp))
                }
                d.missing.isNotEmpty() -> Empty("두 사람이 쉬는 날을 알게 되면 여기에 보여 드려요.")
                d.days.isEmpty() -> Empty("다음 달까지 둘 다 쉬는 날이 없어요.")
                else -> {
                    var month = ""
                    for (day in d.days) {
                        val m = "${LocalDate.parse(day.date).monthValue}월"
                        if (m != month) {
                            month = m
                            SectionLabel(m, Modifier.padding(start = 20.dp, top = 18.dp, bottom = 4.dp))
                        }
                        FreeDayRow(day, mySeat, myName, partnerName)
                    }
                }
            }
            Spacer(Modifier.height(24.dp))
        }
    }
    needConsent?.let { pending ->
        AiConsentDialog(
            onDone = { needConsent = null; ask(pending) },
            onDismiss = { needConsent = null },
        )
    }
}

@Composable
private fun FreeDayRow(day: FreeDay, mySeat: String, myName: String, partnerName: String) {
    val p = LocalPalette.current
    val nameOf = { seat: String -> if (seat == mySeat) myName else partnerName }
    val my = day.reasons[mySeat]
    val other = day.reasons[if (mySeat == "a") "b" else "a"]
    val why = if (my != null && my == other) "둘 다 $my" else listOfNotNull(my?.let { "$myName $it" }, other?.let { "$partnerName $it" }).joinToString(" · ")
    val note = when (day.free) {
        "planned" -> "이미 함께: ${day.planned.joinToString(", ")}"
        "partial" -> day.busy.joinToString(", ") { "${nameOf(it.who)} ${it.startTime ?: ""} ${it.title}".replace("  ", " ") }.ifBlank { "일정이 조금 있어요" }
        else -> null
    }
    val wd = Dates.weekday(day.date)
    Row(
        Modifier.fillMaxWidth().clickable { Nav.goHome(day.date) }.padding(horizontal = 20.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Column(Modifier.width(40.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Text("${LocalDate.parse(day.date).dayOfMonth}", style = T.num(20.sp, FontWeight.Bold), color = if (wd == 0) p.red else p.ink)
            Text(Dates.WEEKDAYS[wd], style = T.small, color = if (wd == 0) p.red else p.muted)
        }
        Column(Modifier.weight(1f)) {
            Text(why.ifBlank { "둘 다 쉬어요" }, style = T.body)
            if (note != null) Text(note, style = T.small, color = p.muted)
        }
        if (day.free != "planned") Pill("데이트 잡기") { Nav.push(Screen.Editor(date = day.date, title = "데이트")) }
    }
}

/** 테두리 있는 안내 칸 */
@Composable
private fun Card(onClick: (() -> Unit)? = null, content: @Composable () -> Unit) {
    val p = LocalPalette.current
    val shape = RoundedCornerShape(16.dp)
    Column(
        Modifier.padding(horizontal = 20.dp, vertical = 6.dp).fillMaxWidth().clip(shape).border(1.5.dp, p.ink, shape)
            .then(if (onClick != null) Modifier.clickable(role = Role.Button, onClick = onClick) else Modifier)
            .padding(16.dp),
    ) { content() }
}

/** 설정 → 내 쉬는 날 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun OffPatternScreen() {
    val p = LocalPalette.current
    val scope = rememberCoroutineScope()
    val snap by Repo.data.collectAsState()
    val s = snap ?: return
    val mySeat = seat(s.me?.role)
    var loaded by remember { mutableStateOf(false) }
    var shift by remember { mutableStateOf(false) }
    var weekdays by remember { mutableStateOf(setOf<Int>()) }
    var start by remember { mutableStateOf(Dates.today()) }
    var work by remember { mutableIntStateOf(4) }
    var off by remember { mutableIntStateOf(2) }
    var holidays by remember { mutableStateOf(true) }
    var region by remember { mutableStateOf(s.me?.prefs?.dateRegion ?: "") }
    var weekly by remember { mutableStateOf(s.me?.prefs?.weeklyNudge ?: true) }
    var saving by remember { mutableStateOf(false) }
    var pickStart by remember { mutableStateOf(false) }
    var wasSet by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        // 지금 저장된 패턴을 불러온다(오늘 하루만 물어 가볍게)
        val today = Dates.today()
        runCatching { FreeTime.days(today, today) }.getOrNull()?.patterns?.get(mySeat)?.let { pt ->
            shift = pt.cycle != null
            weekdays = pt.weekdays.toSet()
            pt.cycle?.let { start = it.start; work = it.work; off = it.off }
            holidays = pt.holidays
            wasSet = pt.source == "set"
        }
        loaded = true
    }

    fun reset() = scope.launch {
        saving = true
        try {
            FreeTime.setPattern(null, region, weekly)
            Repo.emitError("다시 일정을 보고 알아서 파악할게요.")
            Nav.pop()
        } catch (e: CancellationException) {
            throw e
        } catch (e: ApiError) {
            Repo.emitError(e.message ?: "")
        } finally {
            saving = false
        }
    }

    fun save() = scope.launch {
        saving = true
        try {
            val pattern = OffPattern(
                weekdays = if (shift) emptyList() else weekdays.sorted(),
                cycle = if (shift) OffCycle(start, work, off) else null,
                holidays = holidays,
            )
            FreeTime.setPattern(pattern, region, weekly)
            Repo.emitError("쉬는 날을 고쳤어요.")
            Nav.pop()
        } catch (e: CancellationException) {
            throw e
        } catch (e: ApiError) {
            Repo.emitError(e.message ?: "")
        } finally {
            saving = false
        }
    }

    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding()) {
        TopBar({ Nav.pop() }, title = "쉬는 날 고치기")
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) {
            Text("보통은 일정을 보고 알아서 파악해요. 짐작이 틀렸을 때만 여기서 고쳐 주세요. 휴가·연차·출근 일정은 그날만 따로 반영해요.", style = T.small, color = p.muted, modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp))
            if (wasSet) {
                Text(
                    "고친 값 지우고 다시 알아서 파악하기",
                    style = T.label, color = p.ink,
                    modifier = Modifier.padding(horizontal = 20.dp, vertical = 4.dp).clip(RoundedCornerShape(8.dp)).clickable(enabled = !saving) { reset() }.padding(vertical = 6.dp),
                )
            }
            Row(Modifier.padding(horizontal = 20.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Pill("요일마다", filled = !shift) { shift = false }
                Pill("교대 근무", filled = shift) { shift = true }
            }
            if (!shift) {
                SectionLabel("쉬는 요일", Modifier.padding(start = 20.dp, top = 12.dp, bottom = 8.dp))
                Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                    for (wd in listOf(1, 2, 3, 4, 5, 6, 0)) {
                        val on = wd in weekdays
                        Box(
                            Modifier.size(42.dp).clip(CircleShape)
                                .then(if (on) Modifier.background(p.ink) else Modifier.border(1.5.dp, p.line, CircleShape))
                                .clickable(role = Role.Checkbox, onClickLabel = "${Dates.WEEKDAYS[wd]}요일") { weekdays = if (on) weekdays - wd else weekdays + wd },
                            contentAlignment = Alignment.Center,
                        ) { Text(Dates.WEEKDAYS[wd], style = T.label, color = if (on) p.onInk else if (wd == 0) p.red else p.ink) }
                    }
                }
            } else {
                SectionLabel("교대 순서", Modifier.padding(start = 20.dp, top = 12.dp, bottom = 4.dp))
                Stepper("일하는 날", work, 1..28) { work = it }
                Stepper("쉬는 날", off, 1..28) { off = it }
                Row(
                    Modifier.fillMaxWidth().clickable { pickStart = true }.padding(horizontal = 20.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.weight(1f)) {
                        Text("첫 출근일", style = T.body)
                        Text("이 날부터 ${work}일 일하고 ${off}일 쉬어요", style = T.small, color = p.muted)
                    }
                    Text(Dates.formatDay(start), style = T.label)
                }
            }
            Divider(Modifier.padding(top = 12.dp))
            Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("공휴일에도 쉬어요", style = T.body)
                    Text("빨간 날은 쉬는 날로 쳐요", style = T.small, color = p.muted)
                }
                BwSwitch(holidays) { holidays = it }
            }
            Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("다음 주 쉬는 날 알림", style = T.body)
                    Text("목요일 저녁에 다음 주 둘 다 쉬는 날을 알려 줘요", style = T.small, color = p.muted)
                }
                BwSwitch(weekly) { weekly = it }
            }
            Divider()
            SectionLabel("데이트 장소를 고를 동네 (선택)", Modifier.padding(start = 20.dp, top = 18.dp, bottom = 8.dp))
            Box(Modifier.padding(horizontal = 20.dp).fillMaxWidth().heightIn(min = 48.dp).clip(RoundedCornerShape(14.dp)).border(1.5.dp, p.line, RoundedCornerShape(14.dp)).padding(horizontal = 14.dp, vertical = 14.dp)) {
                BasicTextField(
                    region, { region = it.take(40) },
                    textStyle = T.body.copy(color = p.ink), cursorBrush = SolidColor(p.ink), singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                    decorationBox = { inner -> Box { if (region.isEmpty()) Text("예: 서울 마포", style = T.body, color = p.muted); inner() } },
                )
            }
            Spacer(Modifier.height(24.dp))
        }
        Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 12.dp)) {
            val ready = loaded && !saving && (shift || weekdays.isNotEmpty() || holidays)
            BigButton(if (saving) "저장하는 중…" else "저장", modifier = Modifier.fillMaxWidth(), enabled = ready) { save() }
        }
    }
    if (pickStart) {
        val state = rememberDatePickerState(initialSelectedDateMillis = LocalDate.parse(start).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli())
        DatePickerDialog(
            onDismissRequest = { pickStart = false },
            confirmButton = {
                TextButton({
                    state.selectedDateMillis?.let { start = Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate().toString() }
                    pickStart = false
                }) { Text("확인", style = T.label, color = p.ink) }
            },
            dismissButton = { TextButton({ pickStart = false }) { Text("취소", style = T.label, color = p.muted) } },
            colors = DatePickerDefaults.colors(containerColor = p.bg),
        ) { DatePicker(state, colors = DatePickerDefaults.colors(containerColor = p.bg, selectedDayContainerColor = p.ink, selectedDayContentColor = p.onInk, todayDateBorderColor = p.ink)) }
    }
}

@Composable
private fun Stepper(label: String, value: Int, bounds: IntRange, onChange: (Int) -> Unit) {
    val p = LocalPalette.current
    Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, style = T.body, modifier = Modifier.weight(1f))
        Box(
            Modifier.size(36.dp).clip(CircleShape).border(1.5.dp, p.line, CircleShape).clickable(enabled = value > bounds.first, onClickLabel = "$label 줄이기") { onChange(value - 1) },
            contentAlignment = Alignment.Center,
        ) { Text("−", style = T.sans(18.sp, FontWeight.Bold), color = if (value > bounds.first) p.ink else p.faint) }
        Text("${value}일", style = T.num(16.sp, FontWeight.Bold), textAlign = TextAlign.Center, modifier = Modifier.width(56.dp))
        Box(
            Modifier.size(36.dp).clip(CircleShape).border(1.5.dp, p.line, CircleShape).clickable(enabled = value < bounds.last, onClickLabel = "$label 늘리기") { onChange(value + 1) },
            contentAlignment = Alignment.Center,
        ) { Text("+", style = T.sans(18.sp, FontWeight.Bold), color = if (value < bounds.last) p.ink else p.faint) }
    }
}
