package com.vizney.calendar.ui

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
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
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.draw.rotate
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.vizney.calendar.data.ChatPdfs
import com.vizney.calendar.data.ChatUploads
import com.vizney.calendar.data.ChatVideos
import com.vizney.calendar.data.Repo
import com.vizney.calendar.domain.Anniversaries
import com.vizney.calendar.domain.CalEvent
import com.vizney.calendar.domain.ChatFile
import com.vizney.calendar.domain.ChatRun
import com.vizney.calendar.domain.Comment
import com.vizney.calendar.domain.Dates
import com.vizney.calendar.domain.DiaryPhoto
import com.vizney.calendar.domain.Labels
import com.vizney.calendar.domain.Occurrence
import com.vizney.calendar.domain.PdfFile
import com.vizney.calendar.domain.PhotoFile
import com.vizney.calendar.domain.Lunar
import com.vizney.calendar.domain.Recurrence
import com.vizney.calendar.domain.Remind
import com.vizney.calendar.domain.RepeatEdit
import com.vizney.calendar.domain.VideoFile
import com.vizney.calendar.ui.theme.LocalPalette
import com.vizney.calendar.ui.theme.T
import com.vizney.calendar.ui.theme.categoryColor
import kotlinx.coroutines.delay

/** '매주 월·수 반복', '2주마다 금 반복 · 3월 31일까지'. 반복이 없으면 null */
fun repeatText(e: CalEvent): String? = when {
    e.repeat == "none" -> null
    e.repeat == "lunar_yearly" && e.lunarMonth != null && e.lunarDay != null -> RepeatEdit.text(e).replace(Labels.REPEAT["lunar_yearly"].orEmpty(), "매년 " + Lunar.format(e.lunarMonth, e.lunarDay, e.lunarLeap))
    else -> RepeatEdit.text(e)
}

/** 장소를 지도에서 연다: 지도 링크를 붙여 넣었으면 그 링크, 아니면 폰의 지도 앱(없으면 네이버 지도 웹) */
private fun openPlace(context: android.content.Context, place: String) {
    val link = Regex("https?://\\S+").find(place)?.value
    val q = android.net.Uri.encode(place.trim())
    fun view(url: String) = runCatching { context.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(url))) }.isSuccess
    if (link != null) { view(link); return }
    if (!view("geo:0,0?q=$q")) view("https://map.naver.com/p/search/$q")
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalFoundationApi::class, ExperimentalLayoutApi::class)
@Composable
fun EventScreen(screen: Screen.Event) {
    val p = LocalPalette.current
    val snap by Repo.data.collectAsState()
    val s = snap ?: return
    val e = s.events[screen.id]
    if (e == null) {
        // 알림을 눌러 막 열었으면 아직 받아 오기 전일 수 있다: 한 번 받아 본 뒤에 없다고 한다
        val syncing by Repo.syncing.collectAsState()
        var looked by remember(screen.id) { mutableStateOf(false) }
        LaunchedEffect(screen.id) {
            try { Repo.pull() } catch (x: kotlinx.coroutines.CancellationException) { throw x } catch (x: Exception) { }
            delay(1_000)
            looked = true
        }
        Column(Modifier.fillMaxSize().statusBarsPadding()) {
            TopBar({ Nav.pop() })
            Empty(if (looked && !syncing) "지워졌거나 찾을 수 없어요." else "일정을 받아 오고 있어요…")
        }
        return
    }
    val occ = remember(e, screen.date) { Recurrence.at(e, screen.date) }
    val cat = s.categories[e.categoryId]
    // 혼자 쓸 때 아래 칸은 대화가 아니라 메모와 AI 에게 묻는 자리다
    val alone = rememberAlone(s)
    val aiOn = s.me?.prefs?.aiConsent != null
    val comments = remember(s.comments, e.id) { s.comments.values.filter { it.eventId == e.id }.sortedBy { it.createdAt } }
    var draft by rememberSaveable(e.id) { mutableStateOf("") }
    // 반복 일정은 어디까지 고칠지·지울지 먼저 고른다
    var askEdit by remember { mutableStateOf(false) }
    var askRemove by remember { mutableStateOf(false) }
    var picking by remember { mutableStateOf<Comment?>(null) }
    var attaching by remember { mutableStateOf(false) }
    var viewing by remember { mutableStateOf<Pair<List<DiaryPhoto>, Int>?>(null) }
    val context = LocalContext.current
    val savePhotos = rememberPhotoSaver()
    val saveVideo = rememberVideoSaver()
    // 재생 중인 동영상이 붙은 말. 폰을 눕혀도 이어서 보이게 저장해 둔다
    var watching by rememberSaveable(e.id) { mutableStateOf<String?>(null) }
    val allSending by ChatUploads.sending.collectAsState()
    val sending = allSending.filter { it.eventId == e.id }
    // 사진·동영상 고르기: 고르면 바로 올려서 보낸다(준비물 캡처 등). 사진은 모아 말 하나, 동영상은 하나마다 말 하나
    val pickPhotos = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(ChatUploads.MAX)) { uris ->
        val (videos, photos) = uris.partition { context.contentResolver.getType(it).orEmpty().startsWith("video/") }
        ChatUploads.send(context, e.id, photos)
        ChatVideos.send(context, e.id, videos)
    }
    val allVideos by ChatVideos.sending.collectAsState()
    val sendingVideos = allVideos.filter { it.eventId == e.id }
    // PDF 고르기: 폰의 파일 고르기 창이 열리고, 고르면 바로 올려 카드로 보낸다
    val pickPdfs = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris -> ChatPdfs.send(context, e.id, uris) }
    val allPdfs by ChatPdfs.sending.collectAsState()
    val sendingPdfs = allPdfs.filter { it.eventId == e.id }
    val openingPdf by ChatPdfs.opening.collectAsState()
    // 대화는 메신저처럼 아래부터 쌓는다(reverseLayout: 0번 = 가장 최근 말). 처음 열 때도,
    // 위 요약을 펼치거나 키보드가 떠서 칸이 줄어도 최근 말이 보인다.
    val shown = comments.size + sending.size + sendingPdfs.size + sendingVideos.size
    val list = rememberLazyListState()
    // 대화가 없으면 화면이 허전하지 않게 메모·준비물을 펼쳐서 연다.
    var detailOpen by remember(e.id) { mutableStateOf(shown == 0) }
    // 준비물을 적는 중(키보드가 떠 있을 때)에는 대화 입력 칸을 치워 자리를 넓힌다
    var addingCheck by remember(e.id) { mutableStateOf(false) }
    val imeOpen = WindowInsets.isImeVisible
    var seenCount by remember(e.id) { mutableStateOf(shown) }
    LaunchedEffect(shown) {
        if (shown > seenCount) list.animateScrollToItem(0)
        seenCount = shown
    }
    // 물을 만한 말을 보낸 뒤나 AI 가 찾아보는 중(•••)이면 2분까지 자주 받아 온다
    var askedAt by remember(e.id) { mutableStateOf(0L) }
    val waitingBot = comments.any { it.bot && it.pending }
    LaunchedEffect(waitingBot, askedAt) {
        if (!waitingBot && System.currentTimeMillis() - askedAt > 5_000) return@LaunchedEffect
        val until = System.currentTimeMillis() + 120_000
        while (System.currentTimeMillis() < until) {
            delay(3000)
            runCatching { Repo.pull() }
        }
    }

    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding()) {
        TopBar({ Nav.pop() }) {
            Pill("복사") { Nav.startCopy(e.id, occ.date, s.tabOf(e.categoryId)) }
            Pill("편집", filled = true) { if (e.repeat == "none") Nav.push(Screen.Editor(id = e.id, date = occ.date)) else askEdit = true }
            // 확인 창 없이 바로 지우고, 달력 아래 '되돌리기'로 살린다
            Pill("삭제", danger = true) { if (e.repeat != "none") askRemove = true else { Repo.deleteEventUndoable(e.id); Nav.goHome(occ.date, s.tabOf(e.categoryId)) } }
            Spacer(Modifier.width(6.dp))
        }
        // 일정 요약은 위에 고정하고, 아래 대화만 넘긴다. 누르면 메모·준비물이 펼쳐진다.
        EventSummary(e, occ, cat?.name, categoryColor(cat?.color, p.dark), showCat = cat?.isTodo == true || cat?.tab == true || !s.oneCategory, canHeart = cat?.isTodo != true, expanded = detailOpen, onToggle = { detailOpen = !detailOpen }, onAdding = { addingCheck = it }, nameOf = { s.nameOf(it) })
        val bot = s.bot
        LazyColumn(Modifier.weight(1f).fillMaxWidth(), state = list, reverseLayout = true, contentPadding = PaddingValues(top = 8.dp, bottom = 12.dp)) {
            if (shown == 0) item {
                Text(
                    when {
                        !alone -> "이 일정에 대해 이야기하거나 준비물 캡처, 예약 PDF를 올려 보세요. 날씨·길 상황을 물으면 AI도 대화에 들어와 찾아봐 줘요."
                        aiOn -> "날씨·길 상황처럼 궁금한 걸 적으면 AI가 찾아봐 답해 줘요. 메모나 준비물 캡처, 예약 PDF를 남겨 둬도 좋아요."
                        else -> "메모나 준비물 캡처, 예약 PDF를 남겨 보세요. 설정에서 AI를 켜면 날씨·길 상황도 물어볼 수 있어요."
                    },
                    style = T.small, color = p.muted, modifier = Modifier.padding(horizontal = 24.dp, vertical = 12.dp))
            }
            items(sendingPdfs.asReversed(), key = { it.key }) { f ->
                Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 5.dp), horizontalArrangement = Arrangement.End) {
                    PdfCard(f.name, "올리는 중", waiting = true)
                }
            }
            items(sendingVideos.asReversed(), key = { it.key }) { job -> SendingVideo(job) }
            items(sending.asReversed(), key = { it.key }) { job -> SendingBubble(job) }
            // 짝·AI 말은 같은 모양: 같은 사람이 이어 말하면 첫 말에만 프사·이름(domain/ChatRun.kt)
            itemsIndexed(comments.asReversed(), key = { _, it -> it.id }) { ri, c ->
                val older = comments.getOrNull(comments.size - 2 - ri)
                Bubble(
                    c, mine = c.authorId == s.userId, first = !ChatRun.sameRun(older, c),
                    name = if (c.bot) bot.name else c.authorName ?: s.nameOf(c.authorId),
                    photo = if (c.bot) bot.avatar?.t else s.avatarOf(c.authorId),
                    onLong = { picking = c }, onReact = { Repo.toggleReaction(c.id, it) }, onPhoto = { if (c.video != null) watching = c.id else viewing = c.photos to it },
                    opening = c.file != null && c.file.id == openingPdf, onFile = { ChatPdfs.open(context, it) },
                )
            }
        }
        // 보내기
        if (!(addingCheck && imeOpen)) Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(
                Modifier.size(46.dp).clip(CircleShape).border(1.5.dp, p.ink, CircleShape)
                    .clickable(onClickLabel = "사진·동영상·PDF 보내기") { attaching = true; Repo.warmUploads() },
                contentAlignment = Alignment.Center,
            ) { Icon(Ic.plus, "사진·동영상·PDF 보내기", tint = p.ink, modifier = Modifier.size(22.dp)) }
            BasicTextField(
                draft, { draft = it },
                textStyle = T.body.copy(color = p.ink),
                cursorBrush = SolidColor(p.ink),
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                maxLines = 5,
                modifier = Modifier.weight(1f).heightIn(min = 46.dp).clip(RoundedCornerShape(23.dp)).border(1.5.dp, p.ink, RoundedCornerShape(23.dp)).padding(horizontal = 18.dp, vertical = 12.dp),
                decorationBox = { inner -> Box { if (draft.isEmpty()) Text(if (!alone) "메시지 보내기" else if (aiOn) "AI에게 묻거나 메모 남기기" else "메모 남기기", style = T.body, color = p.muted); inner() } },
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
    if (askEdit) ChoiceDialog("반복되는 일정이에요. 어디까지 고칠까요?", listOf(true to "이 날만", false to "반복 전체"), onDismiss = { askEdit = false }) { one ->
        askEdit = false
        Nav.push(Screen.Editor(id = e.id, date = occ.date, one = occ.date.takeIf { one }))
    }
    if (askRemove) RemoveScopeDialog(e, occ.date, onDismiss = { askRemove = false }) {
        askRemove = false
        Repo.removeEvent(e.id, occ.date, it)
        Nav.goHome(occ.date, s.tabOf(e.categoryId))
    }
    watching?.let { id -> s.comments[id]?.video?.let { VideoViewer(it) { watching = null } } }

    // 입력 칸 왼쪽 + 를 누르면: 사진·동영상과 PDF 중에 고른다
    if (attaching) {
        ModalBottomSheet(onDismissRequest = { attaching = false }, containerColor = p.bg) {
            Column(Modifier.padding(start = 20.dp, end = 20.dp, bottom = 32.dp)) {
                SheetAction(Ic.photo, "사진·동영상") { attaching = false; pickPhotos.launch(orderedPhotos(ChatUploads.MAX, videos = true)) }
                SheetAction(Ic.file, "PDF") { attaching = false; pickPdfs.launch(arrayOf("application/pdf")) }
            }
        }
    }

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
                Spacer(Modifier.height(16.dp))
                if (c.body.isNotBlank() && !c.pending && c.file == null) SheetAction(Ic.copy, "글 복사") { copyTalk(context, c.body); picking = null }
                if (c.video != null) SheetAction(Ic.download, "동영상 저장") { saveVideo(c.video); picking = null }
                else if (c.photos.isNotEmpty()) SheetAction(Ic.download, PhotoFile.label(c.photos.size)) { savePhotos(c.photos); picking = null }
                // 내 말과 AI 말은 지울 수 있다
                if (c.authorId == s.userId || c.bot) SheetAction(Ic.trash, "메시지 지우기", tint = p.red) { Repo.deleteComment(c.id); picking = null }
            }
        }
    }
}

/** 아래에서 뜨는 창의 한 줄(글 복사·사진 저장·지우기, 사진·동영상·PDF 고르기) */
@Composable
internal fun SheetAction(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, tint: Color = LocalPalette.current.ink, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().height(52.dp).clip(RoundedCornerShape(14.dp)).clickable(role = Role.Button, onClick = onClick).padding(horizontal = 8.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(icon, null, tint = tint, modifier = Modifier.size(20.dp))
        Text(label, style = T.bodyBold, color = tint)
    }
}

/**
 * 일정 화면 위에 고정되는 요약: 카테고리 · 제목 · 날짜와 시간, 메모·준비물 칩.
 * 누르면 반복·메모·준비물이 펼쳐지고, 다시 누르면 접힌다. 길면 그 안에서 넘긴다.
 * 준비물은 편집에 들어가지 않고 여기서 바로 체크하고, 연달아 추가하고, 눌러서 고친다(2026-12-24 사용자).
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun EventSummary(
    e: CalEvent, occ: Occurrence, catName: String?, catColor: Color, showCat: Boolean, canHeart: Boolean,
    expanded: Boolean, onToggle: () -> Unit, onAdding: (Boolean) -> Unit, nameOf: (String?) -> String,
) {
    val p = LocalPalette.current
    val rep = repeatText(e)
    val remind = Remind.label(e)
    val context = LocalContext.current
    // 접힌 요약의 '+ 준비물'을 누르면 펼치면서 바로 적게 커서를 둔다
    var focusAdd by remember(e.id) { mutableStateOf(false) }
    var adding by remember(e.id) { mutableStateOf(false) }
    val scroll = rememberScrollState()
    val imeOpen = WindowInsets.isImeVisible
    // 키보드가 뜨거나 한 줄 늘면 적는 칸(맨 아래)이 보이게 내린다
    LaunchedEffect(adding, imeOpen, e.checklist.size) {
        if (!adding) return@LaunchedEffect
        delay(if (imeOpen) 60 else 300)
        scroll.animateScrollTo(scroll.maxValue)
    }
    val whenText = if (e.startTime == null) {
        if (occ.multiDay) "${Dates.formatDay(occ.date)} – ${Dates.formatDay(occ.endDate)}" else Dates.formatDay(occ.date)
    } else if (occ.multiDay) {
        "${Dates.formatDay(occ.date)} ${e.startTime} – ${Dates.formatDay(occ.endDate)} ${e.endTime ?: ""}"
    } else {
        "${Dates.formatDay(occ.date)} · ${e.startTime} – ${e.endTime ?: ""}"
    }
    val dur = Dates.duration(occ.date, occ.endDate, e.startTime, e.endTime)
    Column(Modifier.fillMaxWidth()) {
        // 펼치고 접기는 머리(제목·날짜)와 '접기' 줄에서만: 준비물을 적다가 옆을 눌러 접히지 않게
        Column(
            Modifier.fillMaxWidth()
                .clickable(onClickLabel = if (expanded) "접기" else "자세히 보기") { focusAdd = false; onToggle() }
                .padding(start = 24.dp, end = 20.dp, top = 2.dp, bottom = if (expanded) 4.dp else 12.dp),
        ) {
            // 일정 카테고리가 하나뿐이면 이름을 적지 않는다
            if (showCat) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ColorBar(catColor, 16.dp, 4.dp)
                Text(catName ?: "카테고리 없음", style = T.label)
            }
            // 제목 옆 하트: 편집에 들어가지 않고 바로 켜고 끈다(2026-12-18 사용자). 규칙은 편집 화면과 같은 Anniversaries.applyHeart
            Row(Modifier.padding(top = 4.dp), verticalAlignment = Alignment.Top) {
                Text(
                    e.title, style = T.sans(22.sp, FontWeight.ExtraBold, (-0.02).em).copy(lineHeight = 28.sp),
                    maxLines = if (expanded) Int.MAX_VALUE else 2, overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                if (canHeart) {
                    val hearted = Anniversaries.isHearted(e)
                    Box(
                        Modifier.padding(start = 8.dp).offset(y = (-7).dp).size(42.dp).clip(CircleShape)
                            .toggleable(hearted, role = Role.Switch) { Repo.saveEvent(Anniversaries.applyHeart(e, it)) },
                        contentAlignment = Alignment.Center,
                    ) { Icon(if (hearted) Ic.heart else Ic.heartLine, "달력 위에 D-day 로 보기", tint = if (hearted) p.ink else p.muted, modifier = Modifier.size(26.dp)) }
                }
            }
            Row(Modifier.padding(top = 2.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(whenText, style = T.sans(13.sp, FontWeight.Bold))
                if (dur.isNotBlank()) Text("  $dur", style = T.small, color = p.muted)
            }
            if (!expanded) {
                Row(Modifier.fillMaxWidth().padding(top = 9.dp), verticalAlignment = Alignment.CenterVertically) {
                  // 칩이 많으면 옆으로 민다('자세히'는 늘 보이게)
                  Row(Modifier.weight(1f).horizontalScroll(rememberScrollState()), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (e.place.isNotBlank()) SummaryChip { Icon(Ic.pin, null, tint = p.ink, modifier = Modifier.size(13.dp)); Text(e.place, style = T.small, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.widthIn(max = 160.dp)) }
                    if (remind.isNotEmpty()) SummaryChip { Icon(Ic.bell, null, tint = p.ink, modifier = Modifier.size(13.dp)); Text(remind, style = T.small, maxLines = 1) }
                    if (rep != null) SummaryChip { Icon(Ic.repeat, null, tint = p.ink, modifier = Modifier.size(13.dp)); Text(rep, style = T.small, maxLines = 1) }
                    if (e.memo.isNotBlank()) SummaryChip { Icon(Ic.note, null, tint = p.ink, modifier = Modifier.size(13.dp)); Text("메모", style = T.small) }
                    if (e.checklist.isNotEmpty()) SummaryChip {
                        Text("준비물", style = T.small)
                        Text("${e.checklist.count { it.done }}/${e.checklist.size}", style = T.sans(12.sp, FontWeight.Bold))
                    } else SummaryChip(onClick = { focusAdd = true; onToggle() }) {
                        Icon(Ic.plus, null, tint = p.ink, modifier = Modifier.size(13.dp))
                        Text("준비물", style = T.sans(12.sp, FontWeight.Bold))
                    }
                  }
                    Text("자세히", style = T.small, color = p.muted, modifier = Modifier.padding(start = 8.dp))
                    Icon(Ic.chevron, null, tint = p.muted, modifier = Modifier.size(14.dp).rotate(90f))
                }
            }
        }
        if (expanded) {
            Column(
                Modifier.weight(1f, fill = false).padding(start = 24.dp, end = 20.dp, top = 6.dp).heightIn(max = 320.dp).verticalScroll(scroll),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (e.place.isNotBlank()) DetailRow(Ic.pin) {
                    Row(Modifier.fillMaxWidth().clickable(role = Role.Button, onClickLabel = "지도 보기") { openPlace(context, e.place) }, verticalAlignment = Alignment.CenterVertically) {
                        Text(e.place, style = T.body, modifier = Modifier.weight(1f))
                        Text("지도 보기", style = T.sans(12.sp, FontWeight.Bold), modifier = Modifier.padding(start = 10.dp))
                    }
                }
                if (remind.isNotEmpty()) DetailRow(Ic.bell) { Text("$remind 알림", style = T.body) }
                if (rep != null) DetailRow(Ic.repeat) { Text(rep, style = T.body) }
                if (e.memo.isNotBlank()) DetailRow(Ic.note) { Text(e.memo, style = T.body.copy(lineHeight = 22.sp)) }
                Column {
                    for (c in e.checklist) androidx.compose.runtime.key(c.id) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.heightIn(min = 40.dp)) {
                            CheckBox(c.done) { Repo.toggleCheck(e.id, c.id) }
                            CheckText(c) { Repo.renameTodo(e.id, c.id, it) }
                            if (c.done && c.doneBy != null) Text(nameOf(c.doneBy), style = T.small, color = p.muted)
                        }
                    }
                    CheckAdd("준비물 추가", focusNow = focusAdd, onFocus = { adding = it; onAdding(it) }) { Repo.addCheck(e.id, it) }
                }
            }
            Row(
                Modifier.fillMaxWidth().clickable(onClickLabel = "접기") { focusAdd = false; onToggle() }.padding(start = 24.dp, end = 20.dp, top = 6.dp, bottom = 12.dp),
                horizontalArrangement = Arrangement.End, verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("접기", style = T.small, color = p.muted)
                Icon(Ic.chevron, null, tint = p.muted, modifier = Modifier.size(14.dp).rotate(-90f))
            }
        }
    }
    Divider()
}

@Composable
private fun SummaryChip(onClick: (() -> Unit)? = null, content: @Composable () -> Unit) {
    val p = LocalPalette.current
    Row(
        Modifier.clip(RoundedCornerShape(999.dp)).border(1.dp, if (onClick != null) p.ink else p.line, RoundedCornerShape(999.dp))
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier).padding(horizontal = 10.dp, vertical = 4.dp),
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
private fun Bubble(c: Comment, mine: Boolean, first: Boolean, name: String, photo: String? = null, onLong: () -> Unit, onReact: (String) -> Unit, onPhoto: (Int) -> Unit, opening: Boolean = false, onFile: (ChatFile) -> Unit = {}) {
    val p = LocalPalette.current
    val shape = if (mine) RoundedCornerShape(18.dp, 18.dp, 6.dp, 18.dp) else RoundedCornerShape(18.dp, 18.dp, 18.dp, 6.dp)
    val grouped = c.reactions.groupBy { it.emoji }
    Row(
        Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = if (first) 9.dp else 3.dp, bottom = 3.dp),
        horizontalArrangement = if (mine) Arrangement.End else Arrangement.Start,
        // 짝·AI 모두 프사를 위에 두고 이름·말풍선(AI 는 준비물 추가 버튼도)을 그 옆에 쌓는다
        verticalAlignment = Alignment.Top,
    ) {
        if (!mine) {
            // 이어 말하면 프사 자리만 비운다. AI 프사는 설정에서 바꾼 사진, 없으면 로봇
            if (!first) Spacer(Modifier.width(28.dp))
            else if (c.bot) BotAvatar(photo, 28.dp) else Avatar(name, filled = false, size = 28.dp, photo = photo)
            Spacer(Modifier.width(8.dp))
        }
        Column(
            // AI 말은 말풍선과 버튼 너비를 맞춘다
            if (c.bot) Modifier.width(IntrinsicSize.Max) else Modifier,
            horizontalAlignment = if (mine) Alignment.End else Alignment.Start, verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            if (!mine && first && name.isNotBlank()) Text(name, style = T.sans(12.sp), color = p.muted, modifier = Modifier.padding(horizontal = 4.dp))
            if (c.photos.isNotEmpty()) {
                PhotoGrid(c.photos.size, ratioOf = { c.photos[it].w.toFloat() / c.photos[it].h.coerceAtLeast(1) }) { i, mod ->
                    val ph = c.photos[i]
                    Box(mod.combinedClickable(onClickLabel = if (c.video != null) "동영상 재생" else "사진 크게 보기", onClick = { onPhoto(i) }, onLongClick = onLong, onLongClickLabel = "반응·저장·지우기")) {
                        DriveImage(ph.t, Modifier.fillMaxSize(), alignment = Alignment.TopCenter)
                        if (c.video != null) PlayMark(c.video.ms)
                    }
                }
            }
            // PDF 말의 body 는 옛 앱용 글이라 카드만 보인다
            if (c.file != null) PdfCard(
                c.file.name, if (opening) "여는 중" else "PDF · ${PdfFile.size(c.file.size)}",
                Modifier.combinedClickable(onClickLabel = "PDF 열기", onClick = { onFile(c.file) }, onLongClick = onLong, onLongClickLabel = "반응·지우기"),
            ) else if (c.bot && c.pending) Text(
                "•••", style = T.body, color = p.muted,
                modifier = Modifier.clip(shape).background(p.soft).padding(horizontal = 14.dp, vertical = 10.dp),
            ) else if (c.body.isNotBlank()) Text(
                c.body,
                style = T.body.copy(lineHeight = 21.sp),
                color = if (mine) p.onInk else p.ink,
                modifier = Modifier.widthIn(max = 270.dp).clip(shape).background(if (mine) p.ink else p.soft)
                    .combinedClickable(onClick = {}, onLongClick = onLong, onLongClickLabel = "반응·복사·지우기")
                    .padding(horizontal = 14.dp, vertical = 10.dp),
            )
            if (c.bot && !c.pending && c.items.isNotEmpty()) AddItemsButton(c.items, c.itemsAdded) { Repo.addPrepItems(c.id) }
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

/** 일정 대화방의 AI: 이름 없이 로봇 프사를 단 대화 참여자(서버·웹 src/lib/bot.ts 와 같음) */
object Bot {
    /** AI 가 읽어 볼 만한 말: 네 글자 이상이고 글자가 있으면(서버도 같은 기준으로만 판단한다) */
    fun worthReading(body: String): Boolean {
        val t = body.trim()
        return t.count { !it.isWhitespace() } >= 4 && t.any { it in '가'..'힣' || it in 'A'..'Z' || it in 'a'..'z' || it in '0'..'9' }
    }
    const val ADD_LABEL = "준비물 추가"
    const val ADDED_LABEL = "준비물에 추가했어요"
    fun itemsLine(items: List<String>) = items.joinToString(" · ")
}

/** AI 의 프사: 설정에서 고른 사진(작은 것 id), 없으면 동그라미 안 로봇 */
@Composable
fun BotAvatar(photo: String?, size: Dp) {
    val p = LocalPalette.current
    if (photo != null) {
        DriveImage(photo, Modifier.size(size).clip(CircleShape))
        return
    }
    Box(Modifier.size(size).clip(CircleShape).border(1.5.dp, p.ink, CircleShape), contentAlignment = Alignment.Center) {
        Icon(Ic.robot, "AI", tint = p.ink, modifier = Modifier.size(size * 0.64f))
    }
}

/** AI 말 아래 '준비물 추가' 버튼: 말풍선 너비의 검정 버튼(+ · 글자 · 넣을 것), 누르면 테두리만 남은 '준비물에 추가했어요' */
@Composable
private fun AddItemsButton(items: List<String>, added: Boolean, onAdd: () -> Unit) {
    val p = LocalPalette.current
    val shape = RoundedCornerShape(12.dp)
    Row(
        Modifier.fillMaxWidth().heightIn(min = 44.dp).clip(shape)
            .then(if (added) Modifier.border(1.dp, p.line, shape) else Modifier.background(p.ink).clickable(onClickLabel = Bot.ADD_LABEL, onClick = onAdd))
            .padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        val ink = if (added) p.muted else p.onInk
        Icon(if (added) Ic.check else Ic.plus, null, tint = ink, modifier = Modifier.size(16.dp))
        Text(if (added) Bot.ADDED_LABEL else Bot.ADD_LABEL, style = T.sans(15.sp, if (added) FontWeight.Normal else FontWeight.Bold), color = ink)
        if (!added) Text(
            Bot.itemsLine(items), style = T.sans(14.sp), color = ink.copy(alpha = 0.7f),
            maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false),
        )
    }
}

/**
 * 말풍선 속 사진 자리. 한 장이면 220dp 너비에 사진 비율대로(세로로 긴 캡처는 위쪽부터 잘라 보임),
 * 여러 장이면 두 장씩 정사각형으로.
 */
@Composable
internal fun PhotoGrid(count: Int, ratioOf: ((Int) -> Float)? = null, cell: @Composable (Int, Modifier) -> Unit) {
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

/** 대화 속 PDF 하나: 이름과 크기(올리는 중·여는 중) */
@Composable
internal fun PdfCard(name: String, sub: String, action: Modifier = Modifier, waiting: Boolean = false) {
    val p = LocalPalette.current
    val shape = RoundedCornerShape(14.dp)
    Row(
        Modifier.width(270.dp).alpha(if (waiting) 0.5f else 1f).clip(shape).border(1.dp, p.line, shape).then(action)
            .padding(start = 12.dp, end = 14.dp, top = 12.dp, bottom = 12.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(Modifier.size(42.dp).clip(RoundedCornerShape(10.dp)).background(p.soft), contentAlignment = Alignment.Center) {
            Icon(Ic.file, null, tint = p.ink, modifier = Modifier.size(22.dp))
        }
        Column(Modifier.weight(1f)) {
            Text(name, style = T.sans(15.sp, FontWeight.Bold), color = p.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(sub, style = T.sans(12.sp), color = p.muted)
        }
    }
}

/** 동영상 첫 장면 위의 재생 표시와 길이 */
@Composable
private fun PlayMark(ms: Long) {
    val shade = Color(0x9E000000)
    Box(Modifier.fillMaxSize()) {
        Box(Modifier.align(Alignment.Center).size(52.dp).clip(CircleShape).background(shade), contentAlignment = Alignment.Center) {
            Icon(Ic.play, null, tint = Color.White, modifier = Modifier.size(26.dp))
        }
        if (ms > 0) Text(
            VideoFile.time(ms), style = T.sans(12.sp, FontWeight.SemiBold), color = Color.White,
            modifier = Modifier.align(Alignment.BottomEnd).padding(8.dp).clip(RoundedCornerShape(999.dp)).background(shade).padding(horizontal = 8.dp, vertical = 2.dp),
        )
    }
}

/** 올리는 중인 동영상: 첫 장면을 흐리게 두고 줄이기·올리기가 얼마나 됐는지 막대로 */
@Composable
private fun SendingVideo(job: ChatVideos.Sending) {
    val p = LocalPalette.current
    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 5.dp), horizontalArrangement = Arrangement.End) {
        Column(horizontalAlignment = Alignment.End) {
            PhotoGrid(1, ratioOf = { job.ratio }) { _, mod ->
                Box(mod.background(p.soft)) {
                    job.poster?.let { Image(it, null, Modifier.fillMaxSize().alpha(0.45f), contentScale = ContentScale.Crop) }
                    Box(Modifier.align(Alignment.BottomCenter).padding(14.dp).fillMaxWidth().height(4.dp).clip(RoundedCornerShape(2.dp)).background(p.line)) {
                        Box(Modifier.fillMaxWidth(job.progress.coerceIn(0f, 1f)).height(4.dp).background(p.ink))
                    }
                }
            }
            val pct = (job.progress * 100).toInt().coerceIn(0, 100)
            Text((if (job.shrinking) "줄이는 중" else "올리는 중") + if (pct > 0) " $pct%" else "", style = T.sans(11.sp), color = p.muted, modifier = Modifier.padding(top = 3.dp, end = 4.dp))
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
