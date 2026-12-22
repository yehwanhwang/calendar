package com.vizney.calendar.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.vizney.calendar.R

/** 흰색·검은색만. 색은 카테고리 막대·일요일·공휴일·지우기·알림 배지·누른 하트에만. */
@Immutable
data class Palette(
    val bg: Color,
    val ink: Color,
    /** 보조 글씨 (4.5:1 이상) */
    val muted: Color,
    /** 더 옅은 글씨: 다른 달 날짜, 꺼진 탭 */
    val faint: Color,
    val line: Color,
    /** 상대 말풍선, 고른 날 */
    val soft: Color,
    val red: Color,
    /** 뒤 화면 위에 뜨는 창 바탕. 어두운 화면에서는 [bg] 보다 한 단계 밝다 */
    val raised: Color,
    /** 검정 위 글씨 (반전) */
    val onInk: Color,
    val dark: Boolean,
)

val LightPalette = Palette(Color(0xFFFFFFFF), Color(0xFF111111), Color(0xFF6B6B6B), Color(0xFFB8B8B8), Color(0xFFECECEC), Color(0xFFF2F2F2), Color(0xFFE5484D), Color(0xFFFFFFFF), Color(0xFFFFFFFF), false)
val DarkPalette = Palette(Color(0xFF0B0B0B), Color(0xFFF5F5F5), Color(0xFFA3A3A3), Color(0xFF555555), Color(0xFF242424), Color(0xFF1C1C1C), Color(0xFFFF6369), Color(0xFF2A2A2A), Color(0xFF0B0B0B), true)

val LocalPalette = staticCompositionLocalOf { LightPalette }

val Pretendard = FontFamily(
    Font(R.font.pretendard_regular, FontWeight.Normal),
    Font(R.font.pretendard_medium, FontWeight.Medium),
    Font(R.font.pretendard_bold, FontWeight.Bold),
    Font(R.font.pretendard_extrabold, FontWeight.ExtraBold),
)

/** 숫자(날짜·시각·D-day)용 */
@OptIn(ExperimentalTextApi::class)
val InterTight = FontFamily(
    listOf(500, 600, 700, 800).map { w ->
        Font(R.font.inter_tight, FontWeight(w), variationSettings = FontVariation.Settings(FontVariation.weight(w)))
    },
)

/** 카테고리 색 이름 → 실제 색 (밝은·어두운 화면) */
fun categoryColor(name: String?, dark: Boolean = false): Color {
    val light = when (name) {
        "red" -> 0xFFE5484D
        "orange" -> 0xFFF08C00
        "yellow" -> 0xFFE2B000
        "green" -> 0xFF1F9D55
        "mint" -> 0xFF12B5A6
        "teal" -> 0xFF0E9FB5
        "blue" -> 0xFF2F6FEB
        "indigo" -> 0xFF5B5BD6
        "purple" -> 0xFF8B5CF6
        "pink" -> 0xFFE6497A
        "brown" -> 0xFF9A7B56
        else -> 0xFF8A8A8A
    }
    val d = when (name) {
        "red" -> 0xFFFF6369
        "orange" -> 0xFFF5A524
        "yellow" -> 0xFFF2CC3D
        "green" -> 0xFF2FBF71
        "mint" -> 0xFF3DD6C6
        "teal" -> 0xFF2EC4D6
        "blue" -> 0xFF5B8DEF
        "indigo" -> 0xFF7C7CF0
        "purple" -> 0xFFA78BFA
        "pink" -> 0xFFF472A0
        "brown" -> 0xFFB89670
        else -> 0xFF9A9A9A
    }
    return Color(if (dark) d else light)
}

val CATEGORY_COLORS = listOf("red", "orange", "yellow", "green", "mint", "teal", "blue", "indigo", "purple", "pink", "brown", "gray")

object T {
    fun sans(size: TextUnit, weight: FontWeight = FontWeight.Normal, spacing: TextUnit = 0.sp) =
        TextStyle(fontFamily = Pretendard, fontSize = size, fontWeight = weight, letterSpacing = spacing)

    fun num(size: TextUnit, weight: FontWeight = FontWeight.SemiBold, spacing: TextUnit = 0.sp) =
        TextStyle(fontFamily = InterTight, fontSize = size, fontWeight = weight, letterSpacing = spacing)

    val title = sans(28.sp, FontWeight.ExtraBold, (-0.02).em)
    val body = sans(15.sp)
    val bodyBold = sans(15.sp, FontWeight.Bold)
    val small = sans(12.sp)
    val label = sans(13.sp, FontWeight.Bold)
}

@Composable
fun CalendarTheme(content: @Composable () -> Unit) {
    val dark = isSystemInDarkTheme()
    val p = if (dark) DarkPalette else LightPalette
    val scheme = (if (dark) darkColorScheme() else lightColorScheme()).copy(
        primary = p.ink, onPrimary = p.onInk, background = p.bg, onBackground = p.ink,
        surface = p.bg, onSurface = p.ink, surfaceVariant = p.soft, onSurfaceVariant = p.muted,
        secondary = p.ink, onSecondary = p.onInk, error = p.red, outline = p.line,
        surfaceContainer = p.bg, surfaceContainerHigh = p.bg, surfaceContainerHighest = p.soft, surfaceContainerLow = p.bg,
        primaryContainer = p.soft, onPrimaryContainer = p.ink, secondaryContainer = p.soft, onSecondaryContainer = p.ink,
        tertiary = p.ink,
    )
    CompositionLocalProvider(LocalPalette provides p) {
        MaterialTheme(colorScheme = scheme) {
            CompositionLocalProvider(
                androidx.compose.material3.LocalContentColor provides p.ink,
                androidx.compose.material3.LocalTextStyle provides T.body.copy(color = p.ink),
                content = content,
            )
        }
    }
}
