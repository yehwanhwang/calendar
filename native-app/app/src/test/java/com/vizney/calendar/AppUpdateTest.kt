package com.vizney.calendar

import com.vizney.calendar.domain.AppUpdate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AppUpdateTest {
    @Test fun 최신_릴리스_주소에서_번호를_읽는다() {
        assertEquals(207, AppUpdate.runOf("https://github.com/yehwanhwang/calendar/releases/tag/native-207"))
        assertNull(AppUpdate.runOf("https://github.com/yehwanhwang/calendar/releases/tag/android-6"))
        assertNull(AppUpdate.runOf("https://github.com/yehwanhwang/calendar/releases"))
        assertNull(AppUpdate.runOf(null))
    }

    @Test fun 깔린_앱보다_새것일_때만_권한다() {
        assertTrue(AppUpdate.isNewer(208, 1207))
        assertFalse(AppUpdate.isNewer(207, 1207))
        // 시험판 209 를 쓰는 중이면 정식판 208 로 내려가지 않는다
        assertFalse(AppUpdate.isNewer(208, 1209))
        assertFalse(AppUpdate.isNewer(null, 1207))
    }

    @Test fun 받은_만큼() {
        assertEquals(50, AppUpdate.percent(5, 10))
        assertEquals(100, AppUpdate.percent(11, 10))
        assertEquals(0, AppUpdate.percent(5, -1))
    }
}
