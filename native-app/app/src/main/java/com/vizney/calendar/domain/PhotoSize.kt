package com.vizney.calendar.domain

import kotlin.math.max
import kotlin.math.min

/** 일정 대화에 올릴 사진 크기 */
object PhotoSize {
    /**
     * (큰 것, 작은 것) 줄이는 비율. 1 보다 크게 키우지는 않는다.
     * 보통 사진은 일기와 같이 긴 변 2560px·1080px.
     * 세로(가로)로 긴 캡처(긴 변이 짧은 변의 2배 넘게)는 글씨가 읽히게 짧은 변 1440px·긴 변 6144px, 작은 것은 720px·2400px 까지.
     */
    fun chatScales(w: Int, h: Int): Pair<Float, Float> {
        val long = max(w, h).toFloat().coerceAtLeast(1f)
        val short = min(w, h).toFloat().coerceAtLeast(1f)
        return if (long / short > 2f) {
            minOf(1f, 6144f / long, 1440f / short) to minOf(1f, 2400f / long, 720f / short)
        } else {
            minOf(1f, 2560f / long) to minOf(1f, 1080f / long)
        }
    }
}
