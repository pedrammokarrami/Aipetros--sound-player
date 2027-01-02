package app.petros.sound

// The playback controller: the single authority for active playback, mirroring
// the web contract. One active engine per controller; playing state only after
// the engine confirms; stale callbacks rejected by generation; last pending
// seek wins; position persisted at most once per second.

interface EngineHandle {
    val generation: Long
    fun prepare(sourceUrl: String)
    fun play(onResult: (Boolean) -> Unit)
    fun pause()
    fun seekTo(positionMs: Long)
    fun release()
    var listener: ((EngineEvent) -> Unit)?
}

sealed interface EngineEvent {
    data class Loaded(val durationMs: Long?) : EngineEvent
    data class Ticked(val positionMs: Long) : EngineEvent
    data object Playing : EngineEvent
    data object Paused : EngineEvent
    data object Ended : EngineEvent
    data class Failed(val message: String) : EngineEvent
}

interface PositionStore {
    fun save(entry: QueueEntry, positionMs: Long, durationMs: Long?)
    fun load(sourceId: String): Pair<Long, Long?>?
}

class PlaybackController(
    private val factory: (generation: Long) -> EngineHandle,
    private val store: PositionStore? = null,
) {
    private var engine: EngineHandle? = null
    private var generation = 0L
    private var entry: QueueEntry? = null
    private var pendingSeekMs: Long? = null
    private var pendingPlay = false
    private var lastPersistedMs = -1L

    var status: PlaybackStatus = PlaybackStatus.IDLE
        private set
    var positionMs = 0L
        private set
    var durationMs: Long? = null
        private set
    var error: PlaybackError? = null
        private set

    var onChange: ((PlaybackStatus) -> Unit)? = null

    fun open(newEntry: QueueEntry) {
        engine?.release()
        generation += 1
        entry = newEntry
        pendingSeekMs = newEntry.startAtMs?.takeIf { isValidMs(it) }
        pendingPlay = true
        lastPersistedMs = -1
        status = PlaybackStatus.LOADING
        positionMs = 0
        durationMs = null
        error = null
        onChange?.invoke(status)

        val handle = factory(generation)
        val sourceGeneration = generation
        handle.listener = { event -> onEngineEvent(event, sourceGeneration) }
        engine = handle
        handle.prepare(newEntry.sourceId)
    }

    private fun onEngineEvent(event: EngineEvent, fromGeneration: Long) {
        if (fromGeneration != generation) return // stale callback from an old source
        when (event) {
            is EngineEvent.Loaded -> {
                durationMs = event.durationMs
                val start = pendingSeekMs
                pendingSeekMs = null
                if (start != null && start > 0) handle.seekTo(start)
                if (pendingPlay) {
                    pendingPlay = false
                    play()
                }
            }
            is EngineEvent.Ticked -> {
                positionMs = event.positionMs
                persist()
            }
            is EngineEvent.Playing -> {
                status = PlaybackStatus.PLAYING
                error = null
                onChange?.invoke(status)
            }
            is EngineEvent.Paused -> {
                status = PlaybackStatus.PAUSED
                onChange?.invoke(status)
                persist()
            }
            is EngineEvent.Ended -> {
                status = PlaybackStatus.ENDED
                positionMs = 0
                onChange?.invoke(status)
                persist(0)
            }
            is EngineEvent.Failed -> {
                status = PlaybackStatus.ERROR
                error = PlaybackError("network", event.message)
                pendingPlay = false
                onChange?.invoke(status)
            }
        }
    }

    fun play() {
        val handle = engine ?: return
        handle.play { confirmed ->
            if (!confirmed && status != PlaybackStatus.PLAYING) {
                status = PlaybackStatus.PAUSED // never fabricate a playing state
            }
        }
    }

    fun pause() {
        engine?.pause()
    }

    /** Last pending seek wins while loading. */
    fun seekTo(positionMs: Long) {
        if (!isValidMs(positionMs)) return
        if (status == PlaybackStatus.LOADING || status == PlaybackStatus.IDLE) {
            pendingSeekMs = positionMs
            this.positionMs = positionMs
            return
        }
        engine?.seekTo(positionMs)
        this.positionMs = positionMs
        persist(positionMs)
    }

    private fun persist(override: Long? = null) {
        val current = entry ?: return
        val position = override ?: positionMs
        if (Math.floor(position / 1000.0) == Math.floor(lastPersistedMs / 1000.0)) return
        lastPersistedMs = position
        store?.save(current, position, durationMs)
    }
}
