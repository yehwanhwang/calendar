package com.vizney.calendar.ui

import android.graphics.Bitmap
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathFillType
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.vizney.calendar.domain.AvatarCrop
import com.vizney.calendar.domain.CropRect
import com.vizney.calendar.domain.CropState
import com.vizney.calendar.ui.theme.T
import kotlin.math.roundToInt

/**
 * 프로필 사진 자르기: 검은 바탕에 사진, 가운데 동그라미 안이 프로필로 보인다.
 * 한 손가락으로 끌어 옮기고, 두 손가락으로 벌려 키운다. 두 번 누르면 처음대로.
 */
@Composable
fun AvatarCropper(bitmap: Bitmap, onCancel: () -> Unit, onDone: (CropRect) -> Unit) {
    val image = remember(bitmap) { bitmap.asImageBitmap() }
    val w = bitmap.width
    val h = bitmap.height
    val margin = with(LocalDensity.current) { 24.dp.toPx() }
    val ring = with(LocalDensity.current) { 1.5.dp.toPx() }
    var box by remember { mutableStateOf(IntSize.Zero) }
    var crop by remember(bitmap) { mutableStateOf<CropState?>(null) }
    /** 동그라미 지름(화면 px) */
    fun diameter() = (minOf(box.width, box.height) - margin * 2).coerceAtLeast(1f)

    Dialog(onDismissRequest = onCancel, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Column(Modifier.fillMaxSize().background(Color.Black).statusBarsPadding().navigationBarsPadding()) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                TextButton(onCancel) { Text("취소", style = T.sans(16.sp), color = Color.White) }
                Text("프로필 사진", style = T.sans(17.sp, FontWeight.Bold), color = Color.White, textAlign = TextAlign.Center, modifier = Modifier.weight(1f))
                TextButton({ crop?.let { onDone(AvatarCrop.rect(it, w, h, diameter())) } }, enabled = crop != null) {
                    Text("완료", style = T.sans(16.sp, FontWeight.Bold), color = Color.White)
                }
            }
            Box(
                Modifier.weight(1f).fillMaxWidth()
                    .onSizeChanged { size ->
                        box = size
                        val d = diameter()
                        crop = crop?.let { AvatarCrop.clamp(it, w, h, d) } ?: AvatarCrop.initial(w, h, d)
                    }
                    .pointerInput(bitmap) {
                        detectTransformGestures { centroid, pan, zoom, _ ->
                            val s = crop ?: return@detectTransformGestures
                            val rx = centroid.x - size.width / 2f
                            val ry = centroid.y - size.height / 2f
                            crop = AvatarCrop.move(s, w, h, diameter(), rx, ry, pan.x, pan.y, zoom)
                        }
                    }
                    .pointerInput(bitmap) {
                        detectTapGestures(onDoubleTap = { crop = AvatarCrop.initial(w, h, diameter()) })
                    }
                    .semantics { contentDescription = "프로필로 보일 영역. 끌어서 옮기고 두 손가락으로 크기를 맞춰요" },
            ) {
                Canvas(Modifier.fillMaxSize()) {
                    val s = crop ?: return@Canvas
                    val d = diameter()
                    val c = Offset(size.width / 2f, size.height / 2f)
                    // 사진: 동그라미 가운데에 (cx, cy) 가 오게
                    val left = c.x - s.cx * s.scale
                    val top = c.y - s.cy * s.scale
                    drawImage(
                        image,
                        dstOffset = IntOffset(left.roundToInt(), top.roundToInt()),
                        dstSize = IntSize((w * s.scale).roundToInt(), (h * s.scale).roundToInt()),
                        filterQuality = FilterQuality.Medium,
                    )
                    // 동그라미 밖은 어둡게
                    val circle = Rect(c, d / 2f)
                    val shade = Path().apply {
                        fillType = PathFillType.EvenOdd
                        addRect(Rect(Offset.Zero, size))
                        addOval(circle)
                    }
                    drawPath(shade, Color.Black.copy(alpha = 0.62f))
                    drawCircle(Color.White, radius = d / 2f, center = c, style = Stroke(ring))
                }
            }
            Text(
                "끌어서 옮기고, 두 손가락으로 크기를 맞춰요",
                style = T.sans(13.sp), color = Color.White.copy(alpha = 0.75f), textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth().padding(16.dp, 14.dp, 16.dp, 20.dp),
            )
        }
    }
}
