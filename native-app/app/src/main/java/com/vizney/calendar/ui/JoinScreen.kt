package com.vizney.calendar.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.vizney.calendar.Brand
import com.vizney.calendar.data.Repo
import com.vizney.calendar.ui.theme.LocalPalette
import com.vizney.calendar.ui.theme.T
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/**
 * 이미 (혼자) 캘린더를 쓰는 사람이 받은 초대 코드로 들어가기(웹 JoinOtherView 와 같게).
 * 쓰던 일정·메모·일기를 가져갈지 두고 갈지 고른다. 두고 간 것은 서버가 보관하고, 연결을 해제하면 다시 쓴다.
 */
@Composable
fun JoinScreen(screen: Screen.Join) {
    val p = LocalPalette.current
    val scope = rememberCoroutineScope()
    val snap by Repo.data.collectAsState()
    val s = snap ?: return
    val alone = rememberAlone(s)
    var code by rememberSaveable { mutableStateOf(screen.code) }
    var busy by remember { mutableStateOf(false) }
    var asking by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { try { Repo.refreshCouple() } catch (e: CancellationException) { throw e } catch (e: Exception) { } }

    fun join(solo: String) {
        if (busy) return
        busy = true
        scope.launch {
            try {
                Repo.joinCouple(code, s.me?.name.orEmpty(), solo)
                Nav.stack.clear()
                Nav.tab = Tab.Calendar
                Nav.calTab = ""
                Repo.emitError("함께 쓰는 캘린더로 들어왔어요.")
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Repo.emitError(e.message ?: "잠깐 문제가 생겼어요. 다시 해 주세요.")
            } finally {
                busy = false
            }
        }
    }

    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding()) {
        TopBar({ Nav.pop() })
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 28.dp)) {
            Text(if (alone) "받은 초대 코드로 들어가요" else "이미 함께 쓰는 캘린더가 있어요", style = T.title)
            Spacer(Modifier.height(8.dp))
            Text(
                if (alone) "들어가면 초대한 사람과 같은 캘린더를 써요. 지금 쓰던 일정·메모·일기는 가져갈 수도, 두고 갈 수도 있어요. 두고 간 것은 지우지 않고 보관해 두고, 나중에 연결을 해제하면 다시 쓸 수 있어요."
                else "지금은 ${s.partnerCall}과 같이 쓰고 있어요. 다른 초대를 받으려면 먼저 설정에서 연결을 해제해 주세요.",
                style = T.body, color = p.muted,
            )
            if (alone) {
                Spacer(Modifier.height(24.dp))
                OutlinedTextField(
                    code, { code = Brand.normalizeInvite(it) },
                    label = { Text("초대 코드") }, singleLine = true,
                    textStyle = T.num(24.sp, FontWeight.ExtraBold, 0.3.em),
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters),
                    modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp),
                )
            }
        }
        Column(Modifier.padding(horizontal = 28.dp, vertical = 12.dp)) {
            if (alone) BigButton(if (busy) "들어가는 중…" else "들어가기", modifier = Modifier.fillMaxWidth(), enabled = !busy && code.length == Brand.INVITE_LENGTH) {
                // 가져갈 것이 없으면 묻지 않는다
                if (s.events.isEmpty() && s.memos.isEmpty() && s.diary.isEmpty()) join("leave") else asking = true
            } else BigButton("달력으로", modifier = Modifier.fillMaxWidth()) { Nav.pop() }
        }
    }
    if (asking) ChoiceDialog(
        "지금 쓰던 일정·메모·일기를 어떻게 할까요?",
        listOf("bring" to "함께 쓰는 캘린더로 가져가기", "leave" to "두고 들어가기"),
        onDismiss = { asking = false },
    ) { asking = false; join(it) }
}
