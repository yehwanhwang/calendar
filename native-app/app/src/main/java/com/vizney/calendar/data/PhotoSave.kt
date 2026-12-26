package com.vizney.calendar.data

import android.Manifest
import android.content.ContentValues
import android.content.Context
import android.content.pm.PackageManager
import android.media.MediaScannerConnection
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.widget.Toast
import com.vizney.calendar.Brand
import com.vizney.calendar.domain.PhotoFile
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.time.LocalDateTime

/**
 * 대화·일기 사진을 폰 갤러리(Pictures/캘린더)에 저장한다. 늘 큰 것(f)을 받아 그대로 넣는다.
 * 안내는 Toast 로: 크게 보기는 따로 뜬 창이라 앱 안의 안내 띠가 그 뒤에 가린다.
 */
object PhotoSave {
    private var saving = false

    /** 안드로이드 9 까지는 저장 권한을 물어야 한다. 10 부터는 필요 없다 */
    fun needsPermission(context: Context): Boolean =
        Build.VERSION.SDK_INT < 29 && context.checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED

    fun save(context: Context, ids: List<String>) {
        // 빨리 두 번 눌러도 같은 사진이 두 장 생기지 않게
        if (ids.isEmpty() || saving) return
        saving = true
        val app = context.applicationContext
        if (ids.any { !Photos.onDisk(it) }) toast(app, "사진을 받고 있어요.")
        Repo.scope.launch {
            var done = 0
            try {
                val at = LocalDateTime.now()
                ids.forEachIndexed { i, id ->
                    val ok = try {
                        Photos.file(id)?.let { f -> withContext(Dispatchers.IO) { write(app, f, PhotoFile.name(at, i, ids.size)) }; true } ?: false
                    } catch (e: CancellationException) { throw e } catch (e: Exception) { false }
                    if (ok) done++
                }
            } finally {
                saving = false
            }
            toast(app, PhotoFile.result(done, ids.size))
        }
    }

    fun toast(context: Context, text: String) = Toast.makeText(context, text, Toast.LENGTH_SHORT).show()

    private fun write(context: Context, src: File, name: String) {
        if (Build.VERSION.SDK_INT >= 29) {
            val cr = context.contentResolver
            val values = ContentValues().apply {
                put(MediaStore.Images.Media.DISPLAY_NAME, name)
                put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
                put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/" + Brand.NAME)
                put(MediaStore.Images.Media.IS_PENDING, 1)
            }
            val uri = cr.insert(MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), values) ?: error("insert")
            try {
                cr.openOutputStream(uri)!!.use { out -> src.inputStream().use { it.copyTo(out) } }
                cr.update(uri, ContentValues().apply { put(MediaStore.Images.Media.IS_PENDING, 0) }, null, null)
            } catch (e: Exception) {
                // 쓰다 만 빈 사진이 갤러리에 남지 않게
                runCatching { cr.delete(uri, null, null) }
                throw e
            }
        } else {
            @Suppress("DEPRECATION")
            val dir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), Brand.NAME).apply { mkdirs() }
            val out = File(dir, name)
            src.copyTo(out, overwrite = true)
            MediaScannerConnection.scanFile(context, arrayOf(out.path), arrayOf("image/jpeg"), null)
        }
    }
}
