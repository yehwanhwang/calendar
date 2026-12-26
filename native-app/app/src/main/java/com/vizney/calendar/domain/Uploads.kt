package com.vizney.calendar.domain

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay

/** 사진 올리기의 공통 규칙(웹 source/src/lib/uploads.ts 와 같게): 잠깐 끊긴 것은 알아서 다시, 안내 문구 */
object Uploads {
    /** 끊겼을 때 다시 해 보기 전에 쉬는 시간 */
    val WAITS = listOf(800L, 2500L)

    /** 다시 하면 될 수도 있는 오류 */
    fun canRetry(code: String?): Boolean = code == "network" || code == "server_error" || code == "too_many_requests"

    suspend fun <T> withRetry(codeOf: (Exception) -> String?, waits: List<Long> = WAITS, run: suspend () -> T): T {
        var i = 0
        while (true) {
            try {
                return run()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                if (i >= waits.size || !canRetry(codeOf(e))) throw e
                delay(waits[i++])
            }
        }
    }

    /** 몇 장이 안 올라갔을 때 보여 줄 말. 이유가 연결 말고 따로 있으면 그것을. */
    fun failedText(count: Int, code: String?, message: String?): String {
        val why = if (code != null && !canRetry(code) && !message.isNullOrBlank()) message else "연결이 자꾸 끊겨요."
        return "사진 ${count}장을 못 올렸어요. $why"
    }
}
