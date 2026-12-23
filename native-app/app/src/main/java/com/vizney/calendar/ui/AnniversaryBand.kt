package com.vizney.calendar.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.vizney.calendar.domain.Anniversary
import com.vizney.calendar.domain.Dates
import com.vizney.calendar.ui.theme.LocalPalette
import com.vizney.calendar.ui.theme.T
import kotlinx.coroutines.delay

/** 띠에 보일 기념일 수(가까운 순) */
const val BAND_MAX = 5
private const val BAND_TURN_MS = 4_000L

/**
 * 달력 머리 줄 아래 기념일 띠(2026-12-13, 시안 A 테두리 띠). 하트 켠 일정도 함께(2026-12-16).
 * 여러 개면 4초마다 위로 넘어가고, 오늘이 기념일이면 그것만 고정. 누르면 다가오는 날 목록(생리 예정이 보일 때는 생리 달력).
 */
@Composable
fun AnniversaryBand(items: List<Anniversary>, onClick: (Anniversary) -> Unit) {
    if (items.isEmpty()) return
    val p = LocalPalette.current
    val count = items.size
    val pinned = items[0].dday == 0L && !items[0].period
    val ctx = LocalContext.current
    val animate = remember { animationsOn(ctx) }
    var cur by remember(count) { mutableIntStateOf(0) }
    LaunchedEffect(count, pinned, animate) {
        if (count < 2 || pinned || !animate) return@LaunchedEffect
        while (true) { delay(BAND_TURN_MS); cur = (cur + 1) % count }
    }
    val a = items[cur % count]
    val shape = RoundedCornerShape(999.dp)
    Row(
        Modifier
            .padding(start = 16.dp, end = 16.dp, top = 2.dp, bottom = 6.dp)
            .fillMaxWidth()
            .height(38.dp)
            .clip(shape)
            .border(1.dp, p.line, shape)
            .clickable(role = Role.Button, onClickLabel = if (a.period) "생리 달력" else "다가오는 날 목록") { onClick(a) }
            .semantics { contentDescription = "다가오는 날: ${a.label}, ${a.ddayLabel}" + if (count > 1 && !pinned) ", ${count}개 중 ${cur % count + 1}번째" else "" }
            .padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        AnimatedContent(
            targetState = a,
            transitionSpec = {
                (slideInVertically(tween(420)) { it } + fadeIn(tween(420))) togetherWith
                    (slideOutVertically(tween(420)) { -it } + fadeOut(tween(420)))
            },
            contentKey = { it.key },
            modifier = Modifier.weight(1f).clipToBounds(),
            label = "anniversary",
        ) { x ->
            // D-day 는 늘 오른쪽 끝. 남은 자리는 이름이 먼저 쓰고, 날짜는 다 들어갈 때만 보인다.
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Icon(if (x.period) Ic.drop else Ic.heart, null, tint = p.ink, modifier = Modifier.size(13.dp))
                Spacer(Modifier.width(7.dp))
                LabelAndDate(x.label, Dates.formatDay(x.date), Modifier.weight(1f))
                Spacer(Modifier.width(8.dp))
                Text(x.ddayLabel, style = T.num(14.sp, FontWeight.ExtraBold), maxLines = 1)
            }
        }
        if (count > 1 && !pinned) {
            Row(Modifier.padding(start = 8.dp), horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                repeat(count) { i ->
                    Box(Modifier.size(5.dp).clip(CircleShape).background(if (i == cur % count) p.ink else p.faint))
                }
            }
        }
    }
}

/**
 * 이름 + 날짜. 이름을 먼저 재서 자리를 다 주고(정말 길 때만 말줄임),
 * 날짜는 남은 자리에 통째로 들어갈 때만 놓는다(잘린 날짜는 안 보임).
 */
@Composable
private fun LabelAndDate(label: String, date: String, modifier: Modifier = Modifier) {
    val p = LocalPalette.current
    Layout(
        content = {
            Text(label, style = T.sans(14.sp, FontWeight.Bold), maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(date, style = T.sans(12.sp), color = p.muted, maxLines = 1, softWrap = false)
        },
        modifier = modifier,
    ) { ms, c ->
        val gap = 7.dp.roundToPx()
        val name = ms[0].measure(c.copy(minWidth = 0))
        val day = ms[1].measure(Constraints())
        val showDay = name.width + gap + day.width <= c.maxWidth
        val h = maxOf(name.height, if (showDay) day.height else 0)
        val w = if (c.hasBoundedWidth) c.maxWidth else name.width + if (showDay) gap + day.width else 0
        layout(w, h) {
            name.placeRelative(0, (h - name.height) / 2)
            if (showDay) day.placeRelative(name.width + gap, (h - day.height) / 2)
        }
    }
}

/** 띠에 보일 것: 두 사람 생일이 같은 날이면 '둘의 생일' 하나로(웹·서버 알림과 같은 이름) */
fun bandItems(list: List<Anniversary>): List<Anniversary> {
    val out = ArrayList<Anniversary>()
    for (a in list) {
        val twin = if (a.kind == "birthday" && !a.star) out.indexOfFirst { it.kind == "birthday" && it.date == a.date } else -1
        if (twin >= 0) out[twin] = out[twin].copy(label = "둘의 생일") else out += a
    }
    return out.take(BAND_MAX)
}

/** 개발자 옵션에서 애니메이션을 끈 기기는 넘기지 않는다 */
private fun animationsOn(ctx: android.content.Context): Boolean =
    runCatching { android.provider.Settings.Global.getFloat(ctx.contentResolver, android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1f) > 0f }.getOrDefault(true)
