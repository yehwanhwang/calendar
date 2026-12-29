package com.vizney.calendar.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.widget.Toast
import com.vizney.calendar.data.Repo
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull

/** 앱이 꺼져 있어도 일이 끝날 때까지(길어야 9초) 살려 둔다 */
private fun BroadcastReceiver.later(block: suspend () -> Unit) {
    val hold = goAsync()
    Repo.scope.launch {
        try {
            withTimeoutOrNull(9_000) { block() }
        } finally {
            hold?.finish()
        }
    }
}

/** 두 위젯 공통: 놓을 때·30분마다(사본을 먼저 그리고 서버에서 바뀐 것을 받아 다시), 크기를 바꿀 때 */
abstract class CalendarWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = later {
        Widgets.refresh(context)
        Repo.scope.launch { Repo.pull() }
        Repo.settle()
        Widgets.refresh(context)
    }

    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) = later { Widgets.refresh(context) }

    override fun onDeleted(context: Context, ids: IntArray) = Widgets.forget(context, ids)
}

class MonthWidget : CalendarWidget()

class TodoWidget : CalendarWidget()

/** 위젯에서 누른 것(할 일 체크·달 넘기기)과 자정·시간 바뀜 */
class WidgetActions : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            CHECK -> {
                val event = intent.getStringExtra("event") ?: return
                val item = intent.getStringExtra("item") ?: return
                val done = intent.getBooleanExtra("done", true)
                later {
                    // 앱 화면이 없어도 저장 실패를 알 수 있게
                    val errors = Repo.scope.launch { Repo.errors.collect { Toast.makeText(context.applicationContext, it, Toast.LENGTH_LONG).show() } }
                    try {
                        Repo.setCheck(event, item, done)
                        Widgets.refresh(context)
                        Repo.settle()
                        Widgets.refresh(context)
                    } finally {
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
        const val CHECK = "com.vizney.calendar.widget.CHECK"
        const val TURN = "com.vizney.calendar.widget.TURN"
        const val REDRAW = "com.vizney.calendar.widget.REDRAW"
    }
}
