package com.vizney.calendar.ui

import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.vizney.calendar.data.ApiError
import com.vizney.calendar.data.Repo
import com.vizney.calendar.data.json
import com.vizney.calendar.domain.Anniversaries
import com.vizney.calendar.domain.Anniversary
import com.vizney.calendar.domain.Dates
import com.vizney.calendar.ui.theme.LocalPalette
import com.vizney.calendar.ui.theme.T
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

// 기념일 챙기기: 다가오는 기념일 목록, 회차마다 둘이 평소 하는 일에 맞춘 일정 제안(서버 anniversaryIdeas).
// 설정은 묻지 않는다: 쉬는 요일·자주 하는 일·100일 세기 여부는 서버와 앱이 지난 일정에서 읽는다. 선물은 제안하지 않는다.

@Serializable data class AnnPlan(val date: String = "", val title: String = "", val why: String = "", val steps: List<String> = emptyList())
@Serializable data class AnnIdeasBody(val plans: List<AnnPlan> = emptyList(), val message: String = "")
@Serializable data class AnnIdeas(
    val key: String = "",
    val label: String = "",
    val date: String = "",
    val offDays: List<String> = emptyList(),
    /** 제안의 근거: '북한산 등산 10번' 처럼 지난 일정에서 읽은 것 */
    val basis: List<String> = emptyList(),
    val ideas: AnnIdeasBody = AnnIdeasBody(),
    val refreshLeft: Int = 0,
)

private val YMD = Regex("""\d{4}-\d{2}-\d{2}""")

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AnniversaryListScreen() {
    val p = LocalPalette.current
    val snap by Repo.data.collectAsState()
    val s = snap ?: return
    val me = s.me
    val today = Dates.today()
    val items = remember(s.events, today) { Anniversaries.upcomingDays(s.events.values, today, 400) }
    val married = remember(s.events) { Anniversaries.context(s.events.values).married }

    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
        TopBar({ Nav.pop() }, title = "다가오는 날")
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) {
            if (items.isEmpty()) Empty("아직 기념일이 없어요.\n결혼기념일이나 생일을 넣으면 2주 전에 둘에게 맞는 일정을 제안해 드려요.")
            // 기념일은 제안 화면, 별표 일정은 그 일정으로
            for (a in items.take(30)) AnnRow(a) { Nav.push(if (a.star) Screen.Event(a.event.id, a.date) else Screen.AnniversaryDetail(a.event.id, a.date)) }
            FlowRow(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 14.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (married) Pill("결혼기념일 넣기") { Nav.push(Screen.Editor(date = today, title = "결혼기념일", annKind = "wedding")) }
                else {
                    Pill("결혼기념일 넣기") { Nav.push(Screen.Editor(date = today, title = "결혼기념일", annKind = "wedding")) }
                    Pill("사귄 날 넣기") { Nav.push(Screen.Editor(date = today, title = "사귄 날", annKind = "dating")) }
                }
                Pill("생일 넣기") { Nav.push(Screen.Editor(date = today, title = "${me?.name ?: ""} 생일".trim(), annKind = "birthday")) }
            }
            Text(
                "기념일 알림은 두 번만 와요. 2주 전에 둘이 평소 하는 일과 쉬는 날을 보고 '이런 일정은 어때요?'를 제안하고, 당일에 축하 한마디를 보내요. 별표 일정은 여기와 달력 위에만 보여요.",
                style = T.small, color = p.muted, modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp),
            )
        }
    }
}

@Composable
private fun AnnRow(a: Anniversary, onClick: () -> Unit) {
    val p = LocalPalette.current
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 20.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(if (a.star) Ic.star else Ic.heart, if (a.star) "기다리는 일정" else "기념일", tint = p.ink, modifier = Modifier.padding(end = 12.dp).size(14.dp))
        Column(Modifier.weight(1f)) {
            Text(a.label, style = T.sans(16.sp, FontWeight.Bold), maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(Dates.formatDay(a.date, withYear = a.date.take(4) != Dates.today().take(4)), style = T.small, color = p.muted)
        }
        Text(a.ddayLabel, style = T.num(18.sp, FontWeight.ExtraBold))
        Icon(Ic.chevron, null, tint = p.muted, modifier = Modifier.padding(start = 6.dp).size(18.dp))
    }
    Divider(Modifier.padding(horizontal = 20.dp))
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AnniversaryDetailScreen(screen: Screen.AnniversaryDetail) {
    val p = LocalPalette.current
    val scope = rememberCoroutineScope()
    val snap by Repo.data.collectAsState()
    val s = snap ?: return
    val today = Dates.today()
    val item = remember(s.events, screen) {
        val list = Anniversaries.upcoming(s.events.values, today, 400).filter { it.event.id == screen.eventId }
        list.firstOrNull { it.date == screen.date } ?: list.firstOrNull()
    }
    var ideas by remember { mutableStateOf<AnnIdeas?>(null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var askConsent by remember { mutableStateOf(false) }
    var pendingRefresh by remember { mutableStateOf(false) }

    fun load(refresh: Boolean) {
        val a = item ?: return
        if (busy) return
        busy = true
        error = null
        scope.launch {
            try {
                val r = Repo.callFn("anniversaryIdeas", buildJsonObject { put("eventId", a.event.id); put("date", a.date); put("refresh", refresh) })
                ideas = json.decodeFromJsonElement(AnnIdeas.serializer(), r)
            } catch (e: ApiError) {
                if (e.code == "ai_consent_required") { pendingRefresh = refresh; askConsent = true } else error = e.message
            } finally {
                busy = false
            }
        }
    }
    LaunchedEffect(item?.key) { if (item != null) load(false) }

    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
        TopBar({ Nav.pop() }, title = "기념일") {
            if (item != null) Pill("일정 보기") { Nav.push(Screen.Event(item.event.id, if (item.days > 0) null else item.date)) }
        }
        if (item == null) { Empty("지나갔거나 지워진 기념일이에요."); return@Column }
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) {
            Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 12.dp)) {
                Text(item.ddayLabel, style = T.num(44.sp, FontWeight.ExtraBold, (-0.04).em))
                Text(item.label, style = T.sans(22.sp, FontWeight.ExtraBold), modifier = Modifier.padding(top = 2.dp))
                Text(Dates.formatDay(item.date, withYear = item.date.take(4) != today.take(4)), style = T.body, color = p.muted, modifier = Modifier.padding(top = 2.dp))
            }
            ideas?.let { i ->
                // 제안의 근거: 지난 일정에서 읽은 두 사람의 패턴
                val basis = buildList {
                    if (i.basis.isNotEmpty()) add("자주 한 일: ${i.basis.joinToString(" · ")}")
                    if (i.offDays.isNotEmpty()) add("둘 다 쉬는 날: ${i.offDays.joinToString(", ") { Dates.formatDay(it) }}")
                }
                if (basis.isNotEmpty()) Column(Modifier.padding(horizontal = 20.dp, vertical = 4.dp)) {
                    for (line in basis) Text(line, style = T.small, color = p.muted)
                }
            }
            Divider(Modifier.padding(top = 14.dp), thick = true)
            when {
                busy && ideas == null -> Row(Modifier.fillMaxWidth().padding(28.dp), horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator(color = p.ink, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
                    Text("두 분 일정을 보고 제안을 만드는 중이에요", style = T.body, color = p.muted, modifier = Modifier.padding(start = 10.dp))
                }
                error != null && ideas == null -> Column(Modifier.fillMaxWidth().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(error ?: "", style = T.body, color = p.muted)
                    Pill("다시 해 보기", modifier = Modifier.padding(top = 12.dp)) { load(false) }
                }
                ideas == null -> Column(Modifier.fillMaxWidth().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("AI 도우미를 켜면 두 분이 평소 하는 일에 맞춘 일정을 제안해요.", style = T.body, color = p.muted)
                    Pill("일정 제안 받기", filled = true, modifier = Modifier.padding(top = 12.dp)) { load(false) }
                }
                else -> {
                    val i = ideas!!.ideas
                    if (i.message.isNotBlank()) Text(i.message, style = T.sans(15.sp, FontWeight.Medium), modifier = Modifier.padding(start = 20.dp, end = 20.dp, top = 18.dp))
                    SectionLabel("이런 일정은 어때요?", Modifier.padding(start = 20.dp, top = 20.dp, bottom = 4.dp))
                    for (plan in i.plans) PlanCard(plan, item)
                }
            }
            ideas?.let { i ->
                Row(Modifier.fillMaxWidth().padding(20.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    if (i.refreshLeft > 0) Pill(if (busy) "만드는 중" else "다른 제안 (${i.refreshLeft})", enabled = !busy) { load(true) }
                    if (error != null) Text(error ?: "", style = T.small, color = p.muted, modifier = Modifier.weight(1f))
                }
            }
        }
    }
    if (askConsent) AiConsentDialog(onDone = { askConsent = false; load(pendingRefresh) }, onDismiss = { askConsent = false })
}

@Composable
private fun PlanCard(plan: AnnPlan, item: Anniversary) {
    val p = LocalPalette.current
    val date = plan.date.takeIf { YMD.matches(it) } ?: item.date
    Column(
        Modifier.padding(horizontal = 20.dp, vertical = 8.dp).fillMaxWidth()
            .clip(RoundedCornerShape(14.dp)).border(1.dp, p.line, RoundedCornerShape(14.dp)).padding(16.dp),
    ) {
        Text(Dates.formatDay(date), style = T.small, color = p.muted)
        Text(plan.title, style = T.sans(17.sp, FontWeight.Bold), modifier = Modifier.padding(top = 2.dp))
        if (plan.why.isNotBlank()) Text(plan.why, style = T.small, color = p.muted, modifier = Modifier.padding(top = 4.dp))
        plan.steps.forEachIndexed { n, step ->
            Row(Modifier.padding(top = 8.dp)) {
                Text("${n + 1}", style = T.num(13.sp, FontWeight.ExtraBold), modifier = Modifier.widthIn(min = 18.dp))
                Text(step, style = T.body, modifier = Modifier.padding(start = 6.dp))
            }
        }
        Pill("이 일정으로 만들기", filled = true, modifier = Modifier.padding(top = 14.dp)) {
            Nav.push(Screen.Editor(date = date, title = plan.title.ifBlank { item.label }, memo = plan.steps.mapIndexed { n, x -> "${n + 1}. $x" }.joinToString("\n")))
        }
    }
    Spacer(Modifier.height(2.dp))
}
