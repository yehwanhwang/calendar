package com.vizney.calendar

import com.vizney.calendar.domain.Activity
import com.vizney.calendar.domain.AiAdded
import com.vizney.calendar.domain.AiChatMsg
import com.vizney.calendar.domain.AiNews
import com.vizney.calendar.domain.Talk
import com.vizney.calendar.domain.TalkItem
import org.junit.Assert.assertEquals
import org.junit.Test

/** 알림 탭 대화 줄기(웹 src/lib/talk.test.ts 와 같은 경우) */
class TalkTest {
    private var n = 0
    private fun act(kind: String = "event_created", actor: String? = "B", at: String = "2026-12-19T12:00:00Z", eventId: String? = null, id: String = "x${n++}") =
        Activity(id = id, kind = kind, actorId = actor, eventId = eventId, createdAt = at)

    private fun show(list: List<TalkItem>) = list.map {
        when (it) {
            is TalkItem.Day -> "day:${it.label}"
            is TalkItem.News -> "news:${it.list.joinToString(",") { a -> a.id }}"
            is TalkItem.Ai -> "ai:${it.a.id}"
            is TalkItem.Chat -> "chat:${it.m.id}"
            is TalkItem.Ann -> "ann"
            TalkItem.New -> "new"
            is TalkItem.Digest -> "digest:${it.groups.joinToString(",") { g -> g.joinToString("+") { a -> a.id } }}:${it.targets.joinToString(",") { a -> a.id }}"
        }
    }

    @Test fun 내가_한_일은_빼고_오래된_것부터() {
        val list = Talk.build(
            listOf(
                act("ai_brief", null, "2026-12-20T00:00:00Z", id = "brief"),
                act(actor = "A", at = "2026-12-19T13:00:00Z", id = "mine"),
                act("comment", at = "2026-12-19T12:10:00Z", id = "c"),
            ),
            listOf(AiChatMsg("m1", "me", "더 짧게", "2026-12-20T00:03:00Z")),
            "A", "2026-12-19T20:00:00Z", "2026-12-20",
        )
        assertEquals(listOf("day:어제", "news:c", "day:오늘", "new", "ai:brief", "chat:m1"), show(list))
    }

    @Test fun 같은_사람의_같은_종류는_묶고_댓글은_따로() {
        val list = Talk.build(
            listOf(
                act(eventId = "e1", at = "2026-12-19T13:00:00Z"),
                act(eventId = "e2", at = "2026-12-19T13:01:00Z"),
                act("comment", eventId = "e1", at = "2026-12-19T13:02:00Z"),
                act("comment", eventId = "e1", at = "2026-12-19T13:03:00Z"),
                act("event_updated", eventId = "e1", at = "2026-12-19T13:04:00Z"),
                act("event_updated", eventId = "e1", at = "2026-12-19T13:05:00Z"),
            ),
            emptyList(), "A", "", "2026-12-19",
        )
        val news = list.filterIsInstance<TalkItem.News>()
        assertEquals(listOf(2, 1, 1, 2), news.map { it.list.size })
        assertEquals("일정 2개를 추가했어요", Talk.groupLabel(news[0].list))
        assertEquals(1, Talk.targetsOf(news[3].list).size)
        assertEquals("일정을 바꿨어요", Talk.groupLabel(news[3].list))
    }

    @Test
    fun aiAddedLabel() {
        assertEquals("할 일 · 3월 21일 (일) 수영 재등록", AiAdded("todo", "e1", "수영 재등록", "2027-03-21").label)
        assertEquals("일정 · 12월 23일 (수) 14:00 치과", AiAdded("event", "e2", "치과", "2026-12-23", "14:00").label)
        val mark = AiAdded("mark", "", "출근", "2027-01-04", calId = "work", action = "add", dates = listOf("2027-01-04", "2027-01-06", "2027-01-11"))
        assertEquals("출근 · 1월 4·6·11일", mark.label)
        assertEquals("출근에서 뺌 · 1월 4일", mark.copy(action = "remove", dates = listOf("2027-01-04")).label)
        assertEquals("생리 · 12월 30일~1월 1일, 1월 20일", mark.copy(title = "생리", dates = listOf("2026-12-30", "2026-12-31", "2027-01-01", "2027-01-20")).label)
    }

    @Test
    fun AI_정리는_그_알림들_자리에_하나로_상대_말도_새_알림() {
        val list = Talk.build(
            listOf(
                act(kind = "comment", id = "old", at = "2026-12-21T01:00:00Z"),
                act(id = "e1", eventId = "x1", at = "2026-12-21T10:00:00Z"),
                act(id = "e2", eventId = "x2", at = "2026-12-21T10:01:00Z"),
                act(kind = "comment", id = "c1", eventId = "x2", at = "2026-12-21T10:02:00Z"),
                act(id = "mine", actor = "A", at = "2026-12-21T10:03:00Z"),
            ),
            listOf(
                AiChatMsg("p1", "me", "정상 추워?", "2026-12-21T09:00:00Z", userId = "B", shared = true),
                AiChatMsg("p1-r", "ai", "영하 6도예요.", "2026-12-21T09:00:05Z", userId = "B", shared = true),
            ),
            "A", "2026-12-21T05:00:00Z", "2026-12-21",
            news = listOf(AiNews("n1", "등산과 치과를 넣었어요.", listOf("e1", "e2", "c1"), listOf("e2", "e1"), "2026-12-21T10:02:00Z")),
        )
        assertEquals(listOf("day:오늘", "news:old", "new", "chat:p1", "chat:p1-r", "digest:e1+e2,c1:e2,e1"), show(list))
        assertEquals(3, (list.last() as TalkItem.Digest).count)
    }

    @Test
    fun 정리하는_동안은_카드_대신_빈_정리_하나로() {
        val now = java.time.Instant.parse("2026-12-21T12:00:00Z")
        val list = listOf(
            act(kind = "comment", id = "seen", at = "2026-12-21T01:00:00Z"),
            act(kind = "comment", id = "c1", at = "2026-12-21T10:00:00Z"),
            act(id = "mine", actor = "A", at = "2026-12-21T10:01:00Z"),
            act("ai_brief", null, "2026-12-21T10:02:00Z", id = "brief"),
            act(kind = "comment", id = "c2", at = "2026-12-21T10:03:00Z"),
        )
        val since = "2026-12-21T05:00:00Z"
        val wait = Talk.sorting(list, "B", "a", since, emptyList(), now)
        assertEquals(AiNews("news-a-c2", "", listOf("c1", "c2"), emptyList(), "2026-12-21T10:03:00Z"), wait)
        assertEquals(listOf("day:오늘", "news:seen", "new", "ai:brief", "digest:c1,c2:"), show(Talk.build(list, emptyList(), "A", since, "2026-12-21", news = listOf(wait!!))))
        // 하나뿐, 이미 정리함, 3일이 지남, 상대가 없음
        assertEquals(null, Talk.sorting(list, "B", "a", "2026-12-21T10:00:00Z", emptyList(), now))
        assertEquals(null, Talk.sorting(list, "B", "a", since, listOf(AiNews("n", "정리", listOf("c1", "c2"), emptyList(), "2026-12-21T10:03:00Z")), now))
        assertEquals(null, Talk.sorting(list, "B", "a", "", emptyList(), now.plusSeconds(4 * 86_400)))
        assertEquals(null, Talk.sorting(list, null, "a", since, emptyList(), now))
    }

    @Test
    fun 내_말은_새_알림이_아니고_userId_없으면_내_말() {
        val list = Talk.build(emptyList(), listOf(AiChatMsg("m", "me", "안녕", "2026-12-21T10:00:00Z")), "A", "2026-12-21T05:00:00Z", "2026-12-21")
        assertEquals(listOf("day:오늘", "chat:m"), show(list))
        assertEquals(true, AiChatMsg("m", "me", "", "").isMine("A"))
        assertEquals(false, AiChatMsg("m", "me", "", "", userId = "B").isMine("A"))
    }
}
