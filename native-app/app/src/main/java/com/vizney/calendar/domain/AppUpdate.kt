package com.vizney.calendar.domain

/** 앱 안에서 업데이트(2026-12-26): GitHub 정식 릴리스 'native-N' 의 번호와 지금 깔린 앱의 번호를 견준다. */
object AppUpdate {
    /** versionCode = 1000 + 실행 번호 (app/build.gradle.kts) */
    const val CODE_BASE = 1000

    private val TAG = Regex("""/releases/tag/native-(\d+)/?$""")

    /** releases/latest 가 넘겨 주는 주소 → 실행 번호. 옛 앱(android-N)이거나 모르는 주소면 null */
    fun runOf(location: String?): Int? = location?.let { TAG.find(it) }?.groupValues?.get(1)?.toIntOrNull()

    /** 시험판(다른 브랜치)이 정식판보다 번호가 크면 권하지 않는다 */
    fun isNewer(run: Int?, versionCode: Int): Boolean = run != null && CODE_BASE + run > versionCode

    /** 받은 만큼(0~100). 크기를 모르면 0 */
    fun percent(done: Long, total: Long): Int = if (total <= 0) 0 else (done * 100 / total).toInt().coerceIn(0, 100)
}
