package com.vizney.calendar

import com.vizney.calendar.domain.AvatarCrop
import com.vizney.calendar.domain.CropRect
import org.junit.Assert.assertEquals
import org.junit.Test

class AvatarCropTest {
    private val w = 1600
    private val h = 1200
    private val d = 600f

    @Test fun startsCenteredAndFillsCircle() {
        val s = AvatarCrop.initial(w, h, d)
        assertEquals(0.5f, s.scale, 1e-4f)
        assertEquals(CropRect(200, 0, 1200), AvatarCrop.rect(s, w, h, d))
    }

    @Test fun dragMovesTheOtherWayAndStopsAtEdge() {
        val s0 = AvatarCrop.initial(w, h, d)
        // 사진을 오른쪽으로 100 화면 px 끌면 사진 왼쪽(사진 px 200)이 보인다
        val s1 = AvatarCrop.move(s0, w, h, d, 100f, 0f, 100f, 0f, 1f)
        assertEquals(CropRect(0, 0, 1200), AvatarCrop.rect(s1, w, h, d))
        // 더 끌어도 사진 밖으로 나가지 않는다
        val s2 = AvatarCrop.move(s1, w, h, d, 300f, 0f, 200f, 0f, 1f)
        assertEquals(CropRect(0, 0, 1200), AvatarCrop.rect(s2, w, h, d))
    }

    @Test fun zoomKeepsPointUnderFingers() {
        val s0 = AvatarCrop.initial(w, h, d)
        // 동그라미 가운데에서 두 배로 벌리면 가운데 기준으로 반만 보인다
        val s1 = AvatarCrop.move(s0, w, h, d, 0f, 0f, 0f, 0f, 2f)
        assertEquals(CropRect(500, 300, 600), AvatarCrop.rect(s1, w, h, d))
        // 동그라미 오른쪽 위(150, -150)에서 벌리면 그 점(사진 1100, 300)이 그대로 손가락 아래
        val s2 = AvatarCrop.move(s0, w, h, d, 150f, -150f, 0f, 0f, 2f)
        assertEquals(1100f, s2.cx + 150f / s2.scale, 1e-2f)
        assertEquals(300f, s2.cy - 150f / s2.scale, 1e-2f)
    }

    @Test fun zoomIsLimited() {
        val s0 = AvatarCrop.initial(w, h, d)
        val small = AvatarCrop.move(s0, w, h, d, 0f, 0f, 0f, 0f, 0.2f)
        assertEquals(0.5f, small.scale, 1e-4f)
        val big = AvatarCrop.move(s0, w, h, d, 0f, 0f, 0f, 0f, 100f)
        assertEquals(0.5f * AvatarCrop.MAX_ZOOM, big.scale, 1e-4f)
        assertEquals(200, AvatarCrop.rect(big, w, h, d).side)
    }
}
