package com.vizney.calendar.data

import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.os.Build
import android.os.SystemClock
import androidx.core.content.FileProvider
import com.vizney.calendar.Brand
import com.vizney.calendar.BuildConfig
import com.vizney.calendar.domain.AppUpdate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.IOException
import java.util.concurrent.TimeUnit

data class UpdateState(
    /** GitHub 에 올라온 정식판의 실행 번호. 아직 모르면 null */
    val latest: Int? = null,
    /** 받는 중이면 0~100 */
    val progress: Int? = null,
    /** [latest] 를 다 받아 두어 설치만 하면 되는지 */
    val ready: Boolean = false,
    val checking: Boolean = false,
    val failed: Boolean = false,
    /** 아래 띠에서 X 를 누른 버전 */
    val hidden: Int = 0,
) {
    val available: Boolean get() = AppUpdate.isNewer(latest, BuildConfig.VERSION_CODE)
    /** 아래 탭 위에 검은 띠로 권하는 중 */
    val showing: Boolean get() = available && hidden != latest
}

/**
 * 앱 안에서 업데이트: 새 정식판(GitHub Releases 의 Latest)이 있으면 calendar.apk 를 받아 안드로이드 설치 창을 연다.
 * 서명이 같은 앱만 위에 깔리는 것은 안드로이드가 지킨다.
 */
object Updates {
    private const val CHECK_EVERY_MS = 60 * 60_000L
    private const val RETRY_MS = 10 * 60_000L

    private lateinit var app: Context
    private lateinit var prefs: SharedPreferences
    private val _state = MutableStateFlow(UpdateState())
    val state: StateFlow<UpdateState> = _state
    private var nextCheck = 0L

    private val client = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .build()
    /** 어디로 넘기는지만 본다. GitHub API 는 같은 통신사 주소끼리 횟수를 나눠 써서 쓰지 않는다 */
    private val peek = client.newBuilder().followRedirects(false).build()

    private val dir: File get() = File(app.cacheDir, "update")
    private fun apk(run: Int) = File(dir, "calendar-$run.apk")

    /** 플레이 스토어로 깐 앱은 스토어가 업데이트한다(서명도 달라 위에 깔리지 않는다) */
    var supported = true
        private set

    fun init(context: Context) {
        app = context.applicationContext
        prefs = app.getSharedPreferences("update", Context.MODE_PRIVATE)
        supported = installer() != "com.android.vending"
        _state.update { it.copy(hidden = prefs.getInt("hidden", 0)) }
    }

    @Suppress("DEPRECATION")
    private fun installer(): String? = runCatching {
        if (Build.VERSION.SDK_INT >= 30) app.packageManager.getInstallSourceInfo(app.packageName).installingPackageName
        else app.packageManager.getInstallerPackageName(app.packageName)
    }.getOrNull()

    /** 새 버전이 있는지 본다. 앱을 보고 있는 동안 자주 불려도 한 시간에 한 번만([force] 면 바로) */
    suspend fun check(force: Boolean = false) {
        val s = _state.value
        val now = SystemClock.elapsedRealtime()
        if (!supported || s.checking || s.progress != null || (!force && now < nextCheck)) return
        _state.update { it.copy(checking = true, failed = false) }
        try {
            val run = withContext(Dispatchers.IO) {
                val req = Request.Builder().url("${Brand.RELEASES_URL}/latest").head().build()
                AppUpdate.runOf(peek.newCall(req).execute().use { it.header("Location") }) ?: throw IOException("no release")
            }
            val ready = withContext(Dispatchers.IO) {
                // 이미 최신이면 받아 두었던 파일은 치운다
                if (!AppUpdate.isNewer(run, BuildConfig.VERSION_CODE)) dir.deleteRecursively()
                apk(run).exists()
            }
            nextCheck = now + CHECK_EVERY_MS
            _state.update { it.copy(latest = run, ready = ready) }
        } catch (e: IOException) {
            nextCheck = now + RETRY_MS
            _state.update { it.copy(failed = true) }
        } finally {
            _state.update { it.copy(checking = false) }
        }
    }

    /** 이 버전은 아래 띠로 다시 권하지 않는다(설정에서는 계속 받을 수 있다) */
    fun hide() {
        val run = _state.value.latest ?: return
        prefs.edit().putInt("hidden", run).apply()
        _state.update { it.copy(hidden = run) }
    }

    /** 받아서 설치 창 열기. 이미 받아 두었으면 바로 설치 창 */
    fun start() {
        val s = _state.value
        val run = s.latest ?: return
        if (!s.available || s.progress != null) return
        _state.update { it.copy(progress = if (apk(run).exists()) 100 else 0) }
        Repo.scope.launch {
            try {
                if (!apk(run).exists()) withContext(Dispatchers.IO) { download(run) }
                _state.update { it.copy(ready = it.latest == run) }
                install(apk(run))
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Repo.emitError("새 버전을 받지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.")
            } finally {
                _state.update { it.copy(progress = null) }
            }
        }
    }

    private fun download(run: Int) {
        dir.deleteRecursively()
        dir.mkdirs()
        val part = File(dir, "part-$run.apk")
        try {
            val req = Request.Builder().url("${Brand.RELEASES_URL}/download/native-$run/calendar.apk").build()
            client.newCall(req).execute().use { res ->
                val body = res.body
                if (!res.isSuccessful || body == null) throw IOException("http ${res.code}")
                val total = body.contentLength()
                var done = 0L
                body.byteStream().use { input ->
                    part.outputStream().use { out ->
                        val buf = ByteArray(64 * 1024)
                        while (true) {
                            val n = input.read(buf)
                            if (n < 0) break
                            out.write(buf, 0, n)
                            done += n
                            val pct = AppUpdate.percent(done, total)
                            if (pct != _state.value.progress) _state.update { it.copy(progress = pct) }
                        }
                    }
                }
                if (total > 0 && done != total) throw IOException("cut off")
            }
            // 덜 받았거나 다른 파일이면 설치 창을 열지 않는다
            val info = app.packageManager.getPackageArchiveInfo(part.path, 0)
            if (info?.packageName != app.packageName) throw IOException("not our apk")
            if (!part.renameTo(apk(run))) throw IOException("rename")
        } finally {
            part.delete()
        }
    }

    private fun install(file: File) {
        val uri = FileProvider.getUriForFile(app, app.packageName + ".files", file)
        app.startActivity(
            Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK),
        )
    }
}
