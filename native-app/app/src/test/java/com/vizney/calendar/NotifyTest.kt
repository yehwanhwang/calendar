package com.vizney.calendar

import com.vizney.calendar.domain.MemberPrefs
import com.vizney.calendar.domain.Notify
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** 알림 받을 범위: 기본은 할 일 체크만 꺼짐, 고른 값은 서버 prefs.notify 로 */
class NotifyTest {
    private val json = Json { ignoreUnknownKeys = true }

    @Test fun defaultsTodoOff() {
        val p = MemberPrefs()
        assertTrue(Notify.wants(p, "event"))
        assertFalse(Notify.wants(p, "todo"))
        assertFalse(Notify.wants(p, Notify.groupOf("checklist")))
        assertTrue(Notify.wants(p, Notify.groupOf("diary_like")))
        // 묶음이 없는 기록은 늘 보인다
        assertTrue(Notify.wants(p, Notify.groupOf("something_new")))
    }

    @Test fun readsServerValueAndFlipsOne() {
        val p = json.decodeFromString(MemberPrefs.serializer(), """{"notify":{"todo":true,"event":false}}""")
        assertTrue(Notify.wants(p, "todo"))
        assertFalse(Notify.wants(p, Notify.groupOf("event_updated")))
        assertTrue(Notify.wants(p, "talk"))
        assertEquals(mapOf("event" to false, "talk" to true, "todo" to false, "suggest" to true), Notify.with(p, "todo", false))
    }
}
