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
    data class Editor(val id: String? = null, val date: String? = null, val copyOf: String? = null, val title: String? = null, val memo: String? = null, val capture: CaptureInput? = null, val annKind: String? = null) : Screen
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

    /** 날짜 이모지 찍기 중: 날짜 → 이모지. 시작할 때 내가 이미 찍은 것으로 채운다. brush = 지금 고른 이모지 */
    var marking by mutableStateOf(false)
    val markDays = mutableStateMapOf<String, String>()
    var markStart: Map<String, String> = emptyMap()
    var brush by mutableStateOf("💼")
    /** 이번에 앱을 켠 뒤 찍어 본 적 있는지(없으면 처음 붓은 일하는 날 이모지) */
    var brushUsed = false

    /** date 가 있으면 그날도: 빈 날이면 brush 로 찍고, 이미 찍힌 날이면 그 이모지를 brush 로 고른다 */
    fun startMarking(existing: Map<String, String>, brush: String, date: String?) {
        endCopy()
        markStart = existing.toMap()
        markDays.clear(); markDays.putAll(existing)
        this.brush = brush
        if (date != null) { val had = markDays[date]; if (had != null) this.brush = had else markDays[date] = brush }
        sheetOpen = false
        marking = true
    }

    /** 찍기 중 날짜 누르기: 같은 이모지면 지우고, 아니면 고른 이모지로 */
    fun toggleMark(date: String) {
        brushUsed = true
        if (markDays[date] == brush) markDays.remove(date) else markDays[date] = brush
    }

    /** 시작 때와 달라진 날: 날짜 → 이모지(지운 날은 null) */
    fun markChanges(): Map<String, String?> {
        val out = LinkedHashMap<String, String?>()
        for ((d, e) in markDays) if (markStart[d] != e) out[d] = e
        for (d in markStart.keys) if (d !in markDays) out[d] = null
        return out
    }

    fun endMarking() {
        marking = false
        markDays.clear()
        markStart = emptyMap()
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
