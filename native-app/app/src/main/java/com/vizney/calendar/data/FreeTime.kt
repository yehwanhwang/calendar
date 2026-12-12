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
data class OffGuess(val weekdays: List<Int> = emptyList(), val weeks: Int = 0)

@Serializable
data class FreeDays(
    val days: List<FreeDay> = emptyList(),
    /** 쉬는 날을 아직 모르는 자리(a/b) */
    val missing: List<String> = emptyList(),
    val patterns: Map<String, OffPattern?> = emptyMap(),
    /** 내 패턴이 없을 때 지난 '휴무' 일정으로 짐작한 요일 */
    val guess: OffGuess? = null,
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

    suspend fun dismissGuess() {
        Repo.callFn("dismissOffGuess", JsonObject(emptyMap()))
    }

    suspend fun ask(q: String): FreeAnswer =
        json.decodeFromJsonElement(Repo.callFn("askFreeTime", buildJsonObject { put("q", q) }))
}
