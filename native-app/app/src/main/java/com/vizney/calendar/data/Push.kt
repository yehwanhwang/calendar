package com.vizney.calendar.data

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import com.google.firebase.messaging.FirebaseMessaging
import kotlinx.coroutines.launch

/** 앱 알림(FCM): 이 폰의 알림 주소를 서버에 알려 둔다. 서버가 상대의 변경을 여기로 보낸다. */
object Push {
    const val CHANNEL = "updates"

    fun createChannel(context: Context) {
        val ch = NotificationChannel(CHANNEL, "일정·댓글", NotificationManager.IMPORTANCE_HIGH).apply {
            description = "상대방이 일정을 바꾸거나 댓글을 달면 알려 줘요."
            enableVibration(true)
        }
        context.getSystemService(NotificationManager::class.java).createNotificationChannel(ch)
    }

    fun register() {
        runCatching {
            FirebaseMessaging.getInstance().token.addOnSuccessListener { token ->
                Repo.scope.launch { Repo.savePushToken(token) }
            }
        }
    }
}
