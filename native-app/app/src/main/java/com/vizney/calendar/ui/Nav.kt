package com.vizney.calendar.ui

import android.net.Uri
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.vizney.calendar.data.json
import com.vizney.calendar.domain.Dates
import com.vizney.calendar.domain.Notify
import kotlinx.serialization.Serializable
import kotlinx.serialization.Transient

enum class Tab { Calendar, Diary, Activity, Memo }

/** 다른 앱에서 '공유'로 받은 문자·사진: 새 일정 화면에서 AI 로 읽어 채운다 */
data class CaptureInput(val text: String, val uris: List<Uri>)

/** 아래 탭 위에 겹쳐 여는 화면들. 폰이 앱을 내려도 돌아오게 글로 적어 둘 수 있다(Nav.save) */
@Serializable
sealed interface Screen {
    @Serializable
    data class Event(val id: String, val date: String? = null) : Screen
    /** id 가 있으면 고치기, copyOf 가 있으면 그 일정을 복사해 새로. one = 반복 일정에서 그날 하루만 고치기, at = 공유로 받은 때(받을 때마다 새 화면) */
    @Serializable
    data class Editor(val id: String? = null, val date: String? = null, val copyOf: String? = null, val title: String? = null, val memo: String? = null, @Transient val capture: CaptureInput? = null, val annKind: String? = null, val categoryId: String? = null, val one: String? = null, val at: Long = 0) : Screen
    @Serializable
    data class MemoEdit(val id: String? = null) : Screen
    @Serializable
    data class DiaryWrite(val id: String? = null) : Screen
    @Serializable
    data class DiaryPost(val id: String) : Screen
    @Serializable
    data object Settings : Screen
    @Serializable
    data object Search : Screen
    /** tab = 새 기본 달력(탭 달력으로 따로 쓰는 카테고리) 만들기, open = 만든 뒤 그 탭을 바로 열기 */
    @Serializable
    data class CategoryEdit(val id: String? = null, val tab: Boolean = false, val open: Boolean = false) : Screen
    /** 탭 달력 만들기(id 없음)·이름 바꾸기·지우기 */
    /** open = 저장하면 그 달력을 바로 연다(달력 화면의 목록에서 새로 만들 때) */
    /** id 가 없으면 새 달력: kind 가 없으면 템플릿 고르기부터, 'mark' 면 체크 달력 만들기 */
    @Serializable
    data class CalTabEdit(val id: String? = null, val open: Boolean = false, val kind: String? = null) : Screen
    /** 둘 다 쉬는 날 목록·물어보기, 내 쉬는 날 설정 */
    @Serializable
    data object FreeTime : Screen
    @Serializable
    data object OffPattern : Screen
    /** 다가오는 기념일 목록 */
    @Serializable
    data object Anniversaries : Screen
    /** 기념일 한 회차: D-day, 둘의 패턴에 맞춘 일정 제안 */
    @Serializable
    data class AnniversaryDetail(val eventId: String, val date: String) : Screen
    /** 받은 초대 코드로 들어가기(이미 혼자 쓰는 캘린더가 있을 때) */
    @Serializable
    data class Join(val code: String = "") : Screen
    /** 짝 초대(초대 코드 보여 주기·보내기) */
    @Serializable
    data object Invite : Screen
    /** 설정 → 알림: 받을 알림 고르기 */
    @Serializable
    data object Notify : Screen
    /** 설정 → 휴지통 */
    @Serializable
    data object Trash : Screen
    /** 어제보다 오래된 할 일(할 일 위젯의 '지난 할 일 n개') */
    @Serializable
    data object LateTodos : Screen
}

object Nav {
    /** 오늘. 앱을 켜 둔 채 자정이 지나면 바뀐다(MainActivity 가 보고 있는 동안 확인한다) */
    var today by mutableStateOf(Dates.today())
        private set

    /** 앱이 화면에 보이는 동안(MainActivity 가 켜고 끈다). 폰을 끄거나 다른 앱으로 가면 false */
    @Volatile var visible = false

    /** 지금 보고 있는 대화(일정 방·일기 글)에 온 알림인지: 띄우지 않는다 */
    fun watching(tag: String?): Boolean {
        if (!visible) return false
        val top = stack.lastOrNull()
        return Notify.watching(tag, (top as? Screen.Event)?.id, (top as? Screen.DiaryPost)?.id)
    }

    var tab by mutableStateOf(Tab.Calendar)
    val stack = mutableStateListOf<Screen>()
    /** 달력에서 고른 날 */
    var selected by mutableStateOf(Dates.today())
    /** 보고 있는 탭 달력 id. 빈 글이면 일정 달력 */
    var calTab by mutableStateOf("")
    /** 달력이 보여 줄 달 (그 달의 아무 날) */
    var jumpTo by mutableStateOf<String?>(null)
    /** 아래 하루 일정 시트를 펼쳤는지 (평소엔 한 줄로 접혀 달력이 화면을 채운다) */
    var sheetOpen by mutableStateOf(false)
    /** 위젯의 할 일 '+': 시트의 '할 일 추가' 칸에 커서를 두고 키보드를 띄운다 */
    var addTodo by mutableStateOf(false)
    /** 메모 탭에서 거르는 카테고리 (null = 전체). 새 메모의 기본 카테고리도 이것 */
    var memoFilter by mutableStateOf<String?>(null)
    /** 일정 복사 중: 이 일정을 달력에서 고른 날들(copyPicks)로 */
    var copyFrom by mutableStateOf<String?>(null)
    val copyPicks = mutableStateListOf<String>()

    // ---- 저장하지 않은 글 지키기(ui/Keep.kt) ----

    /** 지금 화면에 저장하지 않은 것이 있으면 나갈 때 물을 말. LeaveGuard 가 적어 둔다 */
    var guard by mutableStateOf<String?>(null)
    var guardOf: Any? = null
    /** 버릴지 묻는 동안 기다리는 일 */
    var leaving by mutableStateOf<(() -> Unit)?>(null)

    /** 화면을 떠나는 일(뒤로·취소·알림 누르기). 저장하지 않은 것이 있으면 먼저 묻는다 */
    fun leave(go: () -> Unit) {
        if (guard == null) go() else leaving = go
    }

    /** 자정이 지났으면 오늘을 바꾼다. 어제(그때의 오늘)를 고르고 있었으면 고른 날도 오늘로 */
    fun rollover() {
        val now = Dates.today()
        if (now == today) return
        if (selected == today && copyFrom == null) { selected = now; jumpTo = now }
        today = now
    }

    // ---- 폰이 앱을 내렸다가 다시 열 때 ----

    @Serializable
    private data class Saved(val tab: Tab, val stack: List<Screen>, val selected: String, val today: String, val calTab: String, val sheetOpen: Boolean, val memoFilter: String?)
    private var alive = false

    fun save(): String = json.encodeToString(Saved.serializer(), Saved(tab, stack.toList(), selected, today, calTab, sheetOpen, memoFilter))

    /** 앱이 새로 켜졌을 때만 되돌린다(화면만 다시 만들어진 것이면 이 값들이 그대로 있다) */
    fun restore(text: String?) {
        if (alive) return
        alive = true
        val v = text?.let { t -> runCatching { json.decodeFromString(Saved.serializer(), t) }.getOrNull() } ?: return
        tab = v.tab
        stack.clear(); stack.addAll(v.stack)
        selected = v.selected; calTab = v.calTab; sheetOpen = v.sheetOpen; memoFilter = v.memoFilter
        today = v.today
        rollover()
    }

    /** 겹친 화면 하나의 이름표(그 화면에서 쓰던 값을 이 이름으로 적어 둔다) */
    fun keyOf(depth: Int, s: Screen): String = "$depth:" + json.encodeToString(Screen.serializer(), s).hashCode()

    /** inTab = 기본 달력(탭 달력)의 일정을 복사할 때 그 탭(복사한 일정이 보이는 달력에서 날을 고르게) */
    fun startCopy(eventId: String, fromDate: String, inTab: String = "") {
        copyPicks.clear()
        copyFrom = eventId
        stack.clear()
        tab = Tab.Calendar
        calTab = inTab
        sheetOpen = false
        selected = fromDate
        jumpTo = fromDate
    }

    /** 탭 달력을 그 날짜로 연다(대화 탭의 AI 가 넣은 날을 눌렀을 때, 띠의 생리 예정) */
    fun openTab(id: String, date: String? = null) {
        endCopy()
        stack.clear()
        tab = Tab.Calendar
        calTab = id
        sheetOpen = false
        if (date != null) { selected = date; jumpTo = date }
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

    /** 일정을 저장·삭제한 뒤: 달력의 그 날로. 기본 달력(탭 달력)의 일정이면 그 탭(inTab)으로 */
    fun goHome(date: String?, inTab: String = "") {
        stack.clear()
        tab = Tab.Calendar
        calTab = inTab
        if (date != null) {
            selected = date
            jumpTo = date
            sheetOpen = true
        }
    }

    /** 공유하기로 받은 문자·사진 → 새 일정 화면에서 바로 읽기 */
    fun openCapture(input: CaptureInput) = leave {
        endCopy()
        stack.clear()
        tab = Tab.Calendar
        push(Screen.Editor(date = Dates.today(), capture = input, at = System.currentTimeMillis()))
    }

    /** 초대 링크로 받은 코드. 아직 로그인·캘린더가 없으면 시작 화면이, 있으면 들어가기 화면이 쓴다 */
    var inviteCode by mutableStateOf("")

    fun openInvite(code: String) = leave {
        endCopy()
        stack.clear()
        tab = Tab.Calendar
        inviteCode = code
    }

    /** 알림에 실린 주소('./#/event/ID?d=날짜', './#/diary' …)로 간다 */
    fun openUrl(url: String) = leave { route(url) }

    private fun route(url: String) {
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
            // 홈 화면 위젯(widget/Widgets.kt): 날짜 칸, 달력의 '+', 할 일의 '+'
            "day", "new", "todo" -> {
                val d = q.split('&').firstOrNull { it.startsWith("d=") }?.substringAfter("d=") ?: Dates.today()
                endCopy()
                goHome(d)
                if (parts[0] == "new") { sheetOpen = false; push(Screen.Editor(date = d)) }
                addTodo = parts[0] == "todo"
            }
            // 할 일 위젯의 '지난 할 일 n개'
            "late" -> { endCopy(); stack.clear(); tab = Tab.Calendar; push(Screen.LateTodos) }
            "diary", "album" -> { stack.clear(); tab = Tab.Diary }
            "memo" -> { stack.clear(); tab = Tab.Memo }
            "activity" -> { stack.clear(); tab = Tab.Activity }
            "free" -> { stack.clear(); tab = Tab.Calendar; push(Screen.FreeTime) }
            else -> { stack.clear(); tab = Tab.Calendar; calTab = "" }
        }
    }
}
