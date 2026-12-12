package com.vizney.calendar

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import com.vizney.calendar.data.Repo
import com.vizney.calendar.ui.AppRoot
import com.vizney.calendar.ui.Nav
import com.vizney.calendar.ui.theme.CalendarTheme
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        handle(intent)
        setContent { CalendarTheme { AppRoot() } }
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

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handle(intent)
    }

    /** 알림을 눌러 열렸으면 그 일정으로 */
    private fun handle(intent: Intent?) {
        val url = intent?.getStringExtra("url") ?: return
        intent.removeExtra("url")
        Nav.openUrl(url)
    }
}
