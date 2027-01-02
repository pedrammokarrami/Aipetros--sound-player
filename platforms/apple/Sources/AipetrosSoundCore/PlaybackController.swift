import Foundation

/// The playback controller: the single authority for active playback, mirroring
/// the web and Android contracts. One active engine; playing only after the
/// engine confirms; stale callbacks rejected by generation; last seek wins;
/// position persisted at most once per second.
public final class PlaybackController {
    private let factory: (Int64) -> EngineHandle
    private let store: PositionStore?

    private var engine: EngineHandle?
    private var generation: Int64 = 0
    private var entry: QueueEntry?
    private var pendingSeekMs: Int64?
    private var pendingPlay = false
    private var lastPersistedMs: Int64 = -1

    public private(set) var status: PlaybackStatus = .idle
    public private(set) var positionMs: Int64 = 0
    public private(set) var durationMs: Int64?
    public private(set) var error: PlaybackError?

    public var onChange: ((PlaybackStatus) -> Void)?

    public init(factory: @escaping (Int64) -> EngineHandle, store: PositionStore? = nil) {
        self.factory = factory
        self.store = store
    }

    public func open(_ newEntry: QueueEntry) {
        engine?.release()
        generation += 1
        entry = newEntry
        pendingSeekMs = newEntry.startAtMs.flatMap { isValidMs($0) ? $0 : nil }
        pendingPlay = true
        lastPersistedMs = -1
        status = .loading
        positionMs = 0
        durationMs = nil
        error = nil
        onChange?(status)

        let handle = factory(generation)
        let sourceGeneration = generation
        handle.listener = { [weak self] event in self?.onEngineEvent(event, from: sourceGeneration) }
        engine = handle
        handle.prepare(sourceUrl: newEntry.sourceId)
    }

    private func onEngineEvent(_ event: EngineEvent, from sourceGeneration: Int64) {
        guard sourceGeneration == generation else { return } // stale callback
        switch event {
        case let .loaded(duration):
            durationMs = duration
            let start = pendingSeekMs
            pendingSeekMs = nil
            if let start, start > 0 { handle.seekTo(positionMs: start) }
            if pendingPlay {
                pendingPlay = false
                play()
            }
        case let .ticked(position):
            positionMs = position
            persist()
        case .playing:
            status = .playing
            error = nil
            onChange?(status)
        case .paused:
            status = .paused
            onChange?(status)
            persist()
        case .ended:
            status = .ended
            positionMs = 0
            onChange?(status)
            persist(0)
        case let .failed(message):
            status = .error
            error = PlaybackError(code: "network", message: message)
            pendingPlay = false
            onChange?(status)
        }
    }

    public func play() {
        guard let engine else { return }
        engine.play { [weak self] confirmed in
            guard let self, !confirmed, self.status != .playing else { return }
            self.status = .paused // never fabricate a playing state
        }
    }

    public func pause() {
        engine?.pause()
    }

    /// Last pending seek wins while loading.
    public func seekTo(_ positionMs: Int64) {
        guard isValidMs(positionMs) else { return }
        if status == .loading || status == .idle {
            pendingSeekMs = positionMs
            self.positionMs = positionMs
            return
        }
        engine?.seekTo(positionMs: positionMs)
        self.positionMs = positionMs
        persist(positionMs)
    }

    private func persist(_ override: Int64? = nil) {
        guard let entry else { return }
        let position = override ?? positionMs
        if (position / 1000) == (lastPersistedMs / 1000) { return }
        lastPersistedMs = position
        store?.save(entry: entry, positionMs: position, durationMs: durationMs)
    }
}
