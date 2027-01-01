package app.petros.sound

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ContractTest {
    @Test
    fun `millisecond validation rejects garbage`() {
        assertTrue(isValidMs(0))
        assertTrue(isValidMs(42_000))
        assertFalse(isValidMs(-1))
        assertFalse(isValidMs(MAX_TIME_MS + 1))
    }

    @Test
    fun `seconds to ms only at the boundary`() {
        assertEquals(42000L, toMs(42.0))
        assertEquals(1235L, toMs(1.2345))
        assertNull(toMs(-5.0))
        assertNull(toMs(Double.NaN))
        assertNull(toMs(null))
        assertEquals(42.0, toSeconds(42000L), 0.0)
        assertEquals(0.0, toSeconds(-1L), 0.0)
    }

    @Test
    fun `only http sources are accepted`() {
        assertEquals("https://host/a.mp3", parseSourceUrl("https://host/a.mp3"))
        assertNull(parseSourceUrl("javascript:alert(1)"))
        assertNull(parseSourceUrl("file:///etc/hosts"))
        assertNull(parseSourceUrl("/relative.mp3"))
        assertNull(parseSourceUrl(null))
    }
}

private class FakeEngine(override val generation: Long) : EngineHandle {
    override var listener: ((EngineEvent) -> Unit)? = null
    var prepared: String? = null
    var seekedTo: Long? = null
    var released = false
    var playResult = true

    override fun prepare(sourceUrl: String) {
        prepared = sourceUrl
    }

    override fun play(onResult: (Boolean) -> Unit) = onResult(playResult)

    override fun pause() {}
    override fun seekTo(positionMs: Long) {
        seekedTo = positionMs
    }

    override fun release() {
        released = true
    }
}

class PlaybackControllerTest {
    private val engines = mutableListOf<FakeEngine>()

    private fun controller(): PlaybackController {
        val factory: (Long) -> EngineHandle = { generation ->
            FakeEngine(generation).also { engines.add(it) }
        }
        return PlaybackController(factory)
    }

    private fun entry(source: String = "https://host/a.mp3", startAtMs: Long? = null) =
        QueueEntry(id = "w", sourceId = source, startAtMs = startAtMs)

    @Test
    fun `playing is only reported after the engine confirms`() {
        val controller = controller()
        controller.open(entry())
        assertEquals(PlaybackStatus.LOADING, controller.status)
        engines[0].listener?.invoke(EngineEvent.Loaded(180000))
        engines[0].listener?.invoke(EngineEvent.Playing)
        assertEquals(PlaybackStatus.PLAYING, controller.status)
    }

    @Test
    fun `stale callbacks from an old engine are rejected`() {
        val controller = controller()
        controller.open(entry("https://host/one.mp3"))
        controller.open(entry("https://host/two.mp3"))
        assertTrue(engines[0].released)
        engines[0].listener?.invoke(EngineEvent.Playing)
        engines[0].listener?.invoke(EngineEvent.Ticked(9999))
        assertEquals(PlaybackStatus.LOADING, controller.status)
        assertEquals(0L, controller.positionMs)
    }

    @Test
    fun `last pending seek wins over the resume position`() {
        val controller = controller()
        controller.open(entry(startAtMs = 5000))
        controller.seekTo(90000)
        engines[0].listener?.invoke(EngineEvent.Loaded(180000))
        assertEquals(90000L, engines[0].seekedTo)
    }

    @Test
    fun `natural end resets the position`() {
        val controller = controller()
        controller.open(entry())
        engines[0].listener?.invoke(EngineEvent.Ended)
        assertEquals(PlaybackStatus.ENDED, controller.status)
        assertEquals(0L, controller.positionMs)
    }

    @Test
    fun `errors surface with a meaningful state`() {
        val controller = controller()
        controller.open(entry())
        engines[0].listener?.invoke(EngineEvent.Failed("offline"))
        assertEquals(PlaybackStatus.ERROR, controller.status)
        assertEquals("network", controller.error?.code)
    }
}
