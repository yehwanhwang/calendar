package com.vizney.calendar.ui

import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import com.vizney.calendar.data.Repo
import com.vizney.calendar.ui.theme.LocalPalette
import com.vizney.calendar.ui.theme.T
import kotlinx.coroutines.launch
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** AI 동의 문구: 서버 server/ai.js 의 AI_CONSENT_TEXT, 웹 src/lib/ai.ts 와 같은 문장 */
const val AI_CONSENT_TEXT =
    "AI를 켜면, 요청한 내용(붙여 넣은 문자, 보낸 사진·PDF·동영상 장면)과 일정·탭 달력(생리 기록은 빼고) 요약·메모·일정 대화가 답을 만들기 위해 키를 넣은 AI(Claude 또는 ChatGPT)로 보내지고, 날씨·길 상황은 웹에서 찾아봐요. API로 보낸 내용은 답을 만드는 데만 쓰이고 학습에 쓰이지 않아요. 설정에서 언제든 끌 수 있어요."

/** 서버에 AI 켜기·끄기를 알린다 (member.prefs.aiConsent) */
suspend fun setAiConsent(on: Boolean) {
    Repo.callFn("setAiConsent", buildJsonObject { put("on", on) })
}

/** AI를 처음 쓸 때 한 번 묻는 창. 켜면 onDone, 닫으면 onDismiss */
@Composable
fun AiConsentDialog(onDone: () -> Unit, onDismiss: () -> Unit) {
    val p = LocalPalette.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    AlertDialog(
        onDismissRequest = { if (!busy) onDismiss() },
        containerColor = p.bg,
        title = { Text("AI 켜기", style = T.sans(18.sp, FontWeight.Bold)) },
        text = { Text(AI_CONSENT_TEXT, style = T.body, color = p.ink) },
        confirmButton = {
            TextButton({
                if (busy) return@TextButton
                busy = true
                scope.launch {
                    runCatching { setAiConsent(true) }
                        .onSuccess { onDone() }
                        .onFailure { Repo.emitError(it.message ?: "다시 해 주세요.") }
                    busy = false
                }
            }) { Text(if (busy) "켜는 중" else "켜기", style = T.label, color = p.ink) }
        },
        dismissButton = { TextButton({ if (!busy) onDismiss() }) { Text("나중에", style = T.label, color = p.muted) } },
    )
}
