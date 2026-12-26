package com.vizney.calendar.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.vizney.calendar.data.Updates
import com.vizney.calendar.ui.theme.LocalPalette
import com.vizney.calendar.ui.theme.T

/** 새 버전이 나왔을 때만 아래 탭 위에 뜨는 검은 띠. X 를 누르면 그 버전은 다시 권하지 않는다(설정 → 앱 업데이트에는 남는다) */
@Composable
fun UpdateBar() {
    val u by Updates.state.collectAsState()
    if (!u.available || u.hidden == u.latest) return
    val p = LocalPalette.current
    val busy = u.progress
    Row(
        Modifier.padding(horizontal = 12.dp, vertical = 6.dp).fillMaxWidth().height(48.dp)
            .clip(RoundedCornerShape(14.dp)).background(p.ink).padding(start = 16.dp, end = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(if (busy != null) "새 버전을 받고 있어요" else "새 버전이 나왔어요", style = T.bodyBold, color = p.onInk, maxLines = 1, modifier = Modifier.weight(1f))
        if (busy != null) {
            Text("$busy%", style = T.num(14.sp), color = p.onInk, modifier = Modifier.padding(end = 14.dp))
        } else {
            Box(
                Modifier.height(32.dp).clip(RoundedCornerShape(999.dp)).background(p.onInk).clickable(role = Role.Button) { Updates.start() }.padding(horizontal = 14.dp),
                contentAlignment = Alignment.Center,
            ) { Text(if (u.ready) "설치" else "업데이트", style = T.label, color = p.ink) }
            IconBtn(Ic.close, "나중에", tint = p.onInk, size = 16.dp) { Updates.hide() }
        }
    }
}
