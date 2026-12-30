package com.vizney.calendar.ui

import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.vizney.calendar.data.PhotoUp
import com.vizney.calendar.data.PhotoUploads
import com.vizney.calendar.data.Photos
import com.vizney.calendar.data.Repo
import com.vizney.calendar.data.Snapshot
import com.vizney.calendar.data.json
import com.vizney.calendar.domain.Dates
import com.vizney.calendar.domain.DiaryPhoto
import com.vizney.calendar.domain.DiaryPost
import com.vizney.calendar.ui.theme.LocalPalette
import com.vizney.calendar.ui.theme.T
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch

/** 올려 둔 사진 한 장 (폰에 없으면 받아 온다) */
@Composable
fun DriveImage(id: String, modifier: Modifier, scale: ContentScale = ContentScale.Crop, alignment: Alignment = Alignment.Center) {
    val p = LocalPalette.current
    val bmp by produceState(Photos.cached(id), id) { if (value == null) value = Photos.load(id) }
    Box(modifier.background(p.soft)) {
        bmp?.let { Image(it, null, Modifier.fillMaxSize(), alignment = alignment, contentScale = scale) }
    }
}

private val MONTHS_EN = listOf("JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC")

@Composable
fun DiaryScreen() {
    val p = LocalPalette.current
    val snap by Repo.data.collectAsState()
    val s = snap ?: return
    val posts = remember(s.diary) { s.diary.values.sortedWith(compareByDescending<DiaryPost> { it.date }.thenByDescending { it.createdAt }) }
    val byMonth = remember(posts) { posts.groupBy { it.date.take(7) } }
    var viewing by remember { mutableStateOf<Pair<List<DiaryPhoto>, Int>?>(null) }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
        item {
            TabHeaderRow(bottom = 0.dp) {
                Text("일기", style = T.title, modifier = Modifier.weight(1f))
                IconBtn(Ic.plus, "새 일기") { Nav.push(Screen.DiaryWrite()) }
                SettingsBtn()
            }
        }
        if (posts.isEmpty()) item {
            Column(Modifier.fillMaxWidth().padding(vertical = 80.dp, horizontal = 24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text("아직 일기가 없어요", style = T.sans(17.sp, FontWeight.Bold))
                Spacer(Modifier.height(6.dp))
                Text("오늘 사진 한 장부터 남겨 보세요.", style = T.body, color = p.muted)
                Spacer(Modifier.height(20.dp))
                Pill("첫 일기 쓰기", filled = true) { Nav.push(Screen.DiaryWrite()) }
            }
        }
        for ((ym, list) in byMonth) {
            item(key = "m$ym") {
                Row(Modifier.padding(start = 20.dp, top = 18.dp, bottom = 8.dp), verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("${MONTHS_EN[ym.substring(5, 7).toInt() - 1]} ${ym.take(4)}", style = T.num(13.sp, FontWeight.Bold, 0.06.em))
                    Text("일기 ${list.size}개", style = T.small, color = p.muted)
                }
            }
            items(list, key = { it.id }) { post -> PostCard(post, s, full = false, onPhoto = { i -> viewing = post.photos to i }) }
        }
    }
    viewing?.let { (photos, i) -> PhotoViewer(photos, i) { viewing = null } }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun PostCard(post: DiaryPost, s: Snapshot, full: Boolean, onPhoto: (Int) -> Unit) {
    val p = LocalPalette.current
    val mine = post.createdBy == s.userId
    val author = s.nameOf(post.createdBy)
    val liked = s.userId in post.likes
    val pager = rememberPagerState { post.photos.size }
    var confirmDelete by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth().padding(bottom = 18.dp)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Avatar(author, filled = mine, photo = s.avatarOf(post.createdBy))
            Column(Modifier.weight(1f)) {
                Text(author, style = T.sans(14.sp, FontWeight.Bold))
                Text(Dates.formatDayLong(post.date), style = T.small, color = p.muted)
            }
            if (post.photos.size > 1) Text(
                "${pager.currentPage + 1} / ${post.photos.size}", style = T.num(12.sp, FontWeight.SemiBold),
                modifier = Modifier.clip(RoundedCornerShape(999.dp)).border(1.5.dp, p.ink, RoundedCornerShape(999.dp)).padding(horizontal = 9.dp, vertical = 3.dp),
            )
            if (mine && full) {
                Pill("고치기") { Nav.push(Screen.DiaryWrite(post.id)) }
                Text("지우기", style = T.label, color = p.red, modifier = Modifier.clip(RoundedCornerShape(999.dp)).clickable { confirmDelete = true }.padding(8.dp))
            }
        }
        if (post.photos.isNotEmpty()) {
            val first = post.photos.first()
            val ratio = (first.w.toFloat() / first.h.coerceAtLeast(1)).coerceIn(0.8f, 1.91f)
            HorizontalPager(pager, Modifier.fillMaxWidth().aspectRatio(ratio)) { i ->
                DriveImage(post.photos[i].t, Modifier.fillMaxSize().clickable { onPhoto(i) })
            }
        }
        Row(Modifier.fillMaxWidth().padding(start = 12.dp, end = 20.dp, top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            IconBtn(if (liked) Ic.heart else Ic.heartLine, if (liked) "좋아요 취소" else "좋아요", tint = if (liked) p.red else p.ink, size = 26.dp) { Repo.likeDiary(post.id) }
            IconBtn(Ic.comment, "댓글", size = 25.dp) { Nav.push(Screen.DiaryPost(post.id)) }
            Spacer(Modifier.weight(1f))
            if (post.photos.size > 1) Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                repeat(post.photos.size.coerceAtMost(10)) { i -> Box(Modifier.size(6.dp).clip(CircleShape).background(if (i == pager.currentPage) p.ink else p.line)) }
            }
        }
        Column(Modifier.padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
            if (post.likes.isNotEmpty()) Text(
                when {
                    post.likes.size == 2 -> "둘 다 좋아해요"
                    liked -> "내가 좋아해요"
                    else -> "${s.nameOf(post.likes.first())}님이 좋아해요"
                },
                style = T.sans(13.sp, FontWeight.Bold),
            )
            if (post.body.isNotBlank()) NameLine(author, post.body)
            val shown = if (full) post.comments else post.comments.takeLast(2)
            // 댓글은 본문과 띄우고 작은 프사를 앞에 붙여 본문과 이어 보이지 않게
            if (post.comments.isNotEmpty()) Spacer(Modifier.height(4.dp))
            if (!full && post.comments.size > 2) Text(
                "댓글 ${post.comments.size}개 모두 보기", style = T.sans(13.5.sp), color = p.muted,
                modifier = Modifier.clickable { Nav.push(Screen.DiaryPost(post.id)) },
            )
            for (c in shown) {
                if (full) {
                    Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.padding(top = 6.dp)) {
                        Avatar(s.nameOf(c.authorId), filled = c.authorId == s.userId, size = 26.dp, photo = s.avatarOf(c.authorId))
                        Column(Modifier.weight(1f)) {
                            NameLine(s.nameOf(c.authorId), c.body, small = true)
                            Text(Dates.ago(c.createdAt), style = T.sans(11.sp), color = p.muted)
                        }
                        if (c.authorId == s.userId) Text("지우기", style = T.sans(12.sp, FontWeight.Bold), color = p.red, modifier = Modifier.clickable { Repo.deleteDiaryComment(post.id, c.id) }.padding(4.dp))
                    }
                } else Row(
                    verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(9.dp),
                    modifier = Modifier.fillMaxWidth().clickable { Nav.push(Screen.DiaryPost(post.id)) }.padding(vertical = 2.dp),
                ) {
                    Box(Modifier.padding(top = 1.dp)) { Avatar(s.nameOf(c.authorId), filled = c.authorId == s.userId, size = 20.dp, photo = s.avatarOf(c.authorId)) }
                    Box(Modifier.weight(1f)) { NameLine(s.nameOf(c.authorId), c.body, maxLines = 2, small = true) }
                }
            }
            if (post.comments.isNotEmpty()) Spacer(Modifier.height(2.dp))
            Text(Dates.ago(post.createdAt), style = T.sans(12.sp), color = p.muted)
        }
    }
    if (confirmDelete) {
        AlertDialog(
            onDismissRequest = { confirmDelete = false },
            containerColor = p.bg,
            title = { Text("이 일기를 지울까요?", style = T.sans(18.sp, FontWeight.Bold)) },
            text = { Text("사진과 댓글도 함께 지워져요.", style = T.body, color = p.muted) },
            confirmButton = { TextButton({ confirmDelete = false; Repo.deleteDiary(post.id); Nav.pop() }) { Text("지우기", style = T.label, color = p.red) } },
            dismissButton = { TextButton({ confirmDelete = false }) { Text("취소", style = T.label, color = p.muted) } },
        )
    }
}

@Composable
private fun NameLine(name: String, body: String, maxLines: Int = Int.MAX_VALUE, small: Boolean = false) {
    Text(
        buildAnnotatedString {
            withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(name) }
            append("  ")
            append(body)
        },
        style = if (small) T.sans(13.5.sp).copy(lineHeight = 19.sp) else T.sans(14.5.sp).copy(lineHeight = 21.sp), maxLines = maxLines,
        overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
    )
}

@Composable
fun DiaryPostScreen(screen: Screen.DiaryPost) {
    val p = LocalPalette.current
    val snap by Repo.data.collectAsState()
    val s = snap ?: return
    val post = s.diary[screen.id]
    val alone = rememberAlone(s)
    var draft by rememberSaveable { mutableStateOf("") }
    var viewing by remember { mutableStateOf<Int?>(null) }
    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding()) {
        TopBar({ Nav.pop() }, title = "일기")
        if (post == null) { Empty("지워졌거나 찾을 수 없어요."); return@Column }
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) {
            PostCard(post, s, full = true, onPhoto = { viewing = it })
        }
        Row(Modifier.fillMaxWidth().padding(16.dp, 8.dp, 16.dp, 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            BasicTextField(
                draft, { draft = it.take(1000) },
                textStyle = T.body.copy(color = p.ink), cursorBrush = SolidColor(p.ink), maxLines = 4,
                modifier = Modifier.weight(1f).heightIn(min = 46.dp).clip(RoundedCornerShape(23.dp)).border(1.5.dp, p.ink, RoundedCornerShape(23.dp)).padding(horizontal = 18.dp, vertical = 12.dp),
                decorationBox = { inner -> Box { if (draft.isEmpty()) Text(if (alone) "덧붙이는 말 남기기" else "댓글 달기", style = T.body, color = p.muted); inner() } },
            )
            Box(
                Modifier.size(46.dp).clip(CircleShape).background(if (draft.isBlank()) p.faint else p.ink)
                    .clickable(enabled = draft.isNotBlank(), onClickLabel = "보내기") { Repo.commentDiary(post.id, draft.trim()); draft = "" },
                contentAlignment = Alignment.Center,
            ) { Icon(Ic.send, "보내기", tint = p.onInk, modifier = Modifier.size(20.dp)) }
        }
    }
    if (post != null) viewing?.let { i -> PhotoViewer(post.photos, i) { viewing = null } }
}

/** 고른 사진 한 장: 이미 올린 것(DiaryPhoto) 또는 새로 고른 것(Uri) */
private sealed interface Pick {
    data class Old(val photo: DiaryPhoto) : Pick
    class New(val uri: Uri, val up: PhotoUp) : Pick
}

/** 고른 사진을 글로 적어 두기: 새로 고른 것은 사진 주소, 이미 올린 것은 'i' 로 시작하는 JSON */
private fun picksSaver(context: android.content.Context) = listSaver<androidx.compose.runtime.snapshots.SnapshotStateList<Pick>, String>(
    save = { l -> l.map { if (it is Pick.Old) "i" + json.encodeToString(DiaryPhoto.serializer(), it.photo) else (it as Pick.New).uri.toString() } },
    restore = { l ->
        mutableStateListOf<Pick>().apply {
            for (t in l) {
                if (t.startsWith("i")) runCatching { add(Pick.Old(json.decodeFromString(DiaryPhoto.serializer(), t.drop(1)))) }
                else Uri.parse(t).let { add(Pick.New(it, PhotoUp(context, it))) }
            }
        }
    },
)

@Composable
fun DiaryWriteScreen(screen: Screen.DiaryWrite) {
    val p = LocalPalette.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val snap by Repo.data.collectAsState()
    val s = snap ?: return
    val original = screen.id?.let { s.diary[it] }
    // 폰이 앱을 내렸다가 다시 열어도 고른 사진·글이 남는다(사진은 고를 때 받은 주소로 다시 올린다)
    val picks = rememberSaveable(saver = picksSaver(context)) { mutableStateListOf<Pick>().apply { original?.photos?.forEach { add(Pick.Old(it)) } } }
    val first = rememberSaveable { original?.date ?: Dates.today() }
    var date by rememberSaveable { mutableStateOf(first) }
    var dateTouched by rememberSaveable { mutableStateOf(original != null) }
    var body by rememberSaveable { mutableStateOf(original?.body.orEmpty()) }
    var busy by remember { mutableStateOf<String?>(null) }
    var pickDate by remember { mutableStateOf(false) }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(20)) { uris ->
        val room = 20 - picks.size
        // 고르자마자 올리기 시작한다
        uris.take(room).forEach { picks.add(Pick.New(it, PhotoUp(context, it))) }
        // 첫 사진의 찍은 날을 날짜로
        if (!dateTouched && uris.isNotEmpty()) scope.launch {
            Photos.takenDate(context, uris.first())?.let { date = it }
        }
    }
    BackHandler(enabled = busy != null) {}
    val dirty = body.trim() != original?.body.orEmpty().trim() || (original != null && date != first) ||
        picks.any { it is Pick.New } || picks.size != original?.photos.orEmpty().size
    LeaveGuard(dirty, if (original != null) "고친 내용을 버릴까요?" else "쓰던 일기를 버릴까요? 고른 사진도 같이 버려요.")
    // 저장하지 않고 나가면 올려 둔 사진을 치운다
    var saved by remember { mutableStateOf(false) }
    DisposableEffect(Unit) {
        Repo.warmUploads()
        onDispose { if (!saved) picks.forEach { if (it is Pick.New) it.up.discard() } }
    }

    fun save() {
        if (picks.isEmpty() && body.isBlank()) { Repo.emitError("사진이나 글을 넣어 주세요."); return }
        scope.launch {
            // 고를 때 이미 올리기 시작했다. 다 될 때까지 기다리고, 실패한 것만 한 번 더 올린다.
            val news = picks.filterIsInstance<Pick.New>()
            val done = HashMap<Pick.New, DiaryPhoto>()
            var unread = 0
            var failed = 0
            var why: Exception? = null
            if (news.isNotEmpty()) busy = "사진 올리는 중 0/${news.size}"
            coroutineScope {
                for (pk in news) launch {
                    try {
                        val photo = pk.up.finish()
                        if (photo == null) unread++ else done[pk] = photo
                        busy = "사진 올리는 중 ${done.size + unread}/${news.size}"
                    } catch (e: kotlinx.coroutines.CancellationException) {
                        throw e
                    } catch (e: Exception) {
                        failed++
                        if (why == null) why = e
                    }
                }
            }
            if (failed > 0) {
                busy = null
                Repo.emitError(PhotoUploads.failedText(failed, why) + " 다시 올리면 남은 사진만 이어서 올려요.")
                return@launch
            }
            if (unread > 0) Repo.emitError("사진 ${unread}장을 읽지 못해 뺐어요.")
            // 고른 순서 그대로
            val out = picks.mapNotNull { if (it is Pick.Old) it.photo else done[it] }
            if (out.isEmpty() && body.isBlank()) { busy = null; return@launch }
            saved = true
            Repo.saveDiary(DiaryPost(id = original?.id ?: Dates.newId(), date = date, body = body.trim(), photos = out))
            busy = null
            Nav.stack.clear()
            Nav.tab = Tab.Diary
        }
    }

    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding()) {
        TopBar(if (busy == null) ({ Nav.leave { Nav.pop() } }) else null, title = if (original == null) "새 일기" else "일기 고치기")
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) {
            Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for ((i, pk) in picks.withIndex()) {
                    Box(Modifier.size(104.dp).clip(RoundedCornerShape(12.dp))) {
                        when (pk) {
                            is Pick.Old -> DriveImage(pk.photo.t, Modifier.fillMaxSize())
                            is Pick.New -> UriImage(pk.uri, Modifier.fillMaxSize())
                        }
                        if (i == 0) Text("대표", style = T.sans(10.sp, FontWeight.Bold), color = Color.White, modifier = Modifier.align(Alignment.BottomStart).padding(6.dp).clip(RoundedCornerShape(999.dp)).background(Color(0xCC111111)).padding(horizontal = 6.dp, vertical = 2.dp))
                        Box(
                            Modifier.align(Alignment.TopEnd).padding(4.dp).size(26.dp).clip(CircleShape).background(Color(0xCC111111)).clickable(enabled = busy == null) { (picks.removeAt(i) as? Pick.New)?.up?.discard() },
                            contentAlignment = Alignment.Center,
                        ) { Icon(Ic.close, "빼기", tint = Color.White, modifier = Modifier.size(14.dp)) }
                    }
                }
                if (picks.size < 20) Box(
                    Modifier.size(104.dp).clip(RoundedCornerShape(12.dp)).border(1.5.dp, p.ink, RoundedCornerShape(12.dp))
                        .clickable(enabled = busy == null) { picker.launch(orderedPhotos(20 - picks.size)) },
                    contentAlignment = Alignment.Center,
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Icon(Ic.plus, null, tint = p.ink, modifier = Modifier.size(24.dp))
                        Text("사진", style = T.label)
                    }
                }
            }
            Row(Modifier.fillMaxWidth().height(56.dp).padding(horizontal = 20.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Ic.calendar, null, tint = p.ink, modifier = Modifier.size(20.dp))
                Spacer(Modifier.width(14.dp))
                Text(Dates.formatDayLong(date), style = T.sans(16.sp, FontWeight.Bold), modifier = Modifier.clip(RoundedCornerShape(8.dp)).clickable { pickDate = true }.padding(6.dp))
            }
            Divider(Modifier.padding(horizontal = 20.dp))
            BasicTextField(
                body, { body = it.take(5000) },
                textStyle = T.body.copy(color = p.ink, lineHeight = 23.sp), cursorBrush = SolidColor(p.ink),
                modifier = Modifier.fillMaxWidth().heightIn(min = 160.dp).padding(20.dp),
                decorationBox = { inner -> Box { if (body.isEmpty()) Text("오늘 어땠어요?", style = T.body, color = p.muted); inner() } },
            )
        }
        Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 12.dp)) {
            BigButton(busy ?: "올리기", modifier = Modifier.fillMaxWidth(), enabled = busy == null) { save() }
        }
    }
    if (pickDate) DayPickerDialog(date, onDismiss = { pickDate = false }) { date = it; dateTouched = true }
}

/** 폰에서 고른 사진(올리기 전) 미리보기 */
@Composable
fun UriImage(uri: Uri, modifier: Modifier) {
    val context = LocalContext.current
    val bmp by produceState<androidx.compose.ui.graphics.ImageBitmap?>(null, uri) {
        value = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
            runCatching {
                context.contentResolver.openInputStream(uri)?.use { s ->
                    val o = android.graphics.BitmapFactory.Options().apply { inSampleSize = 8 }
                    android.graphics.BitmapFactory.decodeStream(s, null, o)
                }
            }.getOrNull()
        }?.asImageBitmap()
    }
    Box(modifier.background(LocalPalette.current.soft)) { bmp?.let { Image(it, null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop) } }
}
