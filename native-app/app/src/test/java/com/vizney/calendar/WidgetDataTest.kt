package com.vizney.calendar

import com.vizney.calendar.data.Snapshot
import com.vizney.calendar.domain.CalEvent
import com.vizney.calendar.domain.Category
import com.vizney.calendar.domain.ChecklistItem
import com.vizney.calendar.domain.Marks
import com.vizney.calendar.domain.Member
import com.vizney.calendar.domain.MemberPrefs
import com.vizney.calendar.widget.DdayShape
import com.vizney.calendar.widget.WidgetData
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.YearMonth

/** 홈 화면 위젯에 그릴 것: 일정 달력·그날 할 일과 같은 규칙인지 */
class WidgetDataTest {
    private val today = "2026-12-30"
    private val cats = listOf(
        Category("both", owner = "both", color = "purple"), Category("theirs", owner = "b"), Category("off", owner = "a"),
        Category("todo", kind = "todo"), Category("work", tab = true),
    ).associateBy { it.id }

    private fun ev(id: String, date: String, end: String = date, cat: String = "both", by: String = "me", items: List<ChecklistItem> = emptyList()) =
        CalEvent(id = id, title = id, categoryId = cat, startDate = date, endDate = end, createdBy = by, checklist = items)

    private fun item(id: String, done: Boolean = false) = ChecklistItem(id, id, done)

    private fun snap(vararg events: CalEvent, marks: Marks? = null) = Snapshot(
        userId = "me",
        members = mapOf("me" to Member("me", "a", prefs = MemberPrefs(hidden = listOf("off"), marks = marks)), "you" to Member("you", "b")),
        categories = cats, events = events.associateBy { it.id },
    )

    private fun month(s: Snapshot, height: Int = 380) = WidgetData.month(s, YearMonth.of(2026, 12), today, height)
    private fun cell(s: Snapshot, date: String, height: Int = 380) = month(s, height).weeks.flatMap { it.days }.first { it.date == date }

    @Test fun monthCells() {
        val m = month(snap())
        assertEquals(5, m.weeks.size)
        assertEquals("2026-11-29", m.weeks[0].days[0].date)
        assertEquals(listOf(today), m.weeks.flatMap { it.days }.filter { it.today }.map { it.date })
        assertTrue(cell(snap(), "2026-12-25").red)
        assertEquals(false, cell(snap(), "2027-01-01").inMonth)
        assertEquals(6, WidgetData.month(snap(), YearMonth.of(2026, 8), today, 380).weeks.size)
    }

    @Test fun showsOnlyTheEventCalendar() {
        val s = snap(ev("저녁", today), ev("근무", today, cat = "work"), ev("가림", today, cat = "off"), ev("할 일", today, cat = "todo", items = listOf(item("a"))))
        assertEquals(listOf("저녁"), month(s).weeks.flatMap { it.layout.bars }.map { it.occ.event.title })
        assertEquals(1, cell(s, today).events)
    }

    @Test fun countsLeftTodosAndPreps() {
        val s = snap(
            ev("t", today, cat = "todo", items = listOf(item("a"), item("b", true))),
            ev("t2", today, cat = "todo", by = "you", items = listOf(item("c"))),
            ev("캠핑", today, items = listOf(item("난로"))),
        )
        assertEquals(2, cell(s, today).left)
    }

    @Test fun barsFitTheHeight() {
        val s = snap(*Array(5) { ev("e$it", today) })
        val tall = month(s, 700).weeks[4]
        assertEquals(5, tall.layout.bars.size)
        // 넘치면 마지막 줄은 '+N'
        val mid = month(s, 380).weeks[4]
        assertEquals(1, mid.lanes)
        assertEquals(4, mid.layout.more[3])
        // 아주 낮으면 막대 없이 점만
        val low = month(s, 250).weeks[4]
        assertEquals(0, low.layout.bars.size)
        assertEquals(4, low.days[3].dots.size)
        assertTrue(mid.days[3].dots.isEmpty())
    }

    @Test fun stickersTakeOneLane() {
        val s = snap(ev("a", today), marks = Marks(days = mapOf(today to listOf("🎂"))))
        assertEquals(listOf("🎂"), cell(s, today, 500).stickers)
        val w = month(s, 500).weeks
        assertEquals(w[3].lanes - 1, w[4].lanes)
        assertTrue(cell(s, today, 250).stickers.isEmpty())
    }

    @Test fun todosAreAllMyLeftOnesByDate() {
        val s = snap(
            ev("t3", "2027-01-04", cat = "todo", items = listOf(item("다음 주 것"))),
            ev("t", today, cat = "todo", items = listOf(item("세탁소", true), item("장보기"))),
            ev("t0", "2026-12-29", cat = "todo", items = listOf(item("어제 것"), item("어제 한 것", true))),
            ev("t2", today, cat = "todo", by = "you", items = listOf(item("상대 것"))),
            ev("캠핑", "2027-01-01", items = listOf(item("난로"))),
            ev("지난 일정", "2026-12-20", items = listOf(item("지난 준비물"))),
            ev("여행", "2026-12-28", "2026-12-31", items = listOf(item("충전기"))),
            ev("상대 일정", today, cat = "theirs", items = listOf(item("상대 준비물"))),
        )
        val rows = WidgetData.todos(s, today)
        assertEquals(listOf("충전기" to "여행", "어제 것" to null, "장보기" to null, "난로" to "캠핑", "다음 주 것" to null), rows.map { it.text to it.from })
        assertEquals(listOf("어제 것"), rows.filter { it.late }.map { it.text })
        // 방금 체크한 것은 잠깐 그 자리에 남는다
        assertEquals(listOf("어제 것", "세탁소", "장보기"), WidgetData.todos(s, today, setOf("세탁소")).filter { it.from == null }.map { it.text }.take(3))
    }

    /** 날짜와 일정 이름은 묶음 머리에 한 번만 */
    @Test fun todosAreGroupedUnderOneHead() {
        val s = snap(
            ev("t0", "2026-12-29", cat = "todo", items = listOf(item("어제 것"))),
            ev("t", "2026-12-31", cat = "todo", items = listOf(item("장보기"), item("세탁소"))),
            ev("온천", "2026-12-31", items = listOf(item("아이젠"), item("수건"))),
            ev("저녁", "2026-12-31", items = listOf(item("선물"))),
            ev("산행", "2027-01-03", items = listOf(item("핫팩"), item("고글"))),
        )
        val g = WidgetData.groups(WidgetData.todos(s, today), today)
        assertEquals(listOf("어제", "내일", "내일 · 온천", "내일 · 저녁", "2027년 1월 3일 (일) · 산행"), g.map { it.head })
        assertEquals(listOf(listOf("어제 것"), listOf("장보기", "세탁소"), listOf("아이젠", "수건"), listOf("선물"), listOf("핫팩", "고글")), g.map { x -> x.rows.map { it.text } })
        assertEquals(listOf("어제"), g.filter { it.late }.map { it.head })
    }

    /** 어제 것까지는 그대로, 더 오래된 것은 '지난 할 일 n개' 한 줄로 접는다 */
    @Test fun oldTodosAreFolded() {
        val s = snap(
            ev("t9", "2025-12-01", cat = "todo", items = listOf(item("작년 것"))),
            ev("t2", "2026-12-28", cat = "todo", items = listOf(item("그제 것"), item("그제 한 것", true))),
            ev("t1", "2026-12-29", cat = "todo", items = listOf(item("어제 것"))),
            ev("t0", today, cat = "todo", items = listOf(item("오늘 것"))),
            ev("상대", "2026-12-20", cat = "todo", by = "you", items = listOf(item("상대 것"))),
            // 진행 중인 여러 날 일정의 준비물은 시작한 날이 오래됐어도 접지 않는다
            ev("여행", "2026-12-26", "2026-12-31", items = listOf(item("충전기"))),
        )
        assertEquals(listOf("충전기", "어제 것", "오늘 것"), WidgetData.todos(s, today).map { it.text })
        assertEquals(listOf("그제 것", "작년 것"), WidgetData.oldTodos(s, today).map { it.text })
        assertEquals(listOf("그제 것", "그제 한 것", "작년 것"), WidgetData.oldTodos(s, today, setOf("그제 한 것")).map { it.text })
        // 자정이 지나면 어제 것도 접힌다
        assertEquals(listOf("어제 것", "그제 것", "작년 것"), WidgetData.oldTodos(s, "2026-12-31").map { it.text })
    }

    /** 보이는 것이 같으면 홈 화면에 다시 보내지 않는다(Widgets.refresh) */
    @Test fun sameContentHasTheSameKey() {
        fun s(title: String, done: Boolean) = snap(*Array(5) { ev("e$it", today) }, ev(title, today), ev("t", today, cat = "todo", items = listOf(item("a", done))))
        val key = month(s("저녁", false)).key()
        assertEquals(key, month(s("저녁", false)).key())
        assertTrue(key != month(s("점심", false), 500).key())
        assertTrue(key != month(s("저녁", true)).key())
    }

    @Test fun dayTexts() {
        assertEquals(
            listOf("12월 28일 (월)", "어제", "오늘", "내일", "2027년 1월 4일 (월)"),
            listOf("2026-12-28", "2026-12-29", today, "2026-12-31", "2027-01-04").map { WidgetData.dayText(it, today) },
        )
    }

    @Test fun turnedMonthLastsOneDay() {
        val saved = WidgetData.saveMonth(YearMonth.of(2027, 3), today)
        assertEquals(YearMonth.of(2027, 3), WidgetData.readMonth(saved, today))
        assertEquals(YearMonth.of(2026, 12), WidgetData.readMonth(saved, "2026-12-31"))
        assertEquals(YearMonth.of(2026, 12), WidgetData.readMonth(null, today))
    }

    private fun heart(id: String, date: String, cat: String = "both") = ev(id, date, cat = cat).copy(starred = true)

    @Test fun ddaysLikeTheBand() {
        val bday = { id: String -> ev(id, "1990-01-20").copy(isAnniversary = true, annKind = "birthday", repeat = "yearly") }
        val s = snap(heart("제주", "2027-01-29"), heart("무주", "2027-01-09"), bday("나 생일"), bday("짝 생일"), heart("먼 날", "2027-06-01"), heart("지난 날", "2026-12-01"), heart("근무", "2027-01-02", cat = "work"), ev("보통", today))
        assertEquals(listOf("무주" to "D-10", "둘의 생일" to "D-21", "제주" to "D-30"), WidgetData.ddays(s, today).map { it.label to it.ddayLabel })
        // 한 달 안에 없으면 가장 가까운 하나만
        assertEquals(listOf("먼 날"), WidgetData.ddays(snap(heart("먼 날", "2027-06-01"), heart("더 먼 날", "2027-08-01")), today).map { it.label })
        assertEquals(0, WidgetData.ddays(snap(ev("보통", today)), today).size)
    }

    @Test fun ddayShapeFollowsTheSize() {
        assertEquals(DdayShape.ONE, WidgetData.ddayShape(160, 170, 3))
        assertEquals(DdayShape.SMALL, WidgetData.ddayShape(160, 80, 3))
        assertEquals(DdayShape.LINE, WidgetData.ddayShape(340, 80, 3))
        assertEquals(DdayShape.LIST, WidgetData.ddayShape(340, 170, 3))
        assertEquals(DdayShape.ONE, WidgetData.ddayShape(340, 170, 1))
        assertEquals(2, WidgetData.ddayRows(120))
        assertEquals(3, WidgetData.ddayRows(175))
    }
}
