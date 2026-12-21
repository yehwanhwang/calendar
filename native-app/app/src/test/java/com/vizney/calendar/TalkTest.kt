package com.vizney.calendar

import com.vizney.calendar.domain.Activity
import com.vizney.calendar.domain.AiAdded
import com.vizney.calendar.domain.AiChatMsg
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
    }
}
