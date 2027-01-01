package com.vizney.calendar.data

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.OpenableColumns
import androidx.core.content.FileProvider
import com.vizney.calendar.domain.ChatFile
import com.vizney.calendar.domain.Dates
import com.vizney.calendar.domain.PdfFile
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.File

/**
 * 일정 대화에 PDF 보내기·열기. 고르면 바로 올리고 하나마다 말 하나로 보낸다(화면을 나가도 계속).
 * 열 때는 폰의 PDF 보기 앱에 넘긴다. 받은 파일은 cache/pdf/{id}/{이름} 에 두어 다시 받지 않는다.
 */
object ChatPdfs {
    data class Sending(val key: String, val eventId: String, val name: String, val size: Long)

    private val _sending = MutableStateFlow<List<Sending>>(emptyList())
    val sending: StateFlow<List<Sending>> = _sending
    private val _opening = MutableStateFlow<String?>(null)
    /** 받는 중인 파일 id */
    val opening: StateFlow<String?> = _opening

    private class Picked(val name: String, val bytes: ByteArray)
    /** 까닭을 그대로 보여 줄 거절(너무 큼, PDF 아님 등). 대화 탭(AskDraft)도 쓴다 */
    class Refused(message: String) : Exception(message)

    fun send(context: Context, eventId: String, uris: List<Uri>) {
        if (uris.isEmpty()) return
        val app = context.applicationContext
        if (uris.size > PdfFile.PER_PICK) Repo.emitError("PDF는 한 번에 ${PdfFile.PER_PICK}개까지 보내요.")
        Repo.scope.launch {
            for (uri in uris.take(PdfFile.PER_PICK)) {
                val key = Dates.newId()
                try {
                    val file = upload(app, uri) { name, size -> _sending.update { it + Sending(key, eventId, name, size) } }
                    Repo.addComment(eventId, PdfFile.body(file.name), file = file)
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    Repo.emitError(if (e is Refused || e is ApiError) e.message!! else "PDF를 올리지 못했어요. 다시 해 주세요.")
                } finally {
                    _sending.update { list -> list.filterNot { it.key == key } }
                }
            }
        }
    }

    /** 고른 PDF 하나를 읽어 올린다. onRead = 읽은 뒤 올리기 전에 이름·크기를 알려 준다 */
    suspend fun upload(app: Context, uri: Uri, onRead: (String, Long) -> Unit): ChatFile {
        val pdf = withContext(Dispatchers.IO) { read(app, uri) }
        val size = pdf.bytes.size.toLong()
        onRead(pdf.name, size)
        val file = ChatFile(Repo.uploadPdf(pdf.bytes), pdf.name, size)
        // 방금 올린 것은 다시 받지 않게 둔다. 못 두면 열 때 받는다
        withContext(Dispatchers.IO) { runCatching { local(app, file).apply { parentFile?.mkdirs() }.writeBytes(pdf.bytes) } }
        return file
    }

    private fun read(app: Context, uri: Uri): Picked {
        val name = app.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
            if (c.moveToFirst()) c.getString(0) else null
        }
        val tooBig = "PDF는 ${PdfFile.size(PdfFile.MAX)}까지 올릴 수 있어요."
        val out = ByteArrayOutputStream()
        app.contentResolver.openInputStream(uri)!!.use { s ->
            val buf = ByteArray(64 * 1024)
            while (true) {
                val n = s.read(buf)
                if (n < 0) break
                out.write(buf, 0, n)
                if (out.size() > PdfFile.MAX) throw Refused(tooBig)
            }
        }
        val bytes = out.toByteArray()
        if (!PdfFile.looksPdf(bytes)) throw Refused("PDF 파일만 올릴 수 있어요.")
        return Picked(PdfFile.name(name ?: ""), bytes)
    }

    private fun local(app: Context, file: ChatFile) = File(File(File(app.cacheDir, "pdf"), PdfFile.folder(file.id)), PdfFile.name(file.name))

    fun open(context: Context, file: ChatFile) {
        if (_opening.value != null) return
        _opening.value = file.id
        val app = context.applicationContext
        Repo.scope.launch {
            try {
                val f = local(app, file)
                if (!f.exists()) withContext(Dispatchers.IO) {
                    val dir = f.parentFile!!.apply { mkdirs() }
                    // 받다 끊긴 반쪽 파일이 남지 않게 다 받은 뒤 이름을 바꾼다
                    val part = File(dir, "part")
                    Repo.fetchPdf(file.id, part)
                    if (!part.renameTo(f)) error("rename")
                }
                view(app, f)
            } catch (e: CancellationException) {
                throw e
            } catch (e: ActivityNotFoundException) {
                Repo.emitError("PDF를 볼 앱이 없어요. 구글 드라이브 앱을 깔면 열 수 있어요.")
            } catch (e: Exception) {
                Repo.emitError(if (e is ApiError) e.message!! else "PDF를 열지 못했어요. 다시 해 주세요.")
            } finally {
                _opening.value = null
            }
        }
    }

    private fun view(context: Context, f: File) {
        val uri = FileProvider.getUriForFile(context, context.packageName + ".files", f)
        context.startActivity(
            Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, "application/pdf")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK),
        )
    }
}
