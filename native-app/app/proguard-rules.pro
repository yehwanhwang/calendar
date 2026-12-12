# kotlinx.serialization
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.**
-keepclassmembers class kotlinx.serialization.json.** { *** Companion; }
-keepclasseswithmembers class kotlinx.serialization.json.** { kotlinx.serialization.KSerializer serializer(...); }
-keep,includedescriptorclasses class com.vizney.calendar.**$$serializer { *; }
-keepclassmembers class com.vizney.calendar.** { *** Companion; }
-keepclasseswithmembers class com.vizney.calendar.** { kotlinx.serialization.KSerializer serializer(...); }
# 카카오 SDK
-keep class com.kakao.sdk.**.model.* { <fields>; }
-dontwarn org.bouncycastle.jsse.**
-dontwarn org.conscrypt.*
-dontwarn org.openjsse.**
