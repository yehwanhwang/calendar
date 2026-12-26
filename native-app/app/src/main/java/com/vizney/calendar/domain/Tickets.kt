package com.vizney.calendar.domain

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** 서울 올리기 주소 하나. url 로 JPEG 을 PUT 하면 파일 id 가 된다 */
data class Ticket(val id: String, val url: String)

/**
 * 서울 올리기 주소 모아 두기(웹 source/src/lib/tickets.ts 와 같은 규칙).
 * 사진은 가까운 서울(서버 server/seoul.js 가 준 주소)로 올리고, 못 쓰면 지금 길(POST /photo)로 올린다.
 * 주소를 받아 오는 데 미국까지 한 번 다녀와야 해서, 고르기 전에 미리 여러 개 받아 둔다.
 */
class Tickets(private val now: () -> Long = System::currentTimeMillis, private val ask: suspend (n: Int) -> List<Ticket>) {
    private class Held(val ticket: Ticket, val at: Long)

    private val have = ArrayDeque<Held>()
    private var offUntil = 0L
    private var round = 0
    private val asking = Mutex()

    /** 하나 꺼낸다. 지금 서울을 쓸 수 없으면 null */
    suspend fun take(): Ticket? {
        while (true) {
            synchronized(this) {
                if (now() < offUntil) return null
                prune()
                have.removeFirstOrNull()?.let { return it.ticket }
            }
            fill(1)
        }
    }

    /** 적게 남았으면 더 받아 둔다. 여럿이 불러도 한 번만 받는다 */
    suspend fun fill(want: Int = LOW) {
        asking.withLock {
            val at = now()
            val mine = begin(want, at) ?: return
            val got = try {
                ask(ASK)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                null
            }
            end(mine, at, got)
        }
    }

    /** 받아야 하면 몇 번째 묶음인지, 아직 넉넉하거나 쉬는 중이면 null */
    @Synchronized
    private fun begin(want: Int, at: Long): Int? {
        prune()
        return if (have.size >= want || at < offUntil) null else round
    }

    @Synchronized
    private fun end(mine: Int, at: Long, got: List<Ticket>?) {
        if (mine != round) return
        if (got == null) offUntil = now() + OFF_SHORT
        else if (got.isEmpty()) offUntil = now() + OFF_LONG
        else got.forEach { have.addLast(Held(it, at)) }
    }

    /** 올리다 실패했다: 잠깐 지금 길로 */
    @Synchronized
    fun failed() {
        offUntil = maxOf(offUntil, now() + OFF_SHORT)
    }

    /** 로그아웃·다른 캘린더로 옮김: 앞의 것과 섞이지 않게 */
    @Synchronized
    fun clear() {
        have.clear()
        offUntil = 0L
        round++
    }

    private fun prune() {
        while (have.isNotEmpty() && now() - have.first().at >= TTL) have.removeFirst()
    }

    companion object {
        /** 한 번에 받는 수(사진 6장치: 큰 것·작은 것) */
        const val ASK = 12

        /** 이보다 적게 남으면 미리 더 받는다 */
        const val LOW = 4

        /** 주소는 두 시간 동안 쓸 수 있다. 넉넉히 남기고 버린다 */
        const val TTL = 90 * 60_000L

        /** 서버가 못 준다고 했을 때(설정 없음·멈춤) / 올리다 실패했을 때 쉬는 시간 */
        const val OFF_LONG = 10 * 60_000L
        const val OFF_SHORT = 60_000L
    }
}
