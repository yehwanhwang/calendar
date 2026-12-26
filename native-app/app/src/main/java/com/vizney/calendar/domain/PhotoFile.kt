package com.vizney.calendar.domain

import java.time.LocalDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale

/** 폰에 저장하는 사진의 이름과 안내 문구(웹 src/lib/savePhoto.ts 와 같게) */
object PhotoFile {
    private val STAMP = DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss", Locale.ROOT)

    /** calendar-20261226-185312.jpg, 여러 장이면 뒤에 -1, -2 */
    fun name(at: LocalDateTime, index: Int, count: Int): String =
        "calendar-${at.format(STAMP)}${if (count > 1) "-${index + 1}" else ""}.jpg"

    fun result(done: Int, count: Int): String = when {
        done == 0 -> "사진을 저장하지 못했어요. 다시 해 주세요."
        done < count -> "사진 ${count}장 중 ${done}장만 저장했어요."
        count > 1 -> "사진 ${count}장을 갤러리에 저장했어요."
        else -> "사진을 갤러리에 저장했어요."
    }

    fun label(count: Int): String = if (count > 1) "사진 ${count}장 저장" else "사진 저장"
}
