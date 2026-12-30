package com.vizney.calendar.ui

import android.content.ClipboardManager
import android.content.Context
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.vizney.calendar.data.ApiError
import com.vizney.calendar.data.Photos
import com.vizney.calendar.data.Repo
import com.vizney.calendar.data.json
import com.vizney.calendar.domain.Dates
import com.vizney.calendar.domain.EventDraft
import com.vizney.calendar.domain.EventDraftResult
import com.vizney.calendar.ui.theme.LocalPalette
import com.vizney.calendar.ui.theme.T
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

private const val MAX_IMAGES = 4

private fun whenText(d: EventDraft): String {
    val day = if (d.endDate != d.startDate) "${Dates.formatDay(d.startDate)} ~ ${Dates.formatDay(d.endDate)}" else Dates.formatDay(d.startDate)
    return if (d.startTime == null) "$day 하루 종일" else "$day ${Dates.formatTime(d.startTime)}" + (d.endTime?.let { " ~ ${Dates.formatTime(it)}" } ?: "")
}

/**
 * 자동 입력: 문자를 붙여 넣거나 캡처 사진을 넣으면 AI 가 읽어 일정 초안을 만든다. 고른 초안은 onPick 으로 편집 화면에 채운다(저장은 사람이).
 * initial 이 있으면(다른 앱에서 공유로 받음) 열자마자 읽는다.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CaptureSheet(initial: CaptureInput?, onPick: (EventDraft, String) -> Unit, onAddAll: (List<EventDraft>) -> Unit, onClose: () -> Unit) {
    val p = LocalPalette.current
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var text by remember { mutableStateOf(initial?.text.orEmpty()) }
    val uris = remember { mutableStateListOf<Uri>().apply { addAll(initial?.uris.orEmpty().take(MAX_IMAGES)) } }
    val previews = remember { mutableStateMapOf<Uri, ImageBitmap>() }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var needConsent by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<EventDraftResult?>(null) }
    /** 여러 개를 찾았을 때 빼기로 한 것 */
    val off = remember { mutableStateListOf<Int>() }

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(MAX_IMAGES)) { got ->
        uris.addAll(got.filter { it !in uris }.take(MAX_IMAGES - uris.size))
        result = null
        error = ""
    }
    LaunchedEffect(uris.toList()) {
        for (u in uris.toList()) if (u !in previews) Photos.preview(ctx, u)?.let { previews[u] = it }
    }

    fun paste() {
        val clip = runCatching {
            (ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).primaryClip?.getItemAt(0)?.coerceToText(ctx)?.toString()
        }.getOrNull().orEmpty().trim()
        if (clip.isEmpty()) {
            error = "복사해 둔 글이 없어요."
            return
        }
        text = (if (text.isBlank()) clip else text + "\n" + clip).take(8000)
        result = null
        error = ""
    }

    fun read() {
        if (busy || (text.isBlank() && uris.isEmpty())) return
        busy = true
        error = ""
        result = null
        scope.launch {
            try {
                if (needConsent) {
                    setAiConsent(true)
                    needConsent = false
                }
                val imgs = uris.toList().mapNotNull { Photos.aiImage(ctx, it) }
                if (imgs.size < uris.size) {
                    error = "사진을 열지 못했어요. 다시 골라 주세요."
                    return@launch
                }
                val req = buildJsonObject {
                    put("text", text.trim())
                    put("place", true) // 장소는 메모에 섞지 말고 따로
                    put("images", JsonArray(imgs.map { b -> buildJsonObject { put("mediaType", "image/jpeg"); put("data", b) } }))
                }
                val r = json.decodeFromJsonElement(EventDraftResult.serializer(), Repo.callFn("parseEventDraft", req))
                if (r.events.size == 1) {
                    onPick(r.events[0], r.note)
                } else {
                    off.clear()
                    result = r
                    if (r.events.isEmpty()) error = r.note.ifBlank { "일정으로 바꿀 내용을 찾지 못했어요." }
                }
            } catch (e: ApiError) {
                if (e.code == "ai_consent_required") needConsent = true else error = e.message ?: "다시 해 주세요."
            } catch (e: Exception) {
                error = "다시 해 주세요."
            } finally {
                busy = false
            }
        }
    }
    // 공유로 받았으면 바로 읽는다
    LaunchedEffect(Unit) { if (initial != null) read() }

    val many = result?.takeIf { it.events.size > 1 }
    val boxShape = RoundedCornerShape(14.dp)

    ModalBottomSheet(onDismissRequest = onClose, containerColor = p.bg, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).padding(bottom = 24.dp)) {
            Text("자동 입력", style = T.sans(20.sp, FontWeight.ExtraBold))
            Text("예약 문자나 캡처를 넣으면 일정으로 바꿔 드려요.", style = T.body, color = p.muted, modifier = Modifier.padding(top = 4.dp, bottom = 14.dp))

            // 글과 사진을 한 상자에 (메신저 입력 칸처럼)
            Column(Modifier.fillMaxWidth().clip(boxShape).border(1.dp, p.line, boxShape)) {
                BasicTextField(
                    text, { text = it.take(8000); result = null },
                    textStyle = T.body.copy(color = p.ink, lineHeight = 22.sp),
                    cursorBrush = SolidColor(p.ink),
                    modifier = Modifier.fillMaxWidth().heightIn(min = 104.dp).padding(start = 14.dp, end = 14.dp, top = 14.dp, bottom = 6.dp),
                    decorationBox = { inner ->
                        Box {
                            if (text.isEmpty()) Text("문자, 카톡 내용 붙여넣기", style = T.body, color = p.faint)
                            inner()
                        }
                    },
                )
                if (uris.isNotEmpty()) {
                    Row(Modifier.padding(horizontal = 14.dp, vertical = 6.dp).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        for (u in uris.toList()) {
                            Box(Modifier.size(64.dp).clip(RoundedCornerShape(10.dp)).background(p.soft)) {
                                previews[u]?.let { Image(it, null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize()) }
                                Box(
                                    Modifier.align(Alignment.TopEnd).padding(3.dp).size(20.dp).clip(CircleShape).background(p.ink)
                                        .clickable(role = Role.Button, onClickLabel = "사진 빼기") { uris.remove(u); result = null },
                                    contentAlignment = Alignment.Center,
                                ) { Icon(Ic.close, null, tint = p.onInk, modifier = Modifier.size(12.dp)) }
                            }
                        }
                    }
                }
                Row(Modifier.padding(start = 6.dp, end = 6.dp, bottom = 6.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    ToolButton(Ic.photo, "사진", enabled = !busy && uris.size < MAX_IMAGES) {
                        picker.launch(orderedPhotos(MAX_IMAGES - uris.size))
                    }
                    ToolButton(Ic.clipboard, "붙여넣기", enabled = !busy) { paste() }
                }
            }

            if (many != null) {
                Text("일정 ${many.events.size}개를 찾았어요. 넣지 않을 것은 눌러서 빼 주세요.", style = T.small, color = p.muted, modifier = Modifier.padding(top = 14.dp))
                for ((i, d) in many.events.withIndex()) {
                    val on = i !in off
                    Row(
                        Modifier.fillMaxWidth().padding(top = 8.dp).clip(RoundedCornerShape(12.dp)).border(1.dp, p.line, RoundedCornerShape(12.dp))
                            .toggleable(on, role = Role.Checkbox) { if (on) off.add(i) else off.remove(i) }.padding(horizontal = 14.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                      CheckBox(on, size = 20.dp)
                      Column(Modifier.weight(1f)) {
                        Text(d.title, style = T.sans(16.sp, FontWeight.Bold))
                        Text(whenText(d), style = T.body, color = p.muted)
                        if (d.location.isNotBlank()) Text(d.location, style = T.body, color = p.muted)
                      }
                    }
                }
                if (many.note.isNotBlank()) Text(many.note, style = T.small, color = p.muted, modifier = Modifier.padding(top = 10.dp))
            }

            if (needConsent) Text(AI_CONSENT_TEXT, style = T.small.copy(lineHeight = 18.sp), color = p.muted, modifier = Modifier.padding(top = 14.dp))
            if (error.isNotEmpty()) Text(error, style = T.bodyBold, color = p.ink, modifier = Modifier.padding(top = 12.dp))

            val chosen = many?.events?.filterIndexed { i, _ -> i !in off }.orEmpty()
            if (many != null) BigButton(
                if (chosen.size == 1) "확인하고 저장하기" else "${chosen.size}개 모두 넣기",
                modifier = Modifier.fillMaxWidth().padding(top = 14.dp), enabled = chosen.isNotEmpty(),
            ) { if (chosen.size == 1) onPick(chosen[0], many.note) else onAddAll(chosen) }
            if (many == null) {
                BigButton(
                    if (busy) "읽고 있어요…" else if (needConsent) "동의하고 일정으로 바꾸기" else "일정으로 바꾸기",
                    modifier = Modifier.fillMaxWidth().padding(top = 14.dp),
                    enabled = !busy && (text.isNotBlank() || uris.isNotEmpty()),
                ) { read() }
            }
            Text(
                if (chosen.size > 1) "확인 화면 없이 바로 달력에 들어가요." else "바로 저장되지 않아요. 채워진 내용을 확인하고 저장해요.",
                style = T.small, color = p.muted, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth().padding(top = 10.dp),
            )
        }
    }
}

@Composable
private fun ToolButton(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, enabled: Boolean, onClick: () -> Unit) {
    val p = LocalPalette.current
    val tint = if (enabled) p.ink else p.faint
    Row(
        Modifier.height(40.dp).clip(RoundedCornerShape(10.dp)).clickable(enabled = enabled, role = Role.Button, onClick = onClick).padding(horizontal = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, null, tint = tint, modifier = Modifier.size(20.dp))
        Spacer(Modifier.width(6.dp))
        Text(label, style = T.body, color = tint)
    }
}
