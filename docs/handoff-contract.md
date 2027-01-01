# Handoff contract — PETROS -ART ⇄ Sound Player (v1, backward-compatible)

## Storage

- Key: `petros-art.playback.v1` (same origin). Written by PETROS -ART before opening
  `./audio/`, and kept in sync by the player.
- Time format: **seconds** at this boundary (rounded, finite, positive).
  Internal domain time is integer milliseconds — see `docs/architecture.md`.

## Record shape

```json
{
  "kind": "audio",
  "src": "https://…/track.mp3",
  "workId": "petros-art:…",
  "title": "In the End",
  "subtitle": "Linkin Park · Track",
  "poster": "https://…/cover.jpg",
  "startAt": 42,
  "durationSec": 216,
  "at": 1790000000000,
  "cues": [{ "start": 17.97, "end": 19.45, "text": "It starts with one", "translated": "…" }]
}
```

`durationSec` is now part of the declared interface (`src/handoff.ts`) — it was written
before but missing from the type, which was the reported type inconsistency.

## URL handoff

`?src=…&t=42&title=…&subtitle=…&poster=…&work=…&kind=audio|video`

- Only absolute `http(s)` sources are accepted; `javascript:`, `data:`, `file:` and
  relative paths are rejected and the stored record (if any) is used instead.
- **Fixed behavior:** a URL handoff now reconciles with the stored record for the same
  `src` and **persists the result**, so `savePosition` has a record to update and resume
  works for plain links, not only for records written by PETROS -ART.
- An explicit `t` wins over the stored `startAt` (user intent); missing, negative or
  non-numeric `t` values are ignored (no crash, no silent corruption).
- Cues come from the stored record when it belongs to the same `src`.

## Position persistence (player → host)

- On pause, natural completion (reset to 0), on `pagehide`, on unmount, and at most once
  per second while playing.
- `savePosition` for an unknown `src` does nothing by design (it never corrupts a
  different record) — and because URL handoffs now persist a record first, this path
  is only reached for genuinely foreign sources.
- When storage is unavailable (private browsing) every write fails silently by design.

## Sync offsets (subtitles)

- Key: `petros-art.subtitleSync.v1` — `{ [workId]: offsetSeconds }`, rounded to 0.1 s.
- `Sync here` sets the offset so the currently shown line matches the playhead.

## Known limitations (documented honestly)

- `kind: 'video'` is part of the contract, but v1 renders an `<audio>` element;
  video handoffs play audio-only.
- Native families implement the same contract in Kotlin / Swift / C#; the Android
  intent handoff accepts the same query parameters (`src`, `t`, `title`).
