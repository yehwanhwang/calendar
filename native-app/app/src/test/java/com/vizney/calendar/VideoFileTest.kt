package com.vizney.calendar

import com.vizney.calendar.domain.VideoFile
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDateTime

/** 앞 셋은 서버 server/test/video.test.js 와 같은 값 */
class VideoFileTest {
    private fun box(brand: String) = byteArrayOf(0, 0, 0, 24) + "ftyp$brand".toByteArray() + ByteArray(4)

    @Test fun 길이() = assertEquals(listOf("0:42", "0:01", "1:05", "1:05:09", "0:00"), listOf(42_300L, 300L, 65_000L, 3_909_000L, 0L).map { VideoFile.time(it) })

    @Test fun 종류() {
        assertEquals("video/mp4", VideoFile.type(box("isom")))
        assertEquals("video/quicktime", VideoFile.type(box("qt  ")))
        assertEquals("video/webm", VideoFile.type(byteArrayOf(0x1a, 0x45, 0xdf.toByte(), 0xa3.toByte()) + ByteArray(8)))
        assertNull(VideoFile.type(box("heic")))
        assertNull(VideoFile.type("%PDF-1.7 1234".toByteArray()))
        assertNull(VideoFile.type(ByteArray(3)))
    }

    @Test fun 조각() {
        val mb = 1024L * 1024
        assertEquals(3, VideoFile.parts(17 * mb))
        assertEquals(2, VideoFile.parts(16 * mb))
        assertEquals(1, VideoFile.parts(12))
        assertEquals(0L to 8 * mb, VideoFile.part(17 * mb, 1))
        assertEquals(16 * mb to 17 * mb, VideoFile.part(17 * mb, 3))
    }

    @Test fun 저장하는_이름() {
        val at = LocalDateTime.of(2026, 12, 26, 18, 3, 9)
        assertEquals("calendar-20261226-180309.mp4", VideoFile.name(at, "video/mp4"))
        assertEquals("calendar-20261226-180309.mov", VideoFile.name(at, "video/quicktime"))
    }

    @Test fun 줄이지_않는_것() {
        val mb = 1024L * 1024
        // 카톡에서 받은 작은 동영상
        assertTrue(VideoFile.small("video/mp4", true, 1280, 720, 10 * mb, 60_000))
        assertFalse(VideoFile.small("video/mp4", true, 1920, 1080, 10 * mb, 60_000))
        assertFalse(VideoFile.small("video/mp4", false, 1280, 720, 10 * mb, 60_000))
        assertFalse(VideoFile.small("video/quicktime", true, 1280, 720, 10 * mb, 60_000))
        assertFalse(VideoFile.small("video/mp4", true, 1280, 720, 90 * mb, 60_000))
        assertFalse(VideoFile.small("video/mp4", true, 1280, 720, -1, 60_000))
    }

    /** 길어도 한 개 크기(소리까지)를 넘지 않는다 */
    @Test fun 비트레이트() {
        assertEquals(VideoFile.BITRATE, VideoFile.bitrate(60_000))
        for (minutes in listOf(1, 10, 20, 30)) {
            val b = VideoFile.bitrate(minutes * 60_000L)!!
            assertTrue(b > 1_000_000)
            assertTrue((b + 130_000L) * minutes * 60 / 8 < VideoFile.MAX)
        }
        assertNull(VideoFile.bitrate(31 * 60_000L))
    }
}
