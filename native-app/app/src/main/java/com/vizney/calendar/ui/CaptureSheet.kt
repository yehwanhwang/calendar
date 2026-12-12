package com.vizney.calendar.ui

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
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
 * 캡처·문자로 채우기: 문자를 붙여 넣거나 캡처 사진을 골라 AI 로 읽는다. 고른 초안은 onPick 으로 편집 화면에 채운다(저장은 사람이).
 * initial 이 있으면(다른 앱에서 공유로 받음) 열자마자 읽는다.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CaptureSheet(initial: CaptureInput?, onPick: (EventDraft, String) -> Unit, onClose: () -> Unit) {
    val p = LocalPalette.current
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var text by remember { mutableStateOf(initial?.text.orEmpty()) }
    val uris = remember { mutableStateListOf<Uri>().apply { addAll(initial?.uris.orEmpty().take(MAX_IMAGES)) } }
    val previews = remember { mutableStateMapOf<Uri, ImageBitmap>() }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var askConsent by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<EventDraftResult?>(null) }

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(MAX_IMAGES)) { got ->
        uris.addAll(got.filter { it !in uris }.take(MAX_IMAGES - uris.size))
        result = null
        error = ""
    }
    LaunchedEffect(uris.toList()) {
        for (u in uris.toList()) if (u !in previews) Photos.preview(ctx, u)?.let { previews[u] = it }
    }

    fun read() {
        if (busy) return
        if (text.isBlank() && uris.isEmpty()) {
            error = "문자를 붙여 넣거나 캡처 사진을 골라 주세요."
            return
        }
        busy = true
        error = ""
        result = null
        scope.launch {
            try {
                val imgs = uris.toList().mapNotNull { Photos.aiImage(ctx, it) }
                if (imgs.size < uris.size) {
                    error = "사진을 열지 못했어요. 다시 골라 주세요."
                    return@launch
                }
                val req = buildJsonObject {
                    put("text", text.trim())
                    put("images", JsonArray(imgs.map { b -> buildJsonObject { put("mediaType", "image/jpeg"); put("data", b) } }))
                }
                val r = json.decodeFromJsonElement(EventDraftResult.serializer(), Repo.callFn("parseEventDraft", req))
                if (r.events.size == 1) {
                    onPick(r.events[0], r.note)
                } else {
                    result = r
                    if (r.events.isEmpty()) error = r.note.ifBlank { "일정으로 바꿀 내용을 찾지 못했어요." }
                }
            } catch (e: ApiError) {
                if (e.code == "ai_consent_required") askConsent = true else error = e.message ?: "다시 해 주세요."
            } catch (e: Exception) {
                error = "다시 해 주세요."
            } finally {
                busy = false
            }
        }
    }
    // 공유로 받았으면 바로 읽는다
    LaunchedEffect(Unit) { if (initial != null) read() }

    ModalBottomSheet(onDismissRequest = onClose, containerColor = p.bg, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).padding(bottom = 28.dp)) {
            Row(Modifier.fillMaxWidth().height(48.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("캡처·문자로 채우기", style = T.sans(17.sp, FontWeight.Bold), modifier = Modifier.weight(1f))
                Pill(if (busy) "읽는 중" else "읽기", filled = true, enabled = !busy) { read() }
            }
            Spacer(Modifier.height(8.dp))
            BasicTextField(
                text, { text = it.take(8000); result = null },
                textStyle = T.body.copy(color = p.ink),
                cursorBrush = SolidColor(p.ink),
                modifier = Modifier.fillMaxWidth().heightIn(min = 120.dp)
                    .border(1.dp, p.line, RoundedCornerShape(12.dp)).padding(12.dp),
                decorationBox = { inner ->
                    Box {
                        if (text.isEmpty()) Text("예약 문자나 카톡 내용을 붙여 넣어요.\n예) 12월 20일(토) 오후 7시 강남 OO식당 2명 예약 확정", style = T.body, color = p.muted)
                        inner()
                    }
                },
            )
            Row(Modifier.padding(top = 12.dp).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for (u in uris.toList()) {
                    Box(Modifier.size(72.dp).clip(RoundedCornerShape(10.dp)).background(p.soft)) {
                        previews[u]?.let { Image(it, null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize()) }
                        Box(
                            Modifier.align(Alignment.TopEnd).padding(3.dp).size(22.dp).clip(CircleShape).background(p.ink)
                                .clickable(role = Role.Button, onClickLabel = "사진 빼기") { uris.remove(u); result = null },
                            contentAlignment = Alignment.Center,
                        ) { Icon(Ic.close, null, tint = p.onInk, modifier = Modifier.size(14.dp)) }
                    }
                }
                if (uris.size < MAX_IMAGES) {
                    Box(
                        Modifier.size(width = 132.dp, height = 72.dp).clip(RoundedCornerShape(10.dp))
                            .border(1.5.dp, p.ink, RoundedCornerShape(10.dp))
                            .clickable(enabled = !busy, role = Role.Button) { picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
                        contentAlignment = Alignment.Center,
                    ) { Text("캡처 사진 고르기", style = T.label, color = p.ink) }
                }
            }
            Text(
                "청첩장, 항공권, 예약 화면 캡처도 돼요. 읽은 내용은 바로 저장하지 않고 일정 화면에 채워 드려요.",
                style = T.small, color = p.muted, modifier = Modifier.padding(top = 10.dp),
            )
            if (busy) Text("AI 가 읽고 있어요. 몇 초 걸려요.", style = T.body, color = p.muted, modifier = Modifier.padding(top = 14.dp))
            if (error.isNotEmpty()) Text(error, style = T.bodyBold, color = p.ink, modifier = Modifier.padding(top = 14.dp))
            val r = result
            if (r != null && r.events.size > 1) {
                Text("일정 ${r.events.size}개를 찾았어요. 먼저 넣을 것을 골라요.", style = T.body, color = p.muted, modifier = Modifier.padding(top = 16.dp, bottom = 4.dp))
                for (d in r.events) {
                    Column(
                        Modifier.fillMaxWidth().padding(top = 8.dp).clip(RoundedCornerShape(12.dp)).border(1.dp, p.line, RoundedCornerShape(12.dp))
                            .clickable(role = Role.Button) { onPick(d, r.note) }.padding(horizontal = 14.dp, vertical = 12.dp),
                    ) {
                        Text(d.title, style = T.sans(16.sp, FontWeight.Bold))
                        Text(whenText(d), style = T.body, color = p.muted)
                        if (d.location.isNotBlank()) Text(d.location, style = T.body, color = p.muted)
                    }
                }
                if (r.note.isNotBlank()) Text(r.note, style = T.small, color = p.muted, modifier = Modifier.padding(top = 10.dp))
            }
        }
    }

    if (askConsent) {
        AiConsentDialog(
            onDone = { askConsent = false; read() },
            onDismiss = { askConsent = false; error = "AI 도우미를 켜야 읽을 수 있어요." },
        )
    }
}
