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
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.File
import kotlin.math.max
import kotlin.math.roundToInt

/** 사진 일기 사진: 서버(R2)의 파일 id 로 받아 폰에 저장해 둔다. 올릴 때는 폰에서 줄인다(웹과 같은 크기). */
object Photos {
    private lateinit var dir: File
    private val memory = object : LruCache<String, ImageBitmap>(48 * 1024 * 1024) {
        override fun sizeOf(key: String, value: ImageBitmap) = value.width * value.height * 4
    }
    private val waiting = HashMap<String, CompletableDeferred<ImageBitmap?>>()
    private val lock = Mutex()
    private val lanes = Semaphore(6)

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
            waiting[id] ?: CompletableDeferred<ImageBitmap?>().also { w ->
                waiting[id] = w
                Repo.scope.launch {
                    val bmp = lanes.withPermit { receive(id, file) }
                    if (bmp != null) memory.put(id, bmp)
                    lock.withLock { waiting.remove(id) }
                    w.complete(bmp)
                }
            }
        }
        return wait.await()
    }

    fun onDisk(id: String): Boolean = File(dir, "$id.jpg").exists()

    /** 폰에 받아 둔 사진 파일(없으면 받아 온다). 갤러리에 저장할 때 다시 줄이지 않고 그대로 쓴다 */
    suspend fun file(id: String): File? {
        load(id) ?: return null
        return File(dir, "$id.jpg").takeIf { it.exists() }
    }

    /** 사진 파일을 그대로 받는다(여섯 장씩 나란히). 서버에 이 길이 없으면 예전처럼 글자(base64)로 */
    private suspend fun receive(id: String, file: File): ImageBitmap? {
        val tmp = File(dir, "$id.part")
        return try {
            try {
                Repo.fetchPhoto(id, tmp)
            } catch (e: ApiError) {
                if (e.code != "bad_request") throw e
                val b64 = Repo.fetchPhotos(listOf(id))[id] ?: return null
                withContext(Dispatchers.IO) { tmp.writeBytes(Base64.decode(b64, Base64.DEFAULT)) }
            }
            withContext(Dispatchers.IO) {
                tmp.renameTo(file)
                BitmapFactory.decodeFile(file.path)?.asImageBitmap()
            }
        } catch (e: ApiError) {
            withContext(Dispatchers.IO) { tmp.delete() }
            null
        }
    }

    /** 방금 올린 사진은 받을 필요 없이 바로 저장해 둔다 */
    fun remember(id: String, jpeg: ByteArray) {
        runCatching { File(dir, "$id.jpg").writeBytes(jpeg) }
    }

    class Prepared(val full: ByteArray, val thumb: ByteArray, val width: Int, val height: Int)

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
            Prepared(jpeg(full, 90), jpeg(thumb, 82), full.width, full.height)
        }.getOrNull()
    }

    /** 사진을 찍은 날(EXIF), 모르면 null. 사진을 열지 않고 앞부분만 읽는다. */
    suspend fun takenDate(context: Context, uri: Uri): String? = withContext(Dispatchers.IO) {
        runCatching {
            context.contentResolver.openInputStream(uri)?.use { s ->
                ExifInterface(s).getAttribute(ExifInterface.TAG_DATETIME_ORIGINAL)?.take(10)?.replace(':', '-')
            }
        }.getOrNull()?.takeIf { Regex("""\d{4}-\d{2}-\d{2}""").matches(it) }
    }

    /**
     * 일정 대화에 올릴 사진. 보통 사진은 일기와 같은 크기(긴 변 2560px)로,
     * 세로로 긴 캡처(긴 변이 짧은 변의 2배 넘게)는 글씨가 읽히게 짧은 변 1440px·긴 변 6144px 까지 둔다(domain/PhotoSize).
     * 작은 것은 말풍선용(보통 1080px, 긴 캡처는 짧은 변 720px·긴 변 2400px).
     */
    suspend fun prepareChat(context: Context, uri: Uri): Prepared? = withContext(Dispatchers.IO) {
        runCatching {
            // 처음부터 올릴 크기로 열어 큰 사진도 메모리를 덜 쓰게
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            context.contentResolver.openInputStream(uri)!!.use { BitmapFactory.decodeStream(it, null, bounds) }
            val long = max(bounds.outWidth, bounds.outHeight)
            val target = if (long > 0) (long * com.vizney.calendar.domain.PhotoSize.chatScales(bounds.outWidth, bounds.outHeight).first).roundToInt() else 2560
            val src = decodeMax(context, uri, target.coerceIn(1, 6144))
            val (fs, ts) = com.vizney.calendar.domain.PhotoSize.chatScales(src.width, src.height)
            val full = scaledBy(src, fs)
            val thumb = scaledBy(src, ts)
            Prepared(jpeg(full, 90), jpeg(thumb, 82), full.width, full.height)
        }.getOrNull()
    }

    /** 동영상에서 뽑은 장면 하나를 캡처와 같은 크기로(화면 녹화의 글씨가 읽히게) */
    fun prepareFrame(src: Bitmap): Prepared {
        val (fs, ts) = com.vizney.calendar.domain.PhotoSize.chatScales(src.width, src.height)
        val full = scaledBy(src, fs)
        return Prepared(jpeg(full, 90), jpeg(scaledBy(src, ts), 82), full.width, full.height)
    }

    fun decode(jpeg: ByteArray): ImageBitmap? = BitmapFactory.decodeByteArray(jpeg, 0, jpeg.size)?.asImageBitmap()

    private fun scaledBy(b: Bitmap, s: Float): Bitmap =
        if (s >= 1f) b else Bitmap.createScaledBitmap(b, maxOf(1, (b.width * s).roundToInt()), maxOf(1, (b.height * s).roundToInt()), true)

    /** 프로필 사진 자르기 화면에 띄울 사진: 짧은 변을 1600px 까지 줄이고 돌려 찍은 방향을 바로잡는다 */
    suspend fun loadForCrop(context: Context, uri: Uri): Bitmap? = withContext(Dispatchers.IO) {
        runCatching {
            if (Build.VERSION.SDK_INT >= 28) {
                ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, uri)) { d, info, _ ->
                    val short = minOf(info.size.width, info.size.height)
                    if (short > 1600) {
                        val s = 1600f / short
                        d.setTargetSize((info.size.width * s).roundToInt(), (info.size.height * s).roundToInt())
                    }
                    d.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                }
            } else {
                val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                context.contentResolver.openInputStream(uri)!!.use { BitmapFactory.decodeStream(it, null, bounds) }
                var sample = 1
                while (minOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= 1600) sample *= 2
                val raw = context.contentResolver.openInputStream(uri)!!.use {
                    BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample })
                }!!
                val deg = runCatching {
                    context.contentResolver.openInputStream(uri)?.use { s ->
                        when (ExifInterface(s).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
                            ExifInterface.ORIENTATION_ROTATE_90 -> 90f
                            ExifInterface.ORIENTATION_ROTATE_180 -> 180f
                            ExifInterface.ORIENTATION_ROTATE_270 -> 270f
                            else -> 0f
                        }
                    }
                }.getOrNull() ?: 0f
                if (deg == 0f) raw
                else Bitmap.createBitmap(raw, 0, 0, raw.width, raw.height, android.graphics.Matrix().apply { postRotate(deg) }, true)
            }
        }.getOrNull()
    }

    /** 프로필 사진: 자르기 화면에서 고른 정사각형을 640px(f)·200px(t) 로 */
    suspend fun cropAvatar(src: Bitmap, r: com.vizney.calendar.domain.CropRect): Pair<ByteArray, ByteArray>? = withContext(Dispatchers.Default) {
        runCatching {
            val sq = Bitmap.createBitmap(src, r.left, r.top, r.side, r.side)
            val big = if (r.side > 640) Bitmap.createScaledBitmap(sq, 640, 640, true) else sq
            val small = Bitmap.createScaledBitmap(sq, 200, 200, true)
            jpeg(big, 88) to jpeg(small, 85)
        }.getOrNull()
    }

    /** 캡처·문자로 일정 넣기: AI 로 보낼 사진(긴 변 2000px JPEG 85, base64). 캡처 글씨가 읽힐 만큼 크게 둔다 */
    suspend fun aiImage(context: Context, uri: Uri): String? = withContext(Dispatchers.IO) {
        runCatching { b64(jpeg(scaled(decodeMax(context, uri, 2000), 2000), 85)) }.getOrNull()
    }

    /** 고른 사진 미리보기(긴 변 240px) */
    suspend fun preview(context: Context, uri: Uri): ImageBitmap? = withContext(Dispatchers.IO) {
        runCatching { scaled(decodeMax(context, uri, 240), 240).asImageBitmap() }.getOrNull()
    }

    private fun decodeMax(context: Context, uri: Uri, longSide: Int): Bitmap =
        if (Build.VERSION.SDK_INT >= 28) {
            ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, uri)) { d, info, _ ->
                val long = max(info.size.width, info.size.height)
                if (long > longSide) {
                    val s = longSide.toFloat() / long
                    d.setTargetSize(maxOf(1, (info.size.width * s).roundToInt()), maxOf(1, (info.size.height * s).roundToInt()))
                }
                d.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            }
        } else {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            context.contentResolver.openInputStream(uri)!!.use { BitmapFactory.decodeStream(it, null, bounds) }
            var sample = 1
            while (max(bounds.outWidth, bounds.outHeight) / (sample * 2) >= longSide) sample *= 2
            context.contentResolver.openInputStream(uri)!!.use {
                BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample })
            }!!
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
