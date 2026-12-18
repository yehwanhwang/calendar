package com.vizney.calendar

import com.vizney.calendar.domain.ChatRun
import com.vizney.calendar.domain.Comment
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** 일정 대화 말 묶기: 웹 src/lib/chatRun.test.ts 와 같은 경우 */
class ChatRunTest {
    private fun at(h: Int) = "2026-12-17T%02d:00:00.000Z".format(h)
    private fun c(author: String?, h: Int, bot: Boolean = false, name: String? = null) =
        Comment(id = "$author$h", eventId = "e", authorId = author, authorName = name, createdAt = at(h), bot = bot)

    @Test
    fun runs() {
        assertFalse(ChatRun.sameRun(null, c("a", 1)))
        assertTrue(ChatRun.sameRun(c("a", 1), c("a", 2)))
        assertFalse(ChatRun.sameRun(c("b", 1), c("a", 2)))
        assertTrue(ChatRun.sameRun(c(null, 1, bot = true), c(null, 2, bot = true)))
        assertFalse(ChatRun.sameRun(c("a", 1), c(null, 2, bot = true)))
        assertFalse(ChatRun.sameRun(c(null, 1, bot = true), c("a", 2)))
        // 12-17 14:00Z = 23시 KST, 16:00Z = 다음 날 1시 KST
        assertFalse(ChatRun.sameRun(c("a", 14), c("a", 16)))
        assertTrue(ChatRun.sameRun(c("a", 1), c("a", 14)))
        assertFalse(ChatRun.sameRun(c(null, 1, name = "예환"), c(null, 2, name = "지우")))
    }
}
