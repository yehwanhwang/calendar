package com.vizney.calendar.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.vizney.calendar.Brand
import com.vizney.calendar.data.ApiError
import com.vizney.calendar.data.AuthState
import com.vizney.calendar.data.Ended
import com.vizney.calendar.data.Repo
import com.vizney.calendar.ui.theme.LocalPalette
import com.vizney.calendar.ui.theme.T
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.ZoneId

// ---- 처음 쓰는 사람: 소개 → 카카오 로그인 → 캘린더 만들기 또는 초대 코드로 들어가기 → 짝 초대 ----

/** 소개와 로그인 한 화면. 무엇을 하는 앱인지 세 줄로 보여 주고 카카오로 시작한다. */
@Composable
fun WelcomeScreen(busy: Boolean, onKakao: () -> Unit) {
    val p = LocalPalette.current
    val context = LocalContext.current
    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().padding(horizontal = 28.dp, vertical = 20.dp)) {
        Spacer(Modifier.weight(1f))
        Text(Brand.NAME, style = T.sans(44.sp, FontWeight.ExtraBold, (-0.04).em).copy(lineHeight = 50.sp))
        Spacer(Modifier.height(10.dp))
        Text(Brand.TAGLINE, style = T.body, color = p.muted)
        Spacer(Modifier.height(36.dp))
        Column(verticalArrangement = Arrangement.spacedBy(18.dp)) {
            Feature(Ic.calendar, "한눈에 보는 달력", "일정과 할 일, 출근일을 한 달력에 모아요.")
            Feature(Ic.robot, "미리 챙겨 주는 AI", "다가오는 일정의 날씨와 준비물을 알아서 알려 줘요.")
            Feature(Ic.photo, "사진 일기", "하루를 사진과 글로 남겨요.")
        }
        Spacer(Modifier.weight(1.2f))
        BigButton(if (busy) "로그인하는 중…" else "카카오로 시작하기", modifier = Modifier.fillMaxWidth(), enabled = !busy, onClick = onKakao)
        Spacer(Modifier.height(12.dp))
        Text(
            "카카오에서는 닉네임만 받아요." + if (Brand.LEGAL_PAGES_LIVE) " 시작하면 이용약관과 개인정보처리방침에 동의하는 것으로 봐요." else "",
            style = T.small, color = p.muted, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth(),
        )
        if (Brand.LEGAL_PAGES_LIVE) Row(Modifier.align(Alignment.CenterHorizontally), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            LinkText("이용약관") { openUrl(context, Brand.TERMS_URL) }
            LinkText("개인정보처리방침") { openUrl(context, Brand.PRIVACY_URL) }
        } else Spacer(Modifier.height(12.dp))
    }
}

/** 밑줄 친 작은 글씨 링크 (누르기 쉽게 위아래 여백) */
@Composable
fun LinkText(text: String, onClick: () -> Unit) {
    Text(
        text, style = T.small.copy(textDecoration = androidx.compose.ui.text.style.TextDecoration.Underline), color = LocalPalette.current.muted,
        modifier = Modifier.clip(RoundedCornerShape(6.dp)).clickable(role = Role.Button, onClick = onClick).padding(horizontal = 6.dp, vertical = 10.dp),
    )
}

fun openUrl(context: Context, url: String) {
    runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse(url))) }
}

@Composable
private fun Feature(icon: ImageVector, title: String, sub: String) {
    val p = LocalPalette.current
    Row(horizontalArrangement = Arrangement.spacedBy(14.dp), verticalAlignment = Alignment.Top) {
        Box(Modifier.size(36.dp).clip(CircleShape).border(1.5.dp, p.ink, CircleShape), contentAlignment = Alignment.Center) {
            Icon(icon, null, tint = p.ink, modifier = Modifier.size(18.dp))
        }
        Column(Modifier.weight(1f)) {
            Text(title, style = T.bodyBold)
            Text(sub, style = T.small, color = p.muted)
        }
    }
}

private enum class Start { Choose, Join }

/**
 * 로그인했지만 아직 캘린더가 없을 때. 한 사람이 만들고, 다른 사람은 초대 코드로 들어온다.
 * 짝 해제 뒤 30일 안이면 위에 내보내기·되돌리기를 보여 준다.
 */
@Composable
fun CoupleStartScreen(a: AuthState.NeedCouple) {
    val p = LocalPalette.current
    val scope = rememberCoroutineScope()
    val ended by Repo.ended.collectAsState()
    val multi by Repo.multi.collectAsState()
    // 예전 서버(캘린더 하나)에 이미 두 사람이 있으면 더 들어갈 수 없다
    val closed = !multi && a.taken.size >= 2
    // 초대 링크로 앱을 열었으면 코드를 채운 채 들어가기부터
    var step by remember { mutableStateOf(if (Nav.inviteCode.isNotEmpty()) Start.Join else Start.Choose) }
    var name by remember { mutableStateOf(a.name) }
    var code by remember { mutableStateOf(Nav.inviteCode) }
    LaunchedEffect(Nav.inviteCode) {
        if (Nav.inviteCode.isEmpty()) return@LaunchedEffect
        code = Nav.inviteCode; step = Start.Join
        Nav.inviteCode = ""
    }
    var busy by remember { mutableStateOf(false) }
    BackHandler(enabled = step == Start.Join) { step = Start.Choose }
    // 짝이 그사이 예전 캘린더를 되돌렸는지 등을 앱을 다시 열지 않아도 알 수 있게 가끔 묻는다
    LaunchedEffect(Unit) {
        while (true) {
            delay(10_000)
            if (!busy) try { Repo.refreshCouple() } catch (e: CancellationException) { throw e } catch (e: Exception) { }
        }
    }

    fun act(block: suspend () -> Unit) {
        if (busy) return
        busy = true
        scope.launch {
            try {
                block()
            } catch (e: CancellationException) {
                throw e // 들어가서 화면이 바뀐 것
            } catch (e: ApiError) {
                Repo.emitError(e.message ?: "")
            } catch (e: Exception) {
                Repo.emitError("잠깐 문제가 생겼어요. 다시 해 주세요.")
            } finally {
                busy = false
            }
        }
    }

    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding()) {
        TopBar(if (step == Start.Join) ({ step = Start.Choose }) else null)
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 28.dp)) {
            ended?.let { EndedCard(it, busy) { block -> act(block) } }
            if (closed) {
                Text("아직 준비하고 있어요", style = T.title)
                Spacer(Modifier.height(8.dp))
                Text("지금은 먼저 쓰고 있는 두 사람만 쓸 수 있어요. 다른 분들도 곧 쓸 수 있게 준비하고 있어요.", style = T.body, color = p.muted)
            } else if (step == Start.Choose) {
                Text("어떻게 시작할까요?", style = T.title)
                Spacer(Modifier.height(8.dp))
                Text("처음이면 새 캘린더를 만들어 바로 써요. 누가 초대해 줬다면 받은 코드로 들어가요.", style = T.body, color = p.muted)
                Spacer(Modifier.height(24.dp))
                NameField(name) { name = it }
                Spacer(Modifier.height(24.dp))
                ChoiceCard("새 캘린더 만들기", "혼자 바로 시작해요. 같이 쓸 사람은 나중에 초대해도 돼요.", enabled = !busy) {
                    act { Repo.createCouple(name.trim()) }
                }
                Spacer(Modifier.height(12.dp))
                ChoiceCard("초대 코드로 들어가기", "초대받았다면 받은 코드 ${Brand.INVITE_LENGTH}자리를 넣어요.", filled = false, enabled = !busy) { step = Start.Join }
            } else {
                Text("초대 코드를 넣어 주세요", style = T.title)
                Spacer(Modifier.height(8.dp))
                Text("초대 메시지에 있는 ${Brand.INVITE_LENGTH}자리 코드예요. 초대한 사람은 앱의 설정 → 함께 쓸 사람 초대하기에서 코드를 볼 수 있어요.", style = T.body, color = p.muted)
                Spacer(Modifier.height(24.dp))
                OutlinedTextField(
                    code,
                    { v -> code = Brand.normalizeInvite(v) },
                    label = { Text("초대 코드") },
                    singleLine = true,
                    textStyle = T.num(24.sp, FontWeight.ExtraBold, 0.3.em),
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters),
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                )
                Spacer(Modifier.height(16.dp))
                NameField(name) { name = it }
            }
        }
        Column(Modifier.padding(horizontal = 28.dp, vertical = 12.dp)) {
            if (step == Start.Join) {
                BigButton(if (busy) "들어가는 중…" else "들어가기", modifier = Modifier.fillMaxWidth(), enabled = code.length == Brand.INVITE_LENGTH && !busy) {
                    act { Repo.joinCouple(code, name.trim()) }
                }
                Spacer(Modifier.height(8.dp))
            } else if (busy) {
                Box(Modifier.fillMaxWidth().height(54.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = p.ink, strokeWidth = 2.dp, modifier = Modifier.size(22.dp))
                }
            }
            Pill("다른 카카오 계정으로", modifier = Modifier.align(Alignment.CenterHorizontally)) { scope.launch { Repo.signOut() } }
        }
    }
}

@Composable
private fun NameField(name: String, onChange: (String) -> Unit) {
    val p = LocalPalette.current
    OutlinedTextField(name, { onChange(it.take(20)) }, label = { Text("내 이름") }, singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp))
    Text("달력과 알림에 이 이름으로 보여요. 나중에 바꿀 수 있어요.", style = T.small, color = p.muted, modifier = Modifier.padding(start = 4.dp, top = 4.dp))
}

@Composable
private fun ChoiceCard(title: String, sub: String, filled: Boolean = true, enabled: Boolean = true, onClick: () -> Unit) {
    val p = LocalPalette.current
    val shape = RoundedCornerShape(18.dp)
    Row(
        Modifier.fillMaxWidth().clip(shape)
            .then(if (filled) Modifier.background(p.ink) else Modifier.border(1.5.dp, p.ink, shape))
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = 20.dp, vertical = 18.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(title, style = T.sans(17.sp, FontWeight.Bold), color = if (filled) p.onInk else p.ink)
            Spacer(Modifier.height(2.dp))
            Text(sub, style = T.small, color = if (filled) p.onInk.copy(alpha = 0.75f) else p.muted)
        }
        Icon(Ic.chevron, null, tint = if (filled) p.onInk else p.ink, modifier = Modifier.size(18.dp))
    }
}

/** 짝 해제 뒤 30일: 내보내기·되돌리기 */
@Composable
private fun EndedCard(e: Ended, busy: Boolean, act: (suspend () -> Unit) -> Unit) {
    val p = LocalPalette.current
    val context = LocalContext.current
    val until = dayLabel(e.purgeAt)
    Column(
        Modifier.fillMaxWidth().padding(bottom = 28.dp).clip(RoundedCornerShape(18.dp)).border(1.dp, p.line, RoundedCornerShape(18.dp)).padding(18.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(
            when {
                e.partnerRestored -> "상대방이 예전 캘린더를 되돌렸어요"
                e.byMe -> "연결을 해제했어요"
                else -> "상대방이 연결을 해제했어요"
            },
            style = T.bodyBold,
        )
        Text(
            if (e.partnerRestored) "되돌리기를 누르면 바로 다시 함께 써요."
            else "예전 캘린더의 일정·메모·일기는 ${until?.let { "${it}까지" } ?: "30일 동안"} 보관했다가 모두 지워요. 그 전에 내려받${if (e.restorable) "거나 되돌릴" else "을"} 수 있어요.",
            style = T.small, color = p.muted,
        )
        Spacer(Modifier.height(4.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Pill("내려받기", enabled = !busy) { act { shareExport(context, Repo.exportData()) } }
            if (e.restorable) Pill("되돌리기", filled = true, enabled = !busy) { act { Repo.restoreCouple() } }
        }
    }
}

/** 내보낸 JSON 을 파일로 만들어 공유 창으로 (드라이브·메일 등에 저장) */
fun shareExport(context: Context, jsonText: String) {
    val dir = java.io.File(context.cacheDir, "export").apply { mkdirs() }
    val f = java.io.File(dir, "calendar-export.json")
    f.writeText(jsonText)
    val uri = androidx.core.content.FileProvider.getUriForFile(context, context.packageName + ".files", f)
    val i = Intent(Intent.ACTION_SEND).setType("application/json").putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    context.startActivity(Intent.createChooser(i, "내려받은 데이터 저장하기"))
}

/** '12월 18일' (ISO 시각 → 이 폰 시간대의 날짜) */
fun dayLabel(iso: String?): String? = iso?.takeIf { it.isNotBlank() }?.let {
    runCatching { Instant.parse(it).atZone(ZoneId.systemDefault()).toLocalDate() }.getOrNull()
}?.let { "${it.monthValue}월 ${it.dayOfMonth}일" }

fun copyText(context: Context, label: String, text: String) {
    val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
    cm.setPrimaryClip(ClipData.newPlainText(label, text))
}

/** 대화의 글 복사. 안드로이드 13 부터는 폰이 복사했다고 직접 알려 주므로 그 전에만 안내를 띄운다 */
fun copyTalk(context: Context, text: String) {
    copyText(context, "대화", text)
    if (android.os.Build.VERSION.SDK_INT < 33) Repo.emitError("글을 복사했어요.")
}

fun shareText(context: Context, title: String, text: String) {
    val i = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text)
    runCatching { context.startActivity(Intent.createChooser(i, title)) }
}

/**
 * 짝 초대: 코드를 크게 보여 주고 카카오톡 등으로 보낸다.
 * 캘린더를 막 만들었을 때 한 번, 그리고 설정의 '짝 초대하기'에서 연다.
 */
@Composable
fun InviteScreen(onDone: () -> Unit) {
    val p = LocalPalette.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val snap by Repo.data.collectAsState()
    val code by Repo.invite.collectAsState()
    val expires by Repo.inviteExpires.collectAsState()
    val s = snap
    val partner = s?.partner
    var busy by remember { mutableStateOf(false) }
    var confirmNew by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf<String?>(null) }
    BackHandler(onBack = onDone)

    fun fetch() {
        if (busy) return
        busy = true
        scope.launch {
            try {
                Repo.newInviteCode()
                failed = null
            } catch (e: ApiError) {
                failed = e.message
            } finally {
                busy = false
            }
        }
    }
    // 코드가 아직 없으면(앱을 다시 열었을 때 등) 받아 온다
    // 짝이 지금 들어와 있는지: 서버가 알려 주면 그 값, 모르면 짝 줄이 있는지로 본다.
    // (되돌린 캘린더에는 아직 돌아오지 않은 짝의 줄이 남아 있다)
    val full by Repo.full.collectAsState()
    val waiting = !(full ?: (partner != null))
    LaunchedEffect(waiting) { if (waiting && code == null) fetch() }
    // 짝이 들어오면 바로 알 수 있게, 기다리는 동안은 자주 물어본다
    LaunchedEffect(waiting) {
        while (waiting) {
            delay(4_000)
            try { Repo.refreshCouple() } catch (e: CancellationException) { throw e } catch (e: Exception) { }
        }
    }

    Column(Modifier.fillMaxSize().background(p.bg).statusBarsPadding().navigationBarsPadding()) {
        TopBar(onDone)
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 28.dp)) {
            if (!waiting) {
                Text("${s?.partnerCall ?: "상대방"}과 연결됐어요", style = T.title)
                Spacer(Modifier.height(8.dp))
                Text("이제 두 사람이 같은 달력을 써요. 한 사람이 바꾸면 다른 사람 폰에 알려 줘요.", style = T.body, color = p.muted)
            } else {
                Text("함께 쓸 사람을 초대해요", style = T.title)
                Spacer(Modifier.height(8.dp))
                Text("같이 쓰고 싶은 한 사람에게 초대를 보내 주세요. 받은 사람이 주소를 열거나, 카카오로 로그인한 뒤 '초대 코드로 들어가기'에 아래 코드를 넣으면 같은 캘린더를 써요.", style = T.body, color = p.muted)
                Spacer(Modifier.height(32.dp))
                Box(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).border(1.5.dp, p.ink, RoundedCornerShape(18.dp))
                        .clickable(enabled = code != null, onClickLabel = "코드 복사") {
                            code?.let { copyText(context, "초대 코드", it); Repo.emitError("초대 코드를 복사했어요.") }
                        }
                        .padding(vertical = 26.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    when {
                        code != null -> Text(code!!, style = T.num(38.sp, FontWeight.ExtraBold, 0.24.em))
                        failed != null -> Text(failed!!, style = T.body, color = p.muted, textAlign = TextAlign.Center, modifier = Modifier.padding(horizontal = 16.dp))
                        else -> CircularProgressIndicator(color = p.ink, strokeWidth = 2.dp, modifier = Modifier.size(26.dp))
                    }
                }
                Spacer(Modifier.height(10.dp))
                Text(
                    listOfNotNull(dayLabel(expires)?.let { "${it}까지 쓸 수 있어요" }, "누르면 복사돼요").joinToString(" · "),
                    style = T.small, color = p.muted, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(20.dp))
                Pill(if (failed != null && code == null) "다시 받기" else "새 코드 받기", enabled = !busy, modifier = Modifier.align(Alignment.CenterHorizontally)) { if (code == null) fetch() else confirmNew = true }
            }
        }
        Column(Modifier.padding(horizontal = 28.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (waiting) {
                BigButton("초대 보내기", modifier = Modifier.fillMaxWidth(), enabled = code != null) {
                    code?.let { shareText(context, "초대 보내기", Brand.inviteMessage(it, s?.me?.name.orEmpty())) }
                }
                BigButton("나중에 할게요", filled = false, modifier = Modifier.fillMaxWidth(), onClick = onDone)
            } else {
                BigButton("시작하기", modifier = Modifier.fillMaxWidth(), onClick = onDone)
            }
        }
    }
    if (confirmNew) {
        AlertDialog(
            onDismissRequest = { confirmNew = false }, containerColor = p.bg,
            title = { Text("새 코드를 받을까요?", style = T.sans(18.sp, FontWeight.Bold)) },
            text = { Text("새 코드를 받으면 예전 코드는 더 쓸 수 없어요.", style = T.body, color = p.muted) },
            confirmButton = { TextButton({ confirmNew = false; fetch() }) { Text("새 코드 받기", style = T.label, color = p.ink) } },
            dismissButton = { TextButton({ confirmNew = false }) { Text("취소", style = T.label, color = p.muted) } },
        )
    }
}
