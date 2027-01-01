import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HandoffCue, leavePlayer, readHandoff, savePosition } from './handoff';

const SYNC_KEY = 'petros-art.subtitleSync.v1';
const BARS = 56;

function clock(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) && totalSeconds > 0 ? Math.floor(totalSeconds) : 0;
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

export default function App() {
  const [handoff] = useState(() => readHandoff());
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.9);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [looping, setLooping] = useState(false);
  const [cues, setCues] = useState<HandoffCue[]>(() => handoff?.cues || []);
  const [subOn, setSubOn] = useState(() => Boolean(handoff?.cues?.length));
  const [delay, setDelay] = useState(() => readSync(handoff?.workId));
  const [panelOpen, setPanelOpen] = useState(false);
  const [note, setNote] = useState('');
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastSavedRef = useRef(-1);

  const title = handoff?.title || 'Nothing is playing';
  const artist = handoff?.subtitle || '';
  const hasTrack = Boolean(handoff?.src);

  // The player opens on the track that was pressed, from the second it stopped.
  useEffect(() => {
    const element = audioRef.current;
    if (!element || !handoff?.src) return;
    setNote('Starting the track…');
    const start = () => {
      if (handoff.startAt && handoff.startAt > 0) {
        try {
          element.currentTime = handoff.startAt;
        } catch {
          /* not seekable yet */
        }
      }
      const attempt = element.play();
      if (attempt && typeof attempt.then === 'function') {
        attempt
          .then(() => {
            setPlaying(true);
            setNote('');
          })
          .catch(() => {
            setPlaying(false);
            setNote('Tap play to hear the track.');
          });
      }
    };
    if (element.readyState >= 1) start();
    else element.addEventListener('loadedmetadata', start, { once: true });
    return () => element.removeEventListener('loadedmetadata', start);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handoff?.src]);

  // Leaving the page while the track plays still remembers the second it reached.
  const positionRef = useRef({ at: 0, length: 0 });
  positionRef.current = { at: current, length: duration };
  useEffect(() => {
    return () => savePosition(handoff?.src || '', positionRef.current.at, positionRef.current.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const togglePlay = useCallback(async () => {
    const element = audioRef.current;
    if (!element) return;
    if (element.paused) {
      try {
        await element.play();
        setPlaying(true);
        setNote('');
      } catch {
        setNote('The track could not start on this device.');
      }
    } else {
      element.pause();
      setPlaying(false);
    }
  }, []);

  const seekTo = useCallback(
    (seconds: number) => {
      const element = audioRef.current;
      if (!element) return;
      const max = duration || element.duration || 0;
      const next = Math.max(0, Math.min(Number.isFinite(max) ? max : seconds, seconds));
      try {
        element.currentTime = next;
      } catch {
        /* not seekable yet */
      }
      setCurrent(next);
    },
    [duration]
  );

  const step = useCallback(
    (delta: number) => {
      const element = audioRef.current;
      seekTo((element ? element.currentTime : current) + delta);
    },
    [current, seekTo]
  );

  useEffect(() => {
    const element = audioRef.current;
    if (!element) return;
    element.volume = volume;
    element.muted = muted;
    element.playbackRate = rate;
    element.loop = looping;
  }, [volume, muted, rate, looping]);

  // Keyboard: space plays, arrows seek, M mutes, C toggles the words.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (event.key === ' ') {
        event.preventDefault();
        void togglePlay();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        step(5);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        step(-5);
      } else if (event.key.toLowerCase() === 'm') {
        setMuted((value) => !value);
      } else if (event.key.toLowerCase() === 'c') {
        setSubOn((value) => !value);
      } else if (event.key === 'Escape') {
        leavePlayer();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step, togglePlay]);

  const nudge = (amount: number) => {
    const next = Math.round((delay + amount) * 10) / 10;
    setDelay(next);
    saveSync(handoff?.workId, next);
  };

  const cueTime = current - delay;
  const liveCue = useMemo(
    () => (subOn ? cues.find((cue) => cueTime >= cue.start && cueTime <= cue.end) || null : null),
    [cueTime, cues, subOn]
  );

  const syncHere = () => {
    if (!liveCue) {
      setNote('Play until a line you know is on screen, then tap Sync here.');
      return;
    }
    const next = Math.round((current - liveCue.start) * 10) / 10;
    setDelay(next);
    saveSync(handoff?.workId, next);
    setNote(`Synced on this line at ${clock(current)}.`);
  };

  const bars = useMemo(
    () => Array.from({ length: BARS }, (_, i) => 18 + ((i * 37 + 11) % 64)),
    []
  );
  const ratio = duration > 0 ? Math.min(1, current / duration) : 0;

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

          <div className={`sp-wave ${playing ? 'is-live' : ''}`} aria-hidden="true">
            {bars.map((height, index) => (
              <i key={index} style={{ height: `${height}%`, animationDelay: `${(index % 9) * 0.08}s` }} />
            ))}
          </div>

          <div className="sp-progress">
            <input
              type="range"
              min={0}
              max={duration || 0}
              step={0.1}
              value={Math.min(current, duration || current || 0)}
              aria-label="Seek"
              onChange={(event) => seekTo(Number(event.target.value))}
              style={{ ['--sp-fill' as string]: `${ratio * 100}%` }}
            />
            <div className="sp-times">
              <span>{clock(current)}</span>
              <span>{duration ? clock(duration) : '--:--'}</span>
            </div>
          </div>

          <div className="sp-controls">
            <button type="button" onClick={() => step(-15)} aria-label="Back 15 seconds">
              −15s
            </button>
            <button
              type="button"
              className="sp-play"
              onClick={() => void togglePlay()}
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
              className={muted ? 'is-on' : ''}
              onClick={() => setMuted((value) => !value)}
              aria-pressed={muted}
            >
              {muted ? 'Muted' : 'Sound'}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={volume}
              aria-label="Volume"
              onChange={(event) => setVolume(Number(event.target.value))}
            />
            <select
              value={rate}
              aria-label="Playback speed"
              onChange={(event) => setRate(Number(event.target.value) || 1)}
            >
              {[0.75, 1, 1.25, 1.5, 1.75, 2].map((value) => (
                <option key={value} value={value}>
                  {value}x
                </option>
              ))}
            </select>
            <button
              type="button"
              className={looping ? 'is-on' : ''}
              onClick={() => setLooping((value) => !value)}
              aria-pressed={looping}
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
            {note}
          </p>

          <audio
            ref={audioRef}
            src={handoff?.src}
            preload="metadata"
            onTimeUpdate={(event) => {
              const at = event.currentTarget.currentTime;
              setCurrent(at);
              // Once a second is plenty to remember where the track is.
              const stamp = Math.floor(at);
              if (stamp !== lastSavedRef.current) {
                lastSavedRef.current = stamp;
                savePosition(handoff?.src || '', at, event.currentTarget.duration);
              }
            }}
            onLoadedMetadata={(event) => {
              const value = event.currentTarget.duration;
              if (Number.isFinite(value) && value > 0) setDuration(value);
            }}
            onPlay={() => setPlaying(true)}
            onPause={() => {
              setPlaying(false);
              const element = audioRef.current;
              if (element) savePosition(handoff?.src || '', element.currentTime, element.duration);
            }}
            onEnded={() => {
              setPlaying(false);
              savePosition(handoff?.src || '', 0, audioRef.current?.duration);
            }}
            onError={() => {
              setNote('This track did not answer. Go back and pick it again.');
              setPlaying(false);
            }}
          />
        </section>
      )}
    </main>
  );
}
