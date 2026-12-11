package com.vizney.calendar.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.util.Base64
import android.util.LruCache
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.File
import kotlin.math.max
import kotlin.math.roundToInt

/** 사진 일기 사진: 구글 드라이브 파일 id 로 받아 폰에 저장해 둔다. 올릴 때는 폰에서 줄인다(웹과 같은 크기). */
object Photos {
    private lateinit var dir: File
    private val memory = object : LruCache<String, ImageBitmap>(48 * 1024 * 1024) {
        override fun sizeOf(key: String, value: ImageBitmap) = value.width * value.height * 4
    }
    private val waiting = HashMap<String, CompletableDeferred<ImageBitmap?>>()
    private val lock = Mutex()
    private var flushing = false

    fun init(context: Context) {
        dir = File(context.filesDir, "photos").apply { mkdirs() }
    }

    fun cached(id: String): ImageBitmap? = memory.get(id)

    suspend fun load(id: String): ImageBitmap? {
        memory.get(id)?.let { return it }
        val file = File(dir, "$id.jpg")
        if (file.exists()) {
            val bmp = withContext(Dispatchers.IO) { BitmapFactory.decodeFile(file.path)?.asImageBitmap() }
            if (bmp != null) {
                memory.put(id, bmp)
                return bmp
            }
        }
        val wait = lock.withLock {
            waiting[id] ?: CompletableDeferred<ImageBitmap?>().also {
                waiting[id] = it
                if (!flushing) {
                    flushing = true
                    Repo.scope.launch { delay(60); flush() }
                }
            }
        }
        return wait.await()
    }

    /** 기다리는 사진을 12장씩 묶어 서버에서 받는다 */
    private suspend fun flush() {
        while (true) {
            val batch = lock.withLock {
                val ids = waiting.keys.take(12)
                if (ids.isEmpty()) flushing = false
                ids
            }
            if (batch.isEmpty()) return
            val got = runCatching { Repo.fetchPhotos(batch) }.getOrDefault(emptyMap())
            for (id in batch) {
                val b64 = got[id]
                val bmp = b64?.let {
                    withContext(Dispatchers.IO) {
                        val bytes = Base64.decode(it, Base64.DEFAULT)
                        File(dir, "$id.jpg").writeBytes(bytes)
                        BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
                    }
                }
                if (bmp != null) memory.put(id, bmp)
                lock.withLock { waiting.remove(id) }?.complete(bmp)
            }
        }
    }

    /** 방금 올린 사진은 받을 필요 없이 바로 저장해 둔다 */
    fun remember(id: String, jpeg: ByteArray) {
        runCatching { File(dir, "$id.jpg").writeBytes(jpeg) }
    }

    class Prepared(val full: ByteArray, val thumb: ByteArray, val width: Int, val height: Int, val takenDate: String?)

    /** 고른 사진을 큰 것(긴 변 2560px, 품질 90)·작은 것(1080px, 82) 두 벌의 JPEG 로 */
    suspend fun prepare(context: Context, uri: Uri): Prepared? = withContext(Dispatchers.IO) {
        runCatching {
            val src: Bitmap = if (Build.VERSION.SDK_INT >= 28) {
                ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, uri)) { d, info, _ ->
                    val long = max(info.size.width, info.size.height)
                    if (long > 2560) {
                        val s = 2560f / long
                        d.setTargetSize((info.size.width * s).roundToInt(), (info.size.height * s).roundToInt())
                    }
                    d.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                }
            } else {
                context.contentResolver.openInputStream(uri)!!.use { BitmapFactory.decodeStream(it) }
            }
            val full = scaled(src, 2560)
            val thumb = scaled(src, 1080)
            val taken = runCatching {
                context.contentResolver.openInputStream(uri)?.use { s ->
                    ExifInterface(s).getAttribute(ExifInterface.TAG_DATETIME_ORIGINAL)?.take(10)?.replace(':', '-')
                }
            }.getOrNull()?.takeIf { Regex("""\d{4}-\d{2}-\d{2}""").matches(it) }
            Prepared(jpeg(full, 90), jpeg(thumb, 82), full.width, full.height, taken)
        }.getOrNull()
    }

    /** 프로필 사진: 가운데를 정사각형으로 잘라 640px(f)·200px(t) */
    suspend fun prepareAvatar(context: Context, uri: Uri): Pair<ByteArray, ByteArray>? = withContext(Dispatchers.IO) {
        runCatching {
            val src: Bitmap = if (Build.VERSION.SDK_INT >= 28) {
                ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, uri)) { d, info, _ ->
                    val short = minOf(info.size.width, info.size.height)
                    if (short > 1280) {
                        val s = 1280f / short
                        d.setTargetSize((info.size.width * s).roundToInt(), (info.size.height * s).roundToInt())
                    }
                    d.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                }
            } else {
                context.contentResolver.openInputStream(uri)!!.use { BitmapFactory.decodeStream(it) }
            }
            val side = minOf(src.width, src.height)
            val sq = Bitmap.createBitmap(src, (src.width - side) / 2, (src.height - side) / 2, side, side)
            val big = if (side > 640) Bitmap.createScaledBitmap(sq, 640, 640, true) else sq
            val small = Bitmap.createScaledBitmap(sq, 200, 200, true)
            jpeg(big, 88) to jpeg(small, 85)
        }.getOrNull()
    }

    private fun scaled(b: Bitmap, longSide: Int): Bitmap {
        val long = max(b.width, b.height)
        if (long <= longSide) return b
        val s = longSide.toFloat() / long
        return Bitmap.createScaledBitmap(b, (b.width * s).roundToInt(), (b.height * s).roundToInt(), true)
    }

    private fun jpeg(b: Bitmap, q: Int): ByteArray = ByteArrayOutputStream().use { out ->
        b.compress(Bitmap.CompressFormat.JPEG, q, out)
        out.toByteArray()
    }

    fun b64(bytes: ByteArray): String = Base64.encodeToString(bytes, Base64.NO_WRAP)
}
