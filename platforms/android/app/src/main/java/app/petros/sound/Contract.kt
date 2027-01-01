package app.petros.sound

// Shared playback contract, Android side. Canonical time is INTEGER MILLISECONDS;
// seconds exist only at the intent/handoff boundary.

const val MS_PER_SECOND = 1000L
const val MAX_TIME_MS = 24L * 60 * 60 * 1000

fun isValidMs(value: Long): Boolean = value >= 0 && value <= MAX_TIME_MS

/** Boundary conversion: seconds → integer milliseconds (null when invalid). */
fun toMs(seconds: Double?): Long? {
    if (seconds == null || !seconds.isFinite() || seconds <= 0.0) return null
    val ms = Math.round(seconds * MS_PER_SECOND)
    return if (ms <= MAX_TIME_MS) ms else null
}

/** Boundary conversion: milliseconds → seconds. */
fun toSeconds(ms: Long): Double = if (isValidMs(ms)) ms.toDouble() / MS_PER_SECOND else 0.0

/** Only absolute http(s) sources are accepted. */
fun parseSourceUrl(raw: String?): String? {
    if (raw.isNullOrBlank()) return null
    return try {
        val url = java.net.URL(raw)
        if (url.protocol == "http" || url.protocol == "https") url.toString() else null
    } catch (_: java.net.MalformedURLException) {
        null
    }
}

data class SubtitleCue(val startMs: Long, val endMs: Long, val text: String, val translated: String? = null)

data class QueueEntry(
    val id: String,
    val sourceId: String,
    val workId: String? = null,
    val title: String? = null,
    val subtitle: String? = null,
    val poster: String? = null,
    val startAtMs: Long? = null,
)

enum class PlaybackStatus { IDLE, LOADING, PLAYING, PAUSED, ENDED, ERROR }

data class PlaybackError(val code: String, val message: String)
