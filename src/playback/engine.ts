// HTMLMediaElement engine adapter. The controller speaks only in milliseconds;
// this adapter is the single place where seconds are exchanged with the DOM.

import { MAX_TIME_MS, toMs, toSeconds } from '../contracts/playback';

export type EngineEvent =
  | { type: 'loadedmetadata'; durationMs: number | null }
  | { type: 'timeupdate'; positionMs: number }
  | { type: 'playing' }
  | { type: 'paused' }
  | { type: 'ended' }
  | { type: 'error'; message: string }
  /** The CORS-prefixed load failed; a retry without crossOrigin is running. */
  | { type: 'crossorigin_fallback' };

export interface EngineOptions {
  src: string;
  crossOrigin: boolean;
  loop: boolean;
  volume: number;
  rate: number;
  muted: boolean;
}

export interface PlaybackEngine {
  /** Bumped for every load; events carry the generation they belong to. */
  readonly generation: number;
  load(): void;
  /** Resolves true when the engine confirms audible playback, false otherwise. */
  play(): Promise<boolean>;
  pause(): void;
  seekTo(positionMs: number): void;
  setRate(rate: number): void;
  setVolume(volume: number): void;
  setMuted(muted: boolean): void;
  setLoop(loop: boolean): void;
  currentMs(): number;
  durationMs(): number | null;
  /** Only the DOM adapter exposes the element, for Web Audio visualisation. */
  mediaElement?: HTMLMediaElement;
  dispose(): void;
  onEvent(listener: (event: EngineEvent) => void): void;
}

function clampMs(ms: number): number {
  return Math.max(0, Math.min(Number.isFinite(ms) ? ms : 0, MAX_TIME_MS));
}

export class MediaElementEngine implements PlaybackEngine {
  readonly generation: number;
  mediaElement: HTMLMediaElement;
  private listeners: Array<(event: EngineEvent) => void> = [];
  private reportedDurationMs: number | null = null;
  private corsRetried = false;

  constructor(generation: number, options: EngineOptions) {
    this.generation = generation;
    const element = document.createElement('audio');
    element.preload = 'metadata';
    element.src = options.src;
    if (options.crossOrigin) element.crossOrigin = 'anonymous';
    element.loop = options.loop;
    element.volume = Math.max(0, Math.min(1, options.volume));
    element.muted = options.muted;
    element.playbackRate = options.rate;
    this.mediaElement = element;

    element.addEventListener('loadedmetadata', this.handleLoadedMetadata);
    element.addEventListener('timeupdate', this.handleTimeUpdate);
    element.addEventListener('play', this.handlePlaying);
    element.addEventListener('playing', this.handlePlaying);
    element.addEventListener('pause', this.handlePaused);
    element.addEventListener('ended', this.handleEnded);
    element.addEventListener('error', this.handleError);
  }

  private emit(event: EngineEvent): void {
    for (const listener of [...this.listeners]) listener(event);
  }

  private handleLoadedMetadata = (): void => {
    const seconds = this.mediaElement.duration;
    this.reportedDurationMs =
      Number.isFinite(seconds) && seconds > 0 && seconds * 1000 <= MAX_TIME_MS
        ? Math.round(seconds * 1000)
        : null;
    this.emit({ type: 'loadedmetadata', durationMs: this.reportedDurationMs });
  };

  private handleTimeUpdate = (): void => {
    this.emit({ type: 'timeupdate', positionMs: this.currentMs() });
  };

  private handlePlaying = (): void => {
    this.emit({ type: 'playing' });
  };

  private handlePaused = (): void => {
    if (!this.mediaElement.ended) this.emit({ type: 'paused' });
  };

  private handleEnded = (): void => {
    this.emit({ type: 'ended' });
  };

  /** A load that fails while CORS-prefixed is retried once without it. */
  private handleError = (): void => {
    if (this.mediaElement.crossOrigin && !this.corsRetried) {
      this.corsRetried = true;
      this.mediaElement.crossOrigin = null;
      this.mediaElement.load();
      this.emit({ type: 'crossorigin_fallback' });
      return;
    }
    const code = this.mediaElement.error?.code ?? 0;
    const message =
      code === 2 ? 'The media network request failed.' : 'The media could not be decoded on this device.';
    this.emit({ type: 'error', message });
  };

  load(): void {
    this.mediaElement.load();
  }

  async play(): Promise<boolean> {
    try {
      await this.mediaElement.play();
      return !this.mediaElement.paused;
    } catch {
      return false;
    }
  }

  pause(): void {
    this.mediaElement.pause();
  }

  seekTo(positionMs: number): void {
    try {
      this.mediaElement.currentTime = toSeconds(clampMs(positionMs));
    } catch {
      /* not seekable yet; the controller retries while loading */
    }
  }

  setRate(rate: number): void {
    const safe = Math.max(0.25, Math.min(4, Number.isFinite(rate) ? rate : 1));
    this.mediaElement.playbackRate = safe;
  }

  setVolume(volume: number): void {
    this.mediaElement.volume = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 1));
  }

  setMuted(muted: boolean): void {
    this.mediaElement.muted = Boolean(muted);
  }

  setLoop(loop: boolean): void {
    this.mediaElement.loop = Boolean(loop);
  }

  currentMs(): number {
    return Math.round(this.mediaElement.currentTime * 1000);
  }

  durationMs(): number | null {
    return this.reportedDurationMs ?? toMs(this.mediaElement.duration);
  }

  dispose(): void {
    const element = this.mediaElement;
    element.removeEventListener('loadedmetadata', this.handleLoadedMetadata);
    element.removeEventListener('timeupdate', this.handleTimeUpdate);
    element.removeEventListener('play', this.handlePlaying);
    element.removeEventListener('playing', this.handlePlaying);
    element.removeEventListener('pause', this.handlePaused);
    element.removeEventListener('ended', this.handleEnded);
    element.removeEventListener('error', this.handleError);
    try {
      element.pause();
      element.removeAttribute('src');
      element.load();
    } catch {
      /* the element may already be detached */
    }
    this.listeners = [];
  }

  onEvent(listener: (event: EngineEvent) => void): void {
    this.listeners.push(listener);
  }
}

export type EngineFactory = (generation: number, options: EngineOptions) => PlaybackEngine;

export const domEngineFactory: EngineFactory = (generation, options) =>
  new MediaElementEngine(generation, options);
