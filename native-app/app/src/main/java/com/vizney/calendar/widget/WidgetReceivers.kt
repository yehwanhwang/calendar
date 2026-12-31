package com.vizney.calendar.widget

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.widget.RemoteViews
import android.widget.Toast
import com.vizney.calendar.data.Repo
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull

/** 앱이 꺼져 있어도 일이 끝날 때까지 살려 둔다. 먼저 처리되는 방송(FLAG_RECEIVER_FOREGROUND)은 10초 안에 끝내야 해서 길어야 8초 */
private fun BroadcastReceiver.later(block: suspend () -> Unit) {
    val hold = goAsync()
    Repo.scope.launch {
        try {
            withTimeoutOrNull(8_000) { Repo.awaitReady(); block() }
        } finally {
            hold?.finish()
        }
    }
}

/** 위젯 공통: 놓을 때·30분마다(사본을 먼저 그리고 서버에서 바뀐 것을 받아 다시), 크기를 바꿀 때 */
abstract class CalendarWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = later {
        Widgets.refresh(context, force = true)
        Repo.scope.launch { Repo.pull() }
        Repo.settle()
        Widgets.refresh(context)
    }

    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) = later { Widgets.refresh(context) }

    override fun onDeleted(context: Context, ids: IntArray) = Widgets.forget(context, ids)
}

class MonthWidget : CalendarWidget()

class TodoWidget : CalendarWidget()

class DdayWidget : CalendarWidget()

/** 할 일 목록의 줄을 누르면 거치는, 화면이 없는 화면: 동그라미는 체크하고 끝, 글자는 앱을 연다 */
class WidgetTap : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val url = intent.getStringExtra("url")
        if (url != null) startActivity(Widgets.openIntent(this, url))
        else sendBroadcast(Intent(this, WidgetActions::class.java).setAction(WidgetActions.CHECK).putExtras(intent).addFlags(Intent.FLAG_RECEIVER_FOREGROUND))
        finish()
    }
}

/** 위젯에서 누른 것(할 일 체크·달 넘기기)과 자정·시간 바뀜 */
class WidgetActions : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            CHECK -> {
                val event = intent.getStringExtra("event") ?: return
                val item = intent.getStringExtra("item") ?: return
                // 안드로이드 12 부터는 홈 화면의 체크 칸이 이미 바뀌어 있다: 그 값 그대로
                val done = intent.getBooleanExtra(RemoteViews.EXTRA_CHECKED, intent.getBooleanExtra("done", true))
                later {
                    // 앱 화면이 없어도 저장 실패를 알 수 있게
                    val errors = Repo.scope.launch { Repo.errors.collect { Toast.makeText(context.applicationContext, it, Toast.LENGTH_LONG).show() } }
                    try {
                        val mine = ++Widgets.taps
                        if (done) Widgets.justDone += item else Widgets.justDone -= item
                        Repo.setCheck(event, item, done)
                        // 누른 할 일 위젯만 바로. 다른 위젯은 뒤이어 바뀐 것이 있을 때만
                        Widgets.refresh(context, force = true, todosOnly = true)
                        // 체크한 줄은 잠깐 그어진 채 두었다가 뺀다. 잇달아 누르는 동안에는 줄이 밀려 엉뚱한 것을 누르지 않게 마지막으로 누른 뒤에 한꺼번에
                        if (done) {
                            var seen = mine
                            delay(LINGER)
                            while (seen != Widgets.taps) { seen = Widgets.taps; delay(LINGER) }
                        }
                        Widgets.justDone -= item
                        Widgets.refresh(context)
                        Repo.settle()
                        Widgets.refresh(context)
                    } finally {
                        Widgets.justDone -= item
                        errors.cancel()
                    }
                }
            }
            TURN -> {
                Widgets.turn(context, intent.getIntExtra("id", 0), intent.getIntExtra("by", 0))
                later { Widgets.refresh(context) }
            }
            REDRAW, Intent.ACTION_TIME_CHANGED, Intent.ACTION_TIMEZONE_CHANGED -> later { Widgets.refresh(context) }
        }
    }

    companion object {
        private const val LINGER = 600L
        const val CHECK = "com.vizney.calendar.widget.CHECK"
        const val TURN = "com.vizney.calendar.widget.TURN"
        const val REDRAW = "com.vizney.calendar.widget.REDRAW"
    }
}
