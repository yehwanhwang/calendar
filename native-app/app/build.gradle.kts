plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.kotlin.plugin.serialization")
}

// 서비스 이름: 여기 한 곳만 바꾸면 앱 이름(홈 화면·알림 설정)과 화면 문구가 함께 바뀐다
val brandName = "캘린더"

val kakaoKey: String = providers.gradleProperty("KAKAO_NATIVE_APP_KEY").get()
val apiUrl: String = providers.gradleProperty("API_URL").get()
// 플레이 스토어와 지금 깔린 앱(웹 감싼 앱, versionCode = 실행 번호) 위에 올라가도록 1000 부터
val runNumber = (System.getenv("VERSION_CODE") ?: "0").toInt()

android {
    namespace = "com.vizney.calendar"
    compileSdk = 37

    defaultConfig {
        applicationId = "com.vizney.calendar"
        minSdk = 26
        targetSdk = 37
        versionCode = 1000 + runNumber
        versionName = "2.0.$runNumber"
        buildConfigField("String", "API_URL", "\"$apiUrl\"")
        buildConfigField("String", "KAKAO_NATIVE_APP_KEY", "\"$kakaoKey\"")
        manifestPlaceholders["kakaoNativeAppKey"] = kakaoKey
        buildConfigField("String", "BRAND_NAME", "\"$brandName\"")
        resValue("string", "app_name", brandName)
    }

    signingConfigs {
        create("release") {
            val ks = System.getenv("KEYSTORE_FILE")
            if (ks != null) {
                storeFile = file(ks)
                storePassword = System.getenv("KEYSTORE_PASSWORD")
                keyAlias = "calendar"
                keyPassword = System.getenv("KEYSTORE_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            // 안 쓰는 라이브러리 코드를 뺀다(R8). 우리 코드와 카카오 SDK 는 그대로 두고 이름도 바꾸지 않는다(proguard-rules.pro)
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = if (System.getenv("KEYSTORE_FILE") != null) signingConfigs.getByName("release") else signingConfigs.getByName("debug")
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
        resValues = true // app_name 을 brandName 에서 만든다
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    testOptions {
        unitTests.isReturnDefaultValues = true
        // 날짜·시각은 폰 시계를 따르므로 검사는 늘 한국 시간으로
        unitTests.all { it.systemProperty("user.timezone", "Asia/Seoul") }
    }
}

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2026.08.00")
    implementation(composeBom)
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.ui:ui-tooling-preview")
    debugImplementation("androidx.compose.ui:ui-tooling")
    implementation("androidx.activity:activity-compose:1.13.0")
    implementation("androidx.core:core-ktx:1.19.1")

    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.9.0")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")

    // 일정 대화의 동영상: 줄이기(transformer·effect)와 재생(exoplayer·ui)
    val media3 = "1.11.2"
    implementation("androidx.media3:media3-transformer:$media3")
    implementation("androidx.media3:media3-effect:$media3")
    implementation("androidx.media3:media3-exoplayer:$media3")
    implementation("androidx.media3:media3-ui:$media3")

    // 버전을 고정해야 캐시에 있을 때 카카오 저장소에 다시 묻지 않는다(2.+ 는 매번 최신 번호를 물어본다)
    implementation("com.kakao.sdk:v2-user:2.26.0")
    implementation(platform("com.google.firebase:firebase-bom:34.0.0"))
    implementation("com.google.firebase:firebase-messaging")

    testImplementation("junit:junit:4.13.2")
}

// google-services.json 이 있으면 앱 알림(FCM)을 켠다
if (file("google-services.json").exists()) {
    apply(plugin = "com.google.gms.google-services")
}
