package com.vizney.calendar

import com.vizney.calendar.domain.Uploads
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Test

/** 웹 uploads.test.ts 와 같은 규칙 */
class UploadsTest {
    private class Err(val code: String) : Exception(code)
    private val codeOf = { e: Exception -> (e as? Err)?.code }

    @Test fun 끊긴_것은_다시_한다() = runBlocking {
        var n = 0
        val out = Uploads.withRetry(codeOf, listOf(0L, 0L)) { if (++n < 3) throw Err("network") else "ok" }
        assertEquals("ok", out)
        assertEquals(3, n)
    }

    @Test fun 다시_해도_소용없으면_바로_알린다() = runBlocking {
        var n = 0
        val code = try {
            Uploads.withRetry<String>(codeOf, listOf(0L, 0L)) { n++; throw Err("bad_input") }
        } catch (e: Err) { e.code }
        assertEquals("bad_input", code)
        assertEquals(1, n)
    }

    @Test fun 안내_문구() {
        assertEquals("사진 2장을 못 올렸어요. 연결이 자꾸 끊겨요.", Uploads.failedText(2, "network", "x"))
        assertEquals("사진 1장을 못 올렸어요. 로그인이 풀렸어요.", Uploads.failedText(1, "not_authenticated", "로그인이 풀렸어요."))
    }
}
