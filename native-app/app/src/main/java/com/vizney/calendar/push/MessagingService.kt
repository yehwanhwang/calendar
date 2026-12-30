package com.vizney.calendar.push

import android.Manifest
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import com.vizney.calendar.MainActivity
import com.vizney.calendar.R
import com.vizney.calendar.data.Push
import com.vizney.calendar.data.Repo
import com.vizney.calendar.ui.Nav
import kotlinx.coroutines.launch

/**
 * 앱을 보고 있을 때 온 알림도 알림 줄에 띄우고, 바로 새 내용을 받아 온다.
 * 지금 열어 둔 대화의 새 말은 화면에 바로 보이니 띄우지 않는다(2026-12-30 사용자 '앱 열고 대화하고 있는데도 알림이 계속 오네?').
 */
class MessagingService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        Repo.scope.launch { Repo.savePushToken(token) }
    }

    override fun onMessageReceived(message: RemoteMessage) {
        Repo.scope.launch { Repo.pullFresh() }
        val n = message.notification ?: return
        val tag = message.data["tag"]
        if (Nav.watching(tag)) return
        val url = message.data["url"] ?: "./#/"
        val intent = Intent(this, MainActivity::class.java).apply {
            putExtra("url", url)
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        val pi = PendingIntent.getActivity(this, (tag ?: url).hashCode(), intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val notif = NotificationCompat.Builder(this, Push.CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_calendar)
            .setColor(0xFF111111.toInt())
            .setContentTitle(n.title)
            .setContentText(n.body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(n.body))
            .setAutoCancel(true)
            .setContentIntent(pi)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .build()
        val allowed = android.os.Build.VERSION.SDK_INT < 33 ||
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        if (allowed) {
            NotificationManagerCompat.from(this).notify(tag, (tag ?: url).hashCode(), notif)
        }
    }
}
