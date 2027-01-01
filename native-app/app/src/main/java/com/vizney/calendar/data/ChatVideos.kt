package com.vizney.calendar.data

import android.content.Context
import android.graphics.Bitmap
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import androidx.annotation.OptIn
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.media3.common.Effect
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.Presentation
import androidx.media3.transformer.Composition
import androidx.media3.transformer.DefaultEncoderFactory
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.ProgressHolder
import androidx.media3.transformer.Transformer
import androidx.media3.transformer.VideoEncoderSettings
import com.vizney.calendar.domain.AiAttach
import com.vizney.calendar.domain.Dates
import com.vizney.calendar.domain.DiaryPhoto
import com.vizney.calendar.domain.VideoFile
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.File
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * 일정 대화에 동영상 보내기. 고르면 첫 장면을 뽑고, 720p 로 줄여서, 조각내어 올린 뒤 하나마다 말 하나로 보낸다.
 * 무거운 일이라 여러 개를 골라도 하나씩 차례로 한다. 화면을 나가도 앱 안에서 계속한다.
 */
object ChatVideos {
    data class Sending(
        val key: String, val eventId: String,
        val poster: ImageBitmap? = null, val ratio: Float = 1f,
        /** 줄이는 중(아니면 올리는 중) */
        val shrinking: Boolean = true, val progress: Float = 0f,
    )

    private val _sending = MutableStateFlow<List<Sending>>(emptyList())
    val sending: StateFlow<List<Sending>> = _sending
    private val oneByOne = Mutex()

    private class Refused(message: String) : Exception(message)
    private class Info(val ms: Long, val w: Int, val h: Int, val size: Long, val type: String?, val h264: Boolean, val poster: Bitmap)

    fun send(context: Context, eventId: String, uris: List<Uri>) {
        if (uris.isEmpty()) return
        val app = context.applicationContext
        if (uris.size > VideoFile.PER_PICK) Repo.emitError("동영상은 한 번에 ${VideoFile.PER_PICK}개까지 보내요.")
        // 앱이 꺼지면서 남은 예전 임시 파일을 치운다
        if (_sending.value.isEmpty()) dir(app).deleteRecursively()
        val jobs = uris.take(VideoFile.PER_PICK).map { Sending(Dates.newId(), eventId) to it }
        _sending.update { list -> list + jobs.map { it.first } }
        for ((job, uri) in jobs) Repo.scope.launch {
            val tmp = File(dir(app).apply { mkdirs() }, "${job.key}.mp4")
            val made = mutableListOf<String>()
            try {
                oneByOne.withLock { put(app, job.key, eventId, uri, tmp, made) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                if (made.isNotEmpty()) Repo.scope.launch { Repo.dropPhotos(made) }
                Repo.emitError(if (e is Refused || e is ApiError) e.message!! else "동영상을 올리지 못했어요. 다시 해 주세요.")
            } finally {
                tmp.delete()
                _sending.update { list -> list.filterNot { it.key == job.key } }
            }
        }
    }

    private fun dir(app: Context) = File(app.cacheDir, "video")

    private fun patch(key: String, change: (Sending) -> Sending) = _sending.update { list -> list.map { if (it.key == key) change(it) else it } }

    private suspend fun put(app: Context, key: String, eventId: String, uri: Uri, tmp: File, made: MutableList<String>) {
        val info = withContext(Dispatchers.IO) { read(app, uri) }
        val w = info.poster.width
        val h = info.poster.height
        val small = withContext(Dispatchers.Default) { scaled(info.poster, 720) }
        patch(key) { it.copy(poster = small.asImageBitmap(), ratio = w.toFloat() / h) }

        prepare(app, uri, info, tmp) { done -> patch(key) { it.copy(progress = done) } }

        patch(key) { it.copy(shrinking = false, progress = 0f) }
        val (full, thumb) = withContext(Dispatchers.Default) { jpeg(scaled(info.poster, 1280), 88) to jpeg(small, 82) }
        val (f, t) = Repo.uploadPhoto(full, thumb)
        made += listOf(f, t)
        val up = Repo.uploadVideo(tmp) { done -> patch(key) { it.copy(progress = done) } }
        made += up.id
        Repo.addComment(eventId, "", listOf(DiaryPhoto(f, t, w, h)), video = up.copy(ms = info.ms))
    }

    /** 올릴 파일을 tmp 에 만든다: 이미 작으면 그대로, 아니면 줄여서. 줄이지 못하는 폰·형식이면 원본을 그대로 올려 본다 */
    private suspend fun prepare(app: Context, uri: Uri, info: Info, tmp: File, onProgress: (Float) -> Unit) {
        if (VideoFile.small(info.type, info.h264, info.w, info.h, info.size, info.ms)) return copy(app, uri, tmp)
        val bitrate = VideoFile.bitrate(info.ms) ?: throw Refused("동영상은 ${VideoFile.MAX_MINUTES}분까지 올릴 수 있어요.")
        val shrunk = try {
            shrink(app, uri, info, bitrate, tmp, onProgress)
            tmp.length() in 1..VideoFile.MAX
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            false
        }
        if (shrunk) return
        tmp.delete()
        if (info.type == null) throw Refused("이 동영상은 올릴 수 없는 형식이에요.")
        copy(app, uri, tmp)
    }

    /** Transformer 는 만들고 부르는 스레드가 같아야 해서 메인에서 부른다(실제 일은 제 스레드에서 한다) */
    @OptIn(UnstableApi::class)
    private suspend fun shrink(app: Context, uri: Uri, info: Info, bitrate: Int, out: File, onProgress: (Float) -> Unit) = withContext(Dispatchers.Main) {
        val done = CompletableDeferred<Unit>()
        val transformer = Transformer.Builder(app)
            .setVideoMimeType(MimeTypes.VIDEO_H264)
            .setAudioMimeType(MimeTypes.AUDIO_AAC)
            .setEncoderFactory(
                DefaultEncoderFactory.Builder(app)
                    .setRequestedVideoEncoderSettings(VideoEncoderSettings.Builder().setBitrate(bitrate).build())
                    .build(),
            )
            .addListener(object : Transformer.Listener {
                override fun onCompleted(composition: Composition, exportResult: ExportResult) { done.complete(Unit) }
                override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) { done.completeExceptionally(exportException) }
            })
            .build()
        // 작은 동영상을 키우지는 않는다
        val resize: List<Effect> = if (minOf(info.w, info.h) > VideoFile.SHORT_SIDE) listOf(Presentation.createForShortSide(VideoFile.SHORT_SIDE)) else emptyList()
        val item = EditedMediaItem.Builder(MediaItem.fromUri(uri)).setEffects(Effects(emptyList(), resize)).build()
        // 소리가 없는 동영상도 있어 들어 있는 것만 그대로 옮긴다
        @Suppress("DEPRECATION")
        val sequence = EditedMediaItemSequence.Builder(item).build()
        val composition = Composition.Builder(sequence)
            // HDR 로 찍은 것은 어디서나 제 색으로 보이게 보통 색으로 바꾼다(안드로이드 10 부터)
            .apply { if (Build.VERSION.SDK_INT >= 29) setHdrMode(Composition.HDR_MODE_TONE_MAP_HDR_TO_SDR_USING_OPEN_GL) }
            .build()
        coroutineScope {
            transformer.start(composition, out.path)
            val ticker = launch {
                val holder = ProgressHolder()
                while (true) {
                    delay(300)
                    if (transformer.getProgress(holder) == Transformer.PROGRESS_STATE_AVAILABLE) onProgress(holder.progress / 100f)
                }
            }
            try {
                done.await()
            } finally {
                ticker.cancel()
                if (!done.isCompleted) transformer.cancel()
            }
        }
    }

    private suspend fun copy(app: Context, uri: Uri, out: File) = withContext(Dispatchers.IO) {
        app.contentResolver.openInputStream(uri)!!.use { s ->
            out.outputStream().use { o ->
                val buf = ByteArray(256 * 1024)
                var total = 0L
                while (true) {
                    val n = s.read(buf)
                    if (n < 0) break
                    total += n
                    if (total > VideoFile.MAX) throw Refused("동영상이 너무 커요. ${VideoFile.MAX / 1024 / 1024}MB까지 올릴 수 있어요.")
                    o.write(buf, 0, n)
                }
            }
        }
    }

    private fun read(app: Context, uri: Uri): Info {
        val m = MediaMetadataRetriever()
        try {
            m.setDataSource(app, uri)
            // 맨 처음은 검은 화면일 때가 많아 조금 뒤(웹 videoPoster.ts 와 같은 0.3초)를 쓴다
            val poster = m.getFrameAtTime(300_000, MediaMetadataRetriever.OPTION_CLOSEST) ?: m.frameAtTime ?: throw Refused(UNREADABLE)
            fun num(key: Int) = m.extractMetadata(key)?.toLongOrNull() ?: 0L
            return Info(
                ms = num(MediaMetadataRetriever.METADATA_KEY_DURATION),
                w = num(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH).toInt(),
                h = num(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT).toInt(),
                size = runCatching { app.contentResolver.openAssetFileDescriptor(uri, "r")?.use { it.length } }.getOrNull() ?: -1,
                type = app.contentResolver.openInputStream(uri)?.use { s ->
                    val head = ByteArray(16)
                    var n = 0
                    while (n < head.size) { val r = s.read(head, n, head.size - n); if (r < 0) break; n += r }
                    VideoFile.type(head.copyOf(n))
                },
                h264 = isH264(app, uri), poster = poster,
            )
        } catch (e: Refused) {
            throw e
        } catch (e: Exception) {
            throw Refused(UNREADABLE)
        } finally {
            m.release()
        }
    }

    /** AI 에게 보일 장면 몇 장(시간 순)과 길이. 한 장씩 뽑아 바로 줄인다(큰 동영상도 메모리를 덜 쓰게) */
    suspend fun scenes(app: Context, uri: Uri): Pair<Long, List<Photos.Prepared>> = withContext(Dispatchers.IO) {
        val m = MediaMetadataRetriever()
        try {
            m.setDataSource(app, uri)
            val ms = m.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
            val out = AiAttach.sceneTimes(ms).mapNotNull { t ->
                ensureActive()
                m.getFrameAtTime(t * 1000, MediaMetadataRetriever.OPTION_CLOSEST)?.let { Photos.prepareFrame(it) }
            }
            if (out.isEmpty()) throw ChatPdfs.Refused(UNREADABLE)
            ms to out
        } catch (e: CancellationException) {
            throw e
        } catch (e: ChatPdfs.Refused) {
            throw e
        } catch (e: Exception) {
            throw ChatPdfs.Refused(UNREADABLE)
        } finally {
            m.release()
        }
    }

    private const val UNREADABLE = "이 동영상을 읽지 못했어요. 다른 동영상으로 해 주세요."

    private fun isH264(app: Context, uri: Uri): Boolean {
        val x = MediaExtractor()
        return try {
            x.setDataSource(app, uri, null)
            (0 until x.trackCount).any { x.getTrackFormat(it).getString(MediaFormat.KEY_MIME) == MediaFormat.MIMETYPE_VIDEO_AVC }
        } catch (e: Exception) {
            false
        } finally {
            x.release()
        }
    }

    private fun scaled(b: Bitmap, long: Int): Bitmap {
        val s = long.toFloat() / max(b.width, b.height)
        return if (s >= 1f) b else Bitmap.createScaledBitmap(b, max(1, (b.width * s).roundToInt()), max(1, (b.height * s).roundToInt()), true)
    }

    private fun jpeg(b: Bitmap, q: Int): ByteArray = ByteArrayOutputStream().use { b.compress(Bitmap.CompressFormat.JPEG, q, it); it.toByteArray() }
}
