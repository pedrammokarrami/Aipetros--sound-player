// The playback controller: the single authority for active playback.
//
// Invariants enforced here (and tested):
// - exactly one active engine per controller; opening a new source disposes the old one;
// - a "playing" state is only ever reported AFTER the engine confirms it;
// - every engine event carries its generation; stale events are rejected;
// - while loading, the LAST pending seek wins and is applied as soon as the engine
//   is ready (a user seek overrides the resume position);
// - ending is the engine's word, never the UI's; position is persisted on pause,
//   on natural completion (reset to 0) and at most once per second while playing;
// - nothing resumes automatically after a permanent failure or explicit user pause.

import {
  isValidMs,
  newSessionId,
  type HostSyncRecord,
  type PlaybackError,
  type PlaybackStatus,
  type QueueEntry,
  type SessionId,
} from '../contracts/playback';
import { domEngineFactory, type EngineEvent, type EngineFactory, type PlaybackEngine } from './engine';

const RATE_OPTIONS = [0.75, 1, 1.25, 1.5, 1.75, 2] as const;

export interface ControllerSnapshot {
  sessionId: SessionId;
  status: PlaybackStatus;
  entry: QueueEntry | null;
  positionMs: number;
  durationMs: number | null;
  rate: number;
  volume: number;
  muted: boolean;
  loop: boolean;
  error: PlaybackError | null;
  note: string;
  /** True when the engine load succeeded WITH a CORS prefix (live analysis possible). */
  corsLoad: boolean;
}

export interface ControllerOptions {
  engineFactory?: EngineFactory;
  persist?: (record: HostSyncRecord) => void;
}

type Listener = (snapshot: ControllerSnapshot) => void;

export class PlaybackController {
  private readonly factory: EngineFactory;
  private readonly persist: (record: HostSyncRecord) => void;
  private readonly listeners: Listener[] = [];
  private readonly sessionId = newSessionId();

  private engineInstance: PlaybackEngine | null = null;
  private generation = 0;
  private snapshot: ControllerSnapshot;
  private pendingSeekMs: number | null = null;
  private pendingPlay = false;
  private lastPersistedMs = -1;

  constructor(options: ControllerOptions = {}) {
    this.factory = options.engineFactory ?? domEngineFactory;
    this.persist = options.persist ?? (() => undefined);
    this.snapshot = {
      sessionId: this.sessionId,
      status: 'idle',
      entry: null,
      positionMs: 0,
      durationMs: null,
      rate: 1,
      volume: 0.9,
      muted: false,
      loop: false,
      error: null,
      note: '',
      corsLoad: false,
    };
  }

  getSnapshot(): ControllerSnapshot {
    return this.snapshot;
  }

  /** The active engine, if any (exposed for Web Audio visualisation). */
  get engine(): PlaybackEngine | null {
    return this.engineInstance;
  }

  /** Persist the current position immediately (page hide, unmount). */
  flush(): void {
    this.persistNow();
  }

  subscribe(listener: Listener): () => void {
    this.listeners.push(listener);
    listener(this.snapshot);
    return () => {
      const index = this.listeners.indexOf(listener);
      if (index >= 0) this.listeners.splice(index, 1);
    };
  }

  private update(patch: Partial<ControllerSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of [...this.listeners]) listener(this.snapshot);
  }

  /** Open a source. The previous engine is always disposed first. */
  open(entry: QueueEntry): void {
    this.engineInstance?.dispose();
    this.generation += 1;
    this.pendingSeekMs = isValidMs(entry.startAtMs ?? NaN) ? entry.startAtMs : null;
    this.pendingPlay = true;
    this.lastPersistedMs = -1;
    const engine = this.factory(this.generation, {
      src: entry.sourceId,
      crossOrigin: true,
      loop: this.snapshot.loop,
      volume: this.snapshot.volume,
      rate: this.snapshot.rate,
      muted: this.snapshot.muted,
    });
    engine.onEvent((event) => this.onEngineEvent(event, engine.generation));
    this.engineInstance = engine;
    this.update({
      entry,
      status: 'loading',
      positionMs: 0,
      durationMs: null,
      error: null,
      note: 'Starting the track…',
      corsLoad: false,
    });
    engine.load();
  }

  /** Events from a generation other than the current one are stale and rejected. */
  private onEngineEvent(event: EngineEvent, generation: number): void {
    if (generation !== this.generation) return;
    const engine = this.engineInstance;
    if (!engine) return;
    switch (event.type) {
      case 'loadedmetadata': {
        this.update({ durationMs: event.durationMs });
        const startMs = this.pendingSeekMs;
        this.pendingSeekMs = null;
        if (startMs && startMs > 0) engine.seekTo(startMs);
        if (this.pendingPlay) {
          this.pendingPlay = false;
          void this.play();
        }
        break;
      }
      case 'timeupdate':
        this.update({ positionMs: event.positionMs });
        this.maybePersist();
        break;
      case 'playing':
        this.engineInstance = engine;
        this.update({
          status: 'playing',
          note: '',
          error: null,
          corsLoad: Boolean(engine.mediaElement && engine.mediaElement.crossOrigin),
        });
        break;
      case 'paused':
        this.update({ status: 'paused' });
        this.persistNow();
        break;
      case 'ended':
        this.update({ status: 'ended', positionMs: 0 });
        this.persistNow(0);
        break;
      case 'crossorigin_fallback':
        this.update({ corsLoad: false, note: '' });
        break;
      case 'error':
        this.update({
          status: 'error',
          note: 'This track did not answer. Go back and pick it again.',
          error: { code: 'network', message: event.message, sourceId: this.snapshot.entry?.sourceId },
        });
        this.pendingPlay = false;
        break;
    }
  }

  private maybePersist(): void {
    const stamp = Math.floor(this.snapshot.positionMs / 1000);
    if (stamp === Math.floor(this.lastPersistedMs / 1000)) return;
    this.persistNow();
  }

  private persistNow(positionOverride?: number): void {
    const entry = this.snapshot.entry;
    if (!entry) return;
    const positionMs = positionOverride ?? this.snapshot.positionMs;
    if (positionMs === 0 && this.snapshot.status !== 'ended' && this.snapshot.status !== 'paused') return;
    this.lastPersistedMs = positionMs;
    this.persist({
      workId: entry.workId,
      sourceId: entry.sourceId,
      positionMs,
      durationMs: this.snapshot.durationMs,
      savedAt: Date.now(),
    });
  }

  async play(): Promise<void> {
    if (!this.engineInstance) return;
    this.update({ note: '' });
    const confirmed = await this.engineInstance.play();
    if (!confirmed && this.snapshot.status !== 'playing') {
      this.update({
        status: 'paused',
        note: 'Tap play to hear the track.',
      });
    }
  }

  pause(): void {
    this.engineInstance?.pause();
  }

  toggle(): void {
    if (this.snapshot.status === 'playing') this.pause();
    else void this.play();
  }

  /** Last pending seek wins: seeking during loading replaces the resume position. */
  seekTo(positionMs: number): void {
    if (!isValidMs(positionMs) || !this.engineInstance) return;
    const max = this.snapshot.durationMs;
    const target = max !== null && max > 0 ? Math.min(positionMs, max) : positionMs;
    if (this.snapshot.status === 'loading' || this.snapshot.status === 'idle') {
      this.pendingSeekMs = target;
      this.update({ positionMs: target, status: 'loading' });
      return;
    }
    this.engineInstance.seekTo(target);
    this.update({ positionMs: target });
    this.persistNow(target);
  }

  setRate(rate: number): void {
    const safe = RATE_OPTIONS.includes(rate as (typeof RATE_OPTIONS)[number]) ? rate : 1;
    this.engineInstance?.setRate(safe);
    this.update({ rate: safe });
  }

  setVolume(volume: number): void {
    const safe = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 1));
    this.engineInstance?.setVolume(safe);
    this.update({ volume: safe });
  }

  setMuted(muted: boolean): void {
    this.engineInstance?.setMuted(muted);
    this.update({ muted });
  }

  setLoop(loop: boolean): void {
    this.engineInstance?.setLoop(loop);
    this.update({ loop });
  }

  /** Release the engine but keep the recoverable playback state. */
  stop(): void {
    this.engineInstance?.dispose();
    this.engineInstance = null;
    this.pendingPlay = false;
    this.pendingSeekMs = null;
    this.update({ status: 'idle' });
  }

  dispose(): void {
    this.engineInstance?.dispose();
    this.engineInstance = null;
    this.listeners.length = 0;
  }
}
