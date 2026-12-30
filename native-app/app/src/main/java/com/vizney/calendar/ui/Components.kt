package com.vizney.calendar.ui

import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.vizney.calendar.ui.theme.LocalPalette
import com.vizney.calendar.ui.theme.T

/**
 * 네 탭(일정·일기·알림·메모) 맨 위 한 줄. 여백을 이 한 곳에 두어 설정 톱니바퀴가
 * 어느 탭에서나 같은 자리(오른쪽 끝, 같은 높이)에 오게 한다. 맨 끝에 [SettingsBtn] 을 둔다.
 */
@Composable
fun TabHeaderRow(bottom: Dp = 2.dp, content: @Composable RowScope.() -> Unit) {
    Row(
        Modifier.fillMaxWidth().padding(start = 20.dp, end = 8.dp, top = 4.dp, bottom = bottom),
        verticalAlignment = Alignment.CenterVertically,
        content = content,
    )
}

@Composable
fun SettingsBtn() = IconBtn(Ic.settings, "설정") { Nav.push(Screen.Settings) }

@Composable
fun IconBtn(icon: ImageVector, label: String, tint: Color = LocalPalette.current.ink, size: Dp = 22.dp, onClick: () -> Unit) {
    Box(
        Modifier.size(44.dp).clip(CircleShape).clickable(onClickLabel = label, role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { Icon(icon, contentDescription = label, tint = tint, modifier = Modifier.size(size)) }
}

/** 검정 알약 버튼 (filled) 또는 테두리 알약 */
@Composable
fun Pill(text: String, filled: Boolean = false, modifier: Modifier = Modifier, enabled: Boolean = true, danger: Boolean = false, onClick: () -> Unit) {
    val p = LocalPalette.current
    val shape = RoundedCornerShape(999.dp)
    val line = if (!enabled) p.faint else if (danger) p.red else p.ink
    Box(
        modifier
            .height(36.dp)
            .clip(shape)
            .then(if (filled) Modifier.background(if (enabled) p.ink else p.faint) else Modifier.border(1.5.dp, line, shape))
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = 14.dp),
        contentAlignment = Alignment.Center,
    ) { Text(text, style = T.label, color = if (filled) p.onInk else line) }
}

/** 화면 아래 저장·취소 줄. 폰을 눕혀 쓸 때는 키보드와 이 줄이 쓰는 칸을 가려서, 적는 동안만 치운다(키보드를 닫으면 다시 나온다) */
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
fun BottomButtons(content: @Composable RowScope.() -> Unit) {
    val typing = androidx.compose.foundation.layout.WindowInsets.isImeVisible
    if (typing && androidx.compose.ui.platform.LocalConfiguration.current.screenHeightDp < 480) return
    Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), content = content)
}

/** 큰 버튼 (화면 아래 저장 등) */
@Composable
fun BigButton(text: String, filled: Boolean = true, modifier: Modifier = Modifier, enabled: Boolean = true, onClick: () -> Unit) {
    val p = LocalPalette.current
    val shape = RoundedCornerShape(16.dp)
    Box(
        modifier
            .height(54.dp)
            .clip(shape)
            .then(if (filled) Modifier.background(if (enabled) p.ink else p.faint) else Modifier.border(1.5.dp, p.ink, shape))
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            // 글자 길이에 맞춰 줄어들 때도 양옆 여백을 두고, 글자는 한 줄로
            .padding(horizontal = 20.dp),
        contentAlignment = Alignment.Center,
    ) { Text(text, style = T.sans(16.sp, FontWeight.Bold), color = if (filled) p.onInk else p.ink, maxLines = 1, softWrap = false) }
}

@Composable
fun TopBar(onBack: (() -> Unit)?, title: String? = null, actions: @Composable RowScope.() -> Unit = {}) {
    Row(
        Modifier.fillMaxWidth().height(56.dp).padding(horizontal = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (onBack != null) IconBtn(Ic.back, "뒤로", size = 24.dp, onClick = onBack) else Spacer(Modifier.width(12.dp))
        if (title != null) Text(title, style = T.sans(17.sp, FontWeight.Bold), modifier = Modifier.padding(start = 4.dp))
        Spacer(Modifier.weight(1f))
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically, content = actions)
    }
}

/** 카테고리 색 막대 */
@Composable
fun ColorBar(color: Color, w: Dp, h: Dp) {
    Box(Modifier.size(w, h).clip(RoundedCornerShape(2.dp)).background(color))
}

/** 이름 첫 글자 동그라미 (나는 검정, 상대는 테두리) */
@Composable
fun Avatar(name: String, filled: Boolean, size: Dp = 34.dp, photo: String? = null) {
    val p = LocalPalette.current
    if (photo != null) {
        // 프로필 사진이 있으면 동그랗게
        com.vizney.calendar.ui.DriveImage(photo, Modifier.size(size).clip(CircleShape))
        return
    }
    Box(
        Modifier.size(size).clip(CircleShape)
            .then(if (filled) Modifier.background(p.ink) else Modifier.border(1.5.dp, p.ink, CircleShape)),
        contentAlignment = Alignment.Center,
    ) {
        Text(name.take(1), style = T.sans((size.value * 0.38f).sp, FontWeight.Bold), color = if (filled) p.onInk else p.ink, textAlign = TextAlign.Center)
    }
}

@Composable
fun CheckBox(done: Boolean, size: Dp = 18.dp, enabled: Boolean = true, onClick: (() -> Unit)? = null) {
    val p = LocalPalette.current
    val shape = RoundedCornerShape(5.dp)
    Box(
        Modifier.size(size).clip(shape)
            .then(if (done) Modifier.background(if (enabled) p.ink else p.muted) else Modifier.border(1.5.dp, if (enabled) p.ink else p.faint, shape))
            .then(if (onClick != null) Modifier.clickable(role = Role.Checkbox, onClick = onClick) else Modifier),
        contentAlignment = Alignment.Center,
    ) { if (done) Icon(Ic.check, null, tint = p.onInk, modifier = Modifier.size(size * 0.66f)) }
}

@Composable
fun Divider(modifier: Modifier = Modifier, thick: Boolean = false) {
    val p = LocalPalette.current
    Box(modifier.fillMaxWidth().height(if (thick) 1.5.dp else 1.dp).background(if (thick) p.ink else p.line))
}

@Composable
fun SectionLabel(text: String, modifier: Modifier = Modifier) {
    Text(text, style = T.sans(12.sp, FontWeight.Bold, 0.04.sp), color = LocalPalette.current.ink, modifier = modifier)
}

@Composable
fun Empty(text: String, modifier: Modifier = Modifier) {
    Column(modifier.fillMaxWidth().padding(PaddingValues(vertical = 48.dp, horizontal = 24.dp)), horizontalAlignment = Alignment.CenterHorizontally) {
        Text(text, style = T.body, color = LocalPalette.current.muted, textAlign = TextAlign.Center)
    }
}

/** 알림 배지 (빨강) */
@Composable
fun Badge(count: Int, modifier: Modifier = Modifier) {
    if (count <= 0) return
    val p = LocalPalette.current
    Box(
        modifier.height(16.dp).clip(RoundedCornerShape(8.dp)).background(p.red).padding(horizontal = 4.dp),
        contentAlignment = Alignment.Center,
    ) { Text(if (count > 99) "99+" else "$count", style = T.num(10.sp, FontWeight.Bold), color = Color.White) }
}

/**
 * 지금 함께 쓰는 사람이 없는지(혼자 쓰는 중). 혼자일 때는 '함께·상대방·둘' 문구와 상대에게 가는 알림 설정을 숨긴다
 * (2026-12-18 사용자 '혼자서도 쓰기 좋은 달력'). 되돌린 캘린더에는 아직 돌아오지 않은 상대 줄이 남아 있어 서버의 full 을 먼저 본다.
 */
@androidx.compose.runtime.Composable
fun rememberAlone(s: com.vizney.calendar.data.Snapshot): Boolean {
    val full by com.vizney.calendar.data.Repo.full.collectAsState()
    return !(full ?: (s.partner != null))
}

/**
 * 사진 여러 장 고르기 요청: 카톡처럼 누른 순서대로 1, 2, 3 번호가 붙고 그 순서로 돌아온다.
 * room = 더 넣을 수 있는 장수. 여러 장 고르기 창은 2장부터라 한 장만 남았을 때는 받은 쪽에서 자른다.
 * videos = 동영상도 같이 고를 수 있게(일정 대화).
 */
fun orderedPhotos(room: Int, videos: Boolean = false): PickVisualMediaRequest = PickVisualMediaRequest(
    mediaType = if (videos) ActivityResultContracts.PickVisualMedia.ImageAndVideo else ActivityResultContracts.PickVisualMedia.ImageOnly,
    maxItems = room.coerceAtLeast(2),
    isOrderedSelection = true,
)

/** 몇 가지 중 하나를 고르는 창(어디까지 지울까요? 등). choices = (값, 이름), picked = 지금 고른 값에 체크 */
@Composable
fun <V> ChoiceDialog(title: String, choices: List<Pair<V, String>>, danger: Boolean = false, picked: V? = null, onDismiss: () -> Unit, onPick: (V) -> Unit) {
    val p = LocalPalette.current
    androidx.compose.material3.AlertDialog(
        onDismissRequest = onDismiss, containerColor = p.raised,
        title = { Text(title, style = T.sans(18.sp, FontWeight.Bold)) },
        text = {
            Column {
                for ((v, label) in choices) Row(
                    Modifier.fillMaxWidth().height(52.dp).clip(RoundedCornerShape(12.dp)).clickable(role = Role.Button) { onPick(v) }.padding(horizontal = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(label, style = T.bodyBold, color = if (danger) p.red else p.ink, modifier = Modifier.weight(1f))
                    if (picked != null && picked == v) Icon(Ic.check, "고름", tint = p.ink, modifier = Modifier.size(18.dp))
                }
            }
        },
        confirmButton = {},
        dismissButton = { androidx.compose.material3.TextButton(onDismiss) { Text("취소", style = T.label, color = p.muted) } },
    )
}

/** 반복 일정을 어디까지 지울지. 이 날만·이 날부터 뒤로 모두·반복 전체(웹 useRemoveEvent 와 같게) */
@Composable
fun RemoveScopeDialog(e: com.vizney.calendar.domain.CalEvent, date: String, onDismiss: () -> Unit, onPick: (com.vizney.calendar.domain.RepeatEdit.Scope) -> Unit) {
    val scopes = listOfNotNull(
        com.vizney.calendar.domain.RepeatEdit.Scope.One to "이 날만",
        (com.vizney.calendar.domain.RepeatEdit.Scope.After to "이 날부터 뒤로 모두").takeIf { date > e.startDate },
        com.vizney.calendar.domain.RepeatEdit.Scope.All to "반복 전체",
    )
    ChoiceDialog("반복되는 일정이에요. 어디까지 지울까요?", scopes, danger = true, onDismiss = onDismiss, onPick = onPick)
}
