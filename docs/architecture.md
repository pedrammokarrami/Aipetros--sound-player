# AIPETROS Sound Player — Architecture (v1, executing ADR-002)

## What is implemented where

| Piece | Location | Status |
|---|---|---|
| Shared playback contract (canonical integer ms) | `src/contracts/playback.ts` | Implemented, tested |
| Playback controller (single authority) | `src/playback/controller.ts` | Implemented, tested |
| DOM engine adapter | `src/playback/engine.ts` | Implemented, tested |
| Host handoff (PETROS -ART) | `src/handoff.ts` | Implemented, tested |
| Web UI (Oceanic Liquid Glass) | `src/App.tsx`, `src/index.css` | Implemented |
| Live waveform (Web Audio) | `src/App.tsx` | Implemented, honest: decorative fallback is labeled |
| Android family (Kotlin + Compose + Media3) | `platforms/android` | Implemented; CI builds + unit tests |
| Apple family core (Swift package) | `platforms/apple` | Core contract + controller implemented; CI tests |
| Windows family core (C#) | `platforms/windows` | Core contract + controller implemented; CI tests |

## Time model

- Domain logic speaks **integer milliseconds** only (`src/contracts/playback.ts`).
- Seconds exist at exactly two boundaries: the host handoff record (`petros-art.playback.v1`,
  backward-compatible with PETROS -ART) and the HTML media element API (inside
  `engine.ts` only). Conversion happens only through `toMs()` / `toSeconds()`.

## The playback controller invariants

1. Exactly one active engine per controller; opening a new source disposes the old one.
2. A `playing` state is reported **only after the engine confirms playback**; autoplay
   refusal produces `paused` + a user-facing note, never a fabricated state.
3. Every engine event carries its generation; events from a superseded engine are rejected.
4. While loading, the **last pending seek wins**; it overrides the resume position.
5. Position is persisted on pause, on natural completion (reset to 0) and at most once
   per second while playing, plus explicitly on `pagehide` and unmount.
6. Nothing resumes automatically after a permanent failure or explicit user pause.

The same invariants are implemented (and unit-tested) per family:
`platforms/android/app/src/main/java/app/petros/sound/PlaybackController.kt`,
`platforms/apple/Sources/AipetrosSoundCore/PlaybackController.swift`,
`platforms/windows/Aipetros.Contracts/Contracts.cs`.

## Handoff and resume

See `docs/handoff-contract.md`. The previously broken behavior — URL handoffs wrote no
record, so `savePosition` was a silent no-op — is fixed: `readHandoff()` reconciles the
URL with the stored record and persists the result.

## Waveform honesty

- `data-viz="decorative"`: fixed curve + CSS animation, labeled *Decorative playback animation*.
- `data-viz="live"`: real Web Audio frequency data driving the bars, only when the engine
  loaded **with** a CORS prefix (otherwise reading the signal is forbidden and would mute
  playback); the fallback path is automatic and labeled *Live amplitude* only when active.
- No implementation claims to remove ads embedded in streams.

## Design direction

The web companion keeps the original PETROS design exactly as it exists on the
repository's latest state (dark navy with amber/cyan accents, `src/index.css`).
The only addition to the original stylesheet is one rule that suspends the
decorative wave animation when real Web Audio data is driving it
(`data-viz="live"`). The Oceanic Liquid Glass direction applies to the native
families (roadmap), not to the web companion.
