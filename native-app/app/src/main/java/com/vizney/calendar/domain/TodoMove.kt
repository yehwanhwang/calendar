package com.vizney.calendar.domain

/** 방금 미룬 할 일: 안내의 '되돌리기'가 쓴다. index = 원래 목록에서의 자리 */
data class TodoMoved(val itemId: String, val from: String, val to: String, val index: Int)

/** 할 일 하나를 다른 날로 옮기는 규칙 (웹 src/lib/todoMove.ts 와 같은 규칙) */
object TodoMove {
    /** 미룰 날: 오늘·앞날의 할 일은 다음 날, 지난 날에 남은 할 일은 오늘 */
    fun next(date: String, today: String): String = if (date < today) today else Dates.addDays(date, 1)

    /** 첫 단추 이름. 오늘 할 일이면 '내일', 지난 날에 남은 것이면 '오늘', 앞날의 것이면 '다음 날' */
    fun nextLabel(date: String, today: String): String = if (date < today) "오늘" else if (date == today) "내일" else "다음 날"

    /** '다음 주': 그날(지난 날이면 오늘)에서 이레 뒤 */
    fun nextWeek(date: String, today: String): String = Dates.addDays(maxOf(date, today), 7)

    /** '내일로' · '오늘로' · '12월 29일로' */
    fun label(to: String, today: String): String = when (to) {
        today -> "오늘로"
        Dates.addDays(today, 1) -> "내일로"
        else -> Dates.formatDay(to).substringBefore(" (") + "로"
    }

    fun text(m: TodoMoved, today: String): String = "${label(m.to, today)} ${if (m.to > m.from) "미뤘어요" else "옮겼어요"}"

    /** 차례로 저장할 것과, 비어서 지울 목록 */
    data class Plan(val saves: List<CalEvent>, val remove: CalEvent?)

    /**
     * 받는 날에 먼저 넣고 나서 원래 날에서 뺀다(중간에 끊겨도 할 일이 사라지지 않게).
     * 혼자 있던 할 일이고 그날 목록이 없으면 목록째 날짜만 바꾼다. 옮길 것이 없으면 null.
     */
    fun plan(events: Collection<CalEvent>, src: CalEvent, itemId: String, to: String, newId: String, index: Int? = null): Plan? {
        val item = src.checklist.firstOrNull { it.id == itemId } ?: return null
        if (src.startDate == to) return null
        val rest = src.checklist.filter { it.id != itemId }
        val dst = events.firstOrNull { it.id != src.id && it.categoryId == src.categoryId && it.startDate == to && it.createdBy == src.createdBy }
        if (dst == null && rest.isEmpty()) return Plan(listOf(src.copy(startDate = to, endDate = to)), null)
        val list = dst?.checklist.orEmpty().toMutableList()
        list.add((index ?: list.size).coerceIn(0, list.size), item)
        val put = dst?.copy(checklist = list)
            ?: CalEvent(id = newId, title = src.title, categoryId = src.categoryId, startDate = to, endDate = to, checklist = list, createdBy = src.createdBy)
        return if (rest.isEmpty()) Plan(listOf(put), src) else Plan(listOf(put, src.copy(checklist = rest)), null)
    }
}
