package com.vizney.calendar.domain

/** 반복 일정을 지울 때 '이 날만 / 이후 모두 / 전체', 고칠 때 '이 날만 / 전체'(웹 src/lib/repeatEdit.ts 와 같게) */
object RepeatEdit {
    enum class Scope { One, After, All }

    /** 이 회차만 뺀 모습(되풀이는 그대로) */
    fun without(e: CalEvent, date: String) = e.copy(skipDates = (e.skipDates + date).distinct().sorted())

    /** 이 회차부터 뒤를 모두 끝낸 모습. 첫 회차면 null(통째로 지우면 된다) */
    fun endBefore(e: CalEvent, date: String): CalEvent? = if (date <= e.startDate) null else e.copy(repeatUntil = Dates.addDays(date, -1))

    /** 이 회차를 지운 뒤의 모습. null 이면 일정을 통째로 지운다(남는 회차가 없어도) */
    fun remove(e: CalEvent, date: String, scope: Scope): CalEvent? {
        val next = when (scope) {
            Scope.All -> null
            Scope.One -> without(e, date)
            Scope.After -> endBefore(e, date)
        } ?: return null
        val until = next.repeatUntil ?: return next
        return next.takeIf { Recurrence.expand(it, it.startDate, until).isNotEmpty() }
    }

    /** '이 날만 고치기': 이 회차를 반복 없는 따로 된 일정으로 떼어 낸 모습(저장할 때 원래 일정에서 그날을 뺀다) */
    fun detach(e: CalEvent, date: String): CalEvent = e.copy(
        id = Dates.newId(), startDate = date, endDate = Dates.addDays(date, maxOf(0L, Dates.diffDays(e.endDate, e.startDate))),
        repeat = "none", repeatDays = emptyList(), repeatEvery = 1, repeatUntil = null, skipDates = emptyList(),
        lunarMonth = null, lunarDay = null, lunarLeap = false,
        isAnniversary = false, annKind = null, countDays = null, annFor = null, starred = false,
        checklist = e.checklist.map { it.copy(id = Dates.newId()) },
        sourceUid = null, createdBy = null, updatedBy = null, createdAt = "", updatedAt = "",
    )

    /** '매주 월·수 반복', '2주마다 금 반복 · 3월 31일까지' */
    fun text(e: CalEvent): String {
        if (e.repeat == "none") return ""
        val often = e.repeat == "weekly" && e.repeatEvery > 1
        val every = if (often) "${e.repeatEvery}주마다" else Labels.REPEAT[e.repeat].orEmpty()
        val days = if (e.repeat == "weekly" && e.repeatDays.isNotEmpty() && (e.repeatDays.size > 1 || often)) " " + e.repeatDays.joinToString("·") { Dates.WEEKDAYS[it] } else ""
        val until = e.repeatUntil?.let { " · ${Dates.formatDay(it, it.take(4) != e.startDate.take(4)).substringBefore(" (")}까지" }.orEmpty()
        return "$every$days 반복$until"
    }
}
