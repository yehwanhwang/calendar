package com.vizney.calendar.domain

/** 할 일 목록에 같이 보이는 일정 준비물 한 줄 */
data class PrepTodo(val occ: Occurrence, val item: ChecklistItem) {
    val event get() = occ.event
}

/**
 * 일정 준비물을 할 일처럼 날짜별로 모은다 (웹 src/lib/prepTodos.ts 와 같은 규칙).
 * - 일정이 시작하는 날에 보인다. 끝난 일정은 뺀다(지난 준비물이 빨간 숫자로 남지 않게).
 * - 반복 일정은 준비물 체크가 모든 회차에 하나라서 다가오는 한 번에만 보인다.
 * - 상대만의 일정(카테고리 owner 가 상대)은 '상대 할 일도 보기'를 켰을 때만.
 */
object PrepTodos {
    fun byDate(events: Collection<CalEvent>, categories: Map<String, Category>, myRole: String?, showPartner: Boolean, today: String): Map<String, List<PrepTodo>> =
        eventsByDate(events, categories, myRole, showPartner, today)
            .mapValues { (_, occs) -> occs.flatMap { o -> o.event.checklist.map { PrepTodo(o, it) } } }
            .filterValues { it.isNotEmpty() }

    /**
     * 준비물이 할 일에 같이 보이는 일정을 날짜별로(아직 준비물이 없는 일정도). '할 일 추가' 칸에서 고를 수 있는 일정이 이것이라,
     * 넣은 준비물은 늘 그 날 목록에 바로 보인다.
     */
    fun eventsByDate(events: Collection<CalEvent>, categories: Map<String, Category>, myRole: String?, showPartner: Boolean, today: String): Map<String, List<Occurrence>> =
        events.asSequence()
            .filter { e ->
                val cat = categories[e.categoryId]
                cat?.isTodo != true &&
                    (cat == null || cat.owner == "both" || cat.owner == myRole || showPartner)
            }
            .mapNotNull { Recurrence.next(it, today) }
            .sortedWith(compareBy({ it.event.startTime ?: "" }, { it.event.title }))
            .groupBy { it.date }
}
