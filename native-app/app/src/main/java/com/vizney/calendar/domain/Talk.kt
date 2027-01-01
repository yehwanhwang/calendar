package com.vizney.calendar.domain

import kotlinx.serialization.Serializable
import java.time.Instant
import java.time.temporal.ChronoUnit

/** 대화 탭(예전 이름 비서·알림)에서 AI 와 나눈 말(서버 features/ai-chat.js 의 aiChat). 2026-12-21부터 둘이 같이 본다(상대가 나눈 말도 온다) */
@Serializable
data class AiChatMsg(
    val id: String,
    /** "me"(사람이 한 말, 누가 했는지는 userId) | "ai"(그 답) */
    val role: String,
    val body: String,
    val createdAt: String,
    /** 이 답에서 내 지침에 담은 것(한 마디), 되돌렸는지 */
    val guideNote: String? = null,
    val guideUndone: Boolean = false,
    /** 이 답에서 AI 가 넣은 일정·할 일(2026-12-21), 뺐는지 */
    val added: List<AiAdded> = emptyList(),
    val addedUndone: Boolean = false,
    /** 화면에서만: 보내는 중 / 보내지 못한 까닭 */
    val sending: Boolean = false,
    val failed: String? = null,
    /** 말한 사람(답이면 물은 사람). 옛 서버는 없다(= 나) */
    val userId: String? = null,
    val shared: Boolean = false,
    /** 사람이 붙여 보낸 사진·동영상 장면·PDF(2027-01-01) */
    val attached: AiAttached = AiAttached(),
    /** 글 없이 붙이기만 한 말(body 는 '사진 2장'처럼 옛 앱이 보일 글이라 그리지 않는다) */
    val bare: Boolean = false,
) {
    fun isMine(meId: String?): Boolean = userId == null || userId == meId
}

/** AI 가 정리한 상대 소식(서버 aiNews, 받는 사람에게만). ids = 정리한 알림, targets = 단추로 보일 알림. body 가 비면 아직 정리하는 중('•••') */
@Serializable
data class AiNews(val id: String, val body: String, val ids: List<String>, val targets: List<String>, val createdAt: String)

/** AI 가 대화에서 넣은 일정·할 일 하나(서버 askAi 의 reply.added.items) */
@Serializable
data class AiAdded(
    /** "event" | "todo" | "mark" */
    val kind: String,
    val eventId: String,
    val title: String,
    val date: String,
    val startTime: String? = null,
    /** mark(탭 달력에 넣고 뺀 날)일 때: 어느 달력에(제목은 달력 이름), "add" | "remove", 날짜들 */
    val calId: String? = null,
    val action: String? = null,
    val dates: List<String> = emptyList(),
) {
    /** '할 일 · 3월 21일 (일) 수영 재등록', '일정 · 12월 23일 (수) 14:00 치과' (웹 talk.ts 의 addedLabel) */
    val label: String get() = if (kind == "mark") "$title${if (action == "remove") "에서 뺌" else ""} · ${CalTabs.daysText(dates.ifEmpty { listOf(date) })}"
    else "${if (kind == "todo") "할 일" else "일정"} · ${Dates.formatDay(date)}${startTime?.let { " $it" } ?: ""} $title"
}

/** 알림 탭 줄기 한 칸 */
sealed class TalkItem(val key: String) {
    class Day(val label: String, k: String) : TalkItem(k)
    object New : TalkItem("new")
    class Ai(val a: Activity) : TalkItem(a.id)
    class Ann(val a: Activity) : TalkItem(a.id)
    class News(val list: MutableList<Activity>) : TalkItem("n-" + list.first().id)
    class Chat(val m: AiChatMsg) : TalkItem("m-" + m.id)
    /** AI 가 정리한 상대 소식: 정리한 알림은 groups 로 접어 둔다('하나씩 보기') */
    class Digest(val n: AiNews, val groups: List<List<Activity>>, val count: Int, val targets: List<Activity>) : TalkItem("d-" + n.id)
}

/**
 * 알림 탭 = AI 와 나누는 대화 공간(2026-12-20). 알림과 내가 AI 와 나눈 말을 시간순(오래된 것 위) 한 줄기로 엮는다.
 * 내가 한 일은 빼고, AI 말(브리핑·미리 챙겨요·물음 답)은 말풍선, 기념일·상대 소식은 테두리 카드.
 * 같은 사람이 같은 날 잇달아 한 같은 종류의 일은 카드 한 장으로 묶는다(댓글은 묶지 않는다).
 * 웹 source/src/lib/talk.ts 와 같은 규칙.
 */
object Talk {
    private val GROUPED: Map<String, (Int) -> String> = mapOf(
        "event_created" to { n -> "일정 ${n}개를 추가했어요" },
        "event_updated" to { n -> "일정 ${n}개를 바꿨어요" },
        "event_deleted" to { n -> "일정 ${n}개를 지웠어요" },
        "checklist" to { n -> "체크리스트 ${n}곳을 바꿨어요" },
        "reaction" to { n -> "반응 ${n}개를 남겼어요" },
        "memo_created" to { n -> "메모 ${n}개를 추가했어요" },
        "memo_updated" to { n -> "메모 ${n}개를 고쳤어요" },
        "memo_deleted" to { n -> "메모 ${n}개를 지웠어요" },
        "diary_created" to { n -> "사진 일기 ${n}개를 올렸어요" },
        "diary_like" to { n -> "일기 ${n}개에 하트를 남겼어요" },
    )

    fun dayOf(iso: String): String = runCatching { Instant.parse(iso).atZone(Dates.zone).toLocalDate().toString() }.getOrDefault("")

    fun dayLabel(d: String, today: String): String = when (d) {
        today -> "오늘"
        Dates.addDays(today, -1) -> "어제"
        else -> Dates.formatDay(d, d.take(4) != today.take(4))
    }

    /** 묶인 카드에 보일 대상(같은 일정·메모·일기는 한 번만) */
    fun targetsOf(list: List<Activity>): List<Activity> {
        val seen = HashSet<String>()
        return list.asReversed().filter { seen.add(it.eventId ?: it.memoId ?: it.diaryId ?: it.id) }.asReversed()
    }

    fun groupLabel(list: List<Activity>): String {
        val n = targetsOf(list).size
        val f = GROUPED[list.first().kind]
        return if (n > 1 && f != null) f(n) else Labels.ACTIVITY[list.first().kind] ?: ""
    }

    /** 상대 소식 카드: 같은 사람이 잇달아 한 같은 종류는 한 장 */
    fun groupNews(list: List<Activity>): List<List<Activity>> {
        val out = ArrayList<MutableList<Activity>>()
        for (a in list) {
            val last = out.lastOrNull()
            if (last != null && GROUPED.containsKey(a.kind) && last.first().kind == a.kind && last.first().actorId == a.actorId) last += a
            else out += mutableListOf(a)
        }
        return out
    }

    /**
     * 상대 소식을 AI 가 정리하는 동안 카드 대신 보일 자리(body 가 빈 정리). 정리할 것이 없으면 null.
     * 고르는 규칙은 서버 pendingNews 와 같다: 기준 시각·지난 정리 뒤, 3일 안, 두 개 이상.
     */
    fun sorting(activity: List<Activity>, partnerId: String?, meRole: String?, since: String, news: List<AiNews>, now: Instant = Instant.now()): AiNews? {
        if (partnerId == null) return null
        val floor = (news.map { it.createdAt } + since + now.minus(3, ChronoUnit.DAYS).toString()).max()
        val list = activity.filter { it.actorId == partnerId && !it.kind.startsWith("ai_") && it.createdAt > floor }.sortedBy { it.createdAt }.takeLast(40)
        if (list.size < 2) return null
        // 서버가 붙일 id 와 같게(정리가 오면 그 자리에서 글만 채워진다)
        return AiNews("news-$meRole-${list.last().id}", "", list.map { it.id }, emptyList(), list.last().createdAt)
    }

    /**
     * @param news AI 가 정리한 상대 소식(2026-12-21). 정리한 알림은 줄기에서 빼고 그 정리 안에 접어 둔다.
     * 상대가 AI 에게 한 말도 '새 알림' 줄의 기준이 된다(내 말은 아님).
     */
    fun build(activity: List<Activity>, chat: List<AiChatMsg>, meId: String?, seenAt: String, today: String = Dates.today(), news: List<AiNews> = emptyList()): List<TalkItem> {
        data class Raw(val at: String, val a: Activity? = null, val m: AiChatMsg? = null, val n: AiNews? = null)
        val shown = activity.filter { !(it.actorId != null && it.actorId == meId) }
        val byId = shown.associateBy { it.id }
        // 한 알림이 두 정리에 들었으면 나중 정리에 둔다
        val owner = HashMap<String, String>()
        for (n in news.sortedBy { it.createdAt }) for (id in n.ids) owner[id] = n.id
        val raw = (shown.filter { !owner.containsKey(it.id) }.map { Raw(it.createdAt, a = it) } + news.map { Raw(it.createdAt, n = it) } + chat.map { Raw(it.createdAt, m = it) })
            .sortedBy { it.at }
        val out = ArrayList<TalkItem>()
        var day = ""
        var marked = false
        for (r in raw) {
            val d = dayOf(r.at)
            if (d != day) {
                day = d
                out += TalkItem.Day(dayLabel(d, today), "day-$d")
            }
            val fresh = r.a != null || r.n != null || (r.m != null && r.m.role == "me" && !r.m.isMine(meId))
            if (!marked && seenAt.isNotEmpty() && fresh && r.at > seenAt) {
                marked = true
                out += TalkItem.New
            }
            if (r.m != null) { out += TalkItem.Chat(r.m); continue }
            if (r.n != null) {
                val n = r.n
                val list = n.ids.filter { owner[it] == n.id }.mapNotNull { byId[it] }
                val targets = n.targets.mapNotNull { id -> byId[id] ?: activity.firstOrNull { it.id == id } }
                out += TalkItem.Digest(n, groupNews(list), list.size, targets)
                continue
            }
            val a = r.a!!
            when {
                a.kind == "ai_ann" -> out += TalkItem.Ann(a)
                a.kind.startsWith("ai_") -> out += TalkItem.Ai(a)
                else -> {
                    val last = out.lastOrNull()
                    if (last is TalkItem.News && GROUPED.containsKey(a.kind) && last.list.first().kind == a.kind && last.list.first().actorId == a.actorId) last.list += a
                    else out += TalkItem.News(mutableListOf(a))
                }
            }
        }
        return out
    }
}
