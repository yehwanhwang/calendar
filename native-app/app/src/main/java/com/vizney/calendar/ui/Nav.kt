package com.vizney.calendar.ui

import android.net.Uri
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.vizney.calendar.domain.Dates

enum class Tab { Calendar, Diary, Activity, Memo }

/** 다른 앱에서 '공유'로 받은 문자·사진: 새 일정 화면에서 AI 로 읽어 채운다 */
data class CaptureInput(val text: String, val uris: List<Uri>)

/** 아래 탭 위에 겹쳐 여는 화면들 */
sealed interface Screen {
    data class Event(val id: String, val date: String? = null) : Screen
    /** id 가 있으면 고치기, copyOf 가 있으면 그 일정을 복사해 새로 */
    data class Editor(val id: String? = null, val date: String? = null, val copyOf: String? = null, val title: String? = null, val memo: String? = null, val capture: CaptureInput? = null, val annKind: String? = null, val categoryId: String? = null) : Screen
    data class MemoEdit(val id: String? = null) : Screen
    data class DiaryWrite(val id: String? = null) : Screen
    data class DiaryPost(val id: String) : Screen
    data object Settings : Screen
    data object Search : Screen
    data class CategoryEdit(val id: String? = null) : Screen
    /** 둘 다 쉬는 날 목록·물어보기, 내 쉬는 날 설정 */
    data object FreeTime : Screen
    data object OffPattern : Screen
    /** 다가오는 기념일 목록 */
    data object Anniversaries : Screen
    /** 기념일 한 회차: D-day, 둘의 패턴에 맞춘 일정 제안 */
    data class AnniversaryDetail(val eventId: String, val date: String) : Screen
    /** 짝 초대(초대 코드 보여 주기·보내기) */
    data object Invite : Screen
    /** 설정 → 알림: 받을 알림 고르기 */
    data object Notify : Screen
    /** 설정 → 휴지통 */
    data object Trash : Screen
}

object Nav {
    var tab by mutableStateOf(Tab.Calendar)
    val stack = mutableStateListOf<Screen>()
    /** 달력에서 고른 날 */
    var selected by mutableStateOf(Dates.today())
    /** 달력이 보여 줄 달 (그 달의 아무 날) */
    var jumpTo by mutableStateOf<String?>(null)
    /** 아래 하루 일정 시트를 펼쳤는지 (평소엔 한 줄로 접혀 달력이 화면을 채운다) */
    var sheetOpen by mutableStateOf(false)
    /** 메모 탭에서 거르는 카테고리 (null = 전체). 새 메모의 기본 카테고리도 이것 */
    var memoFilter by mutableStateOf<String?>(null)
    /** 일정 복사 중: 이 일정을 달력에서 고른 날들(copyPicks)로 */
    var copyFrom by mutableStateOf<String?>(null)
    val copyPicks = mutableStateListOf<String>()

    fun startCopy(eventId: String, fromDate: String) {
        copyPicks.clear()
        copyFrom = eventId
        stack.clear()
        tab = Tab.Calendar
        sheetOpen = false
        selected = fromDate
        jumpTo = fromDate
    }

    /**
     * 달력에 표시하는 중: 밑줄 친 날(markWork)과 날짜 스티커(markDays), 생리 기록(markPeriod). 시작할 때 내가 이미 해 둔 것으로 채운다.
     * brush = 지금 고른 것: null 이면 밑줄, Period.BRUSH 면 생리, 아니면 그 스티커(마지막에 쓴 것이 남는다)
     */
    var marking by mutableStateOf(false)
    val markWork = mutableStateListOf<String>()
    val markDays = mutableStateMapOf<String, List<String>>()
    private var startWork: Set<String> = emptySet()
    private var startDays: Map<String, List<String>> = emptyMap()
    val markPeriod = mutableStateListOf<String>()
    private var startPeriod: Set<String> = emptySet()
    var brush by mutableStateOf<String?>(null)

    /** date 가 있으면 그날에도 고른 것을 넣는다(이미 있으면 그대로 둔다) */
    fun startMarking(work: List<String>, days: Map<String, List<String>>, date: String?, period: List<String> = emptyList()) {
        endCopy()
        startWork = work.toSet(); startDays = days.toMap(); startPeriod = period.toSet()
        markWork.clear(); markWork.addAll(work)
        markDays.clear(); markDays.putAll(days)
        markPeriod.clear(); markPeriod.addAll(period)
        if (date != null && !hasMark(date)) toggleMark(date)
        sheetOpen = false
        marking = true
    }

    private fun hasMark(date: String): Boolean = when (val b = brush) {
        null -> date in markWork
        com.vizney.calendar.domain.Period.BRUSH -> date in markPeriod
        else -> b in markDays[date].orEmpty()
    }

    /** 표시 중 날짜 누르기: 고른 것이 있으면 빼고 없으면 넣는다. 스티커가 꽉 찬 날이면 false */
    fun toggleMark(date: String): Boolean {
        val b = brush
        if (b == null) {
            if (date in markWork) markWork.remove(date) else markWork.add(date)
            return true
        }
        if (b == com.vizney.calendar.domain.Period.BRUSH) {
            // 시작한 날만 누르면 평균 기간만큼 채우고, 기간 안을 누르면 거기서 끊는다
            val next = com.vizney.calendar.domain.Period.toggle(markPeriod.toList(), date)
            markPeriod.clear(); markPeriod.addAll(next)
            return true
        }
        val list = markDays[date].orEmpty()
        if (b in list) {
            if (list.size == 1) markDays.remove(date) else markDays[date] = list - b
            return true
        }
        if (list.size >= com.vizney.calendar.domain.Marks.STICKER_MAX) return false
        markDays[date] = list + b
        return true
    }

    /** 시작 때와 달라진 밑줄: 넣을 날, 뺄 날 */
    fun workChanges(): Pair<List<String>, List<String>> = markWork.filter { it !in startWork } to startWork.filter { it !in markWork }

    /** 시작 때와 달라진 생리 기록: 넣을 날, 뺄 날 */
    fun periodChanges(): Pair<List<String>, List<String>> = markPeriod.filter { it !in startPeriod } to startPeriod.filter { it !in markPeriod }

    /** 시작 때와 달라진 스티커: 날짜 → 그날 스티커 전체(다 뗐으면 빈 목록) */
    fun dayChanges(): Map<String, List<String>> {
        val out = LinkedHashMap<String, List<String>>()
        for ((d, l) in markDays) if (startDays[d] != l) out[d] = l
        for (d in startDays.keys) if (d !in markDays) out[d] = emptyList()
        return out
    }

    fun endMarking() {
        marking = false
        markWork.clear(); markDays.clear(); markPeriod.clear()
        startWork = emptySet(); startDays = emptyMap(); startPeriod = emptySet()
    }

    fun endCopy() {
        copyFrom = null
        copyPicks.clear()
    }

    fun push(s: Screen) {
        stack.add(s)
    }

    fun pop(): Boolean {
        if (stack.isEmpty()) return false
        stack.removeAt(stack.lastIndex)
        return true
    }

    fun replace(s: Screen) {
        if (stack.isNotEmpty()) stack.removeAt(stack.lastIndex)
        stack.add(s)
    }

    /** 일정을 저장·삭제한 뒤: 달력의 그 날로 */
    fun goHome(date: String?) {
        stack.clear()
        tab = Tab.Calendar
        if (date != null) {
            selected = date
            jumpTo = date
            sheetOpen = true
        }
    }

    /** 공유하기로 받은 문자·사진 → 새 일정 화면에서 바로 읽기 */
    fun openCapture(input: CaptureInput) {
        endCopy()
        stack.clear()
        tab = Tab.Calendar
        push(Screen.Editor(date = Dates.today(), capture = input))
    }

    /** 알림에 실린 주소('./#/event/ID?d=날짜', './#/diary' …)로 간다 */
    fun openUrl(url: String) {
        val path = url.substringAfter('#', "/")
        val (p, q) = path.substringBefore('?') to path.substringAfter('?', "")
        val parts = p.trim('/').split('/')
        when (parts.firstOrNull()) {
            "event" -> parts.getOrNull(1)?.let { id ->
                val d = q.split('&').firstOrNull { it.startsWith("d=") }?.substringAfter("d=")
                stack.clear()
                tab = Tab.Calendar
                push(Screen.Event(id, d))
            }
            "anniversary" -> {
                val e = q.split('&').firstOrNull { it.startsWith("e=") }?.substringAfter("e=")
                val d = q.split('&').firstOrNull { it.startsWith("d=") }?.substringAfter("d=")
                stack.clear()
                tab = Tab.Calendar
                if (e != null && d != null) push(Screen.AnniversaryDetail(e, d)) else push(Screen.Anniversaries)
            }
            "diary", "album" -> { stack.clear(); tab = Tab.Diary }
            "memo" -> { stack.clear(); tab = Tab.Memo }
            "activity" -> { stack.clear(); tab = Tab.Activity }
            "free" -> { stack.clear(); tab = Tab.Calendar; push(Screen.FreeTime) }
            else -> { stack.clear(); tab = Tab.Calendar }
        }
    }
}
