package com.vizney.calendar

import com.vizney.calendar.domain.Avatar
import com.vizney.calendar.domain.BotPrefs
import com.vizney.calendar.domain.BotProfile
import com.vizney.calendar.domain.Member
import com.vizney.calendar.domain.MemberPrefs
import com.vizney.calendar.ui.Bot
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** 일정 대화 AI 가 읽을 말: 웹 src/lib/bot.ts 와 같은 기준 */
class BotTest {
    @Test
    fun worthReading() {
        assertTrue(Bot.worthReading("정상에 눈 쌓였을까?"))
        assertFalse(Bot.worthReading("ㅋㅋㅋ"))
        assertFalse(Bot.worthReading("👍👍👍👍"))
        assertFalse(Bot.worthReading("ㅇㅋ"))
    }

    @Test
    fun profileTakesLatest() {
        assertEquals(BotProfile("", null), BotProfile.of(listOf(Member("a", "a"), Member("b", "b"))))
        val a = Member("a", "a", prefs = MemberPrefs(bot = BotPrefs("쿠키", null, "2026-12-17T01:00:00Z")))
        val b = Member("b", "b", prefs = MemberPrefs(bot = BotPrefs(" 로봇 ", Avatar("f1", "t1"), "2026-12-17T02:00:00Z")))
        assertEquals(BotProfile("로봇", Avatar("f1", "t1")), BotProfile.of(listOf(a, b)))
        assertEquals("아이젠 · 장갑", Bot.itemsLine(listOf("아이젠", "장갑")))
    }
}
