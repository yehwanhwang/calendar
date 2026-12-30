package com.vizney.calendar

import android.app.Application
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
    }
}
