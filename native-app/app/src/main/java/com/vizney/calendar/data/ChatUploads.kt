package com.vizney.calendar.data

import android.content.Context
import android.net.Uri
import com.vizney.calendar.domain.Dates
import com.vizney.calendar.domain.DiaryPhoto
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * 일정 대화에 사진 보내기. 고르면 바로 올리기 시작하고, 다 올리면 사진 말 하나로 보낸다.
 * 화면을 나가도 앱 안에서 계속 올린다. 올리는 동안은 말풍선 자리에 고른 사진을 흐리게 보여 준다.
 */
object ChatUploads {
    const val MAX = 10

    data class Sending(val key: String, val eventId: String, val uris: List<Uri>, val done: Int = 0)

    private val _sending = MutableStateFlow<List<Sending>>(emptyList())
    val sending: StateFlow<List<Sending>> = _sending

    fun send(context: Context, eventId: String, uris: List<Uri>, body: String = "") {
        if (uris.isEmpty()) return
        val app = context.applicationContext
        val job = Sending(Dates.newId(), eventId, uris.take(MAX))
        _sending.update { it + job }
        Repo.scope.launch {
            val out = ArrayList<DiaryPhoto>()
            try {
                for (uri in job.uris) {
                    val prep = Photos.prepareChat(app, uri)
                    if (prep == null) { Repo.emitError("사진 한 장을 읽지 못해 뺐어요."); continue }
                    val (f, t) = Repo.uploadPhoto(Photos.b64(prep.full), Photos.b64(prep.thumb), Dates.today())
                    Photos.remember(f, prep.full)
                    Photos.remember(t, prep.thumb)
                    out.add(DiaryPhoto(f, t, prep.width, prep.height))
                    _sending.update { list -> list.map { if (it.key == job.key) it.copy(done = out.size) else it } }
                }
                if (out.isNotEmpty() || body.isNotBlank()) Repo.addComment(eventId, body.trim(), out)
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                // 다 못 올렸어도 올린 사진은 보낸다
                if (out.isNotEmpty()) Repo.addComment(eventId, body.trim(), out)
                Repo.emitError((e.message ?: "사진을 올리지 못했어요.") + " 다시 해 주세요.")
            } finally {
                _sending.update { list -> list.filterNot { it.key == job.key } }
            }
        }
    }
}
