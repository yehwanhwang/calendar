package com.vizney.calendar.data

import android.content.Context
import android.net.Uri
import com.vizney.calendar.domain.DiaryPhoto
import com.vizney.calendar.domain.Uploads
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.async
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit

/** 고른 사진을 여러 장 나란히 올린다. 줄이기는 둘씩(메모리), 보내기는 셋씩. 먼저 고른 것부터 시작한다. */
object PhotoUploads {
    private val inFlight = Semaphore(5)
    private val preparing = Semaphore(2)
    private val sending = Semaphore(3)

    /** 한 장을 줄여서 올린다. 읽을 수 없는 사진이면 null */
    suspend fun put(prepare: suspend () -> Photos.Prepared?): DiaryPhoto? = inFlight.withPermit {
        val prep = preparing.withPermit { prepare() } ?: return@withPermit null
        val (f, t) = sending.withPermit { Repo.uploadPhoto(prep.full, prep.thumb) }
        DiaryPhoto(f, t, prep.width, prep.height)
    }

    fun failedText(count: Int, e: Throwable?): String = Uploads.failedText(count, (e as? ApiError)?.code, e?.message)
}

/** 일기에 고른 사진 한 장. 고르자마자 올리기 시작해, 글을 쓰는 동안 다 올라간다. */
class PhotoUp(context: Context, private val uri: Uri) {
    private val app = context.applicationContext
    private var job: Deferred<DiaryPhoto?> = start()

    private fun start(): Deferred<DiaryPhoto?> = Repo.scope.async { PhotoUploads.put { Photos.prepare(app, uri) } }

    /** 다 올라가기를 기다린다. 앞서 실패했으면 한 번 더 올린다. 읽을 수 없는 사진이면 null */
    suspend fun finish(): DiaryPhoto? = try {
        job.await()
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        job = start()
        job.await()
    }

    /** 안 쓰게 됐다(뺐거나 쓰기를 그만뒀다): 멈추고, 이미 올라갔으면 서버에서 치운다 */
    fun discard() {
        val old = job
        old.cancel()
        Repo.scope.launch {
            runCatching { old.await() }.getOrNull()?.let { Repo.dropPhotos(listOf(it.f, it.t)) }
        }
    }
}
