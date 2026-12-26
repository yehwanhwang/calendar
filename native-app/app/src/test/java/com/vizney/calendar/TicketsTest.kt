package com.vizney.calendar

import com.vizney.calendar.domain.Ticket
import com.vizney.calendar.domain.Tickets
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

/** 웹 tickets.test.ts 와 같은 규칙 */
class TicketsTest {
    private var now = 1000L
    private var made = 0
    private var asked = 0
    private fun box(answer: (Int) -> List<Ticket> = { n -> List(n) { Ticket("t${++made}", "u") } }) = Tickets({ now }) { asked++; answer(it) }

    @Test fun 여럿이_꺼내도_한_번만_받고_서로_다른_것을_준다() = runBlocking {
        val b = box()
        val got = (1..6).map { async { b.take() } }.awaitAll()
        assertEquals(6, got.mapNotNull { it?.id }.toSet().size)
        assertEquals(1, asked)
        b.fill() // 6개 남아 아직 넉넉하다
        assertEquals(1, asked)
        repeat(3) { b.take() }
        b.fill()
        assertEquals(2, asked)
    }

    @Test fun 오래된_것은_버린다() = runBlocking {
        val b = box()
        b.fill()
        now += Tickets.TTL
        assertEquals("t${Tickets.ASK + 1}", b.take()?.id)
    }

    @Test fun 못_준다고_하면_한동안_묻지_않고_실패하면_잠깐만_쉰다() = runBlocking {
        val none = box { emptyList() }
        assertNull(none.take())
        now += Tickets.OFF_LONG - 1
        assertNull(none.take())
        assertEquals(1, asked)
        now += 1
        assertNull(none.take())
        assertEquals(2, asked)

        val b = box()
        b.take()
        b.failed()
        assertNull(b.take())
        now += Tickets.OFF_SHORT
        assertNotNull(b.take())

        assertNull(box { throw IllegalStateException("x") }.take())
    }
}
