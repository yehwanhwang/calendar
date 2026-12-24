package com.vizney.calendar

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class UiSourceTest {
    /**
     * 화면 함수 안의 지역 함수를 ::openDay 처럼 넘기면 참조끼리 늘 같다고 나와서, 안쪽 화면이 맨 처음 함수(옛 값)를 계속 쓴다.
     * 탭 달력에서 날짜를 눌러도 안 찍히던 까닭(2026-12-24). { d, h -> openDay(d, h) } 로 넘긴다.
     */
    @Test fun 화면에_함수를_참조로_넘기지_않는다() {
        // 단위 테스트는 app/ 에서 돈다
        val dir = File(System.getProperty("ui.dir") ?: "src/main/java/com/vizney/calendar/ui")
        val files = dir.walk().filter { it.extension == "kt" }.toList()
        assertTrue("화면 파일을 못 찾음: ${dir.absolutePath}", files.isNotEmpty())
        val ref = Regex("""[(,=]\s*::[a-z]\w*""")
        val bad = files.flatMap { f ->
            f.readLines().mapIndexedNotNull { i, line -> if (ref.containsMatchIn(line.substringBefore("//"))) "${f.name}:${i + 1}" else null }
        }
        assertEquals(emptyList<String>(), bad)
    }
}
