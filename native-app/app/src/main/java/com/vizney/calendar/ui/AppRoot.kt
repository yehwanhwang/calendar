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
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Snackbar
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.kakao.sdk.auth.model.OAuthToken
import com.kakao.sdk.common.model.ClientError
import com.kakao.sdk.common.model.ClientErrorCause
import com.kakao.sdk.user.UserApiClient
import com.vizney.calendar.data.ApiError
import com.vizney.calendar.data.AuthState
import com.vizney.calendar.data.Push
import com.vizney.calendar.data.Repo
import com.vizney.calendar.ui.theme.LocalPalette
import com.vizney.calendar.ui.theme.T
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
    Box(Modifier.fillMaxSize().background(p.bg)) {
        when (val a = auth) {
            AuthState.Loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = p.ink, strokeWidth = 2.dp) }
            AuthState.LoggedOut -> LoginScreen()
            is AuthState.NeedJoin -> JoinScreen(a)
            AuthState.Ready -> Main()
        }
        SnackbarHost(snack, Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(bottom = 84.dp)) {
            Snackbar(it, containerColor = p.ink, contentColor = p.onInk, shape = RoundedCornerShape(14.dp))
        }
    }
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
    val p = LocalPalette.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().padding(28.dp)) {
        Spacer(Modifier.weight(1f))
        Text("부부", style = T.sans(20.sp, FontWeight.Bold), color = p.muted)
        Text("캘린더", style = T.sans(56.sp, FontWeight.ExtraBold, (-0.04).em))
        Spacer(Modifier.height(12.dp))
        Text("둘이 함께 쓰는 일정, 대화, 사진 일기", style = T.body, color = p.muted)
        Spacer(Modifier.weight(1.4f))
        BigButton(if (busy) "로그인하는 중…" else "카카오로 시작하기", modifier = Modifier.fillMaxWidth(), enabled = !busy) {
            busy = true
            scope.launch {
                try {
                    val token = kakaoAccessToken(context)
                    Repo.loginWithKakaoToken(token)
                } catch (e: ClientError) {
                    if (e.reason != ClientErrorCause.Cancelled) Repo.emitError("카카오톡 로그인이 안 됐어요.")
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
        Spacer(Modifier.height(12.dp))
        Text("카카오에서는 닉네임만 받아요.", style = T.small, color = p.muted, modifier = Modifier.align(Alignment.CenterHorizontally))
    }
}

@Composable
private fun JoinScreen(a: AuthState.NeedJoin) {
    val p = LocalPalette.current
    val scope = rememberCoroutineScope()
    var role by remember { mutableStateOf(listOf("husband", "wife").firstOrNull { it !in a.taken }) }
    var name by remember { mutableStateOf(a.name) }
    var busy by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding().padding(28.dp)) {
        Spacer(Modifier.height(40.dp))
        Text("누구세요?", style = T.title)
        Spacer(Modifier.height(8.dp))
        Text("이 캘린더는 두 사람만 쓸 수 있어요.", style = T.body, color = p.muted)
        Spacer(Modifier.height(28.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            for ((r, label) in listOf("husband" to "남편", "wife" to "아내")) {
                val taken = r in a.taken
                val on = role == r
                Box(
                    Modifier.weight(1f).height(64.dp).clip(RoundedCornerShape(16.dp))
                        .then(if (on) Modifier.background(p.ink) else Modifier.border(1.5.dp, if (taken) p.faint else p.ink, RoundedCornerShape(16.dp)))
                        .clickable(enabled = !taken, role = Role.RadioButton) { role = r },
                    contentAlignment = Alignment.Center,
                ) { Text(if (taken) "$label (있음)" else label, style = T.sans(17.sp, FontWeight.Bold), color = if (on) p.onInk else if (taken) p.faint else p.ink) }
            }
        }
        Spacer(Modifier.height(20.dp))
        OutlinedTextField(name, { name = it.take(20) }, label = { Text("이름") }, singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp))
        Spacer(Modifier.weight(1f))
        if (a.taken.size >= 2) Text("이미 두 사람이 쓰고 있어요.", style = T.body, color = p.red)
        BigButton("시작하기", modifier = Modifier.fillMaxWidth(), enabled = role != null && !busy) {
            busy = true
            scope.launch {
                try {
                    Repo.join(role!!, name.trim())
                } catch (e: ApiError) {
                    Repo.emitError(e.message ?: "")
                } finally {
                    busy = false
                }
            }
        }
        Spacer(Modifier.height(8.dp))
        Pill("다른 카카오 계정으로", modifier = Modifier.align(Alignment.CenterHorizontally)) { scope.launch { Repo.signOut() } }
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
                Screen.FreeTime -> FreeTimeScreen()
                Screen.OffPattern -> OffPatternScreen()
                Screen.Anniversaries -> AnniversaryListScreen()
                is Screen.AnniversaryDetail -> AnniversaryDetailScreen(screen)
            }
        }
    }
}

@Composable
private fun Home() {
    val data by Repo.data.collectAsState()
    val unseen = data?.unseenActivity ?: 0
    Column(Modifier.fillMaxSize().statusBarsPadding()) {
        Box(Modifier.weight(1f)) {
            when (Nav.tab) {
                Tab.Calendar -> CalendarScreen()
                Tab.Diary -> DiaryScreen()
                Tab.Activity -> ActivityScreen()
                Tab.Memo -> MemoScreen()
            }
        }
        if (Nav.copyFrom == null || Nav.tab != Tab.Calendar) BottomNav(unseen)
    }
}

@Composable
private fun BottomNav(unseen: Int) {
    val p = LocalPalette.current
    Column(Modifier.fillMaxWidth().background(p.bg).navigationBarsPadding()) {
        Divider()
        Row(Modifier.fillMaxWidth().height(68.dp), verticalAlignment = Alignment.CenterVertically) {
            NavItem(Ic.calendar, "일정", Tab.Calendar)
            NavItem(Ic.photo, "일기", Tab.Diary)
            Box(Modifier.weight(1f), contentAlignment = Alignment.Center) {
                Box(
                    Modifier.size(54.dp).clip(RoundedCornerShape(18.dp)).background(p.ink)
                        .clickable(onClickLabel = "새로 만들기", role = Role.Button) {
                            when (Nav.tab) {
                                Tab.Diary -> Nav.push(Screen.DiaryWrite())
                                Tab.Memo -> Nav.push(Screen.MemoEdit())
                                else -> Nav.push(Screen.Editor(date = Nav.selected))
                            }
                        },
                    contentAlignment = Alignment.Center,
                ) { Icon(Ic.plus, "새로 만들기", tint = p.onInk, modifier = Modifier.size(24.dp)) }
            }
            NavItem(Ic.bell, "알림", Tab.Activity, badge = unseen)
            NavItem(Ic.memo, "메모", Tab.Memo)
        }
    }
}

@Composable
private fun androidx.compose.foundation.layout.RowScope.NavItem(icon: ImageVector, label: String, tab: Tab, badge: Int = 0) {
    val p = LocalPalette.current
    val on = Nav.tab == tab
    Column(
        Modifier.weight(1f).height(60.dp).clip(RoundedCornerShape(14.dp)).clickable(role = Role.Tab) {
            if (Nav.tab == tab && tab == Tab.Calendar) Nav.goHome(com.vizney.calendar.domain.Dates.today()) else Nav.tab = tab
        },
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Box {
            Icon(icon, null, tint = if (on) p.ink else p.faint, modifier = Modifier.size(24.dp))
            if (badge > 0) Badge(badge, Modifier.align(Alignment.TopEnd).offset(x = 10.dp, y = (-6).dp))
        }
        Spacer(Modifier.height(3.dp))
        Text(label, style = T.sans(10.5.sp, if (on) FontWeight.Bold else FontWeight.Normal), color = if (on) p.ink else p.muted)
    }
}
