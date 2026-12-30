package com.vizney.calendar

import android.app.Application
import android.net.ConnectivityManager
import android.net.Network
import com.kakao.sdk.common.KakaoSdk
import com.vizney.calendar.data.Push
import com.vizney.calendar.data.Repo
import com.vizney.calendar.data.Updates
import com.vizney.calendar.widget.Widgets

class App : Application() {
    override fun onCreate() {
        super.onCreate()
        // 사본 읽기(뒤에서)를 가장 먼저 시작한다: 위젯을 눌러 켜질 때 그만큼 빨리 열린다
        Repo.init(this)
        KakaoSdk.init(this, BuildConfig.KAKAO_NATIVE_APP_KEY)
        Push.createChannel(this)
        Updates.init(this)
        Widgets.init(this)
        watchNetwork()
    }

    /** 인터넷이 다시 연결되면 밀린 저장을 기다리지 않고 바로 보낸다 */
    private fun watchNetwork() {
        runCatching {
            getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) = Repo.online()
            })
        }
    }
}
