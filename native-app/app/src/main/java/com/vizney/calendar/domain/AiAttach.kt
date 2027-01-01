package com.vizney.calendar.domain

import kotlinx.serialization.Serializable

/** 동영상에서 뽑은 장면들(시간 순)과 길이 */
@Serializable
data class AiClip(val ms: Long = 0, val photos: List<DiaryPhoto> = emptyList())

/** 대화 탭에서 AI 에게 보낸 말에 붙인 것 */
@Serializable
data class AiAttached(val photos: List<DiaryPhoto> = emptyList(), val clip: AiClip? = null, val files: List<ChatFile> = emptyList()) {
    val isEmpty: Boolean get() = photos.isEmpty() && clip == null && files.isEmpty()

    /** '사진 2장 · 동영상 0:42 · PDF: 예약확인서.pdf' */
    val text: String
        get() = (listOfNotNull(if (photos.isEmpty()) null else "사진 ${photos.size}장", clip?.let { "동영상 ${VideoFile.time(it.ms)}" }) + files.map { PdfFile.body(it.name) })
            .joinToString(" · ")

    /** 저장소 파일 id 전부 */
    val ids: List<String> get() = (photos + clip?.photos.orEmpty()).flatMap { listOf(it.f, it.t) } + files.map { it.id }

    operator fun plus(o: AiAttached) = AiAttached(photos + o.photos, clip ?: o.clip, files + o.files)
}

/**
 * 대화 탭에서 AI 에게 보내는 사진·동영상·PDF 규칙. 웹·서버 src/lib/aiAttach.ts 와 같게 둔다.
 * AI 는 동영상을 볼 수 없어서 고르게 뽑은 장면 몇 장만 올린다(소리는 읽지 못한다). 동영상 파일 자체는 올리지 않는다.
 */
object AiAttach {
    const val PHOTOS = 10
    const val PDFS = 3
    /** PDF 를 모두 합친 크기 */
    const val PDF_BYTES = 10L * 1024 * 1024
    const val SCENES = 6

    /** 장면을 뽑을 때(밀리초): 길이를 똑같이 나눈 칸의 한가운데. 아주 짧으면 덜 뽑는다 */
    fun sceneTimes(ms: Long, n: Int = SCENES): List<Long> {
        val count = (ms / 500).coerceIn(1, n.toLong()).toInt()
        return List(count) { i -> Math.round(ms * (i + 0.5) / count) }
    }
}
