package com.vizney.calendar

import com.vizney.calendar.domain.PhotoSize
import org.junit.Assert.assertEquals
import org.junit.Test
import kotlin.math.roundToInt

class PhotoSizeTest {
    private fun size(w: Int, h: Int, s: Float) = (w * s).roundToInt() to (h * s).roundToInt()

    @Test fun 보통_사진은_일기와_같은_크기() {
        val (f, t) = PhotoSize.chatScales(4032, 3024)
        assertEquals(2560 to 1920, size(4032, 3024, f))
        assertEquals(1080 to 810, size(4032, 3024, t))
    }

    @Test fun 폰_캡처는_그대로() {
        // 1080x2400 은 긴 변이 2.2배라 긴 캡처 규칙: 큰 것은 그대로, 작은 것은 짧은 변 720
        val (f, t) = PhotoSize.chatScales(1080, 2400)
        assertEquals(1f, f)
        assertEquals(720 to 1600, size(1080, 2400, t))
    }

    @Test fun 길게_이어_찍은_캡처는_글씨가_읽히게() {
        val (f, _) = PhotoSize.chatScales(1080, 9000)
        val (w, h) = size(1080, 9000, f)
        assertEquals(6144, h)
        assertEquals(737, w)
    }

    @Test fun 작은_사진은_키우지_않는다() {
        assertEquals(1f to 1f, PhotoSize.chatScales(800, 600))
    }
}
