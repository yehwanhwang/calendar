package com.vizney.calendar.domain

import kotlin.math.roundToInt

/**
 * 프로필 사진 자르기 상태.
 * (cx, cy): 동그라미 가운데에 오는 사진 좌표(사진 px), scale: 화면 px / 사진 px.
 */
data class CropState(val cx: Float, val cy: Float, val scale: Float)

/** 사진에서 잘라 낼 정사각형(사진 px) */
data class CropRect(val left: Int, val top: Int, val side: Int)

/** 동그라미(지름 d 화면 px) 안에 보일 영역을 옮기고 키우는 계산. 화면과 떼어 두어 단위 테스트로 확인한다. */
object AvatarCrop {
    /** 가장 작게 했을 때보다 몇 배까지 키울 수 있나 */
    const val MAX_ZOOM = 6f

    /** 사진 짧은 변이 동그라미를 꼭 채우는 배율 (이보다 작게는 못 줄인다) */
    fun minScale(w: Int, h: Int, d: Float): Float = d / minOf(w, h)

    /** 처음: 사진 가운데, 동그라미를 꼭 채우게 */
    fun initial(w: Int, h: Int, d: Float): CropState = CropState(w / 2f, h / 2f, minScale(w, h, d))

    /**
     * 손가락 움직임 한 번.
     * (rx, ry): 지금 두 손가락 가운데(한 손가락이면 그 손가락)를 동그라미 가운데 기준으로 잰 화면 px.
     * (panX, panY): 그 점이 지난번보다 움직인 화면 px. zoom: 지난번보다 벌어진 배수.
     * 손가락 아래 있던 사진 점이 계속 손가락 아래 있게 한다.
     */
    fun move(s: CropState, w: Int, h: Int, d: Float, rx: Float, ry: Float, panX: Float, panY: Float, zoom: Float): CropState {
        val min = minScale(w, h, d)
        val ns = (s.scale * zoom).coerceIn(min, min * MAX_ZOOM)
        val px = s.cx + (rx - panX) / s.scale
        val py = s.cy + (ry - panY) / s.scale
        return clamp(CropState(px - rx / ns, py - ry / ns, ns), w, h, d)
    }

    /** 동그라미가 사진 밖으로 나가지 않게 */
    fun clamp(s: CropState, w: Int, h: Int, d: Float): CropState {
        val min = minScale(w, h, d)
        val scale = s.scale.coerceIn(min, min * MAX_ZOOM)
        val half = d / 2f / scale
        fun fit(v: Float, size: Int) = if (size - half <= half) size / 2f else v.coerceIn(half, size - half)
        return CropState(fit(s.cx, w), fit(s.cy, h), scale)
    }

    /** 지금 동그라미에 보이는 정사각형 */
    fun rect(s: CropState, w: Int, h: Int, d: Float): CropRect {
        val side = (d / s.scale).roundToInt().coerceIn(1, minOf(w, h))
        val left = (s.cx - side / 2f).roundToInt().coerceIn(0, w - side)
        val top = (s.cy - side / 2f).roundToInt().coerceIn(0, h - side)
        return CropRect(left, top, side)
    }
}
