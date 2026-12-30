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
    @Test
    fun watchingRoom() {
        assertTrue(Notify.watching("comments-e1", eventId = "e1", diaryId = null))
        assertTrue(Notify.watching("diary-d1", eventId = null, diaryId = "d1"))
        // 다른 방의 말, 같은 일정이라도 대화가 아닌 알림, 대화를 안 보고 있을 때는 띄운다
        assertFalse(Notify.watching("comments-e2", eventId = "e1", diaryId = null))
        assertFalse(Notify.watching("event-e1", eventId = "e1", diaryId = null))
        assertFalse(Notify.watching("comments-e1", eventId = null, diaryId = null))
        assertFalse(Notify.watching(null, eventId = null, diaryId = null))
    }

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

    /** AI 가 남긴 기록: 대화에 남긴 말은 대화 묶음, 아침 브리핑·기념일은 제안 묶음 */
    @Test fun aiRecordsFollowTheirGroups() {
        assertEquals("talk", Notify.groupOf("ai_prep"))
        assertEquals("talk", Notify.groupOf("ai_answer"))
        assertEquals("suggest", Notify.groupOf("ai_brief"))
        assertEquals("suggest", Notify.groupOf("ai_ann"))
        val off = json.decodeFromString(MemberPrefs.serializer(), """{"notify":{"suggest":false}}""")
        assertFalse(Notify.wants(off, Notify.groupOf("ai_brief")))
        assertTrue(Notify.wants(off, Notify.groupOf("ai_prep")))
    }
}
