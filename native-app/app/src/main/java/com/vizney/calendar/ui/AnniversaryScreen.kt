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
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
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
import androidx.compose.ui.graphics.SolidColor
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
import com.vizney.calendar.domain.MemberPrefs
import com.vizney.calendar.ui.theme.LocalPalette
import com.vizney.calendar.ui.theme.T
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

// 기념일 챙기기: 다가오는 기념일 목록(100일 단위 포함)·미리 알림 설정, 회차마다 선물·장소 아이디어(서버 anniversaryIdeas).

@Serializable data class AnnGift(val name: String = "", val price: String = "", val why: String = "")
@Serializable data class AnnPlace(val name: String = "", val kind: String = "", val why: String = "")
@Serializable data class AnnPlan(val date: String = "", val title: String = "", val steps: List<String> = emptyList())
@Serializable data class AnnIdeasBody(val gifts: List<AnnGift> = emptyList(), val places: List<AnnPlace> = emptyList(), val plan: AnnPlan = AnnPlan(), val message: String = "")
@Serializable data class AnnIdeas(val key: String = "", val label: String = "", val date: String = "", val offDays: List<String> = emptyList(), val ideas: AnnIdeasBody = AnnIdeasBody(), val refreshLeft: Int = 0)

private fun remindLabel(d: Int) = when (d) { 0 -> "당일"; 1 -> "전날"; 7 -> "1주 전"; 14 -> "2주 전"; 30 -> "한 달 전"; else -> "${d}일 전" }

/** 기념일 설정을 서버(saveAnnPrefs)와 내 사본에 함께 저장한다 */
private suspend fun saveAnnPrefs(prefs: MemberPrefs) {
    Repo.savePrefs(prefs)
    Repo.callFn("saveAnnPrefs", buildJsonObject {
        put("annRemind", JsonArray((prefs.annRemind ?: Anniversaries.DEFAULT_REMIND).map { JsonPrimitive(it) }))
        put("area", prefs.area ?: "")
        put("giftBudget", prefs.giftBudget ?: "")
    })
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AnniversaryListScreen() {
    val p = LocalPalette.current
    val scope = rememberCoroutineScope()
    val snap by Repo.data.collectAsState()
    val s = snap ?: return
    val me = s.me
    val today = Dates.today()
    val items = remember(s.events, today) { Anniversaries.upcoming(s.events.values, today, 400) }
    val prefs = me?.prefs ?: MemberPrefs()
    val remind = prefs.annRemind ?: Anniversaries.DEFAULT_REMIND
    var area by remember(me?.prefs?.area) { mutableStateOf(prefs.area ?: "") }
    fun save(next: MemberPrefs) = scope.launch {
        try { saveAnnPrefs(next) } catch (e: ApiError) { Repo.emitError(e.message ?: "") }
    }

    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
        TopBar({ Nav.pop() }, title = "기념일")
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) {
            if (items.isEmpty()) {
                Empty("아직 기념일이 없어요.\n사귄 날·결혼기념일·생일을 넣으면 100일 단위와 매년 기념일을 미리 알려 드려요.")
            }
            for (a in items.take(30)) AnnRow(a) { Nav.push(Screen.AnniversaryDetail(a.event.id, a.date)) }
            FlowRow(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 14.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Pill("사귄 날 넣기") { Nav.push(Screen.Editor(date = today, title = "사귄 날", annKind = "dating")) }
                Pill("결혼기념일 넣기") { Nav.push(Screen.Editor(date = today, title = "결혼기념일", annKind = "wedding")) }
                Pill("생일 넣기") { Nav.push(Screen.Editor(date = today, title = "${me?.name ?: ""} 생일".trim(), annKind = "birthday")) }
            }
            Divider(thick = true)
            SectionLabel("미리 알림", Modifier.padding(start = 20.dp, top = 18.dp, bottom = 8.dp))
            FlowRow(Modifier.padding(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                for (d in Anniversaries.REMIND_CHOICES) {
                    val on = d in remind
                    Chip(remindLabel(d), on) { save(prefs.copy(annRemind = if (on) remind - d else (remind + d).sortedDescending())) }
                }
            }
            Text("아침 9시에 두 폰으로 알려 줘요. 내 폰 알림만 바뀌어요.", style = T.small, color = p.muted, modifier = Modifier.padding(start = 20.dp, top = 8.dp, end = 20.dp))
            SectionLabel("아이디어에 쓰는 정보", Modifier.padding(start = 20.dp, top = 24.dp, bottom = 8.dp))
            Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("자주 가는 동네", style = T.body, modifier = Modifier.width(110.dp))
                BasicTextField(
                    area, { area = it.take(40) }, singleLine = true, textStyle = T.body.copy(color = p.ink), cursorBrush = SolidColor(p.ink),
                    modifier = Modifier.weight(1f).border(1.dp, p.line, RoundedCornerShape(10.dp)).padding(horizontal = 12.dp, vertical = 10.dp),
                    decorationBox = { inner -> Box { if (area.isEmpty()) Text("예: 성수동", style = T.body, color = p.faint); inner() } },
                )
                if (area != (prefs.area ?: "")) Pill("저장", filled = true, modifier = Modifier.padding(start = 8.dp)) { save(prefs.copy(area = area.trim())) }
            }
            Text("선물 예산", style = T.body, modifier = Modifier.padding(start = 20.dp, top = 16.dp, bottom = 8.dp))
            FlowRow(Modifier.padding(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                for (b in Anniversaries.BUDGETS) {
                    val on = prefs.giftBudget == b
                    Chip(b, on) { save(prefs.copy(giftBudget = if (on) "" else b)) }
                }
            }
            Text("이름·메모는 AI 에 보내지 않아요. 기념일 종류·날짜·동네·예산·둘 다 쉬는 날만 써요.", style = T.small, color = p.muted, modifier = Modifier.padding(20.dp))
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
        Anniversaries.upcoming(listOfNotNull(s.events[screen.eventId]), today, 400).firstOrNull { it.date == screen.date }
            ?: Anniversaries.upcoming(listOfNotNull(s.events[screen.eventId]), today, 400).firstOrNull()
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
            // 머리: D-day 와 이름
            Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 12.dp)) {
                Text(item.ddayLabel, style = T.num(44.sp, FontWeight.ExtraBold, (-0.04).em))
                Text(item.label, style = T.sans(22.sp, FontWeight.ExtraBold), modifier = Modifier.padding(top = 2.dp))
                Text(Dates.formatDay(item.date, withYear = item.date.take(4) != today.take(4)), style = T.body, color = p.muted, modifier = Modifier.padding(top = 2.dp))
            }
            val off = ideas?.offDays.orEmpty()
            if (off.isNotEmpty()) {
                SectionLabel("근처 둘 다 쉬는 날", Modifier.padding(start = 20.dp, top = 10.dp, bottom = 8.dp))
                FlowRow(Modifier.padding(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    for (d in off) Chip(Dates.formatDay(d), d == ideas?.ideas?.plan?.date) { Nav.push(Screen.Editor(date = d, title = item.label)) }
                }
            }
            Divider(Modifier.padding(top = 18.dp), thick = true)
            when {
                busy && ideas == null -> Row(Modifier.fillMaxWidth().padding(28.dp), horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator(color = p.ink, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
                    Text("선물·장소 아이디어를 만드는 중이에요", style = T.body, color = p.muted, modifier = Modifier.padding(start = 10.dp))
                }
                error != null && ideas == null -> Column(Modifier.fillMaxWidth().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(error ?: "", style = T.body, color = p.muted)
                    Pill("다시 해 보기", modifier = Modifier.padding(top = 12.dp)) { load(false) }
                }
                ideas == null -> Column(Modifier.fillMaxWidth().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("AI 도우미를 켜면 선물·장소 아이디어를 받아요.", style = T.body, color = p.muted)
                    Pill("아이디어 받기", filled = true, modifier = Modifier.padding(top = 12.dp)) { load(false) }
                }
                else -> IdeasBody(ideas!!.ideas, item)
            }
            ideas?.let { i ->
                Row(Modifier.fillMaxWidth().padding(20.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    if (i.refreshLeft > 0) Pill(if (busy) "만드는 중" else "다른 아이디어 (${i.refreshLeft})", enabled = !busy) { load(true) }
                    if (error != null) Text(error ?: "", style = T.small, color = p.muted, modifier = Modifier.weight(1f))
                }
            }
        }
    }
    if (askConsent) AiConsentDialog(onDone = { askConsent = false; load(pendingRefresh) }, onDismiss = { askConsent = false })
}

@Composable
private fun IdeasBody(i: AnnIdeasBody, item: Anniversary) {
    val p = LocalPalette.current
    if (i.message.isNotBlank()) Text(i.message, style = T.sans(15.sp, FontWeight.Medium), modifier = Modifier.padding(start = 20.dp, end = 20.dp, top = 18.dp))
    SectionLabel("선물", Modifier.padding(start = 20.dp, top = 22.dp, bottom = 4.dp))
    for (g in i.gifts) IdeaRow(g.name, g.why, g.price)
    SectionLabel("장소", Modifier.padding(start = 20.dp, top = 22.dp, bottom = 4.dp))
    for (x in i.places) IdeaRow(x.name, x.why, x.kind)
    if (i.plan.steps.isNotEmpty()) {
        SectionLabel("하루 계획", Modifier.padding(start = 20.dp, top = 22.dp, bottom = 6.dp))
        Column(Modifier.padding(horizontal = 20.dp).fillMaxWidth().clip(RoundedCornerShape(14.dp)).border(1.dp, p.line, RoundedCornerShape(14.dp)).padding(16.dp)) {
            Text(i.plan.title, style = T.sans(16.sp, FontWeight.Bold))
            if (Regex("""\d{4}-\d{2}-\d{2}""").matches(i.plan.date)) Text(Dates.formatDay(i.plan.date), style = T.small, color = p.muted, modifier = Modifier.padding(top = 2.dp))
            i.plan.steps.forEachIndexed { n, step ->
                Row(Modifier.padding(top = 10.dp)) {
                    Text("${n + 1}", style = T.num(13.sp, FontWeight.ExtraBold), modifier = Modifier.widthIn(min = 18.dp))
                    Text(step, style = T.body, modifier = Modifier.padding(start = 6.dp))
                }
            }
            val date = i.plan.date.takeIf { Regex("""\d{4}-\d{2}-\d{2}""").matches(it) } ?: item.date
            BigButton("이 계획으로 일정 만들기", filled = true, modifier = Modifier.fillMaxWidth().padding(top = 16.dp)) {
                Nav.push(Screen.Editor(date = date, title = i.plan.title.ifBlank { item.label }, memo = i.plan.steps.mapIndexed { n, x -> "${n + 1}. $x" }.joinToString("\n")))
            }
        }
    }
    Spacer(Modifier.height(4.dp))
}

@Composable
private fun IdeaRow(title: String, why: String, tag: String) {
    val p = LocalPalette.current
    Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 10.dp), verticalAlignment = Alignment.Top) {
        Column(Modifier.weight(1f)) {
            Text(title, style = T.sans(15.sp, FontWeight.Bold))
            if (why.isNotBlank()) Text(why, style = T.small, color = p.muted, modifier = Modifier.padding(top = 2.dp))
        }
        if (tag.isNotBlank()) Box(
            Modifier.padding(start = 10.dp).clip(RoundedCornerShape(999.dp)).background(p.soft).padding(horizontal = 9.dp, vertical = 4.dp),
        ) { Text(tag, style = T.sans(11.sp, FontWeight.Bold), color = p.ink) }
    }
}
