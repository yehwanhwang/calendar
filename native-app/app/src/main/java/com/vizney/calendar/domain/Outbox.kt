package com.vizney.calendar.domain

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

/** 서버로 보낼 저장 하나. id 는 넣은 순서대로 커진다 */
@Serializable
data class OutJob(
    val id: String,
    val userId: String,
    val fn: String,
    val p: JsonObject,
    /** 이 저장이 바꾸는 줄('events:…'). 보내는 동안 서버 사본이 덮지 않는다 */
    val keys: List<String>,
)

interface JobStore {
    fun all(): List<OutJob>
    fun put(j: OutJob)
    fun del(id: String)
}

/**
 * 서버로 보낼 저장을 줄 세워 두는 곳(웹 src/lib/outbox.ts 와 같은 규칙).
 * 인터넷이 끊겨도 버리지 않는다: 폰에 적어 두고 연결되면 차례대로 보낸다. 앱이 꺼져도 다음에 이어서 보낸다.
 * 다시 보내도 괜찮은 것은 서버가 맡는다(같은 id·base·on). 한 스레드(scope)에서만 부른다.
 */
class Outbox(
    private val scope: CoroutineScope,
    private val store: JobStore,
    private val run: suspend (OutJob) -> JsonElement,
    private val codeOf: (Exception) -> String,
    /** last = 같은 줄을 바꾸는 저장이 뒤에 없다(답으로 사본을 바꿔도 된다) */
    private val done: (OutJob, JsonElement, Boolean) -> Unit,
    private val failed: (OutJob, String) -> Unit,
    /** 기다리기 시작했다(true) / 밀린 것을 다 보냈다(false) */
    private val waiting: (Boolean) -> Unit = {},
    private val pause: suspend (Long) -> Unit = { delay(it) },
) {
    private val queue = ArrayList<OutJob>()
    private val keys = HashMap<String, Int>()
    private var running: Job? = null
    private var timer: Job? = null
    private var tries = 0
    private var late = false

    fun has(key: String) = keys.containsKey(key)
    val size get() = queue.size
    /** 지금 보내는 중인지. 연결을 기다리는 동안은 아니다 */
    val busy get() = running != null

    fun add(j: OutJob) {
        store.put(j)
        push(j)
        drain()
    }

    /** 지난번에 못 보낸 것(이 사람 것만)을 이어서 */
    fun resume(jobs: List<OutJob>, userId: String) {
        val have = queue.mapTo(HashSet()) { it.id }
        // 읽는 사이 새로 넣은 것보다 앞에 둔다
        val old = jobs.sortedBy { it.id }.filter { j ->
            if (j.userId != userId) store.del(j.id)
            j.userId == userId && j.id !in have
        }
        queue.addAll(0, old)
        old.forEach { j -> j.keys.forEach { keys[it] = (keys[it] ?: 0) + 1 } }
        drain()
    }

    /** 인터넷이 다시 연결됐다: 기다리지 않고 바로 */
    fun kick() {
        if (queue.isEmpty()) return
        stopTimer()
        drain()
    }

    /** 다 보냈거나, 못 보내 기다리기 시작할 때까지 */
    suspend fun idle() {
        while (true) (running ?: return).join()
    }

    fun clear() {
        queue.forEach { store.del(it.id) }
        forget()
    }

    /** 화면에서만 내려놓는다(다시 로그인하면 resume 이 이어서 보낸다) */
    fun forget() {
        stopTimer()
        queue.clear()
        keys.clear()
        tries = 0
        late = false
    }

    private fun stopTimer() {
        timer?.cancel()
        timer = null
    }

    private fun push(j: OutJob) {
        queue += j
        j.keys.forEach { keys[it] = (keys[it] ?: 0) + 1 }
    }

    private fun drop(j: OutJob) {
        store.del(j.id)
        if (!queue.remove(j)) return
        for (k in j.keys) {
            val n = (keys[k] ?: 1) - 1
            if (n <= 0) keys.remove(k) else keys[k] = n
        }
    }

    private fun drain() {
        if (running != null || timer != null || queue.isEmpty()) return
        val job = scope.launch(start = kotlinx.coroutines.CoroutineStart.LAZY) {
            try {
                loop()
            } finally {
                running = null
            }
            drain() // 다 비운 순간에 새로 들어온 것
        }
        running = job
        job.start()
    }

    private suspend fun loop() {
        while (queue.isNotEmpty()) {
            val j = queue.first()
            val data = try {
                run(j)
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                if (j !in queue) return
                val code = codeOf(e)
                tries++
                if (code in SOON && !(code == "server_error" && tries >= SERVER_TRIES)) {
                    if (!late) { late = true; waiting(true) }
                    val ms = waitAfter(tries)
                    timer = scope.launch {
                        pause(ms)
                        timer = null
                        drain()
                    }
                    return
                }
                drop(j)
                tries = 0
                failed(j, code)
                continue
            }
            val last = j.keys.all { (keys[it] ?: 0) <= 1 }
            val mine = j in queue // 보내는 사이 로그아웃했으면 답을 쓰지 않는다
            drop(j)
            tries = 0
            if (mine) done(j, data, last)
        }
        if (late) { late = false; waiting(false) }
    }

    companion object {
        /** 잠깐 안 되는 것: 그대로 두고 조금 뒤 다시 보낸다. 나머지 오류는 다시 보내도 같아서 버리고 알린다 */
        private val SOON = setOf("network", "timeout", "too_many_requests", "server_error", "server_not_ready")
        /** 서버가 이 저장만 계속 못 받을 때 뒤의 것까지 막히지 않게 */
        private const val SERVER_TRIES = 6

        fun waitAfter(tries: Int): Long = minOf(60_000L, 2_000L shl (tries - 1).coerceIn(0, 10))

        private var seq = 0
        /** 시각 + 순번: 이름순 = 넣은 순서 */
        fun jobId(now: Long = System.currentTimeMillis()): String = "%015d-%05d-%s".format(now, seq++ % 100_000, java.util.UUID.randomUUID().toString().take(6))
    }
}
