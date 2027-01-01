package com.vizney.calendar.ui

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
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
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.vizney.calendar.data.AskDraft
import com.vizney.calendar.data.ChatPdfs
import com.vizney.calendar.data.Repo
import com.vizney.calendar.data.Snapshot
import com.vizney.calendar.data.TalkBox
import com.vizney.calendar.data.json
import com.vizney.calendar.domain.Activity
import com.vizney.calendar.domain.AiAdded
import com.vizney.calendar.domain.AiAttach
import com.vizney.calendar.domain.AiAttached
import com.vizney.calendar.domain.AiChatMsg
import com.vizney.calendar.domain.AiClip
import com.vizney.calendar.domain.AiNews
import com.vizney.calendar.domain.ChatFile
import com.vizney.calendar.domain.Dates
import com.vizney.calendar.domain.DiaryPhoto
import com.vizney.calendar.domain.Labels
import com.vizney.calendar.domain.PdfFile
import com.vizney.calendar.domain.Talk
import com.vizney.calendar.domain.TalkItem
import com.vizney.calendar.domain.VideoFile
import com.vizney.calendar.ui.theme.LocalPalette
import com.vizney.calendar.ui.theme.T
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.put
import java.util.UUID

// ---- 알림 탭 = AI 와 나누는 대화 공간 (2026-12-20, 웹 src/components/ActivityView.tsx) ----
// 사용자: "알림 창 자체가 하나의 대화 공간이 되는 방식은 어때?" 오래된 것이 위, 새것이 아래(대화처럼).
// AI 말(브리핑·미리 챙겨요·물음 답)은 왼쪽 말풍선, 상대 소식·기념일은 테두리 작은 카드, 내가 한 일은 뺀다.
// 아래 입력 칸에서 AI 에게 답하거나 묻는다(서버 askAi, 나에게만 보인다). 앞으로도 지킬 말은 AI 가 내 지침에 담고 '되돌리기'를 보인다.
// 말 속에 날짜가 정해진 약속·할 일이 있으면 AI 가 일정·할 일로 바로 넣고 답 아래에 보인다(누르면 그 일정·날짜, '되돌리기' = undoAiAdd).
// 2026-12-21: AI 대화는 둘이 같이 본다(상대가 한 말은 왼쪽에 프사·이름, 되돌리기·지침 줄은 말한 사람만).
// 2027-01-01: 입력 칸 왼쪽 + 로 사진·동영상·PDF 를 붙여 부탁한다(data/AskDraft.kt). AI 가 읽고 일정·할 일로 넣는다.
// 상대가 한 일이 둘 이상 쌓였으면 열 때 AI 가 정리한 말풍선 하나로(서버 aiNews), 원래 카드는 '하나씩 보기'로 펼친다.

private fun attachedOf(o: JsonObject): AiAttached = runCatching {
    AiAttached(
        photos = o["photos"]?.let { json.decodeFromJsonElement(ListSerializer(DiaryPhoto.serializer()), it) }.orEmpty(),
        clip = o["clip"]?.let { json.decodeFromJsonElement(AiClip.serializer(), it) }?.takeIf { it.photos.isNotEmpty() },
        files = o["files"]?.let { json.decodeFromJsonElement(ListSerializer(ChatFile.serializer()), it) }.orEmpty(),
    )
}.getOrDefault(AiAttached())

private fun chatOf(e: JsonElement?): AiChatMsg? {
    val o = e as? JsonObject ?: return null
    fun str(k: String) = (o[k] as? JsonPrimitive)?.contentOrNull
    val g = o["guide"] as? JsonObject
    val ad = o["added"] as? JsonObject
    val added = (ad?.get("items") as? JsonArray).orEmpty().mapNotNull { x ->
        val i = x as? JsonObject ?: return@mapNotNull null
        fun f(k: String) = (i[k] as? JsonPrimitive)?.contentOrNull
        AiAdded(kind = f("kind") ?: "event", eventId = f("eventId") ?: return@mapNotNull null, title = f("title") ?: "", date = f("date") ?: return@mapNotNull null, startTime = f("startTime"),
            calId = f("calId"), action = f("action"), dates = (i["dates"] as? JsonArray).orEmpty().mapNotNull { (it as? JsonPrimitive)?.contentOrNull })
    }
    return AiChatMsg(
        userId = str("userId"),
        shared = (o["shared"] as? JsonPrimitive)?.booleanOrNull ?: false,
        id = str("id") ?: return null,
        role = str("role") ?: "ai",
        body = str("body") ?: "",
        createdAt = str("createdAt") ?: Dates.nowIso(),
        guideNote = (g?.get("note") as? JsonPrimitive)?.contentOrNull,
        guideUndone = (g?.get("undone") as? JsonPrimitive)?.booleanOrNull ?: false,
        added = added,
        addedUndone = (ad?.get("undone") as? JsonPrimitive)?.booleanOrNull ?: false,
        attached = attachedOf(o),
        bare = (o["bare"] as? JsonPrimitive)?.booleanOrNull ?: false,
    )
}

private fun newsOf(e: JsonElement?): AiNews? {
    val o = e as? JsonObject ?: return null
    fun str(k: String) = (o[k] as? JsonPrimitive)?.contentOrNull
    fun ids(k: String) = (o[k] as? JsonArray).orEmpty().mapNotNull { (it as? JsonPrimitive)?.contentOrNull }
    return AiNews(id = str("id") ?: return null, body = str("body") ?: return null, ids = ids("ids"), targets = ids("targets"), createdAt = str("createdAt") ?: return null)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ActivityScreen() {
    val p = LocalPalette.current
    val snap by Repo.data.collectAsState()
    val s = snap ?: return
    val scope = rememberCoroutineScope()
    // '새 알림' 줄은 이번에 열기 전 본 시각 기준
    val seen = remember { s.me?.prefs?.seenAt ?: "" }
    val alone = rememberAlone(s)
    val aiOn = s.me?.prefs?.aiConsent != null
    // 나눈 말·정리는 화면 밖(TalkBox)에 있어 다시 열면 지난번 모습 그대로 바로 보인다
    val chat = TalkBox.chat
    val news = TalkBox.news
    val ready = TalkBox.ready
    val unfolded = remember { mutableStateMapOf<String, Boolean>() }
    // 상대 소식을 정리하는 동안은 카드 대신 '•••' 로. 첫 그림부터 그래야 해서 부르기 전에도 정리 중으로 본다
    var asked by remember { mutableStateOf(false) }
    val sortSince = TalkBox.sorting ?: if (asked) null else seen
    var draft by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf("") }
    val scopeSeen = s.shownActivity.maxOfOrNull { it.createdAt }
    /** 둘이 나눈 말을 다시 받는다. 보내는 중이거나 못 보낸 내 말은 그대로 둔다 */
    suspend fun loadChat() {
        try {
            val list = (Repo.callFn("aiChat", buildJsonObject { put("shared", true) }) as? JsonObject)?.get("list") as? JsonArray
            val got = list?.mapNotNull { chatOf(it) } ?: run { TalkBox.loaded = true; return }
            val local = chat.filter { m -> (m.sending || m.failed != null) && got.none { it.id == m.id } }
            if (chat.toList() != got + local) { chat.clear(); chat.addAll(got + local) }
            TalkBox.loaded = true
            TalkBox.save()
        } catch (e: CancellationException) { throw e } catch (e: Exception) { TalkBox.loaded = true }
    }
    // 켜 둔 채로도 상대가 AI 와 나눈 말이 보이게: 새 소식이 오면 바로, 아니면 30초마다(앱을 보고 있을 때만)
    val life = LocalContext.current as? androidx.lifecycle.LifecycleOwner
    LaunchedEffect(scopeSeen, life) {
        life?.repeatOnLifecycle(androidx.lifecycle.Lifecycle.State.STARTED) {
            while (true) {
                if (chat.none { it.sending }) loadChat()
                kotlinx.coroutines.delay(30_000)
            }
        }
    }
    LaunchedEffect(Unit) {
        launch { try { TalkBox.ready = loadAiStatus().ready } catch (e: CancellationException) { throw e } catch (e: Exception) { } }
        // 사본이 없는 첫 방문에 인터넷이 느리면 있는 것만으로 보인다
        launch { kotlinx.coroutines.delay(2_500); TalkBox.loaded = true }
        // 상대 소식 정리: 이번에 열기 전에 본 뒤로 쌓인 것만
        launch {
            TalkBox.sort(seen) { since ->
                ((Repo.callFn("aiNews", buildJsonObject { put("since", since) }) as? JsonObject)?.get("list") as? JsonArray)?.mapNotNull { newsOf(it) }
            }
            asked = true // 정리가 끝난 뒤에(그 전에 바꾸면 카드가 한 번 비친다)
        }
    }
    val activity = remember(s.activity, s.me?.prefs?.notify) { s.shownActivity.sortedByDescending { it.createdAt }.take(200) }
    LaunchedEffect(activity.firstOrNull()?.id) { Repo.markActivitySeen() }
    val items = remember(activity, chat.toList(), news.toList(), s.partner?.userId, aiOn, ready, sortSince) {
        val sorted = news.toList()
        val wait = if (aiOn && ready != false && sortSince != null) Talk.sorting(activity, s.partner?.userId, s.me?.role, sortSince, sorted) else null
        Talk.build(activity, chat.toList(), s.userId, seen, news = sorted + listOfNotNull(wait))
    }
    val waiting = chat.any { it.sending }
    val list = rememberLazyListState()
    // 대화처럼 아래부터(reverseLayout: 0번 = 가장 새것). 새 말이 붙으면 맨 아래로
    LaunchedEffect(items.size, waiting) { if (items.isNotEmpty()) list.animateScrollToItem(0) }

    fun ask(id: String, body: String, att: AiAttached = AiAttached()) {
        val at = chat.firstOrNull { it.id == id }?.createdAt ?: Dates.nowIso()
        chat.removeAll { it.id == id }
        chat += AiChatMsg(id, "me", body.ifEmpty { att.text }, at, sending = true, userId = s.userId, attached = att, bare = body.isEmpty())
        // 답을 기다리는 동안 다른 탭에 가도 끊기지 않게 화면 밖에서 돈다
        Repo.scope.launch {
            try {
                val r = Repo.callFn("askAi", buildJsonObject {
                    put("id", id); put("text", body)
                    if (att.photos.isNotEmpty()) put("photos", json.encodeToJsonElement(ListSerializer(DiaryPhoto.serializer()), att.photos))
                    att.clip?.let { put("clip", json.encodeToJsonElement(AiClip.serializer(), it)) }
                    if (att.files.isNotEmpty()) put("files", json.encodeToJsonElement(ListSerializer(ChatFile.serializer()), att.files))
                }) as? JsonObject
                val mine = chatOf(r?.get("mine"))
                val reply = chatOf(r?.get("reply"))
                chat.removeAll { it.id == id || it.id == reply?.id }
                listOfNotNull(mine, reply).let { chat.addAll(it) }
                TalkBox.save()
                // AI 가 일정·할 일을 넣었으면 달력에도 바로 보이게
                if (reply?.added?.isNotEmpty() == true) Repo.pull()
            } catch (e: CancellationException) { throw e } catch (e: Exception) {
                val i = chat.indexOfFirst { it.id == id }
                if (i >= 0) chat[i] = chat[i].copy(sending = false, failed = e.message ?: "보내지 못했어요")
            }
        }
    }
    fun undo(m: AiChatMsg) = scope.launch {
        try {
            val r = chatOf((Repo.callFn("undoAiGuide", buildJsonObject { put("id", m.id) }) as? JsonObject)?.get("reply"))
            val i = chat.indexOfFirst { it.id == m.id }
            if (r != null && i >= 0) { chat[i] = r; TalkBox.save() }
            Repo.emitError("담기 전 지침으로 되돌렸어요.")
        } catch (e: CancellationException) { throw e } catch (e: Exception) { Repo.emitError(e.message ?: "다시 해 주세요.") }
    }

    fun undoAdd(m: AiChatMsg) = scope.launch {
        try {
            val r = chatOf((Repo.callFn("undoAiAdd", buildJsonObject { put("id", m.id) }) as? JsonObject)?.get("reply"))
            val i = chat.indexOfFirst { it.id == m.id }
            if (r != null && i >= 0) { chat[i] = r; TalkBox.save() }
            Repo.pull()
            Repo.emitError("넣은 것을 뺐어요.")
        } catch (e: CancellationException) { throw e } catch (e: Exception) { Repo.emitError(e.message ?: "다시 해 주세요.") }
    }

    val context = LocalContext.current
    var attaching by remember { mutableStateOf(false) }
    var viewing by remember { mutableStateOf<Pair<List<DiaryPhoto>, Int>?>(null) }
    val pickMedia = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(AiAttach.PHOTOS)) { uris -> AskDraft.addMedia(context, uris) }
    val pickPdfs = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris -> AskDraft.addPdfs(context, uris) }
    viewing?.let { (photos, i) -> PhotoViewer(photos, i) { viewing = null } }
    if (attaching) ModalBottomSheet(onDismissRequest = { attaching = false }, containerColor = p.bg) {
        Column(Modifier.padding(start = 20.dp, end = 20.dp, bottom = 32.dp)) {
            SheetAction(Ic.photo, "사진·동영상") { attaching = false; pickMedia.launch(orderedPhotos(AiAttach.PHOTOS, videos = true)) }
            SheetAction(Ic.file, "PDF") { attaching = false; pickPdfs.launch(arrayOf("application/pdf")) }
            Text("동영상은 장면만 읽어요. 소리는 듣지 못해요.", style = T.small, color = p.muted, modifier = Modifier.padding(start = 8.dp, top = 8.dp))
        }
    }

    Column(Modifier.fillMaxSize()) {
        TabHeader("대화")
        Box(Modifier.weight(1f).fillMaxWidth()) {
            if (!TalkBox.loaded) Unit else if (items.isEmpty()) {
                Column(Modifier.fillMaxWidth().padding(vertical = 48.dp, horizontal = 24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(
                        when {
                            aiOn && (alone || s.partner == null) -> "일정이 있는 날 아침에 AI 가 오늘 브리핑을 남겨요. 아래 칸에서 브리핑에 답하거나 무엇이든 물어보세요."
                            aiOn -> "일정이 있는 날 아침 브리핑과 ${s.partnerCall}의 소식이 여기에 쌓여요. 아래 칸에서 AI 에게 물어볼 수도 있어요."
                            alone || s.partner == null -> "AI 를 켜면 일정이 있는 날 아침마다 오늘 브리핑이 여기에 쌓여요. 미리 챙겨 주는 말과 기념일도 모여요."
                            else -> "${s.partnerCall}이 일정을 바꾸거나 댓글을 달면 여기에 쌓여요."
                        },
                        style = T.body, color = p.muted, textAlign = TextAlign.Center,
                    )
                }
            } else LazyColumn(Modifier.fillMaxSize(), state = list, reverseLayout = true, contentPadding = PaddingValues(top = 4.dp, bottom = 12.dp)) {
                if (waiting) item(key = "typing") { AiLine(s, first = true, label = null) { Bubble(if (chat.any { it.sending && !it.attached.isEmpty }) "읽고 있어요 •••" else "•••", muted = true) } }
                items(items.asReversed(), key = { it.key }) { it ->
                    when (it) {
                        is TalkItem.Day -> Text(it.label, style = T.sans(12.sp), color = p.muted, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth().padding(top = 16.dp, bottom = 4.dp))
                        TalkItem.New -> NewLine()
                        is TalkItem.Ai -> AiActivity(it.a, s)
                        is TalkItem.Ann -> AnnCard(it.a, s)
                        is TalkItem.News -> NewsCard(it.list, s)
                        is TalkItem.Chat -> ChatLine(it.m, s, onRetry = { ask(it.m.id, if (it.m.bare) "" else it.m.body, it.m.attached) }, onPhoto = { photos, i -> viewing = photos to i }, onUndo = { undo(it.m) }, onUndoAdd = { undoAdd(it.m) })
                        is TalkItem.Digest -> Digest(it, s, expanded = unfolded[it.n.id] == true) { unfolded[it.n.id] = unfolded[it.n.id] != true }
                    }
                }
            }
        }
        // 입력 칸: AI 를 켜고 부를 키가 있어야 쓴다. 아니면 켜는 길 하나만
        if (aiOn && ready != false) {
            Divider()
            val picked = AskDraft.items
            if (picked.isNotEmpty()) AskTray(picked)
            Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(
                    Modifier.size(46.dp).clip(CircleShape).border(1.5.dp, p.ink, CircleShape)
                        .clickable(onClickLabel = "사진·동영상·PDF 붙이기") { attaching = true; Repo.warmUploads() },
                    contentAlignment = Alignment.Center,
                ) { Icon(Ic.plus, "사진·동영상·PDF 붙이기", tint = p.ink, modifier = Modifier.size(22.dp)) }
                BasicTextField(
                    draft, { if (it.length <= 500) draft = it },
                    textStyle = T.body.copy(color = p.ink),
                    cursorBrush = SolidColor(p.ink),
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                    maxLines = 5,
                    modifier = Modifier.weight(1f).heightIn(min = 46.dp).clip(RoundedCornerShape(23.dp)).border(1.5.dp, p.ink, RoundedCornerShape(23.dp)).padding(horizontal = 18.dp, vertical = 12.dp),
                    decorationBox = { inner -> Box { if (draft.isEmpty()) Text(if (picked.isNotEmpty()) "예: 일정에 넣어 줘" else if (alone || s.partner == null) "브리핑에 답하거나 물어보기" else "AI 에게 말하기 · 둘이 같이 봐요", style = T.body, color = p.muted, maxLines = 1); inner() } },
                )
                val can = (draft.isNotBlank() || picked.isNotEmpty()) && !waiting && !AskDraft.busy
                Box(
                    Modifier.size(46.dp).clip(CircleShape).background(if (can) p.ink else p.faint)
                        .clickable(enabled = can, onClickLabel = "보내기") { val t = draft.trim(); draft = ""; ask(UUID.randomUUID().toString(), t, AskDraft.take()) },
                    contentAlignment = Alignment.Center,
                ) { Icon(Ic.send, "보내기", tint = p.onInk, modifier = Modifier.size(20.dp)) }
            }
        } else {
            Divider()
            Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(if (aiOn) "내 AI 키를 넣으면 여기서 AI 에게 답하고 물어볼 수 있어요" else "AI 를 켜면 아침 브리핑을 받고 여기서 물어볼 수 있어요", style = T.small, color = p.muted, modifier = Modifier.weight(1f))
                Pill(if (aiOn) "키 넣기" else "켜기", filled = true) { Nav.push(Screen.Settings) }
            }
        }
    }
}

private fun open(a: Activity, s: Snapshot) {
    when {
        a.kind == "ai_brief" -> Nav.goHome(a.eventDate)
        a.kind == "ai_ann" && a.eventId != null && a.eventDate != null && s.events.containsKey(a.eventId) -> Nav.push(Screen.AnniversaryDetail(a.eventId, a.eventDate))
        a.eventId != null && s.events.containsKey(a.eventId) -> Nav.push(Screen.Event(a.eventId, a.eventDate))
        a.memoId != null && s.memos.containsKey(a.memoId) -> Nav.push(Screen.MemoEdit(a.memoId))
        a.diaryId != null && s.diary.containsKey(a.diaryId) -> Nav.push(Screen.DiaryPost(a.diaryId))
        else -> Repo.emitError("지워졌거나 찾을 수 없어요.")
    }
}

private fun linked(a: Activity, s: Snapshot) =
    (a.eventId != null && s.events.containsKey(a.eventId)) || (a.memoId != null && s.memos.containsKey(a.memoId)) || (a.diaryId != null && s.diary.containsKey(a.diaryId))

/** 날짜 줄이 따로 있어 시각만('오후 3:31') */
private fun timeOf(iso: String): String {
    val st = Dates.stamp(iso)
    return if (st.startsWith("오전") || st.startsWith("오후")) st else st.substringAfter(' ')
}

@Composable
private fun NewLine() {
    val p = LocalPalette.current
    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Box(Modifier.weight(1f).height(1.dp).background(p.red.copy(alpha = 0.4f)))
        Text("새 알림", style = T.sans(12.sp, FontWeight.Bold), color = p.red)
        Box(Modifier.weight(1f).height(1.dp).background(p.red.copy(alpha = 0.4f)))
    }
}

/** 왼쪽 AI 줄: 로봇 프사 + (이름 · 종류) + 내용 */
@Composable
private fun AiLine(s: Snapshot, first: Boolean, label: String?, content: @Composable () -> Unit) {
    val p = LocalPalette.current
    Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 40.dp, top = if (first) 10.dp else 3.dp, bottom = 3.dp), verticalAlignment = Alignment.Top) {
        if (first) BotAvatar(s.bot.avatar?.t, 30.dp) else Spacer(Modifier.width(30.dp))
        Spacer(Modifier.width(8.dp))
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            if (label != null) Text(
                buildString { append(s.bot.name.ifBlank { "AI" }); if (label.isNotBlank()) append(" · ").append(label) },
                style = T.sans(12.sp), color = p.muted, modifier = Modifier.padding(horizontal = 4.dp),
            )
            content()
        }
    }
}

/** 말풍선. 길게 누르면 글을 바로 복사한다(답을 쓰는 중인 '•••' 는 빼고) */
@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun Bubble(text: String, mine: Boolean = false, outlined: Boolean = false, muted: Boolean = false) {
    val p = LocalPalette.current
    val context = LocalContext.current
    val shape = if (mine) RoundedCornerShape(18.dp, 18.dp, 6.dp, 18.dp) else RoundedCornerShape(6.dp, 18.dp, 18.dp, 18.dp)
    Text(
        text,
        style = T.body.copy(lineHeight = 22.sp),
        color = if (mine) p.onInk else if (muted) p.muted else p.ink,
        modifier = Modifier.widthIn(max = 290.dp).clip(shape)
            .then(if (mine) Modifier.background(p.ink) else if (outlined) Modifier.border(1.dp, p.line, shape) else Modifier.background(p.soft))
            .then(if (muted) Modifier else Modifier.combinedClickable(onClick = {}, onLongClick = { copyTalk(context, text) }, onLongClickLabel = "글 복사"))
            .padding(horizontal = 14.dp, vertical = 10.dp),
    )
}

@Composable
private fun LinkChip(text: String, enabled: Boolean = true, onClick: () -> Unit) {
    val p = LocalPalette.current
    Row(
        Modifier.clip(RoundedCornerShape(14.dp)).border(1.dp, p.line, RoundedCornerShape(14.dp)).clickable(enabled = enabled, onClick = onClick).padding(horizontal = 11.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(text, style = T.sans(12.5.sp), color = if (enabled) p.ink else p.muted, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.widthIn(max = 220.dp))
        if (enabled) Icon(Ic.chevron, null, tint = p.ink, modifier = Modifier.padding(start = 2.dp).size(12.dp))
    }
}

/** AI 가 남긴 말(브리핑·미리 챙겨요·물음 답): 말풍선 + 아래 작은 단추(달력·일정 방) */
@Composable
private fun AiActivity(a: Activity, s: Snapshot) {
    val p = LocalPalette.current
    val brief = a.kind == "ai_brief"
    AiLine(s, first = true, label = Labels.ACTIVITY[a.kind] ?: "") {
        Bubble(a.detail, outlined = brief)
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            val day = a.eventDate?.let { if (it == Dates.today()) "오늘" else Dates.formatDay(it) } ?: "오늘"
            if (brief) LinkChip("$day 달력 보기") { open(a, s) }
            else if (linked(a, s)) LinkChip(a.title) { open(a, s) }
            Text(timeOf(a.createdAt), style = T.sans(11.sp), color = p.muted)
        }
    }
}

/** 테두리 작은 카드(상대 소식·기념일) */
@Composable
private fun Card(onClick: (() -> Unit)?, content: @Composable RowScope.() -> Unit) {
    val p = LocalPalette.current
    val shape = RoundedCornerShape(14.dp)
    Box(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp)) {
        Row(
            Modifier.fillMaxWidth().clip(shape).border(1.dp, p.line, shape).then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier).padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(10.dp),
            content = content,
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun NewsCard(list: List<Activity>, s: Snapshot) {
    val p = LocalPalette.current
    val a = list.last()
    val targets = Talk.targetsOf(list)
    val single = targets.size == 1
    val quote = when {
        a.kind == "comment" || a.kind == "diary_comment" -> "“${a.detail}”"
        a.kind == "reaction" && single -> a.detail
        else -> ""
    }
    Card(if (single && linked(a, s)) ({ open(a, s) }) else null) {
        Avatar(s.nameOf(a.actorId), filled = false, size = 26.dp, photo = s.avatarOf(a.actorId))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text("${s.nameOf(a.actorId)}님이 ${Talk.groupLabel(list)}", style = T.sans(13.5.sp), color = p.muted)
            if (quote.isNotBlank()) Text(quote, style = T.body, maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (single && a.title.isNotBlank()) Text(
                a.title + (a.eventDate?.let { " · " + Dates.formatDay(it) } ?: "") + if (!linked(a, s) && !a.kind.endsWith("deleted")) " · 지금은 없어요" else "",
                style = T.small, color = p.muted, maxLines = 1, overflow = TextOverflow.Ellipsis,
            )
            if (!single) FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalArrangement = Arrangement.spacedBy(4.dp), modifier = Modifier.padding(top = 3.dp)) {
                for (t in targets.take(4)) LinkChip(t.title.ifBlank { "제목 없음" }, enabled = linked(t, s)) { open(t, s) }
                if (targets.size > 4) Text("외 ${targets.size - 4}개", style = T.small, color = p.muted)
            }
        }
        Text(timeOf(a.createdAt), style = T.sans(11.sp), color = p.muted)
    }
}

/** 기념일 알림(AI 를 꺼도 온다): 하트 + 제목 */
@Composable
private fun AnnCard(a: Activity, s: Snapshot) {
    val p = LocalPalette.current
    Card(if (a.eventId != null && s.events.containsKey(a.eventId)) ({ open(a, s) }) else null) {
        Box(Modifier.size(26.dp).clip(CircleShape).border(1.5.dp, p.ink, CircleShape), contentAlignment = Alignment.Center) {
            Icon(Ic.heart, null, tint = p.ink, modifier = Modifier.size(13.dp))
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(a.title, style = T.bodyBold)
            if (a.detail.isNotBlank()) Text(a.detail, style = T.body, maxLines = 3, overflow = TextOverflow.Ellipsis)
        }
        Text(timeOf(a.createdAt), style = T.sans(11.sp), color = p.muted)
    }
}

/** AI 가 정리한 상대 소식: 말풍선 + 단추 + '하나씩 보기'(원래 카드 펼치기) */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Digest(d: TalkItem.Digest, s: Snapshot, expanded: Boolean, onToggle: () -> Unit) {
    val p = LocalPalette.current
    Column(Modifier.fillMaxWidth()) {
        AiLine(s, first = true, label = "${s.partnerCall} 소식") {
            if (d.n.body.isEmpty()) Bubble("•••", muted = true) else Bubble(d.n.body)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                for (t in d.targets) LinkChip(t.title.ifBlank { "제목 없음" }, enabled = linked(t, s)) { open(t, s) }
                Text(timeOf(d.n.createdAt), style = T.sans(11.sp), color = p.muted, modifier = Modifier.align(Alignment.CenterVertically))
            }
            if (d.count > 0) Row(
                Modifier.clip(RoundedCornerShape(8.dp)).clickable(onClickLabel = if (expanded) "접기" else "하나씩 보기", onClick = onToggle).padding(horizontal = 4.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(if (expanded) "접기" else "하나씩 보기 ${d.count}", style = T.sans(12.5.sp), color = p.muted)
                Icon(if (expanded) Ic.chevronUp else Ic.chevronDown, null, tint = p.muted, modifier = Modifier.padding(start = 3.dp).size(12.dp))
            }
        }
        if (expanded) for (g in d.groups) NewsCard(g, s)
    }
}

/** 사진 위 구석의 작은 글('0:42', '동영상 0:42 · 장면 6장') */
@Composable
private fun BoxScope.ClipTag(text: String) {
    Text(
        text, style = T.sans(11.sp), color = Color.White, maxLines = 1,
        modifier = Modifier.align(Alignment.BottomStart).padding(4.dp).clip(RoundedCornerShape(8.dp)).background(Color(0x9E000000)).padding(horizontal = 6.dp, vertical = 2.dp),
    )
}

/** 입력 칸 위에 모아 둔 사진·동영상·PDF. 누르면 뺀다 */
@Composable
private fun AskTray(list: List<AskDraft.Item>) {
    val p = LocalPalette.current
    val shape = RoundedCornerShape(12.dp)
    LazyRow(Modifier.fillMaxWidth(), contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        items(list, key = { it.key }) { d ->
            val busy = d.done == null
            val what = when (d.kind) { AskDraft.Kind.Photo -> "사진"; AskDraft.Kind.Video -> "동영상"; AskDraft.Kind.Pdf -> d.name }
            Box(
                Modifier.height(64.dp).width(if (d.kind == AskDraft.Kind.Pdf) 200.dp else 64.dp).clip(shape).border(1.dp, p.line, shape).background(p.soft)
                    .clickable(onClickLabel = "$what 빼기") { AskDraft.remove(d.key) },
            ) {
                if (d.kind == AskDraft.Kind.Pdf) Row(Modifier.fillMaxSize().padding(start = 12.dp, end = 28.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Icon(Ic.file, null, tint = p.ink, modifier = Modifier.size(20.dp))
                    Column(Modifier.weight(1f)) {
                        Text(d.name, style = T.sans(13.sp, FontWeight.SemiBold), color = p.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(if (busy) "올리는 중" else PdfFile.size(d.size), style = T.sans(11.sp), color = p.muted)
                    }
                } else {
                    val dim = Modifier.fillMaxSize().alpha(if (busy) 0.4f else 1f)
                    d.uri?.let { UriImage(it, dim) }
                    d.poster?.let { Image(it, null, dim, contentScale = ContentScale.Crop) }
                    if (d.kind == AskDraft.Kind.Video) ClipTag(if (d.ms > 0) VideoFile.time(d.ms) else "동영상")
                    if (busy) Text("•••", style = T.sans(12.sp), color = p.ink, modifier = Modifier.align(Alignment.Center))
                }
                Box(Modifier.align(Alignment.TopEnd).padding(3.dp).size(20.dp).clip(CircleShape).background(p.ink), contentAlignment = Alignment.Center) {
                    Icon(Ic.close, "$what 빼기", tint = p.onInk, modifier = Modifier.size(12.dp))
                }
            }
        }
    }
}

/** 보낸 말에 붙은 것: 사진(누르면 크게), 동영상 장면, PDF(누르면 폰의 PDF 앱) */
@Composable
private fun AttachedView(a: AiAttached, onPhoto: (List<DiaryPhoto>, Int) -> Unit) {
    if (a.isEmpty) return
    val context = LocalContext.current
    val opening by ChatPdfs.opening.collectAsState()
    if (a.photos.isNotEmpty()) PhotoGrid(a.photos.size, ratioOf = { a.photos[it].w.toFloat() / a.photos[it].h.coerceAtLeast(1) }) { i, mod ->
        DriveImage(a.photos[i].t, mod.clickable(onClickLabel = "크게 보기") { onPhoto(a.photos, i) }, alignment = Alignment.TopCenter)
    }
    a.clip?.let { c ->
        PhotoGrid(1, ratioOf = { c.photos[0].w.toFloat() / c.photos[0].h.coerceAtLeast(1) }) { _, mod ->
            Box(mod.clickable(onClickLabel = "장면 크게 보기") { onPhoto(c.photos, 0) }) {
                DriveImage(c.photos[0].t, Modifier.fillMaxSize(), alignment = Alignment.TopCenter)
                ClipTag("동영상 ${VideoFile.time(c.ms)} · 장면 ${c.photos.size}장")
            }
        }
    }
    for (f in a.files) PdfCard(f.name, if (opening == f.id) "여는 중" else "PDF · ${PdfFile.size(f.size)}", Modifier.clickable(onClickLabel = "PDF 열기") { ChatPdfs.open(context, f) })
}

/** 대화 탭에서 AI 와 나눈 말(둘이 같이 본다). 상대가 한 말은 왼쪽에 프사·이름 */
@Composable
private fun ChatLine(m: AiChatMsg, s: Snapshot, onRetry: () -> Unit, onPhoto: (List<DiaryPhoto>, Int) -> Unit, onUndo: () -> Unit, onUndoAdd: () -> Unit) {
    val p = LocalPalette.current
    val mine = m.isMine(s.userId)
    if (m.role == "me" && !mine) {
        Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 40.dp, top = 10.dp, bottom = 3.dp), verticalAlignment = Alignment.Top) {
            Avatar(s.nameOf(m.userId), filled = false, size = 30.dp, photo = s.avatarOf(m.userId))
            Spacer(Modifier.width(8.dp))
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(s.nameOf(m.userId), style = T.sans(12.sp, FontWeight.Bold), color = p.ink, modifier = Modifier.padding(horizontal = 4.dp))
                AttachedView(m.attached, onPhoto)
                if (!m.bare) Bubble(m.body)
                Text(timeOf(m.createdAt), style = T.sans(11.sp), color = p.muted, modifier = Modifier.padding(horizontal = 4.dp))
            }
        }
        return
    }
    if (m.role == "me") {
        Column(Modifier.fillMaxWidth().padding(start = 56.dp, end = 16.dp, top = 8.dp, bottom = 3.dp), horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
            AttachedView(m.attached, onPhoto)
            if (!m.bare) Bubble(m.body, mine = true)
            if (m.failed != null) Row(verticalAlignment = Alignment.CenterVertically) {
                Text(m.failed, style = T.sans(11.sp), color = p.red, modifier = Modifier.weight(1f, fill = false))
                Text("다시 보내기", style = T.sans(12.sp, FontWeight.Bold), color = p.ink, textDecoration = TextDecoration.Underline,
                    modifier = Modifier.clickable(onClick = onRetry).padding(start = 8.dp, top = 4.dp, bottom = 4.dp))
            } else Text(if (m.sending) "보내는 중" else timeOf(m.createdAt), style = T.sans(11.sp), color = p.muted, modifier = Modifier.padding(horizontal = 4.dp))
        }
        return
    }
    AiLine(s, first = true, label = null) {
        Bubble(m.body)
        if (m.guideNote != null) Row(verticalAlignment = Alignment.Top, modifier = Modifier.padding(start = 4.dp, top = 2.dp)) {
            if (m.guideUndone) Text("지침에 담았다가 되돌렸어요", style = T.sans(12.5.sp), color = p.muted)
            else {
                Icon(Ic.check, null, tint = p.muted, modifier = Modifier.padding(top = 3.dp, end = 4.dp).size(12.dp))
                Column {
                    Text("내 지침에 담았어요 · ${m.guideNote}", style = T.sans(12.5.sp), color = p.muted)
                    Text("되돌리기", style = T.sans(12.5.sp, FontWeight.Bold), color = p.ink, textDecoration = TextDecoration.Underline,
                        modifier = Modifier.clickable(onClick = onUndo).padding(vertical = 4.dp))
                }
            }
        }
        if (m.added.isNotEmpty()) Row(verticalAlignment = Alignment.Top, modifier = Modifier.padding(start = 4.dp, top = 2.dp)) {
            if (m.addedUndone) Text("넣었다가 뺐어요", style = T.sans(12.5.sp), color = p.muted)
            else {
                Icon(Ic.check, null, tint = p.muted, modifier = Modifier.padding(top = 5.dp, end = 4.dp).size(12.dp))
                Column {
                    m.added.forEach { a ->
                        Text(a.label, style = T.sans(12.5.sp), color = p.ink, modifier = Modifier.clickable { openAdded(a, s) }.padding(vertical = 2.dp))
                    }
                    // 넣은 것을 되돌리는 건 말한 사람만
                    if (mine) Text("되돌리기", style = T.sans(12.5.sp, FontWeight.Bold), color = p.ink, textDecoration = TextDecoration.Underline,
                        modifier = Modifier.clickable(onClick = onUndoAdd).padding(vertical = 4.dp))
                }
            }
        }
    }
}

/** AI 가 넣은 것 누르기: 일정은 일정 방, 탭 달력에 넣은 날은 그 달력, 할 일은 그 날 달력 */
private fun openAdded(a: AiAdded, s: Snapshot) {
    if (a.kind == "event" && s.events.containsKey(a.eventId)) Nav.push(Screen.Event(a.eventId, a.date))
    else if (a.kind == "mark" && a.calId != null) Nav.openTab(a.calId, a.date)
    else Nav.goHome(a.date)
}
