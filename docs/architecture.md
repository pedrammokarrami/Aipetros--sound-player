# AIPETROS Sound Player — Architecture (v1, on the Aether Spatial Audio baseline)

The repository's latest state on `main` (`cfaf240`) is the product's real face:
the rebranded **Aether Spatial Audio** web app — Tailwind-based glass UI with
`NowPlayingCanvas`, `GestureLayer`, `RadialActionMenu`, `HarmonicQueueDrawer`,
`LyricsOverlay`, `SettingsDrawer`, `GestureGuideOverlay`, a `WebAudio`-backed
`src/audio/AudioEngine.ts`, its own track catalog (`src/data/tracks.ts`) with
bundled album artwork, palette extraction (`src/utils/colorExtractor.ts`) and
harmonic mixing (`src/utils/harmonicMix.ts`). The old PETROS handoff module
(`src/handoff.ts`) was removed by that rebrand — this app is a standalone
spatial player, so the PETROS handoff contract is no longer part of the web
build.

## What is implemented where

| Piece | Location | Status |
|---|---|---|
| Aether Spatial Audio UI (authoritative, from `main`) | `src/App.tsx`, `src/components/*`, `src/index.css` | Implemented, authoritative |
| Web audio engine (Web Audio API, EQ, crossfade) | `src/audio/AudioEngine.ts` | Implemented (from `main`) |
| Harmonic mixing + tests | `src/utils/harmonicMix.ts` (+ `harmonicMix.test.ts`, `node:test`) | Implemented (from `main`) |
| Shared playback contract (canonical integer ms) | `src/contracts/playback.ts` | Implemented, tested |
| Playback controller core (single authority) | `src/playback/controller.ts` + `engine.ts` | Implemented, tested (standalone core for the native families) |
| Android family (Kotlin + Compose + Media3) | `platforms/android` | Implemented; CI builds + unit tests |
| Apple family core (Swift package) | `platforms/apple` | Core contract + controller implemented; CI tests |
| Windows family core (C#) | `platforms/windows` | Core contract + controller implemented; CI tests |

## Time model

- The shared core speaks **integer milliseconds** only (`src/contracts/playback.ts`).
- The Aether app itself is a self-contained Web Audio synth/stream player that
  does not consume the shared core yet; the shared core is the contract the
  Android / Apple / Windows families implement, so all platforms can converge
  on one behavior definition.

## The playback controller invariants (shared core + native families)

1. Exactly one active engine per controller; opening a new source disposes the old one.
2. A `playing` state is reported **only after the engine confirms playback**.
3. Every engine event carries its generation; events from a superseded engine are rejected.
4. While loading, the **last pending seek wins**.
5. Position is persisted on pause, on natural completion (reset to 0) and at most once
   per second while playing.
6. Nothing resumes automatically after a permanent failure or explicit user pause.

## Design direction

The web app keeps the Aether Spatial Audio design exactly as it exists on `main`
(deep-space glass surfaces, living ambient palette extracted from the album art,
spatial-glass tokens with a low-spec/battery-saver fallback). The Oceanic Liquid
Glass work is scoped to the native families (roadmap), never at the cost of
changing the web app's look.

## Known limitations (documented honestly)

- `src/utils/harmonicMix.test.ts` runs under `node:test`/`tsx` (its authoring
  environment), not under the vitest suite yet.
- `@google/genai`, `express` and `dotenv` are template-era dependencies from the
  AI Studio baseline; the app does not require an API key to run, but trimming
  them is pending cleanup work.
