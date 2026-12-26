package com.vizney.calendar

import android.app.Application
import com.kakao.sdk.common.KakaoSdk
import com.vizney.calendar.data.Push
import com.vizney.calendar.data.Repo
import com.vizney.calendar.data.Updates

class App : Application() {
    override fun onCreate() {
        super.onCreate()
        KakaoSdk.init(this, BuildConfig.KAKAO_NATIVE_APP_KEY)
        Push.createChannel(this)
        Repo.init(this)
        Updates.init(this)
    }
}
