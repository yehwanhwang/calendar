package com.vizney.calendar.domain

import kotlinx.serialization.Serializable

/** 캡처·문자로 일정 넣기: 서버 parseEventDraft 가 돌려주는 일정 초안 (저장 전, 사람이 고친다) */
@Serializable
data class EventDraft(
    val title: String,
    val startDate: String,
    val endDate: String = startDate,
    /** null 이면 하루 종일 */
    val startTime: String? = null,
    val endTime: String? = null,
    val location: String = "",
    val categoryId: String? = null,
    /** 예약 번호 등. 장소는 location 에 따로 온다(부를 때 place = true) */
    val memo: String = "",
    val checklist: List<String> = emptyList(),
)

@Serializable
data class EventDraftResult(val events: List<EventDraft> = emptyList(), val note: String = "")

/** 초안을 편집 화면의 일정에 채운다 (id·반복 등은 그대로) */
fun CalEvent.fillFrom(d: EventDraft, validCategory: (String) -> Boolean): CalEvent {
    val st = d.startTime
    val et = when {
        st == null -> null
        d.endTime != null -> d.endTime
        else -> java.time.LocalTime.parse(st).let { if (it.hour >= 23) "23:59" else it.plusHours(1).toString().take(5) }
    }
    return copy(
        title = d.title.take(200),
        startDate = d.startDate,
        endDate = if (d.endDate >= d.startDate) d.endDate else d.startDate,
        startTime = st,
        endTime = et,
        categoryId = d.categoryId?.takeIf(validCategory) ?: categoryId,
        place = d.location.trim().take(200),
        memo = d.memo.take(5000),
        checklist = d.checklist.map { ChecklistItem(Dates.newId(), it.take(200)) },
    )
}
