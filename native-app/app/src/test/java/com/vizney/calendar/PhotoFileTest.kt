package com.vizney.calendar

import com.vizney.calendar.domain.PhotoFile
import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.LocalDateTime

class PhotoFileTest {
    private val at = LocalDateTime.of(2026, 12, 26, 18, 3, 9)

    @Test fun 저장하는_이름() {
        assertEquals("calendar-20261226-180309.jpg", PhotoFile.name(at, 0, 1))
        assertEquals("calendar-20261226-180309-2.jpg", PhotoFile.name(at, 1, 3))
    }

    @Test fun 안내_문구() {
        assertEquals("사진을 갤러리에 저장했어요.", PhotoFile.result(1, 1))
        assertEquals("사진 3장을 갤러리에 저장했어요.", PhotoFile.result(3, 3))
        assertEquals("사진 3장 중 2장만 저장했어요.", PhotoFile.result(2, 3))
        assertEquals("사진을 저장하지 못했어요. 다시 해 주세요.", PhotoFile.result(0, 3))
        assertEquals("사진 저장", PhotoFile.label(1))
        assertEquals("사진 2장 저장", PhotoFile.label(2))
    }
}
