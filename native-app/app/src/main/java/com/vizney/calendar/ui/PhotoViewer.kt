package com.vizney.calendar.ui

import android.Manifest
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculateCentroid
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChanged
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.vizney.calendar.data.PhotoSave
import com.vizney.calendar.data.Photos
import com.vizney.calendar.domain.ChatVideo
import com.vizney.calendar.domain.DiaryPhoto
import com.vizney.calendar.ui.theme.T
import kotlin.math.max

/**
 * 사진을 눌렀을 때: 검은 바탕에 크게. 오른쪽 위에서 보고 있는 사진을 갤러리에 저장한다. 옆으로 넘기고, 두 손가락으로 키우고, 두 번 누르면 확대·처음대로.
 * 세로로 긴 캡처는 두 번 누르면 화면 너비에 맞춰 커지고 위아래로 끌어 읽는다.
 */
@Composable
fun PhotoViewer(photos: List<DiaryPhoto>, start: Int, onClose: () -> Unit) {
    val save = rememberPhotoSaver()
    Dialog(onDismissRequest = onClose, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        val pager = rememberPagerState(initialPage = start.coerceIn(0, (photos.size - 1).coerceAtLeast(0))) { photos.size }
        var zoomed by remember { mutableStateOf(false) }
        Box(Modifier.fillMaxSize().background(Color.Black)) {
            HorizontalPager(pager, Modifier.fillMaxSize(), userScrollEnabled = !zoomed) { i ->
                ZoomableImage(photos[i], active = pager.currentPage == i, onZoom = { if (pager.currentPage == i) zoomed = it })
            }
            if (photos.size > 1) {
                Text(
                    "${pager.currentPage + 1} / ${photos.size}", style = T.label, color = Color.White,
                    modifier = Modifier.align(Alignment.TopStart).statusBarsPadding().padding(start = 20.dp, top = 20.dp),
                )
            }
            Row(Modifier.align(Alignment.TopEnd).statusBarsPadding().padding(8.dp)) {
                IconBtn(Ic.download, "사진 저장", tint = Color.White, size = 24.dp) { photos.getOrNull(pager.currentPage)?.let { save(listOf(it)) } }
                IconBtn(Ic.close, "닫기", tint = Color.White, onClick = onClose)
            }
        }
    }
}

/** 사진을 갤러리에 저장하는 함수. 안드로이드 9 까지는 처음 한 번 권한을 묻고 이어서 저장한다 */
@Composable
fun rememberPhotoSaver(): (List<DiaryPhoto>) -> Unit {
    val context = LocalContext.current
    val run = rememberGallery()
    return { photos -> run { PhotoSave.save(context, photos.map { it.f }) } }
}

/** 동영상을 갤러리에 저장하는 함수 */
@Composable
fun rememberVideoSaver(): (ChatVideo) -> Unit {
    val context = LocalContext.current
    val run = rememberGallery()
    return { video -> run { PhotoSave.saveVideo(context, video) } }
}

/** 갤러리에 쓸 수 있을 때 할 일을 받아, 권한이 필요하면 묻고 나서 한다 */
@Composable
private fun rememberGallery(): (() -> Unit) -> Unit {
    val context = LocalContext.current
    var pending by remember { mutableStateOf<(() -> Unit)?>(null) }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        if (ok) pending?.invoke() else PhotoSave.toast(context, "저장을 허용해야 갤러리에 넣을 수 있어요.")
        pending = null
    }
    return { save ->
        if (PhotoSave.needsPermission(context)) {
            pending = save
            ask.launch(Manifest.permission.WRITE_EXTERNAL_STORAGE)
        } else save()
    }
}

/** 작은 것을 먼저 보이고 큰 것이 오면 바꿔 끼운다 */
@Composable
private fun rememberPhoto(photo: DiaryPhoto): ImageBitmap? {
    val thumb by produceState(Photos.cached(photo.t), photo.t) { if (value == null) value = Photos.load(photo.t) }
    val full by produceState(Photos.cached(photo.f), photo.f) { if (value == null) value = Photos.load(photo.f) }
    return full ?: thumb
}

@Composable
private fun ZoomableImage(photo: DiaryPhoto, active: Boolean, onZoom: (Boolean) -> Unit) {
    val bmp = rememberPhoto(photo)
    var scale by remember { mutableFloatStateOf(1f) }
    var offset by remember { mutableStateOf(Offset.Zero) }
    // 다른 사진으로 넘기면 처음대로
    LaunchedEffect(active) { if (!active) { scale = 1f; offset = Offset.Zero } }

    BoxWithConstraints(Modifier.fillMaxSize().clipToBounds()) {
        val boxW = constraints.maxWidth.toFloat()
        val boxH = constraints.maxHeight.toFloat()
        val ratio = (bmp?.let { it.width.toFloat() / it.height } ?: (photo.w.toFloat() / photo.h.coerceAtLeast(1))).coerceAtLeast(0.01f)
        // 화면에 맞춘(Fit) 사진 크기
        val fitW = if (boxW / boxH > ratio) boxH * ratio else boxW
        val fitH = fitW / ratio
        val center = Offset(boxW / 2, boxH / 2)

        fun clamp(o: Offset, s: Float): Offset {
            val mx = max(0f, (fitW * s - boxW) / 2)
            val my = max(0f, (fitH * s - boxH) / 2)
            return Offset(o.x.coerceIn(-mx, mx), o.y.coerceIn(-my, my))
        }

        /** 손가락 아래 점이 그대로 있게 배율을 바꾼다 */
        fun zoomAt(point: Offset, next: Float, pan: Offset = Offset.Zero) {
            val s = next.coerceIn(1f, 8f)
            val o = (point - center) - (point - center - offset) * (s / scale) + pan
            scale = s
            offset = clamp(o, s)
            onZoom(s > 1.01f)
        }

        Box(
            Modifier.fillMaxSize().pointerInput(photo.f, boxW, boxH, ratio) {
                var lastTapAt = 0L
                var lastTapPos = Offset.Zero
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false)
                    val downAt = down.uptimeMillis
                    var upAt = downAt
                    var moved = false
                    var multi = false
                    do {
                        val event = awaitPointerEvent()
                        upAt = event.changes.firstOrNull()?.uptimeMillis ?: upAt
                        val pressed = event.changes.count { it.pressed }
                        if (pressed >= 2) multi = true
                        val zoom = event.calculateZoom()
                        val pan = event.calculatePan()
                        val far = event.changes.firstOrNull { it.id == down.id }?.let { (it.position - down.position).getDistance() > viewConfiguration.touchSlop } ?: false
                        if (far || zoom != 1f) moved = true
                        // 한 손가락 끌기는 확대했을 때만 사진을 옮기고, 아니면 옆 사진으로 넘기게 둔다
                        if (pressed >= 2 || (pressed == 1 && scale > 1.01f)) {
                            zoomAt(event.calculateCentroid(useCurrent = true), scale * zoom, pan)
                            event.changes.forEach { if (it.positionChanged()) it.consume() }
                        }
                    } while (event.changes.any { it.pressed })
                    if (scale < 1.02f) { scale = 1f; offset = Offset.Zero; onZoom(false) }

                    // 두 번 누르기: 확대 ↔ 처음대로
                    val isTap = !moved && !multi && (upAt - downAt) < 400
                    if (isTap) {
                        val near = (down.position - lastTapPos).getDistance() < 80.dp.toPx()
                        if (upAt - lastTapAt < 320 && near) {
                            lastTapAt = 0L
                            if (scale > 1.01f) {
                                scale = 1f; offset = Offset.Zero; onZoom(false)
                            } else {
                                // 세로로 긴 캡처는 너비에 맞추고 위쪽부터, 아니면 2.5배
                                val fillW = boxW / fitW
                                if (fillW > 1.3f) {
                                    zoomAt(Offset(down.position.x, center.y - fitH / 2), fillW)
                                    offset = clamp(Offset(offset.x, Float.MAX_VALUE), scale)
                                } else {
                                    zoomAt(down.position, 2.5f)
                                }
                            }
                        } else {
                            lastTapAt = upAt
                            lastTapPos = down.position
                        }
                    }
                }
            },
        ) {
            bmp?.let {
                Image(
                    it, null, contentScale = ContentScale.Fit,
                    modifier = Modifier.fillMaxSize().graphicsLayer {
                        scaleX = scale; scaleY = scale
                        translationX = offset.x; translationY = offset.y
                    },
                )
            }
        }
    }
}
