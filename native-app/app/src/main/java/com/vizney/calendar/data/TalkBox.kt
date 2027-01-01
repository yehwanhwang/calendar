package com.vizney.calendar.data

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.vizney.calendar.domain.AiChatMsg
import com.vizney.calendar.domain.AiNews
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import java.io.File

/**
 * 대화 탭의 사본(2026-12-31 사용자: "대화탭에 들어가면 처음에 예전 알림 형태로 보였다가 합쳐져서 보기 불편해").
 * AI 와 나눈 말과 상대 소식 정리를 화면 밖에 두어, 탭을 다시 열면 서버 답을 기다리지 않고 지난번 모습 그대로 바로 보인다.
 * 웹은 같은 규칙을 src/lib/talkBox.ts 에 둔다.
 */
object TalkBox {
    @Serializable
    private data class Saved(val userId: String, val chat: List<AiChatMsg> = emptyList(), val news: List<AiNews> = emptyList(), val ready: Boolean? = null)

    private lateinit var file: File
    /** 비울 때마다 올린다. 그 전에 시작한 저장은 버린다 */
    @Volatile private var round = 0
    private var job: Job? = null
    private var saveJob: Job? = null

    val chat = mutableStateListOf<AiChatMsg>()
    val news = mutableStateListOf<AiNews>()
    /** AI 를 부를 수 있는지(aiStatus). 아직 모르면 null */
    var ready by mutableStateOf<Boolean?>(null)
    /** 나눈 말을 한 번이라도 받았는지(사본 포함). 아니면 화면은 옛 카드를 먼저 보이지 않고 잠깐 기다린다 */
    var loaded by mutableStateOf(false)
    /** 상대 소식을 정리하는 중이면 그 기준 시각(aiNews 의 since) */
    var sorting by mutableStateOf<String?>(null)
        private set

    fun init(context: Context) { file = File(context.filesDir, "talk.json") }

    /** 앱을 켤 때 사본을 읽어 둔다(Repo.start) */
    suspend fun open(userId: String) {
        val d = withContext(Dispatchers.IO) {
            runCatching { if (file.exists()) json.decodeFromString(Saved.serializer(), file.readText()).takeIf { it.userId == userId } else null }.getOrNull()
        }
        reset()
        if (d == null) return
        chat.addAll(d.chat)
        news.addAll(d.news)
        ready = d.ready
        loaded = true
    }

    private fun reset() {
        round++
        job?.cancel()
        job = null
        saveJob?.cancel()
        chat.clear()
        news.clear()
        ready = null
        loaded = false
        sorting = null
    }

    fun save() {
        val id = Repo.myId ?: return
        val mine = round
        // 보내는 중이거나 못 보낸 말은 앱이 켜져 있는 동안만
        val d = Saved(id, chat.filter { !it.sending && it.failed == null }, news.toList(), ready)
        saveJob?.cancel()
        saveJob = Repo.scope.launch(Dispatchers.IO) {
            runCatching {
                val tmp = File(file.path + ".tmp")
                tmp.writeText(json.encodeToString(Saved.serializer(), d))
                if (mine == round) tmp.renameTo(file) else tmp.delete()
            }
        }
    }

    /** 상대 소식 정리. 정리하는 동안 탭을 나갔다 와도 두 번 부르지 않고, 기준 시각도 처음 것을 쓴다 */
    suspend fun sort(since: String, call: suspend (String) -> List<AiNews>?) {
        val cur = job?.takeIf { it.isActive } ?: run {
            sorting = since
            Repo.scope.launch {
                val got = try { call(since) } catch (e: CancellationException) { throw e } catch (e: Exception) { null }
                if (got != null && got != news.toList()) { news.clear(); news.addAll(got) }
                sorting = null
                save()
            }.also { job = it }
        }
        cur.join()
    }

    /** 로그아웃·연결 해제: 사본도 지운다 */
    fun clear() {
        reset()
        AskDraft.clear()
        file.delete()
    }
}
