package com.vizney.calendar.ui

import android.Manifest
import android.content.Context
import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Snackbar
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import com.kakao.sdk.auth.model.OAuthToken
import com.kakao.sdk.common.model.ClientError
import com.kakao.sdk.common.model.ClientErrorCause
import com.kakao.sdk.user.UserApiClient
import com.vizney.calendar.domain.Dates
import com.vizney.calendar.domain.TodoMove
import com.vizney.calendar.domain.TodoMoved
import androidx.compose.material3.SnackbarVisuals
import androidx.compose.material3.TextButton
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import com.vizney.calendar.data.ApiError
import com.vizney.calendar.data.AuthState
import com.vizney.calendar.data.Push
import com.vizney.calendar.data.Repo
import com.vizney.calendar.ui.theme.LocalPalette
import com.vizney.calendar.ui.theme.T
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

@Composable
fun AppRoot() {
    val p = LocalPalette.current
    val auth by Repo.auth.collectAsState()
    val snack = remember { SnackbarHostState() }
    LaunchedEffect(Unit) { Repo.errors.collect { snack.showSnackbar(it) } }
    // 일정을 지우면 '되돌리기' 안내. 안내가 사라지거나 다음 것을 지우면 그때 서버에서 지운다.
    LaunchedEffect(Unit) {
        Repo.undo.collectLatest { (id, msg) ->
            var undone = false
            try {
                undone = snack.showSnackbar(msg, actionLabel = "되돌리기", duration = SnackbarDuration.Short) == SnackbarResult.ActionPerformed
            } finally {
                if (undone) Repo.undoDelete(id) else Repo.commitDelete(id)
            }
        }
    }
    // 할 일을 미루면 '다른 날'·'되돌리기' 안내. 떠 있던 안내는 바로 비켜 준다
    LaunchedEffect(Unit) {
        Repo.moved.collectLatest { m ->
            snack.currentSnackbarData?.dismiss()
            if (snack.showSnackbar(MovedVisuals(m)) == SnackbarResult.ActionPerformed) Repo.undoMove(m)
        }
    }
    var pickFor by remember { mutableStateOf<TodoMoved?>(null) }
    pickFor?.let { m -> DayPickerDialog(m.to, onDismiss = { pickFor = null }) { d -> Repo.moveTodo(m.itemId, d, m) } }
    Box(Modifier.fillMaxSize().background(p.bg)) {
        when (val a = auth) {
            AuthState.Loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = p.ink, strokeWidth = 2.dp) }
            AuthState.LoggedOut -> LoginScreen()
            is AuthState.NeedCouple -> CoupleStartScreen(a)
            AuthState.Ready -> Main()
        }
        SnackbarHost(snack, Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(bottom = 84.dp)) {
            val moved = (it.visuals as? MovedVisuals)?.move
            if (moved == null) Snackbar(it, containerColor = p.ink, contentColor = p.onInk, actionColor = p.onInk, shape = RoundedCornerShape(14.dp))
            else Snackbar(
                modifier = Modifier.padding(12.dp),
                action = {
                    Row {
                        SnackAction("다른 날") { pickFor = moved; it.dismiss() }
                        SnackAction("되돌리기") { it.performAction() }
                    }
                },
                shape = RoundedCornerShape(14.dp), containerColor = p.ink, contentColor = p.onInk,
            ) { Text(it.visuals.message) }
        }
    }
}

/** 할 일을 미룬 뒤의 안내: 누를 것이 둘이라 보통 안내보다 오래 둔다 */
private class MovedVisuals(val move: TodoMoved) : SnackbarVisuals {
    override val message = TodoMove.text(move, Dates.today())
    override val actionLabel = "되돌리기"
    override val withDismissAction = false
    override val duration = SnackbarDuration.Long
}

@Composable
private fun SnackAction(label: String, onClick: () -> Unit) {
    TextButton(onClick, colors = ButtonDefaults.textButtonColors(contentColor = LocalPalette.current.onInk)) { Text(label) }
}

// ---- 로그인 ----

private suspend fun kakaoAccessToken(context: Context): String = suspendCancellableCoroutine { cont ->
    val client = UserApiClient.instance
    val done: (OAuthToken?, Throwable?) -> Unit = { token, error ->
        when {
            error != null -> cont.resumeWithException(error)
            token != null -> cont.resume(token.accessToken)
            else -> cont.resumeWithException(IllegalStateException("login_failed"))
        }
    }
    if (client.isKakaoTalkLoginAvailable(context)) {
        client.loginWithKakaoTalk(context) { token, error ->
            if (error != null && !(error is ClientError && error.reason == ClientErrorCause.Cancelled)) {
                // 카카오톡에 로그인돼 있지 않은 경우 등: 카카오계정으로 다시
                client.loginWithKakaoAccount(context, callback = done)
            } else done(token, error)
        }
    } else client.loginWithKakaoAccount(context, callback = done)
}

@Composable
private fun LoginScreen() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    WelcomeScreen(busy) {
        busy = true
        scope.launch {
            try {
                val token = kakaoAccessToken(context)
                Repo.loginWithKakaoToken(token)
            } catch (e: ClientError) {
                if (e.reason != ClientErrorCause.Cancelled) Repo.emitError("카카오톡으로 로그인하지 못했어요. 다시 해 주세요.")
            } catch (e: ApiError) {
                Repo.emitError(e.message ?: "")
            } catch (e: CancellationException) {
                throw e // 로그인이 끝나 화면이 바뀐 것: 오류가 아니다
            } catch (e: Exception) {
                Repo.emitError("카카오 로그인을 마치지 못했어요. 다시 해 주세요.")
            } finally {
                busy = false
            }
        }
    }
}

// ---- 탭과 겹친 화면 ----

@Composable
private fun Main() {
    val p = LocalPalette.current
    val notifPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok -> if (ok) Push.register() }
    LaunchedEffect(Unit) {
        if (Build.VERSION.SDK_INT >= 33) notifPermission.launch(Manifest.permission.POST_NOTIFICATIONS) else Push.register()
    }
    // 캘린더를 막 만들었으면 짝 초대 화면을 한 번 띄운다
    val justCreated by Repo.justCreated.collectAsState()
    LaunchedEffect(justCreated) {
        if (justCreated) { Repo.inviteShown(); if (Nav.stack.lastOrNull() != Screen.Invite) Nav.push(Screen.Invite) }
    }
    BackHandler(enabled = Nav.stack.isNotEmpty() || Nav.tab != Tab.Calendar) {
        if (!Nav.pop()) Nav.tab = Tab.Calendar
    }
    val top = Nav.stack.lastOrNull()
    AnimatedContent(
        targetState = top,
        transitionSpec = {
            val forward = (targetState != null && initialState == null) || (targetState != null && Nav.stack.size > 1 && initialState != null)
            if (forward) (slideInHorizontally(tween(260)) { it / 3 } + fadeIn(tween(200))) togetherWith fadeOut(tween(160))
            else fadeIn(tween(200)) togetherWith (slideOutHorizontally(tween(240)) { it / 3 } + fadeOut(tween(180)))
        },
        label = "screens",
    ) { screen ->
        Box(Modifier.fillMaxSize().background(p.bg)) {
            when (screen) {
                null -> Home()
                is Screen.Event -> EventScreen(screen)
                is Screen.Editor -> EditorScreen(screen)
                is Screen.MemoEdit -> MemoEditScreen(screen)
                is Screen.DiaryWrite -> DiaryWriteScreen(screen)
                is Screen.DiaryPost -> DiaryPostScreen(screen)
                Screen.Settings -> SettingsScreen()
                Screen.Search -> SearchScreen()
                is Screen.CategoryEdit -> CategoryEditScreen(screen)
                is Screen.CalTabEdit -> CalTabEditScreen(screen)
                Screen.FreeTime -> FreeTimeScreen()
                Screen.OffPattern -> OffPatternScreen()
                Screen.Anniversaries -> AnniversaryListScreen()
                is Screen.AnniversaryDetail -> AnniversaryDetailScreen(screen)
                Screen.Invite -> InviteScreen { Nav.pop() }
                Screen.Notify -> NotifyScreen()
                Screen.Trash -> TrashScreen()
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Home() {
    val data by Repo.data.collectAsState()
    val unseen = data?.unseenActivity ?: 0
    // 키보드가 올라오면(달력 시트의 할 일 입력) 화면을 키보드 위까지로 줄이고 아래 탭 줄은 숨긴다.
    // enableEdgeToEdge 라 adjustResize 만으로는 줄지 않는다.
    val keyboard = WindowInsets.isImeVisible
    Column(Modifier.fillMaxSize().statusBarsPadding().imePadding()) {
        Box(Modifier.weight(1f)) {
            when (Nav.tab) {
                Tab.Calendar -> CalendarScreen()
                Tab.Diary -> DiaryScreen()
                Tab.Activity -> ActivityScreen()
                Tab.Memo -> MemoScreen()
            }
        }
        if (!keyboard && (Nav.copyFrom == null || Nav.tab != Tab.Calendar)) BottomNav(unseen)
    }
}

@Composable
private fun BottomNav(unseen: Int) {
    val p = LocalPalette.current
    Column(Modifier.fillMaxWidth().background(p.bg).navigationBarsPadding()) {
        Divider()
        Row(Modifier.fillMaxWidth().height(56.dp), verticalAlignment = Alignment.CenterVertically) {
            NavItem(Ic.tabCalendar, "일정", Tab.Calendar)
            NavItem(Ic.tabDiary, "일기", Tab.Diary)
            Box(Modifier.weight(1f), contentAlignment = Alignment.Center) {
                Box(
                    Modifier.size(44.dp).clip(RoundedCornerShape(15.dp)).background(p.ink)
                        .clickable(onClickLabel = "새로 만들기", role = Role.Button) {
                            when (Nav.tab) {
                                Tab.Diary -> Nav.push(Screen.DiaryWrite())
                                Tab.Memo -> Nav.push(Screen.MemoEdit())
                                else -> Nav.push(Screen.Editor(date = Nav.selected))
                            }
                        },
                    contentAlignment = Alignment.Center,
                ) { Icon(Ic.plus, "새로 만들기", tint = p.onInk, modifier = Modifier.size(22.dp)) }
            }
            NavItem(Ic.tabTalk, "대화", Tab.Activity, badge = unseen)
            NavItem(Ic.tabMemo, "메모", Tab.Memo)
        }
    }
}

/** 아래 탭 하나: 이름 글자 없이 아이콘만(이름 [label] 은 화면 읽어 주기에만). 고른 탭은 속을 채운다 */
@Composable
private fun androidx.compose.foundation.layout.RowScope.NavItem(icon: TabIcon, label: String, tab: Tab, badge: Int = 0) {
    val p = LocalPalette.current
    val on = Nav.tab == tab
    Box(
        Modifier.weight(1f).height(52.dp).clip(RoundedCornerShape(14.dp)).selectable(selected = on, role = Role.Tab) {
            if (Nav.tab == tab && tab == Tab.Calendar) Nav.goHome(com.vizney.calendar.domain.Dates.today()) else Nav.tab = tab
        },
        contentAlignment = Alignment.Center,
    ) {
        Box {
            Icon(if (on) icon.solid else icon.line, label, tint = if (on) p.ink else p.muted, modifier = Modifier.size(26.dp))
            if (on && icon.cut != null) Icon(icon.cut, null, tint = p.bg, modifier = Modifier.size(26.dp))
            if (badge > 0) Badge(badge, Modifier.align(Alignment.TopEnd).offset(x = 10.dp, y = (-6).dp))
        }
    }
}
