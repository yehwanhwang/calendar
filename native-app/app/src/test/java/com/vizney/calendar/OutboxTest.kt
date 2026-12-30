package com.vizney.calendar

import com.vizney.calendar.domain.JobStore
import com.vizney.calendar.domain.OutJob
import com.vizney.calendar.domain.Outbox
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** 웹 outbox.test.ts 와 같은 규칙 */
class OutboxTest {
    private class Err(val code: String) : Exception(code)
    private class Mem : JobStore {
        val m = linkedMapOf<String, OutJob>()
        override fun all() = m.values.toList()
        override fun put(j: OutJob) { m[j.id] = j }
        override fun del(id: String) { m.remove(id) }
    }

    private fun job(fn: String, key: String = "events:$fn", user: String = "me") = OutJob(Outbox.jobId(), user, fn, JsonObject(emptyMap()), listOf(key))

    private class Box(val store: Mem = Mem()) {
        val log = mutableListOf<String>()
        var answer: suspend (OutJob) -> JsonElement = { JsonNull }
        val sleeps = mutableListOf<Pair<Long, CompletableDeferred<Unit>>>()
        val box = Outbox(
            CoroutineScope(Dispatchers.Unconfined), store,
            run = { answer(it) },
            codeOf = { (it as Err).code },
            done = { j, _, last -> log += "done ${j.fn}${if (last) "" else " (뒤에 또)"}" },
            failed = { j, c -> log += "failed ${j.fn} $c" },
            waiting = { log += if (it) "waiting" else "caught up" },
            pause = { ms -> CompletableDeferred<Unit>().also { d -> sleeps += ms to d }.await() },
        )
        fun wake() = sleeps.removeAt(sleeps.lastIndex).second.complete(Unit)
    }

    @Test fun 차례대로_보내고_같은_줄이_뒤에_또_있으면_알린다() {
        val t = Box()
        val gate = CompletableDeferred<Unit>()
        t.answer = { if (it.fn == "a") gate.await(); JsonNull }
        t.box.add(job("a", "events:1"))
        t.box.add(job("b", "events:1"))
        assertTrue(t.box.busy)
        gate.complete(Unit)
        assertEquals(listOf("done a (뒤에 또)", "done b"), t.log)
        assertTrue(t.store.m.isEmpty())
        assertFalse(t.box.busy)
        assertFalse(t.box.has("events:1"))
    }

    @Test fun 끊기면_기다렸다가_저절로_보낸다() {
        val t = Box()
        t.answer = { throw Err("network") }
        t.box.add(job("a"))
        t.box.add(job("b"))
        assertEquals(listOf("waiting"), t.log)
        assertTrue(t.box.has("events:a"))
        assertEquals(2, t.store.m.size)
        assertFalse(t.box.busy) // 기다리는 동안 위젯은 꺼져도 된다
        t.answer = { JsonNull }
        t.wake()
        assertEquals(listOf("waiting", "done a", "done b", "caught up"), t.log)
    }

    @Test fun 앱이_꺼졌다_켜져도_이어서_보내고_남의_것은_버린다() {
        val store = Mem()
        val t = Box(store)
        t.answer = { throw Err("network") }
        t.box.add(job("a"))
        store.put(job("남의 것", "events:x", "other"))
        val again = Box(store)
        again.box.resume(store.all(), "me")
        assertEquals(listOf("done a"), again.log)
        assertTrue(store.m.isEmpty())
    }

    @Test fun 소용없는_오류는_버리고_서버_오류는_몇_번_해_본다() {
        val t = Box()
        t.answer = { if (it.fn == "a") throw Err("event_gone") else JsonNull }
        t.box.add(job("a"))
        t.box.add(job("b"))
        assertEquals(listOf("failed a event_gone", "done b"), t.log)
        t.answer = { throw Err("server_error") }
        t.box.add(job("c"))
        repeat(5) { t.wake() }
        assertEquals(listOf("waiting", "failed c server_error", "caught up"), t.log.drop(2))
        assertTrue(t.store.m.isEmpty())
    }

    @Test fun 연결되면_기다리지_않고_바로() {
        val t = Box()
        t.answer = { throw Err("timeout") }
        t.box.add(job("a"))
        t.answer = { JsonNull }
        t.box.kick()
        assertTrue("done a" in t.log)
    }

    @Test fun 로그아웃하면_폰에는_남고_답은_쓰지_않는다() {
        val t = Box()
        val gate = CompletableDeferred<Unit>()
        t.answer = { gate.await(); throw Err("not_authenticated") }
        t.box.add(job("a"))
        t.box.forget()
        gate.complete(Unit)
        assertEquals(emptyList<String>(), t.log)
        assertEquals(1, t.store.m.size)
    }

    @Test fun 기다리는_시간() {
        assertEquals(listOf(2_000L, 4_000L, 8_000L, 60_000L), listOf(1, 2, 3, 9).map { Outbox.waitAfter(it) })
        assertTrue(Outbox.jobId(5) < Outbox.jobId(5) && Outbox.jobId(5) < Outbox.jobId(6))
    }
}
