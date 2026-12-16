package com.vizney.calendar.ui

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.draw.rotate
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.vizney.calendar.data.ChatUploads
import com.vizney.calendar.data.Repo
import com.vizney.calendar.domain.CalEvent
import com.vizney.calendar.domain.Comment
import com.vizney.calendar.domain.Dates
import com.vizney.calendar.domain.DiaryPhoto
import com.vizney.calendar.domain.Labels
import com.vizney.calendar.domain.Occurrence
import com.vizney.calendar.domain.Lunar
import com.vizney.calendar.domain.Recurrence
import com.vizney.calendar.ui.theme.LocalPalette
import com.vizney.calendar.ui.theme.T
import com.vizney.calendar.ui.theme.categoryColor
import kotlinx.coroutines.delay

fun repeatText(e: CalEvent): String? = when (e.repeat) {
    "none" -> null
    "weekly" -> "매주 " + e.repeatDays.ifEmpty { listOf(Dates.weekday(e.startDate)) }.sorted().joinToString("·") { Dates.WEEKDAYS[it] }
    "lunar_yearly" -> "매년 " + (if (e.lunarMonth != null && e.lunarDay != null) Lunar.format(e.lunarMonth, e.lunarDay, e.lunarLeap) else "음력")
    else -> Labels.REPEAT[e.repeat]
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalFoundationApi::class)
@Composable
fun EventScreen(screen: Screen.Event) {
    val p = LocalPalette.current
    val snap by Repo.data.collectAsState()
    val s = snap ?: return
    val e = s.events[screen.id]
    if (e == null) {
        Column(Modifier.fillMaxSize().statusBarsPadding()) {
            TopBar({ Nav.pop() })
            Empty("지워졌거나 찾을 수 없어요.")
        }
        return
    }
    val occ = remember(e, screen.date) { Recurrence.at(e, screen.date) }
    val cat = s.categories[e.categoryId]
    val comments = remember(s.comments, e.id) { s.comments.values.filter { it.eventId == e.id }.sortedBy { it.createdAt } }
    var draft by remember { mutableStateOf("") }
    var picking by remember { mutableStateOf<Comment?>(null) }
    var viewing by remember { mutableStateOf<Pair<List<DiaryPhoto>, Int>?>(null) }
    val context = LocalContext.current
    val allSending by ChatUploads.sending.collectAsState()
    val sending = allSending.filter { it.eventId == e.id }
    // 사진 고르기: 고르면 바로 올려서 보낸다(준비물 캡처 등)
    val pickPhotos = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(ChatUploads.MAX)) { uris ->
        ChatUploads.send(context, e.id, uris)
    }
    // 물음 아래 붙은 AI 한 줄(물은 말 id → 답)은 대화 말로 세우지 않고 그 말풍선 아래에 둔다
    val ids = comments.mapTo(HashSet()) { it.id }
    val notes = comments.filter { it.bot && it.note && !it.pending && it.body.isNotBlank() && it.replyTo != null }.associateBy { it.replyTo!! }
    val talk = comments.filterNot { it.bot && it.note && it.replyTo in ids }
    // 대화는 메신저처럼 아래부터 쌓는다(reverseLayout: 0번 = 가장 최근 말). 처음 열 때도,
    // 위 요약을 펼치거나 키보드가 떠서 칸이 줄어도 최근 말이 보인다.
    val shown = talk.size + sending.size
    val list = rememberLazyListState()
    // 대화가 없으면 화면이 허전하지 않게 메모·준비물을 펼쳐서 연다.
    var detailOpen by remember(e.id) { mutableStateOf(shown == 0) }
    var seenCount by remember(e.id) { mutableStateOf(shown) }
    LaunchedEffect(shown) {
        if (shown > seenCount) list.animateScrollToItem(0)
        seenCount = shown
    }
    // 물을 만한 말을 보낸 뒤 1분 동안은 AI 한 줄 답이 붙는지 자주 받아 온다
    var askedAt by remember(e.id) { mutableStateOf(0L) }
    val waitingBot = comments.any { it.bot && it.pending }
    LaunchedEffect(waitingBot, askedAt) {
        if (!waitingBot && System.currentTimeMillis() - askedAt > 5_000) return@LaunchedEffect
        val until = System.currentTimeMillis() + 60_000
        while (System.currentTimeMillis() < until) {
            delay(3000)
            runCatching { Repo.pull() }
        }
    }

    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding()) {
        TopBar({ Nav.pop() }) {
            Pill("복사") { Nav.startCopy(e.id, occ.date) }
            Pill("편집", filled = true) { Nav.push(Screen.Editor(id = e.id, date = occ.date)) }
            // 확인 창 없이 바로 지우고, 달력 아래 '되돌리기'로 살린다
            Pill("삭제", danger = true) { Repo.deleteEventUndoable(e.id); Nav.goHome(occ.date) }
            Spacer(Modifier.width(6.dp))
        }
        // 일정 요약은 위에 고정하고, 아래 대화만 넘긴다. 누르면 메모·준비물이 펼쳐진다.
        EventSummary(e, occ, cat?.name, categoryColor(cat?.color, p.dark), expanded = detailOpen, onToggle = { detailOpen = !detailOpen }, nameOf = { s.nameOf(it) })
        LazyColumn(Modifier.weight(1f).fillMaxWidth(), state = list, reverseLayout = true, contentPadding = PaddingValues(top = 8.dp, bottom = 12.dp)) {
            if (comments.isEmpty() && sending.isEmpty()) item {
                Text("이 일정에 대해 이야기하거나 준비물 캡처를 올려 보세요. 날씨·길 상황을 물으면 AI가 찾아봐서 말 아래에 짧게 붙여 줘요.", style = T.small, color = p.muted, modifier = Modifier.padding(horizontal = 24.dp, vertical = 12.dp))
            }
            items(sending.asReversed(), key = { it.key }) { job -> SendingBubble(job) }
            items(talk.asReversed(), key = { it.id }) { c ->
                if (c.bot) BotCard(c, onLong = { picking = c }, onReact = { Repo.toggleReaction(c.id, it) }) else Bubble(
                    c, mine = c.authorId == s.userId, name = c.authorName ?: s.nameOf(c.authorId), photo = s.avatarOf(c.authorId),
                    onLong = { picking = c }, onReact = { Repo.toggleReaction(c.id, it) }, onPhoto = { viewing = c.photos to it },
                    note = notes[c.id],
                )
            }
        }
        // 보내기
        Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(
                Modifier.size(46.dp).clip(CircleShape).border(1.5.dp, p.ink, CircleShape)
                    .clickable(onClickLabel = "사진 보내기") { pickPhotos.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
                contentAlignment = Alignment.Center,
            ) { Icon(Ic.photo, "사진 보내기", tint = p.ink, modifier = Modifier.size(22.dp)) }
            BasicTextField(
                draft, { draft = it },
                textStyle = T.body.copy(color = p.ink),
                cursorBrush = SolidColor(p.ink),
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                maxLines = 5,
                modifier = Modifier.weight(1f).heightIn(min = 46.dp).clip(RoundedCornerShape(23.dp)).border(1.5.dp, p.ink, RoundedCornerShape(23.dp)).padding(horizontal = 18.dp, vertical = 12.dp),
                decorationBox = { inner -> Box { if (draft.isEmpty()) Text("메시지 보내기", style = T.body, color = p.muted); inner() } },
            )
            Box(
                Modifier.size(46.dp).clip(CircleShape).background(if (draft.isBlank()) p.faint else p.ink)
                    .clickable(enabled = draft.isNotBlank(), onClickLabel = "보내기") {
                        if (Bot.worthReading(draft)) askedAt = System.currentTimeMillis()
                        Repo.addComment(e.id, draft.trim()); draft = ""
                    },
                contentAlignment = Alignment.Center,
            ) { Icon(Ic.send, "보내기", tint = p.onInk, modifier = Modifier.size(20.dp)) }
        }
    }

    viewing?.let { (photos, i) -> PhotoViewer(photos, i) { viewing = null } }

    picking?.let { c ->
        ModalBottomSheet(onDismissRequest = { picking = null }, containerColor = p.bg) {
            Column(Modifier.padding(start = 20.dp, end = 20.dp, bottom = 32.dp)) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
                    for (em in Labels.REACTIONS) {
                        val on = c.reactions.any { it.userId == s.userId && it.emoji == em }
                        Box(
                            Modifier.size(52.dp).clip(CircleShape).background(if (on) p.soft else p.bg).clickable { Repo.toggleReaction(c.id, em); picking = null },
                            contentAlignment = Alignment.Center,
                        ) { Text(em, fontSize = 26.sp) }
                    }
                }
                // 내 말과 AI 말은 지울 수 있다
                if (c.authorId == s.userId || c.bot) {
                    Spacer(Modifier.height(16.dp))
                    Row(
                        Modifier.fillMaxWidth().height(52.dp).clip(RoundedCornerShape(14.dp)).clickable { Repo.deleteComment(c.id); picking = null }.padding(horizontal = 8.dp),
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Icon(Ic.trash, null, tint = p.red, modifier = Modifier.size(20.dp))
                        Text("메시지 지우기", style = T.bodyBold, color = p.red)
                    }
                }
            }
        }
    }
}

/**
 * 일정 화면 위에 고정되는 요약: 카테고리 · 제목 · 날짜와 시간, 메모·준비물 칩.
 * 누르면 반복·메모·준비물이 펼쳐지고(바로 체크), 다시 누르면 접힌다. 길면 그 안에서 넘긴다.
 */
@Composable
private fun EventSummary(
    e: CalEvent, occ: Occurrence, catName: String?, catColor: Color,
    expanded: Boolean, onToggle: () -> Unit, nameOf: (String?) -> String,
) {
    val p = LocalPalette.current
    val rep = repeatText(e)
    val hasDetail = rep != null || e.memo.isNotBlank() || e.checklist.isNotEmpty()
    val whenText = if (e.startTime == null) {
        if (occ.multiDay) "${Dates.formatDay(occ.date)} – ${Dates.formatDay(occ.endDate)}" else Dates.formatDay(occ.date)
    } else if (occ.multiDay) {
        "${Dates.formatDay(occ.date)} ${e.startTime} – ${Dates.formatDay(occ.endDate)} ${e.endTime ?: ""}"
    } else {
        "${Dates.formatDay(occ.date)} · ${e.startTime} – ${e.endTime ?: ""}"
    }
    val dur = Dates.duration(occ.date, occ.endDate, e.startTime, e.endTime)
    Column(
        Modifier.fillMaxWidth()
            .then(if (hasDetail) Modifier.clickable(onClickLabel = if (expanded) "접기" else "자세히 보기", onClick = onToggle) else Modifier)
            .padding(start = 24.dp, end = 20.dp, top = 2.dp, bottom = 12.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            ColorBar(catColor, 16.dp, 4.dp)
            Text(catName ?: "카테고리 없음", style = T.label)
            if (e.isAnniversary || e.starred) Icon(Ic.heart, "D-day 로 보는 일정", tint = p.ink, modifier = Modifier.size(12.dp))
        }
        Text(
            e.title, style = T.sans(22.sp, FontWeight.ExtraBold, (-0.02).em).copy(lineHeight = 28.sp),
            maxLines = if (expanded) Int.MAX_VALUE else 2, overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(top = 4.dp),
        )
        Row(Modifier.padding(top = 2.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(whenText, style = T.sans(13.sp, FontWeight.Bold))
            if (dur.isNotBlank()) Text("  $dur", style = T.small, color = p.muted)
        }
        if (hasDetail && !expanded) {
            Row(Modifier.fillMaxWidth().padding(top = 9.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                if (rep != null) SummaryChip { Icon(Ic.repeat, null, tint = p.ink, modifier = Modifier.size(13.dp)); Text(rep, style = T.small, maxLines = 1) }
                if (e.memo.isNotBlank()) SummaryChip { Icon(Ic.note, null, tint = p.ink, modifier = Modifier.size(13.dp)); Text("메모", style = T.small) }
                if (e.checklist.isNotEmpty()) SummaryChip {
                    Text("준비물", style = T.small)
                    Text("${e.checklist.count { it.done }}/${e.checklist.size}", style = T.sans(12.sp, FontWeight.Bold))
                }
                Spacer(Modifier.weight(1f))
                Text("자세히", style = T.small, color = p.muted)
                Icon(Ic.chevron, null, tint = p.muted, modifier = Modifier.size(14.dp).rotate(90f))
            }
        }
        if (expanded) {
            Column(
                Modifier.padding(top = 10.dp).heightIn(max = 320.dp).verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (rep != null) DetailRow(Ic.repeat) { Text(rep, style = T.body) }
                if (e.memo.isNotBlank()) DetailRow(Ic.note) { Text(e.memo, style = T.body.copy(lineHeight = 22.sp)) }
                for (c in e.checklist) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.heightIn(min = 32.dp)) {
                        CheckBox(c.done) { Repo.toggleCheck(e.id, c.id) }
                        Text(c.text, style = T.body.copy(textDecoration = if (c.done) TextDecoration.LineThrough else null), color = if (c.done) p.muted else p.ink)
                        if (c.done && c.doneBy != null) Text(nameOf(c.doneBy), style = T.small, color = p.muted)
                    }
                }
            }
            Row(Modifier.fillMaxWidth().padding(top = 6.dp), horizontalArrangement = Arrangement.End, verticalAlignment = Alignment.CenterVertically) {
                Text("접기", style = T.small, color = p.muted)
                Icon(Ic.chevron, null, tint = p.muted, modifier = Modifier.size(14.dp).rotate(-90f))
            }
        }
    }
    Divider()
}

@Composable
private fun SummaryChip(content: @Composable () -> Unit) {
    val p = LocalPalette.current
    Row(
        Modifier.clip(RoundedCornerShape(999.dp)).border(1.dp, p.line, RoundedCornerShape(999.dp)).padding(horizontal = 10.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) { content() }
}

@Composable
private fun DetailRow(icon: androidx.compose.ui.graphics.vector.ImageVector, content: @Composable () -> Unit) {
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.Top) {
        Icon(icon, null, tint = LocalPalette.current.ink, modifier = Modifier.padding(top = 2.dp).size(18.dp))
        Box(Modifier.weight(1f)) { content() }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun Bubble(c: Comment, mine: Boolean, name: String, photo: String? = null, onLong: () -> Unit, onReact: (String) -> Unit, onPhoto: (Int) -> Unit, note: Comment? = null) {
    val p = LocalPalette.current
    val shape = if (mine) RoundedCornerShape(18.dp, 18.dp, 6.dp, 18.dp) else RoundedCornerShape(18.dp, 18.dp, 18.dp, 6.dp)
    val grouped = c.reactions.groupBy { it.emoji }
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 5.dp),
        horizontalArrangement = if (mine) Arrangement.End else Arrangement.Start,
        verticalAlignment = Alignment.Bottom,
    ) {
        if (!mine) { Avatar(name, filled = false, size = 28.dp, photo = photo); Spacer(Modifier.width(8.dp)) }
        Column(horizontalAlignment = if (mine) Alignment.End else Alignment.Start, verticalArrangement = Arrangement.spacedBy(4.dp)) {
            if (c.photos.isNotEmpty()) {
                PhotoGrid(c.photos.size, ratioOf = { c.photos[it].w.toFloat() / c.photos[it].h.coerceAtLeast(1) }) { i, mod ->
                    val ph = c.photos[i]
                    DriveImage(
                        ph.t,
                        mod.combinedClickable(onClickLabel = "사진 크게 보기", onClick = { onPhoto(i) }, onLongClick = onLong, onLongClickLabel = "반응·지우기"),
                        alignment = Alignment.TopCenter,
                    )
                }
            }
            if (c.body.isNotBlank()) Text(
                c.body,
                style = T.body.copy(lineHeight = 21.sp),
                color = if (mine) p.onInk else p.ink,
                modifier = Modifier.widthIn(max = 270.dp).clip(shape).background(if (mine) p.ink else p.soft)
                    .combinedClickable(onClick = {}, onLongClick = onLong, onLongClickLabel = "반응·지우기")
                    .padding(horizontal = 14.dp, vertical = 10.dp),
            )
            if (note != null) BotNote(note)
            if (grouped.isNotEmpty()) {
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    for ((em, rs) in grouped) {
                        Text(
                            if (rs.size > 1) "$em ${rs.size}" else em, fontSize = 13.sp,
                            modifier = Modifier.clip(RoundedCornerShape(999.dp)).border(1.dp, p.line, RoundedCornerShape(999.dp)).clickable { onReact(em) }.padding(horizontal = 8.dp, vertical = 2.dp),
                        )
                    }
                }
            }
            Text(Dates.stamp(c.createdAt), style = T.sans(11.sp), color = p.muted, modifier = Modifier.padding(horizontal = 4.dp))
        }
    }
}

/** 일정 대화방의 AI. 사람처럼 이름을 붙이지 않고 ✦ 표시와 한 일만 보인다(서버·웹 src/lib/bot.ts 와 같음) */
object Bot {
    /** 아침에 먼저 챙겨 준 카드의 머리글 */
    const val NAME = "미리 챙겨요"
    /** 물음 아래 한 줄을 펼쳤을 때 머리글 */
    const val NOTE_LABEL = "찾아봤어요"
    /** AI 가 읽어 볼 만한 말: 네 글자 이상이고 글자가 있으면(서버도 같은 기준으로만 판단한다) */
    fun worthReading(body: String): Boolean {
        val t = body.trim()
        return t.count { !it.isWhitespace() } >= 4 && t.any { it in '가'..'힣' || it in 'A'..'Z' || it in 'a'..'z' || it in '0'..'9' }
    }
    /** 접힌 한 줄: 답의 첫 문장 */
    fun noteLine(body: String): String {
        val t = body.trim()
        val m = Regex("^.+?[.!?。](?=\\s|$)|^.+?요(?=\\s|$)").find(t)
        return (m?.value ?: t.lineSequence().first()).trim()
    }
    fun addLabel(items: List<String>) = "준비물에 넣기 (${items.joinToString("·")})"
}

/** 물음 아래 AI 한 줄: 첫 문장만 옅게, 누르면 펼쳐 전부와 '준비물에 넣기' */
@Composable
private fun BotNote(c: Comment) {
    val p = LocalPalette.current
    var open by remember(c.id) { mutableStateOf(false) }
    Column(Modifier.widthIn(max = 290.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(
            Modifier.clip(RoundedCornerShape(8.dp)).clickable(onClickLabel = if (open) "접기" else "AI 답 펼치기") { open = !open }.padding(horizontal = 4.dp, vertical = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Icon(Ic.sparkle, null, tint = p.muted, modifier = Modifier.size(12.dp))
            Text(
                if (open) Bot.NOTE_LABEL else Bot.noteLine(c.body),
                style = T.sans(13.sp, if (open) FontWeight.Bold else FontWeight.Normal), color = p.muted,
                maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false),
            )
            if (!open) Icon(Ic.chevron, null, tint = p.muted, modifier = Modifier.size(12.dp))
        }
        if (open) {
            val shape = RoundedCornerShape(14.dp)
            Column(Modifier.clip(shape).border(1.dp, p.line, shape).padding(horizontal = 12.dp, vertical = 10.dp)) {
                Text(c.body, style = T.body.copy(lineHeight = 21.sp), color = p.ink)
                if (c.items.isNotEmpty()) {
                    if (c.itemsAdded) {
                        Text("준비물에 넣었어요", style = T.small, color = p.muted, modifier = Modifier.padding(top = 8.dp))
                    } else {
                        Text(
                            Bot.addLabel(c.items), style = T.sans(14.sp, FontWeight.Bold), color = p.onInk,
                            modifier = Modifier.padding(top = 8.dp).clip(RoundedCornerShape(999.dp)).background(p.ink)
                                .clickable(onClickLabel = "준비물에 넣기") { Repo.addPrepItems(c.id) }
                                .padding(horizontal = 14.dp, vertical = 7.dp),
                        )
                    }
                }
            }
        }
    }
}

/** 아침에 먼저 챙겨 준 말: 대화 사이 테두리 카드(흑백). 준비물이 있으면 '준비물에 넣기' 한 번으로 일정 준비물에 들어간다 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun BotCard(c: Comment, onLong: () -> Unit, onReact: (String) -> Unit) {
    val p = LocalPalette.current
    val shape = RoundedCornerShape(18.dp)
    val grouped = c.reactions.groupBy { it.emoji }
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Column(
            Modifier.fillMaxWidth().clip(shape).border(1.dp, p.ink, shape)
                .combinedClickable(onClick = {}, onLongClick = onLong, onLongClickLabel = "반응·지우기")
                .padding(horizontal = 16.dp, vertical = 14.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                Icon(Ic.sparkle, null, tint = p.muted, modifier = Modifier.size(14.dp))
                Text("${Bot.NAME} · ${Dates.stamp(c.createdAt)}", style = T.sans(12.sp), color = p.muted)
            }
            if (c.pending) {
                Text("찾아보는 중…", style = T.body, color = p.muted, modifier = Modifier.padding(top = 6.dp))
            } else {
                Text(c.body, style = T.body.copy(lineHeight = 22.sp), color = p.ink, modifier = Modifier.padding(top = 6.dp))
                if (c.items.isNotEmpty()) {
                    if (c.itemsAdded) {
                        Text("준비물에 넣었어요", style = T.small, color = p.muted, modifier = Modifier.padding(top = 10.dp))
                    } else {
                        Text(
                            Bot.addLabel(c.items), style = T.sans(14.sp, FontWeight.Bold), color = p.onInk,
                            modifier = Modifier.padding(top = 10.dp).clip(RoundedCornerShape(999.dp)).background(p.ink)
                                .clickable(onClickLabel = "준비물에 넣기") { Repo.addPrepItems(c.id) }
                                .padding(horizontal = 14.dp, vertical = 7.dp),
                        )
                    }
                }
            }
        }
        if (grouped.isNotEmpty()) {
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                for ((em, rs) in grouped) {
                    Text(
                        if (rs.size > 1) "$em ${rs.size}" else em, fontSize = 13.sp,
                        modifier = Modifier.clip(RoundedCornerShape(999.dp)).border(1.dp, p.line, RoundedCornerShape(999.dp)).clickable { onReact(em) }.padding(horizontal = 8.dp, vertical = 2.dp),
                    )
                }
            }
        }
    }
}

/**
 * 말풍선 속 사진 자리. 한 장이면 220dp 너비에 사진 비율대로(세로로 긴 캡처는 위쪽부터 잘라 보임),
 * 여러 장이면 두 장씩 정사각형으로.
 */
@Composable
private fun PhotoGrid(count: Int, ratioOf: ((Int) -> Float)? = null, cell: @Composable (Int, Modifier) -> Unit) {
    val shape = RoundedCornerShape(14.dp)
    // 흰 캡처도 바탕과 구분되게 옅은 테두리
    val edge = Modifier.clip(shape).border(1.dp, LocalPalette.current.line, shape)
    if (count == 1) {
        cell(0, Modifier.width(220.dp).aspectRatio((ratioOf?.invoke(0) ?: 0.75f).coerceIn(0.6f, 1.6f)).then(edge))
        return
    }
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        for (row in (0 until count).chunked(2)) {
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                for (i in row) cell(i, Modifier.size(108.dp).then(edge))
            }
        }
    }
}

/** 올리는 중인 사진: 고른 사진을 흐리게 두고 '올리는 중 1/3' */
@Composable
private fun SendingBubble(job: ChatUploads.Sending) {
    val p = LocalPalette.current
    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 5.dp), horizontalArrangement = Arrangement.End) {
        Column(horizontalAlignment = Alignment.End) {
            Box {
                PhotoGrid(job.uris.size) { i, mod -> UriImage(job.uris[i], mod) }
                Box(Modifier.matchParentSize().clip(RoundedCornerShape(14.dp)).background(Color(0x99FFFFFF)))
            }
            Text("올리는 중 ${job.done}/${job.uris.size}", style = T.sans(11.sp), color = p.muted, modifier = Modifier.padding(top = 3.dp, end = 4.dp))
        }
    }
}
