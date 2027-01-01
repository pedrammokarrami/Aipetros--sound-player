import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Handoff, leavePlayer, readHandoff, savePosition } from './handoff';
import { PlaybackController, type ControllerSnapshot } from './playback/controller';
import { sanitizeCues, toMs, toSeconds, type QueueEntry } from './contracts/playback';

const SYNC_KEY = 'petros-art.subtitleSync.v1';
const BARS = 56;

function clock(totalMs: number | null): string {
  const safe = totalMs && totalMs > 0 ? Math.floor(totalMs / 1000) : 0;
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function readSync(workId: string | undefined): number {
  if (!workId) return 0;
  try {
    const raw = localStorage.getItem(SYNC_KEY);
    if (!raw) return 0;
    const all = JSON.parse(raw) as Record<string, number>;
    const value = Number(all?.[workId]);
    return Number.isFinite(value) ? Math.round(value * 10) / 10 : 0;
  } catch {
    return 0;
  }
}

function saveSync(workId: string | undefined, sec: number): void {
  if (!workId) return;
  try {
    const raw = localStorage.getItem(SYNC_KEY);
    const all = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    if (!sec) delete all[workId];
    else all[workId] = Math.round(sec * 10) / 10;
    localStorage.setItem(SYNC_KEY, JSON.stringify(all));
  } catch {
    /* this visit keeps the offset only */
  }
}

// A legally shareable demo track, so the empty state can be tried in one tap.
// It opens in place through the same controller — identical to a handoff.
const DEMO: QueueEntry = {
  id: 'demo:soundhelix-1',
  sourceId: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3',
  workId: 'demo:soundhelix-1',
  title: 'SoundHelix Song 1',
  subtitle: 'Test track · AIPETROS',
  startAtMs: null,
};

export default function App() {
  const [handoff] = useState<Handoff | null>(() => readHandoff());
  // Cues live in milliseconds inside the player; seconds stay on the handoff boundary.
  const [cues] = useState(() => sanitizeCues(handoff?.cues));
  const [snap, setSnap] = useState<ControllerSnapshot | null>(null);
  const [subOn, setSubOn] = useState(() => Boolean(handoff?.cues?.length));
  const [delay, setDelay] = useState(() => readSync(handoff?.workId));
  const [panelOpen, setPanelOpen] = useState(false);
  const [vizMode, setVizMode] = useState<'decorative' | 'live'>('decorative');

  const controllerRef = useRef<PlaybackController | null>(null);
  const waveRef = useRef<HTMLDivElement | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef(0);

  const title = snap?.entry?.title || handoff?.title || 'Nothing is playing';
  const artist = snap?.entry?.subtitle || handoff?.subtitle || '';
  const hasTrack = Boolean(handoff?.src || snap?.entry);
  const status = snap?.status ?? 'idle';
  const playing = status === 'playing';
  const currentMs = snap?.positionMs ?? 0;
  const durationMs = snap?.durationMs ?? null;
  const ratio = durationMs && durationMs > 0 ? Math.min(1, currentMs / durationMs) : 0;

  // One controller instance; the engine it drives is the only source of truth.
  useEffect(() => {
    const controller = new PlaybackController({
      persist: (record) =>
        savePosition(
          record.sourceId,
          toSeconds(record.positionMs),
          record.durationMs !== null ? toSeconds(record.durationMs) : undefined
        ),
    });
    controllerRef.current = controller;
    const unsubscribe = controller.subscribe(setSnap);
    if (handoff?.src) {
      controller.open({
        id: handoff.workId || handoff.src,
        sourceId: handoff.src,
        workId: handoff.workId,
        title: handoff.title,
        subtitle: handoff.subtitle,
        poster: handoff.poster,
        startAtMs: toMs(handoff.startAt),
      });
    }
    const flush = () => controller.flush();
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      controller.flush();
      controller.dispose();
      controllerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openDemo = () => {
    controllerRef.current?.open(DEMO);
  };

  const togglePlay = useCallback(() => {
    controllerRef.current?.toggle();
  }, []);

  const seekTo = useCallback((seconds: number) => {
    controllerRef.current?.seekTo(Math.round(Math.max(0, seconds) * 1000));
  }, []);

  const step = useCallback((delta: number) => {
    const controller = controllerRef.current;
    if (!controller) return;
    controller.seekTo(Math.max(0, controller.getSnapshot().positionMs + delta * 1000));
  }, []);

  const changeRate = useCallback((rate: number) => {
    controllerRef.current?.setRate(rate);
  }, []);
  const changeVolume = useCallback((volume: number) => {
    controllerRef.current?.setVolume(volume);
  }, []);
  const changeMuted = useCallback((muted: boolean) => {
    controllerRef.current?.setMuted(muted);
  }, []);
  const changeLoop = useCallback((loop: boolean) => {
    controllerRef.current?.setLoop(loop);
  }, []);

  // Keyboard: space plays, arrows seek, M mutes, C toggles the words.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (event.key === ' ') {
        event.preventDefault();
        togglePlay();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        step(5);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        step(-5);
      } else if (event.key.toLowerCase() === 'm') {
        changeMuted(!(snap?.muted ?? false));
      } else if (event.key.toLowerCase() === 'c') {
        setSubOn((value) => !value);
      } else if (event.key === 'Escape') {
        leavePlayer();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step, togglePlay, changeMuted, snap?.muted]);

  // System media controls: lock screen, media keys, notification surfaces.
  useEffect(() => {
    if (!snap || !('mediaSession' in navigator)) return;
    const session = navigator.mediaSession;
    try {
      session.metadata = new MediaMetadata({
        title: snap.entry?.title || title,
        artist: snap.entry?.subtitle || artist,
        album: 'PETROS -ART',
        artwork: snap.entry?.poster ? [{ src: snap.entry.poster }] : [],
      });
    } catch {
      /* metadata is best effort */
    }
    try {
      session.setActionHandler('play', () => void controllerRef.current?.play());
      session.setActionHandler('pause', () => controllerRef.current?.pause());
      session.setActionHandler('seekbackward', () => step(-15));
      session.setActionHandler('seekforward', () => step(15));
      session.setActionHandler('seekto', (details) => {
        const target = details.seekTime;
        if (typeof target === 'number') seekTo(target);
      });
    } catch {
      /* not every action exists on every browser */
    }
    session.playbackState = playing ? 'playing' : status === 'paused' ? 'paused' : 'none';
    try {
      if (durationMs && durationMs > 0) {
        session.setPositionState({
          duration: durationMs / 1000,
          position: Math.min(currentMs / 1000, durationMs / 1000),
          playbackRate: snap.rate,
        });
      }
    } catch {
      /* position state is optional */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap, playing, status, durationMs, currentMs, step, seekTo, title, artist]);

  const cueTimeMs = currentMs - delay * 1000;
  const liveCue = useMemo(
    () => (subOn ? cues.find((cue) => cueTimeMs >= cue.startMs && cueTimeMs <= cue.endMs) || null : null),
    [cueTimeMs, cues, subOn]
  );

  const nudge = (amount: number) => {
    const next = Math.round((delay + amount) * 10) / 10;
    setDelay(next);
    saveSync(handoff?.workId, next);
  };

  const syncHere = () => {
    if (!liveCue) {
      setPanelOpen(true);
      return;
    }
    const next = Math.round(((currentMs - liveCue.startMs) / 1000) * 10) / 10;
    setDelay(next);
    saveSync(handoff?.workId, next);
  };

  // Real amplitude analysis — only when the engine loaded WITH a CORS prefix, so
  // the Web Audio graph is allowed to read the signal. Otherwise the wave stays
  // an explicitly decorative CSS animation; it never claims to be the signal.
  useEffect(() => {
    const element = controllerRef.current?.engine?.mediaElement;
    if (!element || !snap?.corsLoad || !playing || audioCtxRef.current) return;
    try {
      const Ctx: typeof AudioContext =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const context = new Ctx();
      const source = context.createMediaElementSource(element);
      const analyser = context.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.75;
      source.connect(analyser);
      analyser.connect(context.destination);
      audioCtxRef.current = context;
      analyserRef.current = analyser;
      setVizMode('live');
    } catch {
      setVizMode('decorative');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap?.corsLoad, playing]);

  // Live loop: real frequency data drives the bar heights through style writes.
  useEffect(() => {
    if (vizMode !== 'live') return;
    const container = waveRef.current;
    const analyser = analyserRef.current;
    if (!container || !analyser) return;
    const data = new Uint8Array(analyser.frequencyBinCount);
    const tick = () => {
      analyser.getByteFrequencyData(data);
      const bars = container.children;
      const bucket = Math.floor(data.length / bars.length) || 1;
      for (let i = 0; i < bars.length; i += 1) {
        let sum = 0;
        for (let j = 0; j < bucket; j += 1) sum += data[i * bucket + j] || 0;
        const value = Math.round((sum / bucket / 255) * 100);
        (bars[i] as HTMLElement).style.height = `${Math.max(8, value)}%`;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [vizMode]);

  const bars = useMemo(
    () => Array.from({ length: BARS }, (_, i) => 18 + ((i * 37 + 11) % 64)),
    []
  );

  return (
    <main className="sp-shell">
      <div className="sp-glow" aria-hidden="true" />

      <header className="sp-top">
        <button type="button" className="sp-exit" onClick={leavePlayer}>
          <span aria-hidden="true">←</span> PETROS -ART
        </button>
        <span className="sp-brand">SOUND PLAYER</span>
      </header>

      {!hasTrack ? (
        <section className="sp-empty">
          <h1>Nothing is playing</h1>
          <p>Pick a song, a podcast or a DJ set in PETROS -ART and it opens here in its own player.</p>
          <button type="button" className="sp-primary" onClick={leavePlayer}>
            Back to PETROS -ART
          </button>
          <button type="button" className="sp-ghost" onClick={openDemo}>
            Try a demo track
          </button>
        </section>
      ) : (
        <section className="sp-stage" aria-label="Sound player">
          <div className="sp-art">
            {handoff?.poster ? (
              <img src={handoff.poster} alt="" referrerPolicy="no-referrer" />
            ) : (
              <span className="sp-art-mark" aria-hidden="true">
                ♪
              </span>
            )}
          </div>

          <div className="sp-meta">
            <h1 dir="auto">{title}</h1>
            {artist ? <p dir="auto">{artist}</p> : null}
          </div>

          <div
            ref={waveRef}
            className={`sp-wave ${playing ? 'is-live' : ''}`}
            data-viz={vizMode}
            aria-hidden="true"
          >
            {bars.map((height, index) => (
              <i key={index} style={{ height: `${height}%`, animationDelay: `${(index % 9) * 0.08}s` }} />
            ))}
          </div>

          <div className="sp-progress">
            <input
              type="range"
              min={0}
              max={durationMs ? durationMs / 1000 : 0}
              step={0.1}
              value={Math.min(currentMs / 1000, durationMs ? durationMs / 1000 : currentMs / 1000)}
              aria-label="Seek"
              onChange={(event) => seekTo(Number(event.target.value))}
              style={{ ['--sp-fill' as string]: `${ratio * 100}%` }}
            />
            <div className="sp-times">
              <span>{clock(currentMs)}</span>
              <span>{durationMs ? clock(durationMs) : '--:--'}</span>
            </div>
          </div>

          <div className="sp-controls">
            <button type="button" onClick={() => step(-15)} aria-label="Back 15 seconds">
              −15s
            </button>
            <button
              type="button"
              className="sp-play"
              onClick={togglePlay}
              aria-label={playing ? 'Pause' : 'Play'}
            >
              {playing ? '❚❚' : '▶'}
            </button>
            <button type="button" onClick={() => step(15)} aria-label="Forward 15 seconds">
              +15s
            </button>
          </div>

          <div className="sp-row">
            <button
              type="button"
              className={snap?.muted ? 'is-on' : ''}
              onClick={() => changeMuted(!(snap?.muted ?? false))}
              aria-pressed={snap?.muted ?? false}
            >
              {snap?.muted ? 'Muted' : 'Sound'}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={snap?.volume ?? 0.9}
              aria-label="Volume"
              onChange={(event) => changeVolume(Number(event.target.value))}
            />
            <select
              value={snap?.rate ?? 1}
              aria-label="Playback speed"
              onChange={(event) => changeRate(Number(event.target.value) || 1)}
            >
              {[0.75, 1, 1.25, 1.5, 1.75, 2].map((value) => (
                <option key={value} value={value}>
                  {value}x
                </option>
              ))}
            </select>
            <button
              type="button"
              className={snap?.loop ? 'is-on' : ''}
              onClick={() => changeLoop(!(snap?.loop ?? false))}
              aria-pressed={snap?.loop ?? false}
            >
              Repeat
            </button>
            <button
              type="button"
              className={subOn ? 'is-on' : ''}
              onClick={() => {
                setPanelOpen(true);
                setSubOn((value) => !value);
              }}
              aria-pressed={subOn}
            >
              CC
            </button>
          </div>

          {subOn && liveCue ? (
            <p className="sp-cue" dir="auto">
              {liveCue.translated || liveCue.text}
            </p>
          ) : null}

          {panelOpen ? (
            <div className="sp-panel">
              <div className="sp-panel-head">
                <strong>Words &amp; translation</strong>
                <button type="button" className="sp-ghost" onClick={() => setPanelOpen(false)}>
                  Close
                </button>
              </div>
              {cues.length ? (
                <>
                  <p className="sp-hint">
                    {cues.length} lines are ready in the language you chose in PETROS -ART. Sync is kept for this
                    track.
                  </p>
                  <div className="sp-row">
                    <span className="sp-label">Sync</span>
                    <button type="button" onClick={() => nudge(-0.5)}>−0.5s</button>
                    <button type="button" onClick={() => nudge(-0.1)}>−0.1s</button>
                    <span className="sp-chip">
                      {delay > 0 ? '+' : ''}
                      {delay}s
                    </span>
                    <button type="button" onClick={() => nudge(0.1)}>+0.1s</button>
                    <button type="button" onClick={() => nudge(0.5)}>+0.5s</button>
                    <button type="button" className="sp-sync" onClick={syncHere}>
                      Sync here
                    </button>
                  </div>
                </>
              ) : (
                <p className="sp-hint">
                  No lines came with this track. Open it in PETROS -ART, choose a language in CC and the words are
                  carried here.
                </p>
              )}
            </div>
          ) : null}

          <p className="sp-note" role="status">
            {snap?.note}
          </p>
        </section>
      )}
    </main>
  );
}
