package com.vizney.calendar.ui

import android.view.View
import androidx.annotation.OptIn
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.PlayerView
import com.vizney.calendar.data.Api
import com.vizney.calendar.data.Repo
import com.vizney.calendar.domain.ChatVideo
import com.vizney.calendar.ui.theme.T
import kotlinx.coroutines.delay

/**
 * 대화 속 동영상을 눌렀을 때: 검은 바탕에서 바로 재생. 다 받기를 기다리지 않고 나오고, 막대를 끌어 건너뛴다.
 * 오른쪽 위에서 갤러리에 저장한다. 폰을 눕히면 보던 곳부터 크게 이어진다.
 */
@OptIn(UnstableApi::class)
@Composable
fun VideoViewer(video: ChatVideo, onClose: () -> Unit) {
    val context = LocalContext.current
    val save = rememberVideoSaver()
    var at by rememberSaveable(video.id) { mutableLongStateOf(0L) }
    var error by remember(video.id) { mutableStateOf(false) }
    val player = remember(video.id) {
        val http = DefaultHttpDataSource.Factory().setDefaultRequestProperties(mapOf("Authorization" to "Bearer ${Repo.session?.token}"))
        ExoPlayer.Builder(context.applicationContext)
            .setMediaSourceFactory(DefaultMediaSourceFactory(http))
            .setAudioAttributes(AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MOVIE).build(), true)
            .setHandleAudioBecomingNoisy(true)
            .build()
            .apply {
                addListener(object : Player.Listener {
                    override fun onPlayerError(e: PlaybackException) { error = true }
                })
                setMediaItem(MediaItem.fromUri(Api.videoUrl(video.id)), at)
                playWhenReady = true
                prepare()
            }
    }
    DisposableEffect(player) { onDispose { player.release() } }
    // 다른 앱으로 가면 소리가 남지 않게 멈춘다
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { player.pause() }
    LaunchedEffect(player) {
        while (true) {
            delay(500)
            at = player.currentPosition
        }
    }

    Dialog(onDismissRequest = onClose, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Box(Modifier.fillMaxSize().background(Color.Black)) {
            if (error) Text("동영상을 재생하지 못했어요. 닫고 다시 눌러 주세요.", style = T.body, color = Color.White, modifier = Modifier.align(Alignment.Center).padding(24.dp))
            else AndroidView(
                factory = { ctx ->
                    PlayerView(ctx).apply {
                        // 재생·멈춤과 막대만 남긴다
                        setShowPreviousButton(false)
                        setShowNextButton(false)
                        setShowRewindButton(false)
                        setShowFastForwardButton(false)
                        findViewById<View>(androidx.media3.ui.R.id.exo_settings)?.visibility = View.GONE
                        setShowBuffering(PlayerView.SHOW_BUFFERING_WHEN_PLAYING)
                        keepScreenOn = true
                    }
                },
                update = { it.player = player },
                onRelease = { it.player = null },
                modifier = Modifier.fillMaxSize().navigationBarsPadding(),
            )
            Row(Modifier.align(Alignment.TopEnd).statusBarsPadding().padding(8.dp)) {
                IconBtn(Ic.download, "동영상 저장", tint = Color.White, size = 24.dp) { save(video) }
                IconBtn(Ic.close, "닫기", tint = Color.White, onClick = onClose)
            }
        }
    }
}
