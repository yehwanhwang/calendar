package com.vizney.calendar.data

import android.content.Context
import android.net.Uri
import com.vizney.calendar.domain.Dates
import com.vizney.calendar.domain.DiaryPhoto
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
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
            try {
                // 여러 장을 나란히 올리고, 보낼 때는 고른 순서대로(awaitAll 은 순서를 지킨다)
                val results = coroutineScope {
                    job.uris.map { uri ->
                        async {
                            try {
                                val photo = PhotoUploads.put { Photos.prepareChat(app, uri) }
                                if (photo != null) _sending.update { list -> list.map { if (it.key == job.key) it.copy(done = it.done + 1) else it } }
                                Result.success(photo)
                            } catch (e: CancellationException) {
                                throw e
                            } catch (e: Exception) {
                                Result.failure<DiaryPhoto?>(e)
                            }
                        }
                    }.awaitAll()
                }
                // 다 못 올렸어도 올린 사진은 보낸다
                val out = results.mapNotNull { it.getOrNull() }
                if (out.isNotEmpty() || body.isNotBlank()) Repo.addComment(eventId, body.trim(), out)
                val failed = results.filter { it.isFailure }
                val unread = results.count { it.isSuccess && it.getOrNull() == null }
                if (failed.isNotEmpty()) Repo.emitError(PhotoUploads.failedText(failed.size, failed.first().exceptionOrNull()) + " 그 사진만 다시 보내 주세요.")
                else if (unread > 0) Repo.emitError("사진 ${unread}장을 읽지 못해 뺐어요.")
            } finally {
                _sending.update { list -> list.filterNot { it.key == job.key } }
            }
        }
    }
}
