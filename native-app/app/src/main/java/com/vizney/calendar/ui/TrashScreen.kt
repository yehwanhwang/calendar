package com.vizney.calendar.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.vizney.calendar.data.ApiError
import com.vizney.calendar.data.Repo
import com.vizney.calendar.domain.Dates
import com.vizney.calendar.domain.TrashItem
import com.vizney.calendar.ui.theme.LocalPalette
import com.vizney.calendar.ui.theme.T
import com.vizney.calendar.ui.theme.categoryColor
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import java.time.Instant

private val KIND = mapOf("event" to "일정", "memo" to "메모", "diary" to "일기")
private val RESTORED = mapOf("event" to "일정을 되살렸어요.", "memo" to "메모를 되살렸어요.", "diary" to "일기를 되살렸어요.")

/** 설정 → 휴지통: 지운 일정·일기·메모를 30일 동안 모아 두고 되살리거나 영구 삭제한다(웹 TrashSheet.tsx 와 같은 모양) */
@Composable
fun TrashScreen() {
    val p = LocalPalette.current
    val scope = rememberCoroutineScope()
    val snap by Repo.data.collectAsState()
    val s = snap ?: return
    var items by remember { mutableStateOf<List<TrashItem>?>(null) }
    var busy by remember { mutableStateOf<String?>(null) }
    var purging by remember { mutableStateOf<TrashItem?>(null) }
    LaunchedEffect(Unit) {
        items = try {
            Repo.listTrash()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Repo.emitError(if (e is ApiError) e.message ?: "" else "휴지통을 불러오지 못했어요.")
            emptyList()
        }
    }
    fun act(t: TrashItem, block: suspend () -> Unit) = scope.launch {
        busy = t.id
        try {
            block()
            items = items?.filterNot { it.id == t.id }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Repo.emitError(if (e is ApiError) e.message ?: "" else "다시 해 주세요.")
        } finally {
            busy = null
        }
    }

    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
        TopBar({ Nav.pop() }, title = "휴지통")
        LazyColumn(Modifier.weight(1f), contentPadding = PaddingValues(bottom = 24.dp)) {
            item {
                Text(
                    "지운 일정·일기·메모를 30일 동안 모아 둬요. 지나면 저절로 지워져요.",
                    style = T.small, color = p.muted, modifier = Modifier.padding(horizontal = 20.dp, vertical = 12.dp),
                )
                Divider()
            }
            val list = items
            when {
                list == null -> item {
                    Box(Modifier.fillMaxWidth().padding(48.dp), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(color = p.ink, strokeWidth = 2.dp, modifier = Modifier.size(22.dp))
                    }
                }
                list.isEmpty() -> item { Empty("휴지통이 비어 있어요.") }
                else -> items(list, key = { it.id }) { t ->
                    TrashRow(t, s.nameOf(t.deletedBy).let { if (t.deletedBy == s.userId) "내가" else it }, s.categories[t.categoryId ?: ""]?.color, busy == t.id,
                        onRestore = { act(t) { Repo.restoreTrash(t.id); Repo.emitError(RESTORED[t.kind] ?: "되살렸어요.") } },
                        onPurge = { purging = t },
                    )
                    Divider(Modifier.padding(horizontal = 20.dp))
                }
            }
        }
    }
    purging?.let { t ->
        AlertDialog(
            onDismissRequest = { purging = null }, containerColor = p.bg,
            title = { Text("영구 삭제할까요?", style = T.sans(18.sp, FontWeight.Bold)) },
            text = { Text("사진까지 지워져 되돌릴 수 없어요.", style = T.body, color = p.muted) },
            confirmButton = { TextButton({ purging = null; act(t) { Repo.purgeTrash(t.id) } }) { Text("영구 삭제", style = T.label, color = p.red) } },
            dismissButton = { TextButton({ purging = null }) { Text("취소", style = T.label, color = p.muted) } },
        )
    }
}

@Composable
private fun TrashRow(t: TrashItem, who: String, catColor: String?, busy: Boolean, onRestore: () -> Unit, onPurge: () -> Unit) {
    val p = LocalPalette.current
    val what = when (t.kind) {
        "memo" -> t.body.orEmpty().replace('\n', ' ')
        else -> listOfNotNull(
            t.date?.let { Dates.formatDay(it) + (t.time?.let { tm -> " ${Dates.formatTime(tm)}" } ?: "") },
            if (t.kind == "event" && t.comments > 0) "대화 ${t.comments}개" else null,
            if (t.photos > 0) "사진 ${t.photos}장" else null,
        ).joinToString(" · ")
    }
    val left = runCatching { ((Instant.parse(t.expiresAt).toEpochMilli() - System.currentTimeMillis()) / 86_400_000.0).let { kotlin.math.ceil(it).toInt() }.coerceAtLeast(1) }.getOrDefault(30)
    Row(
        Modifier.fillMaxWidth().height(IntrinsicSize.Min).padding(start = 10.dp, end = 16.dp, top = 12.dp, bottom = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // 일정·메모는 카테고리 막대(달력 막대와 같은 색), 일기는 첫 사진
        Box(Modifier.width(4.dp).fillMaxHeight().clip(RoundedCornerShape(2.dp)).then(if (catColor != null && t.kind != "diary") Modifier.background(categoryColor(catColor, p.dark)) else Modifier))
        Spacer(Modifier.width(6.dp))
        if (t.kind == "diary") {
            Box(Modifier.size(44.dp).clip(RoundedCornerShape(6.dp)).background(p.soft)) {
                t.photo?.let { DriveImage(it, Modifier.fillMaxSize()) }
            }
            Spacer(Modifier.width(10.dp))
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    KIND[t.kind] ?: "", style = T.sans(11.sp, FontWeight.Medium), color = p.muted,
                    modifier = Modifier.border(1.dp, p.line, RoundedCornerShape(4.dp)).padding(horizontal = 4.dp),
                )
                Text(
                    t.title.ifBlank { if (t.kind == "diary") "사진 ${t.photos}장" else "제목 없음" },
                    style = T.bodyBold, maxLines = 1, overflow = TextOverflow.Ellipsis,
                )
            }
            if (what.isNotBlank()) Text(what, style = T.small, color = p.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text("$who ${Dates.ago(t.deletedAt)} 지움 · ${left}일 남음", style = T.small, color = p.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Spacer(Modifier.width(10.dp))
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Box(
                Modifier.clip(RoundedCornerShape(999.dp)).background(if (busy) p.faint else p.ink).clickable(enabled = !busy, onClick = onRestore).padding(horizontal = 12.dp, vertical = 6.dp),
            ) { Text("되살리기", style = T.label, color = p.onInk) }
            if (t.canPurge) Text(
                "영구 삭제", style = T.small, color = p.red,
                modifier = Modifier.clip(RoundedCornerShape(4.dp)).clickable(enabled = !busy, onClick = onPurge).padding(horizontal = 4.dp, vertical = 2.dp),
            )
        }
    }
}
