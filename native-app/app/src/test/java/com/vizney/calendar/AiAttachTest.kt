package com.vizney.calendar

import com.vizney.calendar.domain.AiAttach
import com.vizney.calendar.domain.AiAttached
import com.vizney.calendar.domain.AiClip
import com.vizney.calendar.domain.ChatFile
import com.vizney.calendar.domain.DiaryPhoto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** 대화 탭에서 AI 에게 보내는 사진·동영상·PDF(웹 src/lib/aiAttach.test.ts 와 같은 경우) */
class AiAttachTest {
    private fun ph(n: Int) = DiaryPhoto("f$n", "t$n")

    @Test fun 장면은_칸의_한가운데에서_짧으면_덜() {
        assertEquals(listOf(5000L, 15000L, 25000L, 35000L, 45000L, 55000L), AiAttach.sceneTimes(60_000))
        assertEquals(listOf(300L, 900L), AiAttach.sceneTimes(1200))
        assertEquals(listOf(150L), AiAttach.sceneTimes(300))
        assertEquals(listOf(0L), AiAttach.sceneTimes(0))
    }

    @Test fun 무엇을_붙였는지_글로_파일은_빠짐없이() {
        val a = AiAttached(listOf(ph(1))) + AiAttached(files = listOf(ChatFile("p1", "항공권.pdf", 1))) + AiAttached(listOf(ph(2)), AiClip(42_000, listOf(ph(3))))
        assertEquals("사진 2장 · 동영상 0:42 · PDF: 항공권.pdf", a.text)
        assertEquals(listOf("f1", "t1", "f2", "t2", "f3", "t3", "p1"), a.ids)
        assertTrue(AiAttached().isEmpty)
        assertEquals("", AiAttached().text)
    }
}
