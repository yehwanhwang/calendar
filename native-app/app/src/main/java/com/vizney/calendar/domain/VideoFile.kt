package com.vizney.calendar.domain

import java.time.LocalDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.roundToLong

/** 일정 대화에 올리는 동영상 규칙. 웹·서버 src/lib/videoFile.ts 와 같게 둔다(줄이기 규칙은 앱에만 있다). */
object VideoFile {
    /** 한 개 최대 크기 */
    const val MAX = 300L * 1024 * 1024
    /** 나눠 올리는 한 조각(마지막 것만 작다) */
    const val PART = 8L * 1024 * 1024
    /** 한 번에 보내는 수(하나마다 말 하나) */
    const val PER_PICK = 5

    /** 줄일 때의 짧은 변과 비트레이트: 1분에 약 27MB */
    const val SHORT_SIDE = 720
    const val BITRATE = 3_500_000
    /** 이보다 길면 줄여도 볼 만한 화질로 한 개 크기에 들지 않는다 */
    const val MAX_MINUTES = 30
    private const val SOUND = 130_000L

    private val STAMP = DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss", Locale.ROOT)

    /** 파일 앞부분으로 종류를 알아낸다. 동영상이 아니면 null */
    fun type(head: ByteArray): String? {
        if (head.size < 12) return null
        if (head[0] == 0x1a.toByte() && head[1] == 0x45.toByte() && head[2] == 0xdf.toByte() && head[3] == 0xa3.toByte()) return "video/webm"
        val s = String(head, 4, 8, Charsets.ISO_8859_1)
        if (!s.startsWith("ftyp")) return null
        val brand = s.substring(4)
        // 같은 상자를 쓰는 사진(HEIC·AVIF)은 동영상이 아니다
        if (listOf("hei", "hev", "mif", "msf", "avi").any { brand.startsWith(it) }) return null
        return if (brand == "qt  ") "video/quicktime" else "video/mp4"
    }

    /** 0:42, 1:05:09 */
    fun time(ms: Long): String {
        val s = maxOf(if (ms > 0) 1L else 0L, (ms / 1000.0).roundToLong())
        val h = s / 3600
        val m = s % 3600 / 60
        return if (h > 0) String.format(Locale.ROOT, "%d:%02d:%02d", h, m, s % 60) else String.format(Locale.ROOT, "%d:%02d", m, s % 60)
    }

    /** n 번째(1부터) 조각의 바이트 범위 [시작, 끝) */
    fun part(size: Long, n: Int): Pair<Long, Long> = (n - 1) * PART to minOf(size, n * PART)
    fun parts(size: Long): Int = maxOf(1, ((size + PART - 1) / PART).toInt())

    /** calendar-20261226-185312.mp4 */
    fun name(at: LocalDateTime, type: String): String {
        val ext = when (type) { "video/webm" -> "webm"; "video/quicktime" -> "mov"; else -> "mp4" }
        return "calendar-${at.format(STAMP)}.$ext"
    }

    /** 이미 작고 어디서나 열리는 동영상이면 줄이지 않고 그대로 올린다 */
    fun small(type: String?, h264: Boolean, w: Int, h: Int, size: Long, ms: Long): Boolean =
        type == "video/mp4" && h264 && minOf(w, h) in 1..SHORT_SIDE && size in 1..MAX && ms > 0 && size * 8000 / ms < 5_000_000

    /** 줄일 때 쓸 비트레이트. 긴 동영상은 한 개 크기에 들게 낮추고, 너무 길면 null */
    fun bitrate(ms: Long): Int? {
        if (ms > MAX_MINUTES * 60_000L) return null
        val room = (MAX * 8 * 0.92 / (maxOf(ms, 1000L) / 1000.0)).toLong() - SOUND
        return minOf(BITRATE.toLong(), room).toInt()
    }
}
