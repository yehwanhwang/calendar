package com.vizney.calendar.data

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.encodeToJsonElement
import kotlinx.serialization.json.put

/** 쉬는 날 패턴(서버 member.prefs.offPattern 과 같은 모양) */
@Serializable
data class OffPattern(
    /** 고정 휴무 요일 0=일 … 6=토 */
    val weekdays: List<Int> = emptyList(),
    /** 교대 근무: start 부터 work 일 일하고 off 일 쉼 (있으면 weekdays 대신) */
    val cycle: OffCycle? = null,
    /** 공휴일에 쉼 */
    val holidays: Boolean = true,
    val extraOff: List<String> = emptyList(),
    val extraWork: List<String> = emptyList(),
    /** 출근 일정을 날짜마다 적는 사람: 출근 일정이 있는 달은 출근 없는 날이 쉬는 날(서버가 채움) */
    val markedOnly: Boolean = false,
    /** 어디서 왔는지(서버가 채움): set 고친 값 · ai AI 가 일정을 보고 · events 일정 짐작 */
    val source: String = "set",
)

@Serializable
data class OffCycle(val start: String, val work: Int, val off: Int)

@Serializable
data class Busy(val who: String, val title: String, val startTime: String? = null, val endTime: String? = null)

@Serializable
data class FreeDay(
    val date: String,
    val weekday: Int = 0,
    /** 쉬는 이유: a/b 자리별 한 마디(월요일 휴무, 연차, 크리스마스 …) */
    val reasons: Map<String, String?> = emptyMap(),
    /** 이미 함께 잡은 일정 제목 */
    val planned: List<String> = emptyList(),
    val busy: List<Busy> = emptyList(),
    /** all | partial | planned */
    val free: String = "all",
)

@Serializable
data class Like(val what: String, val count: Int = 0, val where: String? = null)

/** 일정에서 읽은 둘의 활동(자주 한 것·제안) */
@Serializable
data class CoupleProfile(
    val likes: List<Like> = emptyList(),
    val ideas: List<String> = emptyList(),
    val summary: String = "",
    val source: String? = null,
)

@Serializable
data class FreeDays(
    val days: List<FreeDay> = emptyList(),
    /** 쉬는 날을 아직 모르는 자리(a/b) */
    val missing: List<String> = emptyList(),
    /** 사람별로 파악한 쉬는 패턴(a/b) */
    val patterns: Map<String, OffPattern?> = emptyMap(),
    val profile: CoupleProfile? = null,
)

@Serializable
data class DatePick(val date: String, val idea: String)

@Serializable
data class FreeAnswer(
    val answer: String = "",
    val picks: List<DatePick> = emptyList(),
    val days: List<FreeDay> = emptyList(),
    /** AI 가 답했는지(false 면 계산만으로 답함) */
    val ai: Boolean = false,
    val reason: String? = null,
)

/** 둘의 쉬는 날 찾기(서버 server/features/freetime.js) */
object FreeTime {
    suspend fun days(from: String, to: String): FreeDays =
        json.decodeFromJsonElement(Repo.callFn("freeDays", buildJsonObject { put("from", from); put("to", to) }))

    /** 짐작이 틀렸을 때 고치기. pattern 이 null 이면 다시 일정으로 알아서 파악 */
    suspend fun setPattern(pattern: OffPattern?, region: String?, weekly: Boolean) {
        Repo.callFn(
            "setOffPattern",
            buildJsonObject {
                put("pattern", if (pattern == null) JsonNull else json.encodeToJsonElement(pattern))
                put("region", region?.trim()?.ifBlank { null })
                put("weekly", weekly)
            },
        )
        Repo.pull()
    }

    suspend fun ask(q: String): FreeAnswer =
        json.decodeFromJsonElement(Repo.callFn("askFreeTime", buildJsonObject { put("q", q) }))
}
