package com.vizney.calendar

import com.vizney.calendar.domain.Marks
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Test

/** 달력 표시: 밑줄 친 날(dates)과 날짜 스티커(days). 옛 모양(dates 만)도 읽는다 */
class MarksTest {
    private val json = Json { ignoreUnknownKeys = true }

    @Test fun readsUnderlinesAndStickers() {
        val m = json.decodeFromString(Marks.serializer(), """{"name":"출근","work":true,"dates":["2026-12-15"],"days":{"2026-12-15":["🍞"],"2026-12-16":["🏃","❤️"]}}""")
        assertEquals(listOf("2026-12-15"), m.dates)
        assertEquals(mapOf("2026-12-15" to listOf("🍞"), "2026-12-16" to listOf("🏃", "❤️")), m.days)
    }

    @Test fun oldShapeHasNoStickers() {
        val m = json.decodeFromString(Marks.serializer(), """{"name":"출근","work":true,"dates":["2026-12-15","2026-12-17"]}""")
        assertEquals(listOf("2026-12-15", "2026-12-17"), m.dates)
        assertEquals(emptyMap<String, List<String>>(), m.days)
    }
}
