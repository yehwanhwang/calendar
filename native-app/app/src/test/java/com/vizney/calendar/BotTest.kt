package com.vizney.calendar

import com.vizney.calendar.ui.Bot
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** 물음 아래 AI 한 줄: 웹 src/lib/bot.ts 와 같은 기준 */
class BotTest {
    @Test
    fun worthReading() {
        assertTrue(Bot.worthReading("정상에 눈 쌓였을까?"))
        assertFalse(Bot.worthReading("ㅋㅋㅋ"))
        assertFalse(Bot.worthReading("👍👍👍👍"))
        assertFalse(Bot.worthReading("ㅇㅋ"))
    }

    @Test
    fun noteLineIsFirstSentence() {
        assertEquals("그날 해는 오후 5시 20분쯤 져요.", Bot.noteLine("그날 해는 오후 5시 20분쯤 져요. 산속은 4시 반이면 어둑해져요."))
        assertEquals("눈이 남아 있어요", Bot.noteLine("눈이 남아 있어요 바람도 세요"))
        assertEquals("한 줄", Bot.noteLine("한 줄"))
    }
}
