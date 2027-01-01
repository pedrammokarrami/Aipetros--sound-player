import XCTest
@testable import AipetrosSoundCore

final class FakeEngine: EngineHandle {
    let generation: Int64
    var listener: ((EngineEvent) -> Void)?
    private(set) var prepared: String?
    private(set) var seekedTo: Int64?
    private(set) var released = false
    var playResult = true

    init(generation: Int64) {
        self.generation = generation
    }

    func prepare(sourceUrl: String) { prepared = sourceUrl }
    func play(onResult: (Bool) -> Void) { onResult(playResult) }
    func pause() {}
    func seekTo(positionMs: Int64) { seekedTo = positionMs }
    func release() { released = true }
}

final class ContractTests: XCTestCase {
    func testMillisecondValidation() {
        XCTAssertTrue(isValidMs(0))
        XCTAssertTrue(isValidMs(42_000))
        XCTAssertFalse(isValidMs(-1))
        XCTAssertFalse(isValidMs(maxTimeMs + 1))
    }

    func testSecondsToMsOnlyAtTheBoundary() {
        XCTAssertEqual(toMs(42.0), 42_000)
        XCTAssertEqual(toMs(1.2345), 1_235)
        XCTAssertNil(toMs(-5.0))
        XCTAssertNil(toMs(.nan))
        XCTAssertNil(toMs(nil))
        XCTAssertEqual(toSeconds(42_000), 42.0, accuracy: 0.0001)
        XCTAssertEqual(toSeconds(-1), 0)
    }

    func testOnlyHttpSourcesAreAccepted() {
        XCTAssertEqual(parseSourceUrl("https://host/a.mp3")?.absoluteString, "https://host/a.mp3")
        XCTAssertNil(parseSourceUrl("javascript:alert(1)"))
        XCTAssertNil(parseSourceUrl("file:///etc/hosts"))
        XCTAssertNil(parseSourceUrl("/relative.mp3"))
        XCTAssertNil(parseSourceUrl(nil))
    }
}

final class PlaybackControllerTests: XCTestCase {
    private var engines: [FakeEngine] = []

    private func makeController() -> PlaybackController {
        engines = []
        return PlaybackController { generation in
            let engine = FakeEngine(generation: generation)
            self.engines.append(engine)
            return engine
        }
    }

    private func entry(source: String = "https://host/a.mp3", startAtMs: Int64? = nil) -> QueueEntry {
        QueueEntry(id: "w", sourceId: source, startAtMs: startAtMs)
    }

    func testPlayingIsOnlyReportedAfterEngineConfirms() {
        let controller = makeController()
        controller.open(entry())
        XCTAssertEqual(controller.status, .loading)
        engines[0].listener?(.loaded(durationMs: 180_000))
        engines[0].listener?(.playing)
        XCTAssertEqual(controller.status, .playing)
    }

    func testStaleCallbacksFromAnOldEngineAreRejected() {
        let controller = makeController()
        controller.open(entry(source: "https://host/one.mp3"))
        controller.open(entry(source: "https://host/two.mp3"))
        XCTAssertTrue(engines[0].released)
        engines[0].listener?(.playing)
        engines[0].listener?(.ticked(positionMs: 9999))
        XCTAssertEqual(controller.status, .loading)
        XCTAssertEqual(controller.positionMs, 0)
    }

    func testLastPendingSeekWins() {
        let controller = makeController()
        controller.open(entry(startAtMs: 5_000))
        controller.seekTo(90_000)
        engines[0].listener?(.loaded(durationMs: 180_000))
        XCTAssertEqual(engines[0].seekedTo, 90_000)
    }

    func testNaturalEndResetsPosition() {
        let controller = makeController()
        controller.open(entry())
        engines[0].listener?(.ended)
        XCTAssertEqual(controller.status, .ended)
        XCTAssertEqual(controller.positionMs, 0)
    }
}
