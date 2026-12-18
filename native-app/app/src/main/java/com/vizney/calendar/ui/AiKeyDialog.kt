package com.vizney.calendar.ui

import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.vizney.calendar.data.ApiError
import com.vizney.calendar.data.Repo
import com.vizney.calendar.ui.theme.LocalPalette
import com.vizney.calendar.ui.theme.T
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

/**
 * 내 AI 키(서버 server/features/ai.js 의 aiStatus·setAiKey·setAiAbout).
 * 키 전체는 서버가 돌려주지 않고 끝 네 글자(hint)만 온다. 웹은 src/components/AiKeySheet.tsx.
 */
data class AiStatus(
    val ready: Boolean = false,
    val consent: Boolean = false,
    /** "anthropic" | "openai" | null */
    val provider: String? = null,
    val hint: String = "",
    val about: String = "",
    val shared: Boolean = false,
) {
    val label: String get() = provider?.let { "${providerName(it)} $hint" } ?: "없음"

    companion object {
        fun of(e: JsonElement?): AiStatus {
            val o = e as? JsonObject ?: return AiStatus()
            fun str(x: JsonElement?) = (x as? JsonPrimitive)?.contentOrNull
            fun bool(x: JsonElement?) = (x as? JsonPrimitive)?.booleanOrNull ?: false
            val key = o["key"] as? JsonObject
            return AiStatus(
                ready = bool(o["ready"]),
                consent = bool(o["consent"]),
                provider = key?.get("provider")?.jsonPrimitive?.contentOrNull,
                hint = str(key?.get("hint")) ?: "",
                about = str(o["about"]) ?: "",
                shared = bool(o["shared"]),
            )
        }
    }
}

fun providerName(p: String) = if (p == "openai") "ChatGPT" else "Claude"

/** 키 모양으로 어느 AI 인지(서버 providerOfKey 와 같게) */
fun providerOfKey(key: String): String? {
    val k = key.trim()
    return when {
        Regex("^sk-ant-[A-Za-z0-9_-]{20,}$").matches(k) -> "anthropic"
        Regex("^sk-[A-Za-z0-9_-]{20,}$").matches(k) -> "openai"
        else -> null
    }
}

const val AI_ABOUT_MAX = 4000

suspend fun loadAiStatus(): AiStatus = AiStatus.of(Repo.callFn("aiStatus"))

/** 내 AI 키 넣기·바꾸기·지우기와 나에 대해 */
@Composable
fun AiKeyDialog(status: AiStatus, onDismiss: () -> Unit, onSaved: (AiStatus) -> Unit) {
    val p = LocalPalette.current
    val scope = rememberCoroutineScope()
    var key by remember { mutableStateOf("") }
    var about by remember { mutableStateOf(status.about) }
    var busy by remember { mutableStateOf(false) }
    var askRemove by remember { mutableStateOf(false) }
    val kind = providerOfKey(key)
    val typed = key.isNotBlank()

    fun save() {
        if (busy) return
        if (typed && kind == null) {
            Repo.emitError("Claude 키(sk-ant-…)나 ChatGPT 키(sk-…)를 그대로 붙여 넣어 주세요.")
            return
        }
        busy = true
        scope.launch {
            try {
                var st = status
                if (typed) st = AiStatus.of(Repo.callFn("setAiKey", buildJsonObject { put("key", key.trim()) }))
                if (about.trim() != status.about) st = AiStatus.of(Repo.callFn("setAiAbout", buildJsonObject { put("text", about) }))
                onSaved(st)
                onDismiss()
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                Repo.emitError(if (e is ApiError) e.message ?: "" else "다시 해 주세요.")
            } finally {
                busy = false
            }
        }
    }

    val box = Modifier.fillMaxWidth().border(1.dp, p.line, RoundedCornerShape(10.dp)).padding(horizontal = 12.dp, vertical = 10.dp)
    AlertDialog(
        onDismissRequest = { if (!busy) onDismiss() }, containerColor = p.bg,
        title = { Text("내 AI 키", style = T.sans(18.sp, FontWeight.Bold)) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (status.provider != null) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("지금 쓰는 키  ${status.label}", style = T.body, color = p.ink, modifier = Modifier.weight(1f))
                        TextButton({ askRemove = true }, enabled = !busy) { Text("지우기", style = T.label, color = p.red) }
                    }
                }
                Row(box, verticalAlignment = Alignment.CenterVertically) {
                    BasicTextField(
                        key, { key = it.trim().take(300) },
                        textStyle = T.sans(16.sp).copy(color = p.ink), cursorBrush = SolidColor(p.ink), singleLine = true,
                        visualTransformation = PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, autoCorrectEnabled = false),
                        decorationBox = { inner -> Box { if (key.isEmpty()) Text(if (status.provider != null) "새 키로 바꾸기" else "sk-ant-… 또는 sk-…", style = T.sans(16.sp), color = p.faint); inner() } },
                        modifier = Modifier.weight(1f),
                    )
                    if (kind != null) Text(providerName(kind), style = T.small, color = p.muted, modifier = Modifier.padding(start = 8.dp))
                }
                Text("Claude는 console.anthropic.com, ChatGPT는 platform.openai.com 의 API Keys에서 만들어 붙여 넣어요. 요금은 키 주인 계정에서 나가고, 키는 짝에게도 보이지 않아요.", style = T.small, color = p.muted)
                Text("나에 대해", style = T.label, color = p.ink, modifier = Modifier.padding(top = 6.dp))
                BasicTextField(
                    about, { about = it.take(AI_ABOUT_MAX) },
                    textStyle = T.sans(16.sp).copy(color = p.ink), cursorBrush = SolidColor(p.ink),
                    decorationBox = { inner -> Box { if (about.isEmpty()) Text("예) 추위를 많이 타요. 주말엔 산이나 클라이밍을 가요.", style = T.sans(16.sp), color = p.faint); inner() } },
                    modifier = box.heightIn(min = 88.dp, max = 200.dp),
                )
                Text("ChatGPT나 Claude 앱에 \"내 메모리 전부 보여 줘\"라고 물어 나온 걸 붙여 넣어도 돼요. 내가 물은 답에만 같이 보내고 짝에게는 보이지 않아요.", style = T.small, color = p.muted)
            }
        },
        confirmButton = { TextButton({ save() }, enabled = !busy) { Text(if (busy) "확인 중" else "완료", style = T.label, color = p.ink) } },
        dismissButton = { TextButton({ if (!busy) onDismiss() }) { Text("취소", style = T.label, color = p.muted) } },
    )
    if (askRemove) {
        AlertDialog(
            onDismissRequest = { askRemove = false }, containerColor = p.bg,
            title = { Text("내 AI 키를 지울까요?", style = T.sans(18.sp, FontWeight.Bold)) },
            text = { Text("지우면 내 물음에는 AI가 답하지 않아요.", style = T.body, color = p.muted) },
            confirmButton = {
                TextButton({
                    askRemove = false
                    busy = true
                    scope.launch {
                        try {
                            onSaved(AiStatus.of(Repo.callFn("setAiKey", buildJsonObject { put("key", "") })))
                        } catch (e: kotlinx.coroutines.CancellationException) {
                            throw e
                        } catch (e: Exception) {
                            Repo.emitError(if (e is ApiError) e.message ?: "" else "다시 해 주세요.")
                        } finally {
                            busy = false
                        }
                    }
                }) { Text("지우기", style = T.label, color = p.red) }
            },
            dismissButton = { TextButton({ askRemove = false }) { Text("취소", style = T.label, color = p.muted) } },
        )
    }
}
