package com.vizney.calendar.data

import android.content.Context
import android.net.Uri
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.ui.graphics.ImageBitmap
import com.vizney.calendar.domain.AiAttach
import com.vizney.calendar.domain.AiAttached
import com.vizney.calendar.domain.AiClip
import com.vizney.calendar.domain.Dates
import com.vizney.calendar.domain.PdfFile
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch

/**
 * 대화 탭에서 AI 에게 보낼 사진·동영상·PDF. 일정 방 대화와 달리 바로 보내지 않고 입력 칸 위에 모아 두었다가 부탁하는 말과 함께 보낸다.
 * 고르면 바로 올리기 시작하고, 빼면 올린 것을 치운다. 다른 탭에 갔다 와도 남아 있다(앱을 끄면 사라지고 서버가 나중에 치운다).
 * 웹은 같은 것을 src/components/AiAttach.tsx 에 둔다.
 */
object AskDraft {
    enum class Kind { Photo, Video, Pdf }

    data class Item(
        val key: String, val kind: Kind,
        val uri: Uri? = null, val poster: ImageBitmap? = null,
        val name: String = "", val size: Long = 0, val ms: Long = 0,
        /** 다 올린 것. 아직이면 올리는 중 */
        val done: AiAttached? = null,
    )

    val items = mutableStateListOf<Item>()
    val busy: Boolean get() = items.any { it.done == null }

    /** 사진·동영상 고르기에서 고른 순서대로 */
    fun addMedia(context: Context, uris: List<Uri>) {
        val app = context.applicationContext
        val (videos, photos) = uris.partition { app.contentResolver.getType(it).orEmpty().startsWith("video/") }
        val room = (AiAttach.PHOTOS - items.count { it.kind == Kind.Photo }).coerceAtLeast(0)
        if (photos.size > room) Repo.emitError("사진은 한 번에 ${AiAttach.PHOTOS}장까지 보내요.")
        for (uri in photos.take(room)) start(Item(Dates.newId(), Kind.Photo, uri = uri), { PhotoUploads.failedText(1, it) }) {
            val photo = PhotoUploads.put { Photos.prepareChat(app, uri) } ?: throw ChatPdfs.Refused("사진을 읽지 못해 뺐어요.")
            AiAttached(photos = listOf(photo))
        }
        if (videos.isEmpty()) return
        val have = items.any { it.kind == Kind.Video }
        if (have || videos.size > 1) Repo.emitError("동영상은 한 번에 하나만 보내요.")
        if (have) return
        val item = Item(Dates.newId(), Kind.Video)
        start(item, { "동영상 장면을 올리지 못했어요. 다시 해 주세요." }) {
            val (ms, scenes) = ChatVideos.scenes(app, videos.first())
            patch(item.key) { it.copy(ms = ms, poster = Photos.decode(scenes.first().thumb)) }
            val up = coroutineScope { scenes.map { s -> async { PhotoUploads.put { s } } }.awaitAll() }
            AiAttached(clip = AiClip(ms, up.filterNotNull()))
        }
    }

    fun addPdfs(context: Context, uris: List<Uri>) {
        val app = context.applicationContext
        val room = (AiAttach.PDFS - items.count { it.kind == Kind.Pdf }).coerceAtLeast(0)
        if (uris.size > room) Repo.emitError("PDF는 한 번에 ${AiAttach.PDFS}개까지 보내요.")
        for (uri in uris.take(room)) {
            val item = Item(Dates.newId(), Kind.Pdf, name = "PDF")
            start(item, { "PDF를 올리지 못했어요. 다시 해 주세요." }) {
                val file = ChatPdfs.upload(app, uri) { name, size ->
                    if (items.filter { it.kind == Kind.Pdf && it.key != item.key }.sumOf { it.size } + size > AiAttach.PDF_BYTES)
                        throw ChatPdfs.Refused("AI에게는 PDF를 모두 합쳐 ${PdfFile.size(AiAttach.PDF_BYTES)}까지 보낼 수 있어요.")
                    patch(item.key) { it.copy(name = name, size = size) }
                }
                AiAttached(files = listOf(file))
            }
        }
    }

    private fun patch(key: String, change: (Item) -> Item) {
        val i = items.indexOfFirst { it.key == key }
        if (i >= 0) items[i] = change(items[i])
    }

    private fun start(item: Item, failed: (Exception) -> String, upload: suspend () -> AiAttached) {
        items.add(item)
        Repo.scope.launch {
            try {
                val done = upload()
                // 올리는 사이 뺐으면 치운다
                if (items.any { it.key == item.key }) patch(item.key) { it.copy(done = done) } else Repo.dropPhotos(done.ids)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                if (items.removeAll { it.key == item.key }) Repo.emitError(if (e is ChatPdfs.Refused) e.message!! else failed(e))
            }
        }
    }

    fun remove(key: String) {
        val item = items.firstOrNull { it.key == key } ?: return
        items.remove(item)
        item.done?.let { Repo.scope.launch { Repo.dropPhotos(it.ids) } }
    }

    /** 보낼 것을 꺼내고 비운다(올린 파일은 그대로 둔다) */
    fun take(): AiAttached {
        val out = items.mapNotNull { it.done }.fold(AiAttached()) { a, b -> a + b }
        items.clear()
        return out
    }

    /** 로그아웃·연결 해제 */
    fun clear() = items.clear()
}
