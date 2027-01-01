# Release notes — v1.0.0-alpha (feat/native-sound-player-v1)

## Highlights

- Shared playback contract in canonical integer milliseconds, implemented four ways:
  TypeScript (`src/contracts/playback.ts`), Kotlin (`platforms/android`), Swift
  (`platforms/apple`), C# (`platforms/windows`) — with the same controller invariants
  (one active session, engine-confirmed playing state, stale-callback rejection,
  last-seek-wins, throttled persistence) and unit tests in all four families.
- Fixed: URL handoffs (`?src=…&t=42`) previously wrote no storage record, so the resume
  feature was a silent no-op for plain links; `readHandoff()` now persists a reconciled
  record. `durationSec` is now declared on the `Handoff` interface.
- Web player: MediaSession integration (lock screen / media keys / notification),
  engine-driven state (the UI never fabricates "playing"), honest waveform
  (Web Audio live analysis when CORS allows reading the signal, labeled decorative
  fallback otherwise), Oceanic Liquid Glass design with reduced-motion and
  high-contrast variants, seek-slider aria-valuetext.
- Android family: Compose activity bound to a Media3 MediaLibraryService (background
  playback, system media controls), intent handoff `?src=&t=`, contract unit tests,
  debug APK artifact in CI.
- Toolchain: vitest suites, `package-lock.json` generated and committed by CI,
  explicit `dotnet test` project, `.gitignore`.

## Known limitations

- `kind: 'video'` plays audio-only (v1 scope).
- Apple and Windows carry the core contract/controller; the full SwiftUI / WinUI 3
  application shells are roadmap work, not claimed complete.
- No DRM/auth/access-control bypass; no claims of removing ads embedded in streams.
- Playwright end-to-end browser tests are not yet wired (documented follow-up).
