package com.vizney.calendar.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import com.vizney.calendar.data.Repo
import com.vizney.calendar.domain.Dates
import com.vizney.calendar.domain.TodoMove
import com.vizney.calendar.ui.theme.LocalPalette
import com.vizney.calendar.ui.theme.T
import com.vizney.calendar.widget.WidgetData

/**
 * 할 일 위젯의 '지난 할 일 n개'를 누르면: 어제보다 오래된 내 할 일을 한꺼번에(위젯과 같은 것, 같은 수).
 * 네모는 체크, 글자는 미루기 단추(달력의 할 일과 같은 단추), 왼쪽으로 밀면 지운다.
 */
@Composable
fun LateTodosScreen() {
    val p = LocalPalette.current
    val snap by Repo.data.collectAsState()
    val s = snap ?: return
    val today = Dates.today()
    // 여기서 체크한 것은 나갈 때까지 그어진 채 둔다(잘못 눌렀으면 다시 눌러 되돌린다)
    var checked by remember { mutableStateOf(emptySet<String>()) }
    // 미루기 단추를 펼친 할 일
    var openId by remember { mutableStateOf<String?>(null) }
    var pickFor by remember { mutableStateOf<String?>(null) }
    val rows = remember(s, today, checked) { WidgetData.oldTodos(s, today, checked) }

    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
        TopBar({ Nav.pop() }, title = "지난 할 일")
        // 아래 '되돌리기' 안내가 마지막 줄을 가리지 않게 밑을 넉넉히 비운다
        LazyColumn(Modifier.weight(1f), contentPadding = PaddingValues(bottom = 150.dp)) {
            if (rows.isEmpty()) item(key = "empty") { Empty("지난 할 일이 없어요.") }
            else item(key = "hint") {
                Text(
                    "할 일을 누르면 미룰 수 있고, 왼쪽으로 밀면 지워져요.",
                    style = T.small, color = p.muted, modifier = Modifier.padding(start = 20.dp, end = 20.dp, bottom = 8.dp),
                )
            }
            items(rows, key = { it.itemId }) { r ->
                SwipeToDelete(Modifier.animateItem(), onDelete = { Repo.removeTodo(r.eventId, r.itemId) }) {
                    Column(Modifier.fillMaxWidth()) {
                        Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(end = 20.dp), verticalAlignment = Alignment.CenterVertically) {
                            // 네모는 작아도 누르는 자리는 넉넉하게
                            Box(
                                Modifier.size(58.dp, 56.dp).clickable(onClickLabel = if (r.done) "체크 풀기" else "완료") {
                                    checked = checked + r.itemId
                                    if (openId == r.itemId) openId = null
                                    Repo.setCheck(r.eventId, r.itemId, !r.done)
                                },
                                contentAlignment = Alignment.Center,
                            ) { CheckBox(r.done, size = 20.dp) }
                            Column(
                                Modifier.weight(1f).heightIn(min = 56.dp)
                                    .clickable(enabled = !r.done, onClickLabel = "미루기") { openId = if (openId == r.itemId) null else r.itemId }
                                    .padding(vertical = 8.dp),
                                verticalArrangement = Arrangement.Center,
                            ) {
                                Text(r.text, style = T.body.copy(textDecoration = if (r.done) TextDecoration.LineThrough else null), color = if (r.done) p.muted else p.ink)
                                Text(WidgetData.dayText(r.date, today), style = T.small, color = p.muted)
                            }
                        }
                        if (openId == r.itemId && !r.done) PostponeRow(
                            TodoMove.nextLabel(r.date, today), Modifier.padding(start = 58.dp, end = 20.dp, bottom = 12.dp),
                            onNext = { openId = null; Repo.moveTodo(r.itemId, TodoMove.next(r.date, today)) },
                            onWeek = { openId = null; Repo.moveTodo(r.itemId, TodoMove.nextWeek(r.date, today)) },
                            onPick = { pickFor = r.itemId },
                        )
                        Divider(Modifier.padding(horizontal = 20.dp))
                    }
                }
            }
        }
    }
    pickFor?.let { id -> DayPickerDialog(today, onDismiss = { pickFor = null }) { d -> openId = null; Repo.moveTodo(id, d) } }
}
