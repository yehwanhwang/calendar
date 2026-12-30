package com.vizney.calendar.domain

import kotlinx.serialization.Serializable

// 서버(Apps Script)·웹(source/src/lib/types.ts)과 같은 모양. 날짜는 한국 시간 'YYYY-MM-DD', 시각은 'HH:MM'.

@Serializable
data class Category(
    val id: String,
    val name: String = "",
    val color: String = "gray",
    /** both | a | b (예전 서버 husband | wife): 서버의 자리 값, 화면에는 이름으로 */
    val owner: String = "both",
    /** event | todo (날짜별 체크리스트) */
    val kind: String = "event",
    val notify: Boolean = true,
    val sort: Int = 0,
    /** 탭 달력으로 따로 쓰는 카테고리(기본 달력): 일정 달력에는 안 보이고 달력 위 제 탭에서만 보인다 */
    val tab: Boolean = false,
) {
    val isTodo get() = kind == "todo"
    /** 일정 달력에서 쓰는 보통 카테고리(할 일·기본 달력 빼고) */
    val isEvent get() = kind != "todo" && !tab
}

@Serializable
data class ChecklistItem(
    val id: String,
    val text: String = "",
    val done: Boolean = false,
    val doneBy: String? = null,
)

@Serializable
data class CalEvent(
    val id: String,
    val title: String = "",
    val categoryId: String? = null,
    val startDate: String,
    val endDate: String = startDate,
    /** null 이면 하루 종일 */
    val startTime: String? = null,
    val endTime: String? = null,
    /** none | daily | weekly | monthly | yearly | lunar_yearly */
    val repeat: String = "none",
    val repeatDays: List<Int> = emptyList(),
    /** 매주 반복을 몇 주마다(2 = 격주) */
    val repeatEvery: Int = 1,
    /** 반복이 끝나는 날(이날까지 시작하는 회차만). null 이면 계속 */
    val repeatUntil: String? = null,
    /** 하루만 뺀 회차의 시작일들 */
    val skipDates: List<String> = emptyList(),
    val lunarMonth: Int? = null,
    val lunarDay: Int? = null,
    val lunarLeap: Boolean = false,
    val isAnniversary: Boolean = false,
    /** 기념일 종류: dating | wedding | birthday | other (isAnniversary 일 때만) */
    val annKind: String? = null,
    /** 시작일부터 날을 센다(100일·200일…). null 이면 사귄 날만 센다 */
    val countDays: Boolean? = null,
    /** 생일이면 누구 생일인지(멤버 userId) */
    val annFor: String? = null,
    /** 하트를 켠, 매년 돌아오지 않는 일정: 달력 위 띠에 D-day 로 보인다(기념일과 달리 알림은 없다) */
    val starred: Boolean = false,
    /** 장소. 누르면 지도가 열린다 */
    val place: String = "",
    /** 시작 몇 분 전에 알릴지(하루 종일이면 그날 오전 9시 기준). null 이면 알리지 않는다 (domain/Remind.kt) */
    val remind: Int? = null,
    val memo: String = "",
    val checklist: List<ChecklistItem> = emptyList(),
    val sourceUid: String? = null,
    val createdBy: String? = null,
    val updatedBy: String? = null,
    val createdAt: String = "",
    val updatedAt: String = "",
) {
    val allDay get() = startTime == null
}

@Serializable
data class Reaction(val userId: String, val emoji: String)

@Serializable
data class Comment(
    val id: String,
    val eventId: String,
    val authorId: String? = null,
    val authorName: String? = null,
    val body: String = "",
    val createdAt: String = "",
    val reactions: List<Reaction> = emptyList(),
    /** 대화에 올린 사진(준비물 캡처 등). 사진만 보내면 body 는 빈 글 */
    val photos: List<DiaryPhoto> = emptyList(),
    /** 대화에 올린 PDF 하나. body 는 'PDF: 이름'이지만 화면은 카드로 보인다(PdfFile) */
    val file: ChatFile? = null,
    /** 대화에 올린 동영상 하나. photos[0] 은 그 첫 장면이다(VideoFile) */
    val video: ChatVideo? = null,
    /** AI 가 남긴 말: authorId 없이 authorName Bot.NAME (서버 features/prep.js) */
    val bot: Boolean = false,
    /** 예전(PR 36) 물음 아래 한 줄 답. 지금은 다른 AI 말과 같이 말풍선으로 보인다 */
    val note: Boolean = false,
    /** AI 가 찾아보는 중(••• 말풍선, 답이 오면 같은 말이 채워진다) */
    val pending: Boolean = false,
    /** AI 가 권한 준비물. '준비물에 넣기'로 일정 준비물에 넣는다 */
    val items: List<String> = emptyList(),
    val itemsAdded: Boolean = false,
    val replyTo: String? = null,
)

@Serializable
data class Memo(
    val id: String,
    val title: String = "",
    val body: String = "",
    /** 일정과 같은 카테고리(할 일 제외). 없으면 null */
    val categoryId: String? = null,
    val createdBy: String? = null,
    val createdAt: String = "",
    val updatedAt: String = "",
)

/** 일정 대화의 PDF: 저장소 파일 id·이름·바이트 */
@Serializable
data class ChatFile(val id: String, val name: String = "", val size: Long = 0)

/** 일정 대화의 동영상: 저장소 파일 id·종류·바이트·길이(밀리초) */
@Serializable
data class ChatVideo(val id: String, val type: String = "video/mp4", val size: Long = 0, val ms: Long = 0)

@Serializable
data class DiaryPhoto(val f: String, val t: String, val w: Int = 1, val h: Int = 1)

@Serializable
data class DiaryComment(
    val id: String,
    val authorId: String? = null,
    val body: String = "",
    val createdAt: String = "",
)

@Serializable
data class DiaryPost(
    val id: String,
    val date: String,
    val body: String = "",
    val photos: List<DiaryPhoto> = emptyList(),
    val likes: List<String> = emptyList(),
    val comments: List<DiaryComment> = emptyList(),
    val createdBy: String? = null,
    val createdAt: String = "",
    val updatedAt: String = "",
)

@Serializable
data class MemberPrefs(
    val hidden: List<String> = emptyList(),
    val seenAt: String? = null,
    /** 둘의 쉬는 날: 데이트 제안에 쓰는 사는 곳, 주간 알림(서버 setOffPattern 이 저장, savePrefs 는 건드리지 않음) */
    val dateRegion: String? = null,
    val weeklyNudge: Boolean = true,
    /** AI 에 동의한 때(ISO). 없으면 꺼짐 */
    val aiConsent: String? = null,
    /** 탭 달력(출근·생리…)에 넣은 날과 날짜 스티커(서버 features/cal-tabs.js 가 저장) */
    val marks: Marks? = null,
    /** 탭 달력 목록(둘 중 마지막으로 바꾼 사람 것을 둘 다 본다, domain/CalTabs.kt) */
    val calTabs: SavedTabs? = null,
    /** 알림 받을 범위(event·talk·todo·suggest). 없는 묶음은 기본값, 할 일 체크만 꺼짐 (domain/Notify.kt) */
    val notify: Map<String, Boolean>? = null,
    /** 일정 대화 AI 의 이름·프사(서버 setBotProfile 이 마지막에 바꾼 사람 prefs 에만 둔다) */
    val bot: BotPrefs? = null,
)

@Serializable
data class BotPrefs(val name: String? = null, val avatar: Avatar? = null, val at: String? = null)

/** 일정 대화 AI 가 두 사람에게 같게 보이는 이름·프사(웹 src/lib/bot.ts 의 botProfile 과 같음) */
data class BotProfile(val name: String, val avatar: Avatar?) {
    companion object {
        const val NAME_MAX = 12
        /** 두 사람 prefs.bot 중 가장 나중(at)에 바꾼 것. 없으면 이름 없음·기본 로봇 */
        fun of(members: Collection<Member>): BotProfile {
            val b = members.mapNotNull { it.prefs.bot }.filter { it.at != null }.maxByOrNull { it.at!! }
            return BotProfile(b?.name?.trim().orEmpty(), b?.avatar)
        }
    }
}

/** 탭 달력에서 날짜에 찍는 것 하나(주간·야간·비번 …). id "0" 은 달력의 원래 자리를 쓴다. rest = 쉬는 날 찾기에서 쉬는 날로 볼 것 */
@Serializable
data class CalTabItem(val id: String, val name: String, val color: String, val rest: Boolean = false)

/**
 * 일정과 따로 보는 탭 달력 하나. 미리 들어 있는 것은 없고 모두 직접 만든다(규칙은 domain/CalTabs.kt).
 * id 는 직접 만든 달력 id | 'period'(생리) | 'work'(예전 출근 밑줄을 잇는 달력), kind 는 'events'(기본 달력: 일정 달력과 똑같이 쓴다. id = tab 표시가 붙은 카테고리 id, 이름·색은 카테고리 것) | 'mark'(원 찍기) | 'period'(생리 주기).
 * items = 찍을 것(없으면 달력 이름 한 가지), who = 'together' 면 한 기록을 같이(없으면 각자), busy = 쉬는 날 찾기에 쓰기, hidden = 탭 줄에서 숨기기.
 */
@Serializable
data class CalTab(
    val id: String,
    val name: String,
    val kind: String,
    val color: String,
    val items: List<CalTabItem> = emptyList(),
    val who: String? = null,
    val busy: Boolean = false,
    val hidden: Boolean = false,
)

@Serializable
data class SavedTabs(val at: String = "", val list: List<CalTab> = emptyList())

/**
 * 탭 달력에 넣은 날(규칙은 domain/CalTabs.kt).
 * cals = 직접 만든 달력(달력 id 또는 '달력 id.찍을 것 id' → 날짜), period = 생리 달력, dates = 예전 출근 밑줄(id 'work' 달력으로 이어 보인다),
 * days = 일정 달력의 날짜 스티커(이모지, 하루 STICKER_MAX 개까지).
 */
@Serializable
data class Marks(
    val name: String = "출근",
    val work: Boolean = true,
    val dates: List<String> = emptyList(),
    val days: Map<String, List<String>> = emptyMap(),
    /** 생리 기록(피가 있던 날). 두 사람 것을 합쳐 하나로 본다(domain/Period.kt) */
    val period: List<String> = emptyList(),
    val cals: Map<String, List<String>> = emptyMap(),
) {
    companion object {
        const val STICKER_MAX = 3
        /** 스티커 창에 먼저 보이는 이모지 */
        val PRESETS = listOf("🎂", "❤️", "✈️", "🏃", "🏕️", "🍞", "💊", "🎬", "📚", "🧺")
    }
}

@Serializable
data class Member(
    val userId: String,
    /** a(만든 사람) | b(들어온 사람). 예전 서버는 husband | wife */
    val role: String,
    val name: String = "",
    val prefs: MemberPrefs = MemberPrefs(),
    /** 프로필 사진(드라이브 파일 id: 큰 것 f, 작은 것 t) */
    val avatar: Avatar? = null,
)

@Serializable
data class Avatar(val f: String, val t: String)

@Serializable
data class Activity(
    val id: String,
    val kind: String,
    val actorId: String? = null,
    val eventId: String? = null,
    val memoId: String? = null,
    val diaryId: String? = null,
    val title: String = "",
    val detail: String = "",
    val eventDate: String? = null,
    val createdAt: String = "",
)

/** 반복 일정의 한 회차 */
data class Occurrence(val event: CalEvent, val date: String, val endDate: String) {
    val key get() = "${event.id}:$date"
    val multiDay get() = date != endDate
}

object Labels {
    val ANN_KIND = linkedMapOf("dating" to "사귄 날", "wedding" to "결혼기념일", "birthday" to "생일", "other" to "기타")
    val REPEAT = linkedMapOf(
        "none" to "안 함", "daily" to "매일", "weekly" to "매주",
        "monthly" to "매월", "yearly" to "매년", "lunar_yearly" to "음력 매년",
    )
    val REACTIONS = listOf("❤️", "👍", "😂", "😮", "😢")
    val ACTIVITY = mapOf(
        "event_created" to "일정을 추가했어요",
        "event_updated" to "일정을 바꿨어요",
        "event_deleted" to "일정을 지웠어요",
        "checklist" to "체크리스트를 바꿨어요",
        "comment" to "댓글을 남겼어요",
        "reaction" to "반응을 남겼어요",
        "memo_created" to "메모를 추가했어요",
        "memo_updated" to "메모를 고쳤어요",
        "memo_deleted" to "메모를 지웠어요",
        "diary_created" to "사진 일기를 올렸어요",
        "diary_like" to "일기에 하트를 남겼어요",
        "diary_comment" to "일기에 댓글을 남겼어요",
        // AI 가 남긴 것(actorId 없음). 기념일 알림(ai_ann)은 기록의 제목을 그대로 쓴다
        "ai_prep" to "미리 챙겨 봤어요",
        "ai_answer" to "물음에 답했어요",
        "ai_brief" to "오늘 브리핑",
    )
}

/** 휴지통 한 칸(서버 features/trash.js 의 listTrash). 지운 지 30일이 지나면 비워진다. */
@Serializable
data class TrashItem(
    val id: String,
    /** event | memo | diary */
    val kind: String = "event",
    val title: String = "",
    val deletedBy: String? = null,
    val deletedAt: String = "",
    val expiresAt: String = "",
    val date: String? = null,
    val time: String? = null,
    val categoryId: String? = null,
    val body: String? = null,
    val comments: Int = 0,
    val photos: Int = 0,
    /** 일기 첫 사진(작은 것) */
    val photo: String? = null,
    /** 영구 삭제할 수 있는지(일기는 쓴 사람만) */
    val canPurge: Boolean = true,
)

@Serializable
data class TrashList(val items: List<TrashItem> = emptyList())
