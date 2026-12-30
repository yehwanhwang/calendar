package com.vizney.calendar.ui

import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.Saver
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import com.vizney.calendar.data.json
import com.vizney.calendar.ui.theme.LocalPalette
import com.vizney.calendar.ui.theme.T
import kotlinx.serialization.KSerializer

/*
 * 쓰던 것을 잃지 않게: 다른 앱에 다녀오는 사이 폰이 앱을 내려도 쓰던 글과 보던 화면이 돌아오고(rememberSaveable),
 * 저장하지 않고 나가려 하면 한 번 묻는다(Nav.guard).
 */

/** 화면 값을 JSON 글로 적어 둔다(rememberSaveable 에 쓴다) */
fun <V : Any> jsonSaver(ser: KSerializer<V>): Saver<V, String> = Saver(
    save = { json.encodeToString(ser, it) },
    restore = { t -> runCatching { json.decodeFromString(ser, t) }.getOrNull() },
)

/** 이 화면에 저장하지 않은 것이 있으면(dirty) 나가기 전에 question 을 묻는다. 나가는 길은 모두 Nav.leave 로 */
@Composable
fun LeaveGuard(dirty: Boolean, question: String) {
    val me = remember { Any() }
    DisposableEffect(dirty, question) {
        if (dirty) { Nav.guard = question; Nav.guardOf = me }
        onDispose { if (Nav.guardOf === me) { Nav.guard = null; Nav.guardOf = null } }
    }
}

/** '고친 내용을 버릴까요?' 창. AppRoot 한 곳에만 둔다 */
@Composable
fun LeaveDialog() {
    val go = Nav.leaving ?: return
    val question = Nav.guard
    if (question == null) { DisposableEffect(go) { Nav.leaving = null; go(); onDispose { } }; return }
    val p = LocalPalette.current
    AlertDialog(
        onDismissRequest = { Nav.leaving = null }, containerColor = p.raised,
        title = { Text(question, style = T.sans(18.sp, FontWeight.Bold)) },
        confirmButton = { TextButton({ Nav.leaving = null; Nav.guard = null; go() }) { Text("버리기", style = T.label, color = p.red) } },
        dismissButton = { TextButton({ Nav.leaving = null }) { Text("계속 쓰기", style = T.label, color = p.ink) } },
    )
}
