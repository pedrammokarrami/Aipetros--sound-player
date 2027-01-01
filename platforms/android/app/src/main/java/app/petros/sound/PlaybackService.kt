package app.petros.sound

import android.content.Intent
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.session.MediaLibrarySession
import androidx.media3.session.MediaSession

/**
 * Foreground media service: the system sees one MediaSession and one player.
 * The activity binds here through MediaController; this service is the native
 * engine behind the shared playback contract.
 */
class PlaybackService : MediaLibraryService() {

    private var player: ExoPlayer? = null
    private var session: MediaLibrarySession? = null

    override fun onCreate() {
        super.onCreate()
        val exo = ExoPlayer.Builder(this).build()
        player = exo
        session = MediaLibrarySession.Builder(this, exo, object : MediaLibrarySession.Callback {})
            .build()
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaLibrarySession? = session

    override fun onTaskRemoved(rootIntent: Intent?) {
        val player = player
        if (player == null || !player.playWhenReady || player.mediaItemCount == 0) {
            stopSelf()
        }
    }

    override fun onDestroy() {
        session?.release()
        session = null
        player?.release()
        player = null
        super.onDestroy()
    }

    companion object {
        /** Handoff helper: PETROS -ART hands over src + start milliseconds. */
        fun mediaItem(sourceUrl: String, startAtMs: Long?): MediaItem? {
            val parsed = parseSourceUrl(sourceUrl) ?: return null
            val builder = MediaItem.Builder().setUri(parsed)
            if (startAtMs != null && isValidMs(startAtMs)) builder.setPositionMs(startAtMs)
            return builder.build()
        }
    }
}
