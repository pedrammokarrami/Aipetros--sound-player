package app.petros.sound

import android.content.ComponentName
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.media3.common.MediaMetadata
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.MoreExecutors

/**
 * The native phone player. PETROS -ART opens it with ?src=...&t=42; the activity
 * binds to the single MediaSessionService and drives the shared contract there.
 */
class MainActivity : ComponentActivity() {

    private var mediaController: MediaController? = null
    private var controllerFuture: com.google.common.util.concurrent.ListenableFuture<MediaController>? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val token = SessionToken(this, ComponentName(this, PlaybackService::class.java))
        val future = MediaController.Builder(this, token).buildAsync()
        controllerFuture = future
        future.addListener(
            {
                mediaController = future.get()
                applyHandoff(intent)
                setContent { PlayerScreen() }
            },
            MoreExecutors.directExecutor()
        )
    }

    /** ?src=...&t=42 — seconds at the intent boundary, milliseconds inside. */
    private fun applyHandoff(intent: Intent?) {
        val uri = intent?.data ?: return
        val source = parseSourceUrl(uri.getQueryParameter("src") ?: uri.toString()) ?: return
        val startAtMs = toMs(uri.getQueryParameter("t")?.toDoubleOrNull())
        val controller = mediaController ?: return
        val item = PlaybackService.mediaItem(source, startAtMs) ?: return
        controller.setMediaItem(item, startAtMs ?: 0L)
        controller.prepare()
        controller.play()
        controller.mediaMetadata = MediaMetadata.Builder()
            .setTitle(uri.getQueryParameter("title") ?: "Playback")
            .build()
    }

    override fun onDestroy() {
        controllerFuture?.let { MediaController.releaseFuture(it) }
        controllerFuture = null
        mediaController?.release()
        mediaController = null
        super.onDestroy()
    }

    @Composable
    private fun PlayerScreen() {
        val controller = mediaController
        var positionMs by remember { mutableLongStateOf(0L) }
        var durationMs by remember { mutableStateOf<Long?>(null) }
        var isPlaying by remember { mutableStateOf(false) }

        androidx.compose.runtime.LaunchedEffect(controller) {
            while (controller != null) {
                positionMs = controller.currentPosition
                val duration = controller.duration
                durationMs = if (duration > 0) duration else null
                isPlaying = controller.isPlaying
                kotlinx.coroutines.delay(250)
            }
        }

        MaterialTheme {
            Column(
                modifier = Modifier.fillMaxSize().padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp, Alignment.CenterVertically),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Text(
                    text = controller?.mediaMetadata?.title ?: "Nothing is playing",
                    style = MaterialTheme.typography.titleLarge,
                    modifier = Modifier.fillMaxWidth()
                )
                Slider(
                    value = positionMs.toFloat(),
                    onValueChange = { controller?.seekTo(it.toLong()) },
                    valueRange = 0f..(durationMs?.toFloat() ?: 1f),
                    modifier = Modifier.fillMaxWidth()
                )
                Text(
                    text = "${positionMs / 1000}s of ${durationMs?.div(1000) ?: "--"}s",
                    style = MaterialTheme.typography.bodySmall
                )
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Button(onClick = { controller?.seekTo((positionMs - 15000).coerceAtLeast(0)) }) { Text("−15s") }
                    Button(onClick = {
                        if (controller?.isPlaying == true) controller?.pause() else controller?.play()
                    }) { Text(if (isPlaying) "Pause" else "Play") }
                    Button(onClick = { controller?.seekTo(positionMs + 15000) }) { Text("+15s") }
                }
                Text(
                    text = if (controller?.playbackState == Player.STATE_IDLE && controller?.playerError != null) {
                        "The track did not answer. Pick it again in PETROS -ART."
                    } else {
                        "Background playback, lock-screen controls and audio focus are handled by the media session."
                    },
                    style = MaterialTheme.typography.bodySmall
                )
            }
        }
    }
}
