package com.vizney.calendar.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.unit.dp

/**
 * 아래 탭 아이콘. 이름 글자가 없어서 고른 탭은 속을 채운다.
 * [solid] 위에 [cut](안쪽 선)을 바탕색으로 겹쳐 그린다. 한 그림에 두 색을 넣으면 tint 가 다 덮어 버린다.
 */
class TabIcon(val line: ImageVector, val solid: ImageVector, val cut: ImageVector?)

/** 24×24 선 아이콘 (시안과 같은 모양). 색은 Icon 의 tint 로 정한다. */
object Ic {
    private fun circle(cx: Float, cy: Float, r: Float) = "M${cx + r},$cy A$r,$r 0 1,1 ${cx - r},$cy A$r,$r 0 1,1 ${cx + r},$cy Z"
    private fun rrect(x: Float, y: Float, w: Float, h: Float, r: Float) =
        "M${x + r},$y H${x + w - r} A$r,$r 0 0,1 ${x + w},${y + r} V${y + h - r} A$r,$r 0 0,1 ${x + w - r},${y + h} H${x + r} A$r,$r 0 0,1 $x,${y + h - r} V${y + r} A$r,$r 0 0,1 ${x + r},$y Z"

    private fun line(name: String, width: Float, vararg paths: String): ImageVector {
        val b = ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f)
        for (d in paths) {
            b.addPath(
                pathData = PathParser().parsePathString(d).toNodes(),
                stroke = SolidColor(Color.Black), strokeLineWidth = width,
                strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round,
            )
        }
        return b.build()
    }

    private fun fill(name: String, vararg paths: String): ImageVector {
        val b = ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f)
        for (d in paths) b.addPath(pathData = PathParser().parsePathString(d).toNodes(), fill = SolidColor(Color.Black))
        return b.build()
    }

    /** body = 바깥 모양, full = 채울 때 쓰는 바깥 모양, inner = 채우면 바탕색으로 뚫리는 선, spark = 채울 때 같이 채우는 것, extra = 늘 선 */
    private fun tab(name: String, width: Float, body: String, full: String = body, inner: String? = null, spark: String? = null, extra: String? = null): TabIcon {
        val solid = ImageVector.Builder("$name-on", 24.dp, 24.dp, 24f, 24f)
        for ((d, filled) in listOf(full to true, spark to true, extra to false)) {
            if (d == null) continue
            solid.addPath(
                pathData = PathParser().parsePathString(d).toNodes(),
                fill = if (filled) SolidColor(Color.Black) else null,
                stroke = SolidColor(Color.Black), strokeLineWidth = width,
                strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round,
            )
        }
        return TabIcon(
            line = line(name, width, *listOfNotNull(body, inner, spark, extra).toTypedArray()),
            solid = solid.build(),
            cut = inner?.let { line("$name-cut", 1.6f, it) },
        )
    }

    val search = line("search", 1.8f, circle(11f, 11f, 7f), "M20 20l-3.5-3.5")
    val layers = line("layers", 1.8f, "M12 3l9 5-9 5-9-5 9-5z", "M3 13l9 5 9-5")
    val settings = line(
        "settings", 1.8f, circle(12f, 12f, 3f),
        "M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
    )
    val calendar = line("calendar", 1.9f, rrect(3.5f, 5f, 17f, 15f, 2.5f), "M3.5 10h17M8 3v4M16 3v4")
    val photo = line("photo", 1.8f, rrect(3.5f, 4f, 17f, 16f, 2.5f), circle(9f, 9.5f, 1.6f), "M20 16l-5-5-8 9")
    val pin = line("pin", 1.8f, "M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z", circle(12f, 10f, 2.3f))
    val bell = line("bell", 1.8f, "M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16z", "M10 20.5a2 2 0 0 0 4 0")
    val plus = line("plus", 2.4f, "M12 5v14M5 12h14")

    // ---- 아래 탭(이름 없이 아이콘만). 웹 components/ui.tsx 의 TAB_SHAPES 와 같은 모양 ----
    val tabCalendar = tab("tabCalendar", 1.9f, rrect(3.5f, 5f, 17f, 15f, 2.5f), inner = "M3.5 10h17", extra = "M8 3v4M16 3v4")
    /** 책등이 있는 공책 + 하트 */
    val tabDiary = tab("tabDiary", 1.8f, rrect(4.5f, 3.5f, 15f, 17f, 2.5f), inner = "M8.3 3.5v17M13.9 14.2l-2.3-2.3a1.45 1.45 0 0 1 2.3-1.75 1.45 1.45 0 0 1 2.3 1.75z")
    /** 말풍선 + 반짝임: AI 와 나누는 대화. 오른쪽 위는 알림 숫자 자리라 반짝임은 왼쪽 위에 */
    val tabTalk = tab(
        "tabTalk", 1.8f,
        "M11.5 4.5H17A3.5 3.5 0 0 1 20.5 8v6a3.5 3.5 0 0 1-3.5 3.5h-.5v3.2l-4-3.2H8A3.5 3.5 0 0 1 4.5 14v-1.5",
        full = "M12.7 4.5H17A3.5 3.5 0 0 1 20.5 8v6a3.5 3.5 0 0 1-3.5 3.5h-.5v3.2l-4-3.2H8A3.5 3.5 0 0 1 4.5 14v-.7C9 12.7 12.7 9 12.7 4.5z",
        spark = "M5.7 2.8l1 2.4 2.4 1-2.4 1-1 2.4-1-2.4-2.4-1 2.4-1z",
    )
    /** 모서리를 접은 쪽지 */
    val tabMemo = tab("tabMemo", 1.8f, "M6 4h12a2.5 2.5 0 0 1 2.5 2.5V14l-6 6H6a2.5 2.5 0 0 1-2.5-2.5v-11A2.5 2.5 0 0 1 6 4z", inner = "M20 14h-3a2.5 2.5 0 0 0-2.5 2.5v3M8 9h8M8 13h3.5")

    /** 일정 대화의 AI 참여자 프사 */
    val robot = line(
        "robot", 1.8f,
        "M7 8.5h10a2.5 2.5 0 0 1 2.5 2.5v5.5A2.5 2.5 0 0 1 17 19H7a2.5 2.5 0 0 1-2.5-2.5V11A2.5 2.5 0 0 1 7 8.5z",
        "M12 8.5V5.5", "M12 3.6h.01", "M9.5 13v1", "M14.5 13v1", "M10 16.5h4", "M2.5 12.5v3", "M21.5 12.5v3",
    )
    val sparkle = line(
        "sparkle", 1.8f,
        "M10 4.5l1.6 4.4 4.4 1.6-4.4 1.6L10 16.5l-1.6-4.4L4 10.5l4.4-1.6z",
        "M17.5 14l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z",
    )
    val clipboard = line("clipboard", 1.8f, rrect(5.5f, 5f, 13f, 15.5f, 2.5f), "M9 5V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v1", "M9 11h6M9 15h4")
    /** 일정 대화의 PDF(웹 ui.tsx 의 file 과 같은 모양) */
    val file = line("file", 1.8f, "M13.5 3.5H7A2.5 2.5 0 0 0 4.5 6v12A2.5 2.5 0 0 0 7 20.5h10a2.5 2.5 0 0 0 2.5-2.5V9.5z", "M13.5 3.5v6h6", "M8.5 13.5h7M8.5 16.8h4.5")
    val play = fill("play", "M8 5v14l11-7z")
    val download = line("download", 1.8f, "M12 4v11M7.5 10.5L12 15l4.5-4.5", "M5 20h14")
    val back = line("back", 2f, "M15 5l-7 7 7 7")
    val close = line("close", 2f, "M6 6l12 12M18 6L6 18")
    val check = line("check", 3f, "M4 12l5 5L20 6")
    val send = line("send", 2.4f, "M12 19V5M6 11l6-6 6 6")
    val note = line("note", 1.8f, "M5 4h14v16l-7-4-7 4V4z")
    val comment = line("comment", 1.9f, "M4 12a8 7 0 1 1 3.5 5.8L4 19l1-3.5A6.8 6.8 0 0 1 4 12z")
    val trash = line("trash", 1.8f, "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13")
    val clock = line("clock", 1.8f, circle(12f, 12f, 8f), "M12 8v4l3 2")
    val repeat = line("repeat", 1.8f, "M4 12a8 8 0 0 1 14-5.3M20 4v4h-4", "M20 12a8 8 0 0 1-14 5.3M4 20v-4h4")
    val copy = line("copy", 1.8f, rrect(8f, 8f, 12f, 12f, 2f), "M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2")
    val edit = line("edit", 1.8f, "M4 20h4L19 9l-4-4L4 16v4z")
    val chevron = line("chevron", 2f, "M9 5l7 7-7 7")
    val chevronDown = line("chevronDown", 2f, "M6 9l6 6 6-6")
    val chevronUp = line("chevronUp", 2f, "M6 15l6-6 6 6")
    val heartLine = line("heartLine", 1.9f, "M12 21s-7.5-4.6-9.3-9.2C1.4 8.4 3.6 5 7 5c2 0 3.4 1 5 3 1.6-2 3-3 5-3 3.4 0 5.6 3.4 4.3 6.8C19.5 16.4 12 21 12 21z")
    val drop = fill("drop", "M12 3.5s-6 6.4-6 10.6a6 6 0 0 0 12 0c0-4.2-6-10.6-6-10.6z")
    val heart = fill("heart", "M12 21s-7.5-4.6-9.3-9.2C1.4 8.4 3.6 5 7 5c2 0 3.4 1 5 3 1.6-2 3-3 5-3 3.4 0 5.6 3.4 4.3 6.8C19.5 16.4 12 21 12 21z")
    val gift = line("gift", 1.8f, rrect(4f, 9f, 16f, 11f, 1.5f), "M3 9h18M12 9v11", "M12 9c-2-4-6-4-6-1.5S10 9 12 9zM12 9c2-4 6-4 6-1.5S14 9 12 9z")
    /** 탭 달력 목록 단추(≡) */
    val menu = line("menu", 1.8f, "M5 7h14M5 12h14M5 17h14")
    val list = line("list", 1.8f, "M9 6h11M9 12h11M9 18h11", "M4.5 6h.01M4.5 12h.01M4.5 18h.01")
    val logout = line("logout", 1.8f, "M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3", "M10 17l-5-5 5-5M5 12h11")
}
