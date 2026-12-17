package com.vizney.calendar

import com.vizney.calendar.ui.Bot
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
}
