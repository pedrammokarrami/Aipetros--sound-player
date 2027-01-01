# Platform support matrix — v1 (honest status)

| Capability | Web (this repo) | Android / TV | Apple (iOS/iPadOS/macOS/tvOS) | Windows |
|---|---|---|---|---|
| Playback contract (ms canonical) | ✅ tested | ✅ tested | ✅ tested | ✅ tested |
| Playback controller invariants | ✅ tested | ✅ tested | ✅ tested | ✅ tested |
| Handoff + resume | ✅ tested | ✅ (intent `?src=&t=`) | ⏳ planned | ⏳ planned |
| Native playback engine | HTMLMediaElement | Media3 ExoPlayer (implemented) | AVFoundation (planned) | MediaPlayer (planned) |
| Media session / system controls | MediaSession API (implemented) | Media3 MediaLibraryService (implemented) | planned | planned |
| Background playback | browser-managed | foreground service (implemented) | planned | planned |
| Liquid Glass UI | ✅ Oceanic (this repo) | planned | planned | planned |
| Live waveform | ✅ Web Audio (honest fallback) | n/a | n/a | n/a |
| Subtitles / translation sync | ✅ tested at contract level | planned | planned | planned |

Legend: ✅ implemented and verified in CI · ⏳ planned (ADR-002 roadmap) · n/a not applicable.

## Verification story

- Web: `npm run lint`, `vitest`, `vite build` — all in `.github/workflows/ci.yml`.
- Android: `gradle :app:testDebugUnitTest :app:assembleDebug` (Kotlin contract + controller
  tests, debug APK artifact).
- Apple: `swift test` on macOS runners (contract + controller core).
- Windows: `dotnet test` (contract + controller core, net10.0).

## Known gaps (not claimed as supported)

- Apple and Windows only carry the core contract/controller so far; the full SwiftUI /
  WinUI 3 shells are on the roadmap and are not claimed complete.
- Video playback is not implemented anywhere (the contract admits `kind: 'video'`;
  v1 is audio).
- No DRM, authentication or access-control bypass exists or will be added.
