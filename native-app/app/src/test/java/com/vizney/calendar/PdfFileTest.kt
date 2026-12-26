package com.vizney.calendar

import com.vizney.calendar.domain.PdfFile
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** 웹 src/lib/pdfFile.test.ts 와 같은 값 */
class PdfFileTest {
    @Test fun names() {
        assertEquals("제주 항공권.pdf", PdfFile.name("제주 항공권.pdf"))
        assertEquals("예약.pdf", PdfFile.name("예약.PDF"))
        assertEquals("영수증.pdf", PdfFile.name("../../etc/영수증"))
        assertEquals("표.pdf", PdfFile.name("C:\\문서\\표.pdf"))
        assertEquals("afdp.exe.pdf", PdfFile.name("a\u202efdp.exe\n.pdf"))
        assertEquals("PDF.pdf", PdfFile.name(" .pdf "))
        assertEquals(PdfFile.NAME_MAX, PdfFile.name("가".repeat(300)).length)
    }

    @Test fun sizes() {
        assertEquals("1KB", PdfFile.size(10))
        assertEquals("340KB", PdfFile.size(340L * 1024))
        assertEquals("1.2MB", PdfFile.size((1.2 * 1024 * 1024).toLong()))
        assertEquals("20MB", PdfFile.size(20L * 1024 * 1024))
    }

    @Test fun head() {
        assertTrue(PdfFile.looksPdf("%PDF-1.7\n".toByteArray()))
        assertTrue(PdfFile.looksPdf("\uFEFF%PDF-1.4".toByteArray()))
        assertFalse(PdfFile.looksPdf("<html>".toByteArray()))
        assertFalse(PdfFile.looksPdf(ByteArray(0)))
    }
}
