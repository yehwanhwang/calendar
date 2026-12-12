// 부부 캘린더 네이티브 앱 (Kotlin + Jetpack Compose)
plugins {
    id("com.android.application") version "9.4.1" apply false
    // AGP 9 는 Kotlin 을 직접 쓴다. 아래 줄은 그 Kotlin 버전을 정하는 용도(모듈에는 적용하지 않는다)
    id("org.jetbrains.kotlin.android") version "2.5.0" apply false
    id("org.jetbrains.kotlin.plugin.compose") version "2.5.0" apply false
    id("org.jetbrains.kotlin.plugin.serialization") version "2.5.0" apply false
    id("com.google.gms.google-services") version "4.5.0" apply false
}
