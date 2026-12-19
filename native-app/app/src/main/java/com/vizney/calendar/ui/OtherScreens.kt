package com.vizney.calendar.ui

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.compose.material3.CircularProgressIndicator
import com.vizney.calendar.data.Photos
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.vizney.calendar.Brand
import com.vizney.calendar.BuildConfig
import com.vizney.calendar.data.Push
import com.vizney.calendar.data.Repo
import com.vizney.calendar.domain.Notify
import com.vizney.calendar.domain.Category
import com.vizney.calendar.domain.Dates
import com.vizney.calendar.domain.Labels
import com.vizney.calendar.domain.Memo
import com.vizney.calendar.ui.theme.CATEGORY_COLORS
import com.vizney.calendar.ui.theme.LocalPalette
import com.vizney.calendar.ui.theme.T
import com.vizney.calendar.ui.theme.categoryColor
import kotlinx.coroutines.launch

@Composable
private fun TabHeader(title: String, action: (@Composable () -> Unit)? = null) {
    TabHeaderRow(bottom = 6.dp) {
        Text(title, style = T.title, modifier = Modifier.weight(1f))
        action?.invoke()
        SettingsBtn()
    }
}

// ---- 알림 탭 ----

@Composable
fun ActivityScreen() {
    val p = LocalPalette.current
    val snap by Repo.data.collectAsState()
    val s = snap ?: return
    val seen = remember { s.me?.prefs?.seenAt ?: "" }
    // 혼자 쓰는 동안은 내가 한 일('내가 일정을 추가했어요')을 빼고 AI 가 남긴 것(아침 브리핑·챙겨 준 말·기념일)만 보인다.
    // 예전에 함께 쓰던 사람이 남긴 알림은 그대로 보인다
    val alone = rememberAlone(s)
    val aiOn = s.me?.prefs?.aiConsent != null
    val list = remember(s.activity, s.me?.prefs?.notify, alone) {
        s.shownActivity.filter { !(alone && it.actorId != null && it.actorId == s.userId) }.sortedByDescending { it.createdAt }.take(200)
    }
    LaunchedEffect(list.firstOrNull()?.id) { Repo.markActivitySeen() }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
        item { TabHeader("알림") }
        if (list.isEmpty()) item {
            if (alone || s.partner == null) Column(Modifier.fillMaxWidth().padding(vertical = 48.dp, horizontal = 24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(
                    if (aiOn) "일정이 있는 날 아침에 AI 가 오늘 브리핑을 남겨요. 미리 챙겨 주는 말과 기념일도 여기에 모여요."
                    else "AI 를 켜면 일정이 있는 날 아침마다 오늘 브리핑이 여기에 쌓여요. 미리 챙겨 주는 말과 기념일도 모여요.",
                    style = T.body, color = p.muted, textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                )
                if (!aiOn) {
                    Spacer(Modifier.height(16.dp))
                    Pill("설정에서 AI 켜기", filled = true) { Nav.push(Screen.Settings) }
                }
            } else Empty("${s.partnerCall}이 일정을 바꾸거나 댓글을 달면 여기에 쌓여요.")
        }
        items(list, key = { it.id }) { a ->
            if (a.kind.startsWith("ai_")) AiActivityRow(a, s, seen)
            else {
                val mine = a.actorId == s.userId
                val name = if (mine) "내가" else "${s.nameOf(a.actorId)}님이"
                val fresh = !mine && a.createdAt > seen
                Row(
                    Modifier.fillMaxWidth().clickable {
                        when {
                            a.eventId != null && s.events.containsKey(a.eventId) -> Nav.push(Screen.Event(a.eventId, a.eventDate))
                            a.memoId != null && s.memos.containsKey(a.memoId) -> Nav.push(Screen.MemoEdit(a.memoId))
                            a.diaryId != null && s.diary.containsKey(a.diaryId) -> Nav.push(Screen.DiaryPost(a.diaryId))
                            else -> Repo.emitError("지워졌거나 찾을 수 없어요.")
                        }
                    }.padding(horizontal = 20.dp, vertical = 12.dp),
                    horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.Top,
                ) {
                    Avatar(s.nameOf(a.actorId), filled = mine, size = 36.dp, photo = s.avatarOf(a.actorId))
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text("$name ${Labels.ACTIVITY[a.kind] ?: ""}", style = T.sans(14.sp, FontWeight.Medium), color = p.muted)
                        if (a.title.isNotBlank()) Text(a.title, style = T.bodyBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        if (a.detail.isNotBlank()) Text(a.detail, style = T.body, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        Text(Dates.ago(a.createdAt) + (a.eventDate?.let { " · " + Dates.formatDay(it) } ?: ""), style = T.small, color = p.muted)
                    }
                    if (fresh) Box(Modifier.padding(top = 8.dp).size(8.dp).clip(CircleShape).background(p.red))
                }
            }
        }
    }
}

/** 알림 탭의 AI 줄(아침 브리핑·챙겨 준 말·물음 답·기념일): 로봇 프사 + 이름(없으면 AI). 브리핑은 글 전부, 그 밖은 세 줄까지 */
@Composable
private fun AiActivityRow(a: com.vizney.calendar.domain.Activity, s: com.vizney.calendar.data.Snapshot, seen: String) {
    val p = LocalPalette.current
    val bot = s.bot
    val brief = a.kind == "ai_brief"
    val ann = a.kind == "ai_ann"
    val day = a.eventDate?.let { Dates.formatDay(it) }
    Row(
        Modifier.fillMaxWidth().clickable {
            when {
                brief -> Nav.goHome(a.eventDate)
                ann && a.eventId != null && a.eventDate != null && s.events.containsKey(a.eventId) -> Nav.push(Screen.AnniversaryDetail(a.eventId, a.eventDate))
                a.eventId != null && s.events.containsKey(a.eventId) -> Nav.push(Screen.Event(a.eventId, a.eventDate))
                else -> Repo.emitError("지워졌거나 찾을 수 없어요.")
            }
        }.padding(horizontal = 20.dp, vertical = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.Top,
    ) {
        BotAvatar(bot.avatar?.t, 36.dp)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            // 기념일 알림은 AI 를 꺼도 오는 것이라 이름 없이 제목만
            if (ann) Text(a.title, style = T.bodyBold)
            else Text("${bot.name.ifBlank { "AI" }} ${Labels.ACTIVITY[a.kind] ?: ""}", style = T.sans(14.sp, FontWeight.Medium), color = p.muted)
            if (!brief && !ann && a.title.isNotBlank()) Text(a.title, style = T.bodyBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (a.detail.isNotBlank()) Text(a.detail, style = T.body, maxLines = if (brief) Int.MAX_VALUE else 3, overflow = TextOverflow.Ellipsis)
            Text(Dates.ago(a.createdAt) + (day?.let { " · $it" } ?: ""), style = T.small, color = p.muted)
        }
        if (a.createdAt > seen) Box(Modifier.padding(top = 8.dp).size(8.dp).clip(CircleShape).background(p.red))
    }
}

// ---- 알림 받기 ----

/** 설정 → 알림: 이 폰에서 알림 켜기 + 받을 알림 고르기(나한테만 적용) */
@Composable
fun NotifyScreen() {
    val p = LocalPalette.current
    val snap by Repo.data.collectAsState()
    val s = snap ?: return
    val notif = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        if (ok) { Push.register(); Repo.emitError("알림을 켰어요.") } else Repo.emitError("폰 설정 → 애플리케이션 → ${Brand.NAME} → 알림에서 켤 수 있어요.")
    }
    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
        TopBar({ Nav.pop() }, title = "알림")
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) {
            SettingRow(Ic.bell, "이 폰에서 알림 켜기", "알림이 안 오면 한 번 눌러 주세요") {
                if (Build.VERSION.SDK_INT >= 33) notif.launch(Manifest.permission.POST_NOTIFICATIONS) else { Push.register(); Repo.emitError("알림을 켰어요.") }
            }
            Divider()
            // 혼자 쓸 때 오는 알림은 AI 말과 기념일뿐이다
            val alone = rememberAlone(s)
            SectionLabel(if (alone) "이럴 때 알려 줘요" else "${s.partnerCall}이 이럴 때 알려 줘요", Modifier.padding(start = 20.dp, top = 18.dp, bottom = 4.dp))
            for (item in if (alone) Notify.SOLO_ITEMS else Notify.ITEMS) {
                val on = Notify.wants(s.me?.prefs, item.key)
                SettingRow(null, item.label, item.sub, trailing = { BwSwitch(on) { Repo.setNotify(item.key, it) } }) { Repo.setNotify(item.key, !on) }
            }
            Text(
                if (alone) "끈 것은 폰 알림이 오지 않고 알림 탭에도 보이지 않아요." else "끈 것은 폰 알림이 오지 않고 알림 탭에도 보이지 않아요. 내가 고른 건 나한테만 적용돼요.",
                style = T.small, color = p.muted, modifier = Modifier.padding(horizontal = 20.dp, vertical = 12.dp),
            )
        }
    }
}

// ---- 메모 ----

@Composable
fun MemoScreen() {
    val p = LocalPalette.current
    val snap by Repo.data.collectAsState()
    val s = snap ?: return
    val all = remember(s.memos) { s.memos.values.sortedByDescending { it.updatedAt } }
    // 메모에 붙은 카테고리만 거르기 칩으로 (하나도 없으면 칩 줄을 안 보인다)
    val used = remember(s.memos, s.categories) { s.sortedCategories.filter { c -> !c.isTodo && s.memos.values.any { it.categoryId == c.id } } }
    val filter = Nav.memoFilter?.takeIf { f -> used.any { it.id == f } }
    val list = if (filter == null) all else all.filter { it.categoryId == filter }
    val alone = rememberAlone(s)
    // 거르던 카테고리의 메모가 다 없어지면 전체로 (새 메모 기본값도 함께 풀린다)
    LaunchedEffect(filter) { if (filter == null) Nav.memoFilter = null }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
        item { TabHeader("메모") { IconBtn(Ic.plus, "새 메모") { Nav.push(Screen.MemoEdit()) } } }
        if (used.isNotEmpty()) item {
            Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Chip("전체", filter == null) { Nav.memoFilter = null }
                for (c in used) CategoryChip(c, filter == c.id) { Nav.memoFilter = if (filter == c.id) null else c.id }
            }
        }
        if (all.isEmpty()) item { Empty(if (alone) "장 볼 것, 가고 싶은 곳, 떠오른 생각… 오른쪽 위 +로 써 보세요." else "장 볼 것, 가고 싶은 곳, 선물 아이디어… 두 사람이 같이 보는 메모예요. 오른쪽 위 +로 써 보세요.") }
        items(list, key = { it.id }) { m ->
            val cat = m.categoryId?.let { s.categories[it] }?.takeIf { !it.isTodo }
            Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min).clickable { Nav.push(Screen.MemoEdit(m.id)) }.padding(start = 10.dp, end = 20.dp, top = 14.dp, bottom = 14.dp)) {
                // 카테고리 막대 (달력 막대와 같은 색), 없으면 빈 자리
                Box(Modifier.width(4.dp).fillMaxHeight().clip(RoundedCornerShape(2.dp)).then(if (cat != null) Modifier.background(categoryColor(cat.color, p.dark)) else Modifier))
                Spacer(Modifier.width(6.dp))
                Column(Modifier.weight(1f)) {
                    Text(m.title.ifBlank { m.body.lineSequence().firstOrNull().orEmpty().ifBlank { "제목 없음" } }, style = T.bodyBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    if (m.body.isNotBlank()) Text(m.body, style = T.body, color = p.muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    // 혼자 쓸 때는 쓴 사람 이름을 적지 않는다
                    Text(if (alone) Dates.ago(m.updatedAt) else "${s.nameOf(m.createdBy)} · ${Dates.ago(m.updatedAt)}", style = T.small, color = p.muted, modifier = Modifier.padding(top = 4.dp))
                }
            }
            Divider(Modifier.padding(horizontal = 20.dp))
        }
    }
}

/** 카테고리 칩: 색 막대 + 이름 (일정 만들기 화면과 같은 모양) */
@Composable
private fun CategoryChip(c: Category, on: Boolean, onClick: () -> Unit) {
    val p = LocalPalette.current
    Row(
        Modifier.height(36.dp).clip(RoundedCornerShape(999.dp))
            .then(if (on) Modifier.background(p.ink) else Modifier.border(1.dp, p.line, RoundedCornerShape(999.dp)))
            .clickable(role = Role.RadioButton, onClick = onClick).padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        ColorBar(categoryColor(c.color, p.dark), 12.dp, 4.dp)
        Text(c.name, style = T.sans(13.sp, FontWeight.Bold), color = if (on) p.onInk else p.ink)
    }
}

@Composable
fun MemoEditScreen(screen: Screen.MemoEdit) {
    val p = LocalPalette.current
    val snap by Repo.data.collectAsState()
    val s = snap ?: return
    val original = screen.id?.let { s.memos[it] }
    var title by remember { mutableStateOf(original?.title.orEmpty()) }
    var body by remember { mutableStateOf(original?.body.orEmpty()) }
    // 새 메모는 메모 탭에서 거르던 카테고리가 기본
    var categoryId by remember { mutableStateOf(if (original != null) original.categoryId else Nav.memoFilter) }
    var confirmDelete by remember { mutableStateOf(false) }
    val cats = s.sortedCategories.filter { !it.isTodo }
    fun save() {
        if (title.isBlank() && body.isBlank()) { Nav.pop(); return }
        val cat = categoryId?.takeIf { id -> cats.any { it.id == id } }
        if (original == null || original.title != title.trim() || original.body != body.trim() || original.categoryId != cat) {
            Repo.saveMemo(Memo(id = original?.id ?: Dates.newId(), title = title.trim(), body = body.trim(), categoryId = cat))
        }
        Nav.pop()
    }
    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding()) {
        TopBar({ Nav.pop() }) {
            Pill("일정으로") { Nav.push(Screen.Editor(date = Nav.selected, title = title.ifBlank { body.lineSequence().firstOrNull().orEmpty() }.take(200), memo = body, categoryId = categoryId)) }
            if (original != null) Text("지우기", style = T.label, color = p.red, modifier = Modifier.clip(RoundedCornerShape(999.dp)).clickable { confirmDelete = true }.padding(10.dp))
        }
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 24.dp)) {
            BasicTextField(
                title, { title = it.take(200) },
                textStyle = T.sans(26.sp, FontWeight.ExtraBold, (-0.02).em).copy(color = p.ink), cursorBrush = SolidColor(p.ink), singleLine = true,
                modifier = Modifier.fillMaxWidth().padding(vertical = 10.dp),
                decorationBox = { inner -> Box { if (title.isEmpty()) Text("제목", style = T.sans(26.sp, FontWeight.ExtraBold), color = p.faint); inner() } },
            )
            // 카테고리: 일정과 같은 목록(할 일 제외). 고른 걸 다시 누르면 빠진다
            Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(bottom = 12.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Chip("없음", categoryId == null) { categoryId = null }
                for (c in cats) CategoryChip(c, categoryId == c.id) { categoryId = if (categoryId == c.id) null else c.id }
            }
            BasicTextField(
                body, { body = it.take(20000) },
                textStyle = T.body.copy(color = p.ink, lineHeight = 24.sp), cursorBrush = SolidColor(p.ink),
                modifier = Modifier.fillMaxWidth().heightIn(min = 300.dp),
                decorationBox = { inner -> Box { if (body.isEmpty()) Text("내용", style = T.body, color = p.muted); inner() } },
            )
            if (original != null) Text("${if (original.createdBy == s.userId) "내가" else s.nameOf(original.createdBy) + "님이"} 만들었어요 · ${Dates.ago(original.updatedAt)} 고침", style = T.small, color = p.muted, modifier = Modifier.padding(vertical = 16.dp))
        }
        Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 12.dp)) { BigButton("저장", modifier = Modifier.fillMaxWidth()) { save() } }
    }
    if (confirmDelete && original != null) {
        AlertDialog(
            onDismissRequest = { confirmDelete = false }, containerColor = p.bg,
            title = { Text("이 메모를 지울까요?", style = T.sans(18.sp, FontWeight.Bold)) },
            confirmButton = { TextButton({ confirmDelete = false; Repo.deleteMemo(original.id); Nav.pop() }) { Text("지우기", style = T.label, color = p.red) } },
            dismissButton = { TextButton({ confirmDelete = false }) { Text("취소", style = T.label, color = p.muted) } },
        )
    }
}

// ---- 설정 ----

@Composable
private fun SettingRow(icon: ImageVector?, title: String, sub: String? = null, danger: Boolean = false, lead: (@Composable () -> Unit)? = null, trailing: (@Composable () -> Unit)? = null, onClick: (() -> Unit)? = null) {
    val p = LocalPalette.current
    Row(
        Modifier.fillMaxWidth().heightIn(min = 56.dp).then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier).padding(horizontal = 20.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        if (icon != null) Icon(icon, null, tint = if (danger) p.red else p.ink, modifier = Modifier.size(20.dp))
        lead?.invoke()
        Column(Modifier.weight(1f)) {
            Text(title, style = T.body, color = if (danger) p.red else p.ink)
            if (sub != null) Text(sub, style = T.small, color = p.muted)
        }
        trailing?.invoke()
    }
}

@Composable
fun SettingsScreen() {
    val p = LocalPalette.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val snap by Repo.data.collectAsState()
    val s = snap ?: return
    val me = s.me
    val multi by Repo.multi.collectAsState()
    val full by Repo.full.collectAsState()
    // 짝이 지금 들어와 있는지(되돌린 캘린더에는 아직 돌아오지 않은 짝의 줄이 남아 있다)
    val together = full ?: (s.partner != null)
    val alone = !together
    LaunchedEffect(Unit) { try { Repo.refreshCouple() } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (e: Exception) { } }
    var confirmLogout by remember { mutableStateOf(false) }
    var askAi by remember { mutableStateOf(false) }
    // 내 AI 키(Claude/ChatGPT): 설정을 열 때 한 번 받아 온다
    var aiStatus by remember { mutableStateOf<AiStatus?>(null) }
    var keyOpen by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { try { aiStatus = loadAiStatus() } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (e: Exception) { } }
    // AI 켜짐: 서버 값(me.prefs.aiConsent)을 바로 바꿔 보이게 하고, 받아 오면 그 값으로
    var aiOn by remember(me?.prefs?.aiConsent) { mutableStateOf(me?.prefs?.aiConsent != null) }
    fun turnAiOff() = scope.launch {
        aiOn = false
        try { setAiConsent(false); Repo.pull() } catch (e: Exception) { aiOn = true; Repo.emitError(e.message ?: "다시 해 주세요.") }
    }
    var confirmLeave by remember { mutableStateOf(false) }
    var confirmDelete by remember { mutableStateOf(false) }
    var leaving by remember { mutableStateOf(false) }
    fun leaveOrDelete(block: suspend () -> Unit) = scope.launch {
        leaving = true
        try {
            block()
            Nav.stack.clear(); Nav.tab = Tab.Calendar
        } catch (e: com.vizney.calendar.data.ApiError) {
            Repo.emitError(e.message ?: "")
        } finally {
            leaving = false
        }
    }
    var avatarBusy by remember { mutableStateOf(false) }
    var avatarMenu by remember { mutableStateOf(false) }
    var naming by remember { mutableStateOf(false) }
    /** 대화 속 AI 이름·프사 창 */
    var botEditing by remember { mutableStateOf(false) }
    /** 고르는 사진이 AI 프사인지(아니면 내 프로필 사진) */
    var cropForBot by remember { mutableStateOf(false) }
    /** 고른 사진: 자르기 화면에 띄워 둔다 */
    var cropping by remember { mutableStateOf<android.graphics.Bitmap?>(null) }
    val pickAvatar = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) scope.launch {
            avatarBusy = true
            val bmp = try { Photos.loadForCrop(context, uri) } finally { avatarBusy = false }
            if (bmp == null) Repo.emitError("사진을 읽지 못했어요.") else cropping = bmp
        }
    }
    fun uploadAvatar(src: android.graphics.Bitmap, rect: com.vizney.calendar.domain.CropRect) = scope.launch {
        avatarBusy = true
        try {
            val prep = Photos.cropAvatar(src, rect) ?: run { Repo.emitError("사진을 읽지 못했어요."); return@launch }
            val (f, t) = Repo.uploadPhoto(Photos.b64(prep.first), Photos.b64(prep.second), Dates.today())
            Photos.remember(f, prep.first)
            Photos.remember(t, prep.second)
            if (cropForBot) {
                setBotProfile(avatar = com.vizney.calendar.domain.Avatar(f, t))
                Repo.emitError("AI 프사를 바꿨어요.")
            } else {
                Repo.saveAvatar(com.vizney.calendar.domain.Avatar(f, t))
                Repo.emitError("프로필 사진을 바꿨어요.")
            }
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Exception) {
            Repo.emitError(if (e is com.vizney.calendar.data.ApiError) e.message ?: "" else "사진을 올리지 못했어요. 다시 해 주세요.")
        } finally {
            avatarBusy = false
        }
    }
    fun choosePhoto(forBot: Boolean = false) {
        cropForBot = forBot
        pickAvatar.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
    }
    fun open(url: String) = runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
        TopBar({ Nav.pop() }, title = "설정")
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) {
            Row(Modifier.fillMaxWidth().padding(20.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                Box(
                    Modifier.size(60.dp).clip(CircleShape).clickable(onClickLabel = "프로필 사진 바꾸기", enabled = !avatarBusy) {
                        if (me?.avatar != null) avatarMenu = true else choosePhoto()
                    },
                ) {
                    Avatar(me?.name ?: "나", filled = true, size = 60.dp, photo = me?.avatar?.t)
                    if (avatarBusy) Box(Modifier.matchParentSize().background(p.bg.copy(alpha = 0.6f)), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(color = p.ink, strokeWidth = 2.dp, modifier = Modifier.size(22.dp))
                    }
                    // 사진 바꾸기 표시
                    Box(
                        Modifier.align(Alignment.BottomEnd).size(22.dp).clip(CircleShape).background(p.bg).padding(2.dp).clip(CircleShape).background(p.ink),
                        contentAlignment = Alignment.Center,
                    ) { Icon(Ic.photo, null, tint = p.onInk, modifier = Modifier.size(11.dp)) }
                }
                Column(Modifier.weight(1f).clickable(onClickLabel = "부르는 이름 바꾸기", enabled = me != null) { naming = true }) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(me?.name ?: "", style = T.sans(20.sp, FontWeight.ExtraBold))
                        Icon(Ic.chevron, null, tint = p.muted, modifier = Modifier.size(16.dp))
                    }
                    Text(if (together) "${s.partnerCall}과 함께 써요" else "이름과 사진을 눌러 바꿀 수 있어요", style = T.small, color = p.muted)
                }
            }
            Divider()
            // 혼자 쓰는 동안은 제목 없이 초대 줄 하나만
            if (s.partner != null) SectionLabel("함께 쓰는 사람", Modifier.padding(start = 20.dp, top = 18.dp, bottom = 4.dp))
            if (s.partner != null) {
                SettingRow(null, s.partnerName, if (together) "함께 쓰는 사람" else "아직 돌아오지 않았어요", lead = { Avatar(s.partnerName, filled = false, size = 28.dp, photo = s.avatarOf(s.partner?.userId)) })
            }
            if (!together) {
                if (multi) SettingRow(Ic.plus, "함께 쓸 사람 초대하기", "같이 쓰고 싶을 때 한 사람을 초대해요") { Nav.push(Screen.Invite) }
                else Text("함께 쓸 사람이 아직 들어오지 않았어요. 앱에서 카카오로 로그인하면 돼요.", style = T.small, color = p.muted, modifier = Modifier.padding(horizontal = 20.dp, vertical = 12.dp))
            }
            Divider()
            SectionLabel("카테고리", Modifier.padding(start = 20.dp, top = 18.dp, bottom = 4.dp))
            for (c in s.sortedCategories.filter { !it.isTodo }) {
                SettingRow(
                    null, c.name,
                    lead = {
                        // 카테고리 색을 바로 보이게: 동그란 색 점
                        Box(Modifier.size(20.dp).clip(CircleShape).background(categoryColor(c.color, p.dark)))
                    },
                    sub = listOfNotNull(s.ownerLabel(c.owner)?.takeIf { it != c.name.trim() && !alone }, if (c.isTodo) "할 일 목록" else null, if (!c.notify && !alone) "알림 끔" else null, if (c.id in s.hidden) "내 달력에서 가림" else null).joinToString(" · "),
                    trailing = { Icon(Ic.chevron, null, tint = p.muted, modifier = Modifier.size(18.dp)) },
                ) { Nav.push(Screen.CategoryEdit(c.id)) }
            }
            SettingRow(Ic.plus, "카테고리 추가") { Nav.push(Screen.CategoryEdit()) }
            Divider()
            // 둘 다 쉬는 날은 두 사람이 있어야 뜻이 있다
            if (!alone) SettingRow(Ic.heart, "둘 다 쉬는 날", "일정을 보고 둘 다 쉬는 날을 찾아 함께 할 일을 제안해요") { Nav.push(Screen.FreeTime) }
            SettingRow(Ic.check, "달력에 표시하기", "날짜를 길게 눌러도 돼요 · 출근은 밑줄, 스티커는 자유롭게") {
                Nav.stack.clear(); Nav.tab = Tab.Calendar
                Nav.startMarking(me?.prefs?.marks?.dates.orEmpty(), me?.prefs?.marks?.days.orEmpty(), null)
            }
            SettingRow(Ic.heartLine, "기념일", if (alone) "2주 전에 일정 제안, 당일엔 축하" else "2주 전에 둘에게 맞는 일정 제안, 당일엔 축하") { Nav.push(Screen.Anniversaries) }
            Divider()
            val offs = (if (alone) Notify.SOLO_ITEMS else Notify.ITEMS).filter { !Notify.wants(me?.prefs, it.key) }.map { it.label }
            SettingRow(Ic.bell, "알림", if (offs.isEmpty()) (if (alone) "AI가 미리 챙겨 줄 때와 기념일에 알려 줘요" else "모두 받아요") else "${offs.joinToString(", ")} 꺼짐") { Nav.push(Screen.Notify) }
            SettingRow(
                Ic.sparkle, "AI",
                if (aiOn) "일정 대화 물음에 찾아봐 답하고, 미리 챙겨 주고, 자동 입력을 써요" else "꺼져 있어요 · 켜면 날씨·길을 찾아봐 미리 챙겨 줘요",
                trailing = { BwSwitch(aiOn) { if (it) askAi = true else turnAiOff() } },
            ) { if (aiOn) turnAiOff() else askAi = true }
            SettingRow(
                null, "내 AI 키", aiStatus?.let { st -> if (st.provider != null) "${st.label} · 내 물음은 이 AI가 답해요" else "없음 · Claude나 ChatGPT 키를 넣어요" } ?: "Claude나 ChatGPT 키를 넣어요",
                trailing = { Icon(Ic.chevron, null, tint = p.muted, modifier = Modifier.size(18.dp)) },
            ) { keyOpen = true }
            val bot = s.bot
            SettingRow(
                null, "대화 속 AI", if (bot.name.isBlank()) "이름 없음 · 이름과 프사를 바꿀 수 있어요" else if (alone) bot.name else "${bot.name} · 둘에게 같게 보여요",
                lead = { BotAvatar(bot.avatar?.t, 28.dp) },
                trailing = { Icon(Ic.chevron, null, tint = p.muted, modifier = Modifier.size(18.dp)) },
            ) { botEditing = true }
            SettingRow(Ic.trash, "휴지통", "지운 일정·일기·메모를 30일 동안 모아 둬요") { Nav.push(Screen.Trash) }
            SettingRow(Ic.calendar, "웹으로 열기", "${Brand.WEB_HOST} · 컴퓨터에서도 같은 달력") { open(Brand.WEB_URL) }
            Divider()
            SettingRow(Ic.logout, "로그아웃") { confirmLogout = true }
            // 짝 연결 해제·계정 삭제는 여러 커플 서버에만 있다
            if (multi && together) SettingRow(null, "연결 해제", "두 사람 모두 이 캘린더에서 나가요", danger = true) { confirmLeave = true }
            if (multi) SettingRow(null, "계정 삭제", danger = true) { confirmDelete = true }
            if (Brand.LEGAL_PAGES_LIVE) Row(Modifier.padding(start = 14.dp, top = 8.dp)) {
                LinkText("이용약관") { open(Brand.TERMS_URL) }
                LinkText("개인정보처리방침") { open(Brand.PRIVACY_URL) }
            }
            Text("${Brand.NAME} ${BuildConfig.VERSION_NAME}", style = T.small, color = p.muted, modifier = Modifier.padding(start = 20.dp, end = 20.dp, bottom = 20.dp))
        }
    }
    cropping?.let { bmp ->
        AvatarCropper(bmp, onCancel = { cropping = null }) { rect ->
            cropping = null
            uploadAvatar(bmp, rect)
        }
    }
    if (avatarMenu) {
        AlertDialog(
            onDismissRequest = { avatarMenu = false }, containerColor = p.bg,
            title = { Text("프로필 사진", style = T.sans(18.sp, FontWeight.Bold)) },
            text = { Text("새 사진으로 바꾸거나 사진을 뺄 수 있어요.", style = T.body, color = p.muted) },
            confirmButton = { TextButton({ avatarMenu = false; choosePhoto() }) { Text("사진 바꾸기", style = T.label, color = p.ink) } },
            dismissButton = {
                TextButton({
                    avatarMenu = false
                    scope.launch {
                        avatarBusy = true
                        try { Repo.saveAvatar(null) } catch (e: com.vizney.calendar.data.ApiError) { Repo.emitError(e.message ?: "") } finally { avatarBusy = false }
                    }
                }) { Text("사진 빼기", style = T.label, color = p.red) }
            },
        )
    }
    if (naming && me != null) {
        NameDialog(me.name, partnerCall = if (s.partner != null) s.partnerCall else null, onDismiss = { naming = false }) { name ->
            naming = false
            scope.launch {
                try { Repo.saveName(name) } catch (e: com.vizney.calendar.data.ApiError) { Repo.emitError(e.message ?: "") }
            }
        }
    }
    if (botEditing) {
        val bot = s.bot
        BotDialog(
            bot,
            alone,
            guide = aiStatus?.guide,
            onDismiss = { botEditing = false },
            onPhoto = { botEditing = false; choosePhoto(forBot = true) },
            onReset = {
                botEditing = false
                scope.launch { try { setBotProfile(avatar = null, resetAvatar = true) } catch (e: Exception) { Repo.emitError(e.message ?: "다시 해 주세요.") } }
            },
        ) { name, guide ->
            botEditing = false
            if (name != bot.name) scope.launch { try { setBotProfile(name = name) } catch (e: Exception) { Repo.emitError(e.message ?: "다시 해 주세요.") } }
            if (guide != null && guide != (aiStatus?.guide ?: "")) scope.launch {
                try { aiStatus = saveAiGuide(guide) } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (e: Exception) { Repo.emitError(e.message ?: "다시 해 주세요.") }
            }
        }
    }
    if (keyOpen) AiKeyDialog(aiStatus ?: AiStatus(), onDismiss = { keyOpen = false }) { aiStatus = it }
    if (askAi) AiConsentDialog(onDone = { askAi = false; aiOn = true; scope.launch { runCatching { Repo.pull() } } }, onDismiss = { askAi = false })
    if (confirmLogout) {
        AlertDialog(
            onDismissRequest = { confirmLogout = false }, containerColor = p.bg,
            title = { Text("로그아웃할까요?", style = T.sans(18.sp, FontWeight.Bold)) },
            text = { Text("일정은 그대로 남아요. 다시 카카오로 로그인하면 이어서 쓸 수 있어요.", style = T.body, color = p.muted) },
            confirmButton = { TextButton({ confirmLogout = false; scope.launch { Repo.signOut(); Nav.stack.clear(); Nav.tab = Tab.Calendar } }) { Text("로그아웃", style = T.label, color = p.red) } },
            dismissButton = { TextButton({ confirmLogout = false }) { Text("취소", style = T.label, color = p.muted) } },
        )
    }
    if (confirmLeave) {
        AlertDialog(
            onDismissRequest = { confirmLeave = false }, containerColor = p.bg,
            title = { Text("${s.partnerCall}과 연결을 해제할까요?", style = T.sans(18.sp, FontWeight.Bold)) },
            text = {
                Text(
                    "두 사람 모두 바로 이 캘린더에서 나가고, ${s.partnerCall}에게 알림이 가요. " +
                        "일정·메모·일기는 30일 동안 보관해 그 안에 내려받거나 되돌릴 수 있고, 그 뒤에는 모두 지워져요.",
                    style = T.body, color = p.muted,
                )
            },
            confirmButton = { TextButton({ confirmLeave = false; leaveOrDelete { Repo.leaveCouple() } }, enabled = !leaving) { Text("연결 해제", style = T.label, color = p.red) } },
            dismissButton = { TextButton({ confirmLeave = false }) { Text("취소", style = T.label, color = p.muted) } },
        )
    }
    if (confirmDelete) {
        AlertDialog(
            onDismissRequest = { confirmDelete = false }, containerColor = p.bg,
            title = { Text("계정을 삭제할까요?", style = T.sans(18.sp, FontWeight.Bold)) },
            text = {
                Text(
                    (if (together)
                        "${s.partnerCall}과의 연결이 끝나요. ${s.partnerCall}은 30일 동안 데이터를 내려받을 수 있고, 그 뒤 캘린더의 모든 데이터가 영구 삭제돼요. "
                    else "캘린더의 모든 일정·메모·일기와 사진이 바로 영구 삭제돼요. ") +
                        "내 정보와 로그인 기록도 지우고 카카오 연결도 끊어요. 되돌릴 수 없어요.",
                    style = T.body, color = p.muted,
                )
            },
            confirmButton = { TextButton({ confirmDelete = false; leaveOrDelete { Repo.deleteAccount() } }, enabled = !leaving) { Text("삭제", style = T.label, color = p.red) } },
            dismissButton = { TextButton({ confirmDelete = false }) { Text("취소", style = T.label, color = p.muted) } },
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun CategoryEditScreen(screen: Screen.CategoryEdit) {
    val p = LocalPalette.current
    val snap by Repo.data.collectAsState()
    val s = snap ?: return
    val original = screen.id?.let { s.categories[it] }
    // 혼자 쓸 때는 누구 일정인지 나누거나 상대에게 알릴 일이 없다. 새 카테고리는 내 것으로 만든다(나중에 한 사람이 들어와도 내 일정으로 남는다)
    val alone = rememberAlone(s)
    var c by remember { mutableStateOf(original ?: Category(id = Dates.newId().replace("-", "").take(16), name = "", color = "blue", owner = if (alone) s.myRole ?: "both" else "both", sort = (s.categories.values.maxOfOrNull { it.sort } ?: 0) + 1)) }
    var confirmDelete by remember { mutableStateOf(false) }
    val others = s.sortedCategories.filter { it.id != c.id && !it.isTodo }
    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding()) {
        TopBar({ Nav.pop() }, title = if (original == null) "새 카테고리" else "카테고리") {
            if (original != null && others.isNotEmpty()) Text("지우기", style = T.label, color = p.red, modifier = Modifier.clip(RoundedCornerShape(999.dp)).clickable { confirmDelete = true }.padding(10.dp))
        }
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 24.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                ColorBar(categoryColor(c.color, p.dark), 24.dp, 5.dp)
                BasicTextField(
                    c.name, { c = c.copy(name = it.take(30)) },
                    textStyle = T.sans(26.sp, FontWeight.ExtraBold).copy(color = p.ink), cursorBrush = SolidColor(p.ink), singleLine = true,
                    modifier = Modifier.weight(1f).padding(vertical = 10.dp),
                    decorationBox = { inner -> Box { if (c.name.isEmpty()) Text("이름", style = T.sans(26.sp, FontWeight.ExtraBold), color = p.faint); inner() } },
                )
            }
            SectionLabel("색")
            FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                for (name in CATEGORY_COLORS) {
                    val on = c.color == name
                    Box(
                        Modifier.size(40.dp).clip(CircleShape).then(if (on) Modifier.border(2.dp, p.ink, CircleShape) else Modifier).padding(5.dp).clip(CircleShape)
                            .background(categoryColor(name, p.dark)).clickable(role = Role.RadioButton) { c = c.copy(color = name) },
                    )
                }
            }
            if (!alone) {
                SectionLabel("누구 일정")
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    // 서버의 자리 값(both / 내 자리 / 상대 자리)을 이름으로 보여 준다
                    for (k in listOfNotNull("both", s.myRole, s.partnerRole)) Chip(s.ownerLabel(k) ?: "", c.owner == k) { c = c.copy(owner = k) }
                }
            }
            if (!alone) Row(Modifier.fillMaxWidth().height(56.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("${s.partnerName}에게 알림", style = T.body)
                    Text("이 카테고리 일정이 바뀌면 ${s.partnerCall} 폰에 알려 줘요", style = T.small, color = p.muted)
                }
                BwSwitch(c.notify) { c = c.copy(notify = it) }
            }
        }
        Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 12.dp)) {
            BigButton("저장", modifier = Modifier.fillMaxWidth(), enabled = c.name.isNotBlank()) { Repo.saveCategory(c.copy(name = c.name.trim())); Nav.pop() }
        }
    }
    if (confirmDelete && original != null && others.isNotEmpty()) {
        val target = others.first()
        AlertDialog(
            onDismissRequest = { confirmDelete = false }, containerColor = p.bg,
            title = { Text("'${original.name}'을 지울까요?", style = T.sans(18.sp, FontWeight.Bold)) },
            text = { Text("이 카테고리의 일정은 '${target.name}'으로 옮겨요.", style = T.body, color = p.muted) },
            confirmButton = { TextButton({ confirmDelete = false; Repo.deleteCategory(original.id, target.id); Nav.pop() }) { Text("지우기", style = T.label, color = p.red) } },
            dismissButton = { TextButton({ confirmDelete = false }) { Text("취소", style = T.label, color = p.muted) } },
        )
    }
}

// ---- 검색 ----

@Composable
fun SearchScreen() {
    val p = LocalPalette.current
    val snap by Repo.data.collectAsState()
    val s = snap ?: return
    var q by remember { mutableStateOf("") }
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { focus.requestFocus() }
    val needle = q.trim().lowercase()
    val events = remember(needle, s.events) {
        if (needle.isEmpty()) emptyList()
        else s.events.values.filter { e -> e.title.lowercase().contains(needle) || e.memo.lowercase().contains(needle) || e.checklist.any { it.text.lowercase().contains(needle) } }
            .sortedByDescending { it.startDate }.take(60)
    }
    val memos = remember(needle, s.memos) { if (needle.isEmpty()) emptyList() else s.memos.values.filter { it.title.lowercase().contains(needle) || it.body.lowercase().contains(needle) }.take(30) }
    val comments = remember(needle, s.comments) { if (needle.isEmpty()) emptyList() else s.comments.values.filter { it.body.lowercase().contains(needle) }.sortedByDescending { it.createdAt }.take(30) }
    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding()) {
        Row(Modifier.fillMaxWidth().padding(start = 8.dp, end = 16.dp, top = 6.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            IconBtn(Ic.back, "뒤로", size = 24.dp) { Nav.pop() }
            BasicTextField(
                q, { q = it },
                singleLine = true, textStyle = T.body.copy(color = p.ink), cursorBrush = SolidColor(p.ink),
                modifier = Modifier.weight(1f).height(44.dp).clip(RoundedCornerShape(22.dp)).background(p.soft).padding(horizontal = 16.dp).focusRequester(focus),
                decorationBox = { inner ->
                    Row(Modifier.fillMaxSize(), verticalAlignment = Alignment.CenterVertically) {
                        Icon(Ic.search, null, tint = p.muted, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(8.dp))
                        Box { if (q.isEmpty()) Text("일정, 메모, 대화 찾기", style = T.body, color = p.muted); inner() }
                    }
                },
            )
        }
        LazyColumn(Modifier.weight(1f), contentPadding = PaddingValues(bottom = 24.dp)) {
            if (needle.isNotEmpty() && events.isEmpty() && memos.isEmpty() && comments.isEmpty()) item { Empty("찾는 게 없어요.") }
            if (events.isNotEmpty()) item { SectionLabel("일정", Modifier.padding(start = 20.dp, top = 12.dp, bottom = 4.dp)) }
            items(events, key = { "e" + it.id }) { e ->
                val cat = s.categories[e.categoryId]
                Row(Modifier.fillMaxWidth().clickable { Nav.push(Screen.Event(e.id, null)) }.padding(horizontal = 20.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    ColorBar(categoryColor(cat?.color, p.dark), 3.dp, 32.dp)
                    Column(Modifier.weight(1f)) {
                        Text(e.title, style = T.bodyBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(Dates.formatDay(e.startDate, withYear = true) + (repeatText(e)?.let { " · $it" } ?: ""), style = T.small, color = p.muted)
                    }
                }
            }
            if (memos.isNotEmpty()) item { SectionLabel("메모", Modifier.padding(start = 20.dp, top = 12.dp, bottom = 4.dp)) }
            items(memos, key = { "m" + it.id }) { m ->
                Column(Modifier.fillMaxWidth().clickable { Nav.push(Screen.MemoEdit(m.id)) }.padding(horizontal = 20.dp, vertical = 10.dp)) {
                    Text(m.title.ifBlank { "제목 없음" }, style = T.bodyBold, maxLines = 1)
                    Text(m.body, style = T.small, color = p.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            if (comments.isNotEmpty()) item { SectionLabel("대화", Modifier.padding(start = 20.dp, top = 12.dp, bottom = 4.dp)) }
            items(comments, key = { "c" + it.id }) { c ->
                val e = s.events[c.eventId]
                Column(Modifier.fillMaxWidth().clickable { if (e != null) Nav.push(Screen.Event(e.id, null)) }.padding(horizontal = 20.dp, vertical = 10.dp)) {
                    Text(c.body, style = T.body, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    Text("${c.authorName ?: s.nameOf(c.authorId)} · ${e?.title ?: "지운 일정"}", style = T.small, color = p.muted)
                }
            }
        }
    }
}

/** 부르는 이름(애칭). 성 뺀 이름이 기본이고, 여기서 바꾸면 짝 화면·알림·내 이름 카테고리에 이 이름으로 보인다. */
/** 대화 속 AI 의 이름·프사 바꾸기(서버 setBotProfile, 둘에게 같게 보인다). 바꾼 뒤 받아 온다 */
private suspend fun setBotProfile(name: String? = null, avatar: com.vizney.calendar.domain.Avatar? = null, resetAvatar: Boolean = false) {
    Repo.callFn(
        "setBotProfile",
        kotlinx.serialization.json.buildJsonObject {
            if (name != null) put("name", kotlinx.serialization.json.JsonPrimitive(name))
            if (avatar != null) put("avatar", kotlinx.serialization.json.buildJsonObject { put("f", kotlinx.serialization.json.JsonPrimitive(avatar.f)); put("t", kotlinx.serialization.json.JsonPrimitive(avatar.t)) })
            else if (resetAvatar) put("avatar", kotlinx.serialization.json.JsonNull)
        },
    )
    Repo.pull()
}

/**
 * 대화 속 AI: 프사(바꾸기·기본 로봇으로)와 이름(둘에게 같게), 내 지침(나만, 서버 setAiGuide).
 * 지침은 손댔을 때만 저장한다(아직 못 불러온 사이에 빈 값으로 지우지 않게). onSave(이름, 지침|null)
 */
@Composable
private fun BotDialog(bot: com.vizney.calendar.domain.BotProfile, alone: Boolean, guide: String?, onDismiss: () -> Unit, onPhoto: () -> Unit, onReset: () -> Unit, onSave: (String, String?) -> Unit) {
    val p = LocalPalette.current
    var text by remember { mutableStateOf(bot.name) }
    var guideText by remember { mutableStateOf(guide ?: "") }
    var guideTouched by remember { mutableStateOf(false) }
    LaunchedEffect(guide) { if (!guideTouched && guide != null) guideText = guide }
    val max = com.vizney.calendar.domain.BotProfile.NAME_MAX
    AlertDialog(
        onDismissRequest = onDismiss, containerColor = p.bg,
        title = { Text("대화 속 AI", style = T.sans(18.sp, FontWeight.Bold)) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    Box(Modifier.clip(CircleShape).clickable(onClickLabel = "AI 프사 바꾸기", onClick = onPhoto)) { BotAvatar(bot.avatar?.t, 56.dp) }
                    Column {
                        TextButton(onPhoto) { Text("프사 바꾸기", style = T.label, color = p.ink) }
                        if (bot.avatar != null) TextButton(onReset) { Text("기본 로봇으로", style = T.label, color = p.muted) }
                    }
                }
                BasicTextField(
                    text, { text = it.take(max) },
                    textStyle = T.sans(18.sp).copy(color = p.ink), cursorBrush = SolidColor(p.ink), singleLine = true,
                    decorationBox = { inner -> Box { if (text.isEmpty()) Text("이름 없음", style = T.sans(18.sp), color = p.faint); inner() } },
                    modifier = Modifier.fillMaxWidth().border(1.dp, p.line, RoundedCornerShape(10.dp)).padding(horizontal = 12.dp, vertical = 10.dp),
                )
                Text(if (alone) "일정 대화와 알림에서 이 이름·프사로 보여요." else "일정 대화와 알림에서 이 이름·프사로 보여요. 둘 중 누가 바꿔도 둘에게 같게 보여요.", style = T.small, color = p.muted)
                Text("내 지침", style = T.sans(15.sp, FontWeight.Bold), color = p.ink, modifier = Modifier.padding(top = 6.dp))
                BasicTextField(
                    guideText, { guideText = it.take(AI_GUIDE_MAX); guideTouched = true },
                    textStyle = T.sans(16.sp).copy(color = p.ink), cursorBrush = SolidColor(p.ink), minLines = 3, maxLines = 8,
                    decorationBox = { inner -> Box { if (guideText.isEmpty()) Text("AI 가 따랐으면 하는 것\n예) 짧게 반말로. 산·캠핑을 좋아해요.", style = T.sans(16.sp), color = p.faint); inner() } },
                    modifier = Modifier.fillMaxWidth().border(1.dp, p.line, RoundedCornerShape(10.dp)).padding(horizontal = 12.dp, vertical = 10.dp),
                )
                Text(if (alone) "AI 가 답할 때 이 지침을 따라요. 말투나 좋아하는 것을 적어 두세요." else "AI 가 답할 때 이 지침을 따라요. 말투나 좋아하는 것을 적어 두세요. 상대방에게는 보이지 않아요.", style = T.small, color = p.muted)
            }
        },
        confirmButton = { TextButton({ onSave(text.trim(), if (guideTouched) guideText.trim() else null) }) { Text("완료", style = T.label, color = p.ink) } },
        dismissButton = { TextButton(onDismiss) { Text("취소", style = T.label, color = p.muted) } },
    )
}

@Composable
private fun NameDialog(current: String, partnerCall: String?, onDismiss: () -> Unit, onSave: (String) -> Unit) {
    val p = LocalPalette.current
    var text by remember { mutableStateOf(current) }
    val name = text.trim()
    val ok = name.isNotEmpty() && name.length <= 20
    AlertDialog(
        onDismissRequest = onDismiss, containerColor = p.bg,
        title = { Text("부르는 이름", style = T.sans(18.sp, FontWeight.Bold)) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                BasicTextField(
                    text, { text = it.take(20) },
                    textStyle = T.sans(18.sp).copy(color = p.ink), cursorBrush = SolidColor(p.ink), singleLine = true,
                    modifier = Modifier.fillMaxWidth().border(1.dp, p.line, RoundedCornerShape(10.dp)).padding(horizontal = 12.dp, vertical = 10.dp),
                )
                Text("달력·알림에서 ${partnerCall?.let { "${it}에게도 " } ?: ""}이 이름으로 보여요. 애칭도 괜찮아요.", style = T.small, color = p.muted)
            }
        },
        confirmButton = { TextButton({ if (name == current.trim()) onDismiss() else onSave(name) }, enabled = ok) { Text("완료", style = T.label, color = if (ok) p.ink else p.faint) } },
        dismissButton = { TextButton(onDismiss) { Text("취소", style = T.label, color = p.muted) } },
    )
}

