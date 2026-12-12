package com.vizney.calendar.domain

import com.vizney.calendar.data.OffPattern

/**
 * 달력 칸 빗금용: 날짜마다 나·짝이 쉬는지. 서버 server/freetime.js(personDay·isOffDay)와 같은 규칙.
 * - 일정 제목이 패턴보다 앞선다: '휴무·연차·휴가…' → 쉼, '출근·근무·당직…' → 일함, 반차·조퇴는 안 침.
 * - 일정 주인은 카테고리 owner: both 면 두 사람 다, husband/a · wife/b 면 그 사람.
 * - 패턴(내 쉬는 날 설정)도 일정도 없으면 모름(null) → 쉬는 날로 치지 않는다.
 */
object OffDays {
    private val OFF_WORDS = Regex("휴무|쉬는\\s*날|연차|월차|휴가|오프|대체\\s*휴일|day\\s*off|\\boff\\b", RegexOption.IGNORE_CASE)
    private val WORK_WORDS = Regex("출근|근무|당직|야근|특근|나이트|이브닝|\\bduty\\b", RegexOption.IGNORE_CASE)
    private val HALF_WORDS = Regex("반차|반반차|조퇴")

    /** 서버 자리 이름: 새 서버는 a/b, 옛 데이터는 husband/wife */
    fun seat(role: String?): String = when (role) {
        "wife", "b" -> "b"
        else -> "a"
    }

    /** 일정 제목으로 본 그날: "off" | "work" | null */
    fun kindOf(title: String): String? = when {
        HALF_WORDS.containsMatchIn(title) -> null
        OFF_WORDS.containsMatchIn(title) -> "off"
        WORK_WORDS.containsMatchIn(title) -> "work"
        else -> null
    }

    /** 패턴만으로 본 그날: true(쉼) / false(일함) / null(패턴 없음) */
    fun isOffByPattern(pattern: OffPattern?, date: String, isHoliday: (String) -> Boolean = Holidays::isHoliday): Boolean? {
        if (pattern == null) return null
        if (date in pattern.extraWork) return false
        if (date in pattern.extraOff) return true
        if (pattern.holidays && isHoliday(date)) return true
        pattern.cycle?.let { c ->
            val len = c.work + c.off
            if (len <= 0) return null
            val n = ((Dates.diffDays(date, c.start) % len) + len) % len
            return n >= c.work
        }
        return Dates.weekday(date) in pattern.weekdays
    }

    /** 그날 두 사람: a·b 가 쉬면 true */
    data class Day(val a: Boolean, val b: Boolean) {
        val both get() = a && b
        val any get() = a || b
    }

    /**
     * from~to(둘 다 포함) 중 한 사람이라도 쉬는 날만 담는다.
     * occs 는 할 일을 뺀 일정을 펼친 것(가린 카테고리도 넣어야 맞다), categories 는 id → 카테고리.
     */
    fun range(
        occs: List<Occurrence>,
        categories: Map<String, Category>,
        patterns: Map<String, OffPattern?>,
        from: String,
        to: String,
        isHoliday: (String) -> Boolean = Holidays::isHoliday,
    ): Map<String, Day> {
        // 날짜 → 자리별 일정 판정(off 가 work 보다 앞선다)
        val marks = HashMap<String, MutableMap<String, String>>()
        for (o in occs) {
            if (categories[o.event.categoryId]?.isTodo == true) continue
            val kind = kindOf(o.event.title) ?: continue
            val owner = when (categories[o.event.categoryId]?.owner) {
                "husband", "a" -> listOf("a")
                "wife", "b" -> listOf("b")
                else -> listOf("a", "b")
            }
            var d = if (o.date < from) from else o.date
            while (d <= o.endDate && d <= to) {
                val m = marks.getOrPut(d) { HashMap() }
                for (w in owner) if (m[w] != "off") m[w] = kind
                d = Dates.addDays(d, 1)
            }
        }
        val out = HashMap<String, Day>()
        var d = from
        while (d <= to) {
            val m = marks[d]
            fun off(w: String): Boolean = when (m?.get(w)) {
                "off" -> true
                "work" -> false
                else -> isOffByPattern(patterns[w], d, isHoliday) == true
            }
            val day = Day(off("a"), off("b"))
            if (day.any) out[d] = day
            d = Dates.addDays(d, 1)
        }
        return out
    }
}
