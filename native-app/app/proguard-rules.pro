# 줄이는 것은 라이브러리에서 안 쓰는 코드뿐이다. 이름을 바꾸지 않아 오류 기록을 그대로 읽을 수 있다
-dontobfuscate
-keepattributes Signature, *Annotation*, InnerClasses, EnclosingMethod, SourceFile, LineNumberTable

# 우리 코드(서버 답을 읽는 kotlinx.serialization, 위젯·알림 서비스 포함)는 모두 남긴다
-keep class com.vizney.calendar.** { *; }

# 카카오 SDK: 답을 gson·retrofit 으로 이름을 보고 읽는다
-keep class com.kakao.sdk.** { *; }
-keep class * extends com.google.gson.TypeAdapter
-keep,allowobfuscation,allowshrinking interface retrofit2.Call
-keep,allowobfuscation,allowshrinking class retrofit2.Response
-keep,allowobfuscation,allowshrinking class kotlin.coroutines.Continuation
-dontwarn org.bouncycastle.jsse.**
-dontwarn org.conscrypt.*
-dontwarn org.openjsse.**
