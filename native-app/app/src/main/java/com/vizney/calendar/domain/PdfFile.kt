package com.vizney.calendar.domain

import java.util.Locale
import kotlin.math.roundToInt
import kotlin.math.roundToLong

/** 일정 대화에 올리는 PDF 의 이름·크기 규칙. 웹·서버 src/lib/pdfFile.ts 와 같게 둔다. */
object PdfFile {
    /** 한 개 최대 크기 */
    const val MAX = 20L * 1024 * 1024
    /** 한 번에 고르는 수(하나마다 말 하나) */
    const val PER_PICK = 5
    /** 폰에 저장할 때 파일 이름 한도(255바이트) 안에 드는 길이 */
    const val NAME_MAX = 64
    private val HIDDEN = Regex("[\\u0000-\\u001f\\u007f\\u200e\\u200f\\u202a-\\u202e\\u2066-\\u2069]")

    /** 이름에서 폴더·제어 문자를 빼고 너무 길면 줄인다. 끝은 늘 .pdf */
    fun name(raw: String): String {
        val base = raw.split('/', '\\').last().replace(HIDDEN, "").trim()
            .replace(Regex("\\.pdf$", RegexOption.IGNORE_CASE), "").trim().ifEmpty { "PDF" }
        val n = minOf(base.codePointCount(0, base.length), NAME_MAX - 4)
        return base.substring(0, base.offsetByCodePoints(0, n)) + ".pdf"
    }

    /** 카드에 적는 크기: 340KB, 1.2MB */
    fun size(bytes: Long): String {
        if (bytes < 1024 * 1024) return "${maxOf(1, (bytes / 1024.0).roundToInt())}KB"
        val tenths = (bytes / 1024.0 / 1024.0 * 10).roundToLong()
        return if (tenths % 10 == 0L) "${tenths / 10}MB" else String.format(Locale.ROOT, "%d.%dMB", tenths / 10, tenths % 10)
    }

    /** 앞부분에 %PDF- 가 있는지(이름만 .pdf 인 다른 파일을 거른다) */
    fun looksPdf(head: ByteArray): Boolean = String(head, 0, minOf(head.size, 1024), Charsets.ISO_8859_1).contains("%PDF-")

    /** 폰에 받아 둘 폴더 이름: 서버가 준 id 에서 글자·숫자만 */
    fun folder(id: String): String = id.filter { it in 'a'..'z' || it in 'A'..'Z' || it in '0'..'9' || it == '-' || it == '_' }.ifEmpty { "_" }

    /** 옛 앱에 보이는 글(서버가 같은 글로 저장한다) */
    fun body(name: String) = "PDF: $name"
}
