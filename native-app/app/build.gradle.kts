plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.kotlin.plugin.serialization")
}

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
            // 처음 몇 번은 줄이기(R8)를 끄고 낸다: 폰에서 확인하기 전까지 안전하게
            isMinifyEnabled = false
            isShrinkResources = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = if (System.getenv("KEYSTORE_FILE") != null) signingConfigs.getByName("release") else signingConfigs.getByName("debug")
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    testOptions {
        unitTests.isReturnDefaultValues = true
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

    implementation("com.kakao.sdk:v2-user:2.+")
    implementation(platform("com.google.firebase:firebase-bom:34.0.0"))
    implementation("com.google.firebase:firebase-messaging")

    testImplementation("junit:junit:4.13.2")
}

// google-services.json 이 있으면 앱 알림(FCM)을 켠다
if (file("google-services.json").exists()) {
    apply(plugin = "com.google.gms.google-services")
}
