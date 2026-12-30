package com.vizney.calendar

import android.content.Intent
import android.content.res.Configuration
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import com.vizney.calendar.data.Repo
import com.vizney.calendar.data.Updates
import com.vizney.calendar.ui.AppRoot
import com.vizney.calendar.ui.CaptureInput
import com.vizney.calendar.ui.Nav
import com.vizney.calendar.ui.theme.CalendarTheme
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        Nav.restore(savedInstanceState?.getString(NAV))
        // 폰이 내렸던 앱을 되살릴 때는 처음 열 때의 알림·공유를 다시 열지 않는다
        if (savedInstanceState == null) handle(intent)
        setContent { CalendarTheme { AppRoot() } }
        // 켜 둔 채 자정이 지나면 오늘을 바꾼다
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                while (true) {
                    Nav.rollover()
                    delay(15_000)
                }
            }
        }
        // 새 버전이 나왔는지(한 시간에 한 번만 실제로 묻는다)
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                while (true) {
                    Updates.check()
                    delay(60_000)
                }
            }
        }
        // 앱을 보고 있는 동안 20초마다, 돌아올 때마다 상대가 바꾼 것을 받아 온다
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                while (true) {
                    Repo.pull()
                    delay(20_000)
                }
            }
        }
    }

    override fun onStart() {
        super.onStart()
        Nav.visible = true
    }

    override fun onStop() {
        Nav.visible = false // 이제부터 온 말은 알림으로
        // 되돌리기를 기다리던 지우기는 앱을 벗어날 때 바로 서버에 보낸다
        Repo.commitAllDeletes()
        super.onStop()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putString(NAV, Nav.save())
    }

    /** 폰을 눕히거나 다크로 바꿔도 화면을 새로 만들지 않는다(쓰던 글 그대로). 위아래 막대 색만 다시 맞춘다 */
    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        enableEdgeToEdge()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handle(intent)
    }

    /** 알림을 눌러 열렸으면 그 일정으로, 다른 앱에서 공유로 보냈으면 캡처·문자로 일정 넣기로 */
    private fun handle(intent: Intent?) {
        if (intent?.action == Intent.ACTION_SEND || intent?.action == Intent.ACTION_SEND_MULTIPLE) {
            shared(intent)?.let { Nav.openCapture(it) }
            setIntent(Intent(this, MainActivity::class.java)) // 돌아왔을 때 다시 열리지 않게
            return
        }
        // 초대 링크(calendar.vizney.com/invite/?invite=코드)
        val code = intent?.data?.takeIf { intent.action == Intent.ACTION_VIEW }?.getQueryParameter("invite")
        if (code != null) {
            Nav.openInvite(Brand.normalizeInvite(code))
            setIntent(Intent(this, MainActivity::class.java))
            return
        }
        val url = intent?.getStringExtra("url") ?: return
        // 최근 앱 목록에서 다시 열 때는 예전에 누른 위젯·알림의 주소가 또 온다: 그냥 달력으로
        if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
        intent.removeExtra("url")
        Nav.openUrl(url)
    }

    @Suppress("DEPRECATION")
    private fun shared(intent: Intent): CaptureInput? {
        val text = listOfNotNull(intent.getStringExtra(Intent.EXTRA_SUBJECT), intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString())
            .filter { it.isNotBlank() }.distinct().joinToString("\n").take(8000)
        val uris: List<Uri> = when (intent.action) {
            Intent.ACTION_SEND_MULTIPLE -> intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM).orEmpty()
            else -> listOfNotNull(intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM))
        }.filter { (intent.type ?: "").startsWith("image/") || contentResolver.getType(it)?.startsWith("image/") == true }.take(4)
        if (text.isBlank() && uris.isEmpty()) return null
        return CaptureInput(text, uris)
    }

    private companion object {
        const val NAV = "nav"
    }
}
