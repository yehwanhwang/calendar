package com.vizney.calendar

import com.vizney.calendar.domain.Marks
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Test

/** 탭 달력에 넣은 날(출근 dates·직접 만든 달력 cals)과 날짜 스티커(days). 옛 모양(dates 만)도 읽는다 */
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

    @Test fun readsOwnCalendars() {
        val m = json.decodeFromString(Marks.serializer(), """{"dates":[],"cals":{"tab-000001":["2026-12-25"]}}""")
        assertEquals(mapOf("tab-000001" to listOf("2026-12-25")), m.cals)
    }
}
