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
import com.vizney.calendar.domain.Lunar
import com.vizney.calendar.domain.Recurrence
import com.vizney.calendar.ui.theme.LocalPalette
import com.vizney.calendar.ui.theme.T
import com.vizney.calendar.ui.theme.categoryColor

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
    // 대화가 있으면 처음부터 맨 아래(최근 말)에서 연다. 일정 내용은 위로 올리면 보인다.
    // 앞의 세 줄(일정 정보·자세히·'대화' 제목) 뒤에 말과 올리는 중인 사진이 온다.
    val shown = comments.size + sending.size
    val list = rememberLazyListState(initialFirstVisibleItemIndex = if (shown > 0) 2 + shown else 0)
    var seenCount by remember(e.id) { mutableStateOf(shown) }
    LaunchedEffect(shown) {
        if (shown > seenCount) list.animateScrollToItem(list.layoutInfo.totalItemsCount.coerceAtLeast(1) - 1)
        seenCount = shown
    }

    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding()) {
        TopBar({ Nav.pop() }) {
            Pill("복사") { Nav.startCopy(e.id, occ.date) }
            Pill("편집", filled = true) { Nav.push(Screen.Editor(id = e.id, date = occ.date)) }
            // 확인 창 없이 바로 지우고, 달력 아래 '되돌리기'로 살린다
            Pill("삭제", danger = true) { Repo.deleteEventUndoable(e.id); Nav.goHome(occ.date) }
            Spacer(Modifier.width(6.dp))
        }
        LazyColumn(Modifier.weight(1f).fillMaxWidth(), state = list, contentPadding = PaddingValues(bottom = 12.dp)) {
            item {
                Column(Modifier.padding(horizontal = 24.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        ColorBar(categoryColor(cat?.color, p.dark), 18.dp, 4.dp)
                        Text(cat?.name ?: "카테고리 없음", style = T.label)
                        if (e.isAnniversary) { Icon(Ic.heart, null, tint = p.ink, modifier = Modifier.size(13.dp)); Text("기념일", style = T.label) }
                    }
                    Text(e.title, style = T.sans(30.sp, FontWeight.ExtraBold, (-0.02).em).copy(lineHeight = 36.sp))
                    if (e.startTime == null) {
                        Column {
                            Text(if (occ.multiDay) "${Dates.formatDay(occ.date)} – ${Dates.formatDay(occ.endDate)}" else Dates.formatDayLong(occ.date), style = T.sans(18.sp, FontWeight.Bold))
                            Text(Dates.duration(occ.date, occ.endDate, null, null), style = T.small, color = p.muted)
                        }
                    } else {
                        Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                            Column {
                                Text(Dates.formatDayLong(occ.date), style = T.small, color = p.muted)
                                Text(e.startTime, style = T.num(26.sp, FontWeight.Bold, (-0.02).em))
                            }
                            Box(Modifier.weight(1f).padding(bottom = 15.dp).height(1.5.dp).background(p.ink))
                            Column(horizontalAlignment = Alignment.End) {
                                Text(if (occ.multiDay) Dates.formatDayLong(occ.endDate) else Dates.duration(occ.date, occ.endDate, e.startTime, e.endTime), style = T.small, color = p.muted)
                                Text(e.endTime ?: "", style = T.num(26.sp, FontWeight.Bold, (-0.02).em))
                            }
                        }
                    }
                }
            }
            item {
                val rep = repeatText(e)
                if (rep != null || e.memo.isNotBlank() || e.checklist.isNotEmpty()) {
                    Column(Modifier.padding(horizontal = 24.dp, vertical = 10.dp)) {
                        Divider()
                        Column(Modifier.padding(vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            if (rep != null) DetailRow(Ic.repeat) { Text(rep, style = T.body) }
                            if (e.memo.isNotBlank()) DetailRow(Ic.note) { Text(e.memo, style = T.body.copy(lineHeight = 22.sp)) }
                            for (c in e.checklist) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.heightIn(min = 32.dp)) {
                                    CheckBox(c.done) { Repo.toggleCheck(e.id, c.id) }
                                    Text(c.text, style = T.body.copy(textDecoration = if (c.done) TextDecoration.LineThrough else null), color = if (c.done) p.muted else p.ink)
                                    if (c.done && c.doneBy != null) Text(s.nameOf(c.doneBy), style = T.small, color = p.muted)
                                }
                            }
                        }
                        Divider()
                    }
                }
            }
            item {
                Text(
                    if (comments.isEmpty()) "대화" else "대화 ${comments.size}",
                    style = T.sans(12.sp, FontWeight.Bold, 0.04.em),
                    modifier = Modifier.padding(start = 24.dp, top = 14.dp, bottom = 8.dp),
                )
                if (comments.isEmpty() && sending.isEmpty()) Text("이 일정에 대해 이야기하거나 준비물 캡처를 올려 보세요.", style = T.small, color = p.muted, modifier = Modifier.padding(horizontal = 24.dp))
            }
            items(comments, key = { it.id }) { c ->
                Bubble(
                    c, mine = c.authorId == s.userId, name = c.authorName ?: s.nameOf(c.authorId), photo = s.avatarOf(c.authorId),
                    onLong = { picking = c }, onReact = { Repo.toggleReaction(c.id, it) }, onPhoto = { viewing = c.photos to it },
                )
            }
            items(sending, key = { it.key }) { job -> SendingBubble(job) }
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
                    .clickable(enabled = draft.isNotBlank(), onClickLabel = "보내기") { Repo.addComment(e.id, draft.trim()); draft = "" },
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
                if (c.authorId == s.userId) {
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

@Composable
private fun DetailRow(icon: androidx.compose.ui.graphics.vector.ImageVector, content: @Composable () -> Unit) {
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.Top) {
        Icon(icon, null, tint = LocalPalette.current.ink, modifier = Modifier.padding(top = 2.dp).size(18.dp))
        Box(Modifier.weight(1f)) { content() }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun Bubble(c: Comment, mine: Boolean, name: String, photo: String? = null, onLong: () -> Unit, onReact: (String) -> Unit, onPhoto: (Int) -> Unit) {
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
