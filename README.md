# PETROS Sound Player

The dedicated sound player of PETROS -ART. Whenever a song, a podcast, an audiobook or a DJ set is played in PETROS -ART, the app opens this player with the track that was pressed.

## How it opens

PETROS -ART writes one record into the same origin's `localStorage` under `petros-art.playback.v1` and navigates to `./audio/`:

```json
{
  "kind": "audio",
  "src": "https://…/track.mp3",
  "workId": "petros-art:…",
  "title": "In the End",
  "subtitle": "Linkin Park · Track",
  "poster": "https://…/cover.jpg",
  "startAt": 42,
  "cues": [{ "start": 17.97, "end": 19.45, "text": "It starts with one", "translated": "…" }]
}
```

The same values can be passed as URL parameters (`?src=…&title=…&subtitle=…&poster=…&t=…&work=…`), so the player also works from a plain link.

## What it does

- plays the track with play/pause, ±15s, seek, volume, mute, playback speed and repeat;
- shows the translated subtitles or lyrics that PETROS -ART prepared, over the sound, for the whole track;
- keeps a sync offset per work (`±0.1s`, `±0.5s` and **Sync here**), shared with PETROS -ART through `petros-art.subtitleSync.v1`;
- keyboard: space plays, arrows seek, `M` mutes, `C` toggles the words, `Esc` returns to PETROS -ART.

## Development

```bash
npm install --legacy-peer-deps
npm run dev
npm run build
```
