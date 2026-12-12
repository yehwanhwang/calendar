package com.vizney.calendar

import com.vizney.calendar.domain.Marks
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Test

/** 날짜 이모지: 새 모양(days)과 옛 모양(dates 만)을 모두 읽는다 */
class MarksTest {
    private val json = Json { ignoreUnknownKeys = true }

    @Test fun readsPerDateEmoji() {
        val m = json.decodeFromString(Marks.serializer(), """{"name":"출근","work":true,"emoji":"💼","days":{"2026-12-15":"💼","2026-12-16":"🏃"},"dates":["2026-12-15"]}""")
        assertEquals(mapOf("2026-12-15" to "💼", "2026-12-16" to "🏃"), m.dayMap)
    }

    @Test fun oldDatesBecomeWorkEmoji() {
        val m = json.decodeFromString(Marks.serializer(), """{"name":"출근","work":true,"dates":["2026-12-15","2026-12-17"]}""")
        assertEquals("💼", m.emoji)
        assertEquals(mapOf("2026-12-15" to "💼", "2026-12-17" to "💼"), m.dayMap)
    }
}
