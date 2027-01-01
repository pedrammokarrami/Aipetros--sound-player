import Foundation

// Shared playback contract, Apple side. Canonical time is INTEGER MILLISECONDS;
// seconds exist only at the handoff boundary (?t=42, x-amzn style URLs, etc.).

public let msPerSecond: Int64 = 1000
public let maxTimeMs: Int64 = 24 * 60 * 60 * 1000

public func isValidMs(_ value: Int64) -> Bool {
    value >= 0 && value <= maxTimeMs
}

/// Boundary conversion: seconds → integer milliseconds (nil when invalid).
public func toMs(_ seconds: Double?) -> Int64? {
    guard let seconds, seconds.isFinite, seconds > 0 else { return nil }
    let ms = Int64((seconds * Double(msPerSecond)).rounded())
    return ms <= maxTimeMs ? ms : nil
}

/// Boundary conversion: milliseconds → seconds.
public func toSeconds(_ ms: Int64) -> Double {
    isValidMs(ms) ? Double(ms) / Double(msPerSecond) : 0
}

/// Only absolute http(s) sources are accepted.
public func parseSourceUrl(_ raw: String?) -> URL? {
    guard let raw, let url = URL(string: raw),
          let scheme = url.scheme?.lowercased(),
          scheme == "http" || scheme == "https" else { return nil }
    return url
}

public struct QueueEntry: Equatable {
    public let id: String
    public let sourceId: String
    public let workId: String?
    public let title: String?
    public let subtitle: String?
    public let poster: String?
    public let startAtMs: Int64?

    public init(
        id: String, sourceId: String, workId: String? = nil, title: String? = nil,
        subtitle: String? = nil, poster: String? = nil, startAtMs: Int64? = nil
    ) {
        self.id = id
        self.sourceId = sourceId
        self.workId = workId
        self.title = title
        self.subtitle = subtitle
        self.poster = poster
        self.startAtMs = startAtMs
    }
}

public enum PlaybackStatus: Equatable {
    case idle, loading, playing, paused, ended, error
}

public struct PlaybackError: Equatable {
    public let code: String
    public let message: String
    public init(code: String, message: String) {
        self.code = code
        self.message = message
    }
}

public enum EngineEvent: Equatable {
    case loaded(durationMs: Int64?)
    case ticked(positionMs: Int64)
    case playing
    case paused
    case ended
    case failed(message: String)
}

public protocol EngineHandle: AnyObject {
    var generation: Int64 { get }
    var listener: ((EngineEvent) -> Void)? { get set }
    func prepare(sourceUrl: String)
    func play(onResult: @escaping (Bool) -> Void)
    func pause()
    func seekTo(positionMs: Int64)
    func release()
}

public protocol PositionStore: AnyObject {
    func save(entry: QueueEntry, positionMs: Int64, durationMs: Int64?)
    func load(sourceId: String) -> (positionMs: Int64, durationMs: Int64?)?
}
