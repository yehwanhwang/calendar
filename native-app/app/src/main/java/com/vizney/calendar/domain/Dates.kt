package com.vizney.calendar.domain

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.UUID

/** 날짜는 'YYYY-MM-DD' 문자열로 다룬다. 계산은 LocalDate 로. */
object Dates {
    /** 오늘·시각은 폰 시계를 따른다: 해외에서도 맞게(서버는 늘 한국 시간) */
    val zone: ZoneId get() = ZoneId.systemDefault()
    val WEEKDAYS = listOf("일", "월", "화", "수", "목", "금", "토")
    val WEEKDAYS_LONG = listOf("일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일")

    fun parse(d: String): LocalDate = LocalDate.parse(d)
    fun str(d: LocalDate): String = d.toString()
    fun ymd(y: Int, m: Int, d: Int): String = "%04d-%02d-%02d".format(y, m, d)

    fun today(now: Instant = Instant.now()): String = LocalDate.ofInstant(now, zone).toString()
    fun nowTime(now: Instant = Instant.now()): String = DateTimeFormatter.ofPattern("HH:mm").format(now.atZone(zone))

    fun addDays(d: String, n: Long): String = parse(d).plusDays(n).toString()
    fun diffDays(a: String, b: String): Long = ChronoUnit.DAYS.between(parse(b), parse(a))

    /** 0=일 … 6=토 */
    fun weekday(d: String): Int = parse(d).dayOfWeek.value % 7

    fun isValid(y: Int, m: Int, d: Int): Boolean =
        m in 1..12 && d >= 1 && d <= LocalDate.of(y, m, 1).lengthOfMonth()

    /** 1970-01-01 부터의 날 번호 */
    fun dayNum(d: String): Long = parse(d).toEpochDay()
    fun fromDayNum(n: Long): String = LocalDate.ofEpochDay(n).toString()

    /** 12월 13일 (일) */
    fun formatDay(d: String, withYear: Boolean = false): String {
        val x = parse(d)
        val y = if (withYear) "${x.year}년 " else ""
        return "$y${x.monthValue}월 ${x.dayOfMonth}일 (${WEEKDAYS[weekday(d)]})"
    }

    /** 12월 13일 일요일 */
    fun formatDayLong(d: String): String {
        val x = parse(d)
        return "${x.monthValue}월 ${x.dayOfMonth}일 ${WEEKDAYS_LONG[weekday(d)]}"
    }

    /** '오후 3:31' 같은 시각 */
    fun formatTime(t: String?): String {
        if (t == null) return "하루 종일"
        val (h, m) = t.split(":").map { it.toInt() }
        val ampm = if (h < 12) "오전" else "오후"
        val hh = if (h % 12 == 0) 12 else h % 12
        return "$ampm $hh:%02d".format(m)
    }

    /** 걸리는 시간: '2시간', '1시간 30분', '3일' */
    fun duration(startDate: String, endDate: String, startTime: String?, endTime: String?): String {
        val days = diffDays(endDate, startDate)
        if (startTime == null || endTime == null) return if (days > 0) "${days + 1}일" else "하루 종일"
        val mins = days * 24 * 60 + toMin(endTime) - toMin(startTime)
        if (mins <= 0) return ""
        val h = mins / 60
        val m = mins % 60
        return listOfNotNull(if (h > 0) "${h}시간" else null, if (m > 0) "${m}분" else null).joinToString(" ")
    }

    fun toMin(t: String): Long = t.substring(0, 2).toLong() * 60 + t.substring(3, 5).toLong()

    /** 방금 / 5분 전 / 6시간 전 / 어제 / 12월 3일 */
    fun ago(iso: String, now: Instant = Instant.now()): String {
        val t = runCatching { Instant.parse(iso) }.getOrNull() ?: return ""
        val sec = (now.epochSecond - t.epochSecond).coerceAtLeast(0)
        return when {
            sec < 60 -> "방금"
            sec < 3600 -> "${sec / 60}분 전"
            sec < 86400 -> "${sec / 3600}시간 전"
            else -> {
                val d = LocalDate.ofInstant(t, zone)
                val days = ChronoUnit.DAYS.between(d, LocalDate.ofInstant(now, zone))
                if (days == 1L) "어제" else if (days < 7) "${days}일 전" else "${d.monthValue}월 ${d.dayOfMonth}일"
            }
        }
    }

    /** 대화 시각: 오늘이면 '오후 3:31', 어제면 '어제 오후 3:31', 아니면 '12.3 오후 3:31' */
    fun stamp(iso: String, now: Instant = Instant.now()): String {
        val t = runCatching { Instant.parse(iso) }.getOrNull() ?: return ""
        val z = t.atZone(zone)
        val time = formatTime("%02d:%02d".format(z.hour, z.minute))
        val days = ChronoUnit.DAYS.between(z.toLocalDate(), LocalDate.ofInstant(now, zone))
        return when (days) {
            0L -> time
            1L -> "어제 $time"
            else -> "${z.monthValue}.${z.dayOfMonth} $time"
        }
    }

    fun nowIso(): String = Instant.now().toString()

    fun newId(): String = UUID.randomUUID().toString()
}
