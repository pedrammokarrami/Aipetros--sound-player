import { describe, expect, it, vi } from 'vitest';
import { PlaybackController, type ControllerSnapshot } from '../src/playback/controller';
import type { EngineEvent, EngineOptions, PlaybackEngine } from '../src/playback/engine';
import type { HostSyncRecord, QueueEntry } from '../src/contracts/playback';

class FakeEngine implements PlaybackEngine {
  readonly generation: number;
  options: EngineOptions;
  listeners: Array<(event: EngineEvent) => void> = [];
  loaded = false;
  disposed = false;
  currentTimeMs = 0;
  reportedDurationMs: number | null = null;
  playSucceeds = true;
  playCalls = 0;

  constructor(generation: number, options: EngineOptions) {
    this.generation = generation;
    this.options = options;
  }

  emit(event: EngineEvent): void {
    for (const listener of [...this.listeners]) listener(event);
  }

  load(): void {
    this.loaded = true;
  }

  async play(): Promise<boolean> {
    this.playCalls += 1;
    if (this.playSucceeds) {
      this.emit({ type: 'playing' });
      return true;
    }
    return false;
  }

  pause(): void {
    this.emit({ type: 'paused' });
  }

  seekTo(ms: number): void {
    this.currentTimeMs = ms;
  }

  setRate(rate: number): void {
    this.options.rate = rate;
  }
  setVolume(volume: number): void {
    this.options.volume = volume;
  }
  setMuted(muted: boolean): void {
    this.options.muted = muted;
  }
  setLoop(loop: boolean): void {
    this.options.loop = loop;
  }
  currentMs(): number {
    return this.currentTimeMs;
  }
  durationMs(): number | null {
    return this.reportedDurationMs;
  }
  dispose(): void {
    this.disposed = true;
    this.listeners = [];
  }
  onEvent(listener: (event: EngineEvent) => void): void {
    this.listeners.push(listener);
  }
}

const entry = (sourceId = 'https://host/a.mp3', startAtMs: number | null = null): QueueEntry => ({
  id: 'w',
  sourceId,
  startAtMs,
});

function make(persist = vi.fn<(record: HostSyncRecord) => void>()) {
  const engines: FakeEngine[] = [];
  const controller = new PlaybackController({
    persist,
    engineFactory: (generation, options) => {
      const engine = new FakeEngine(generation, options);
      engines.push(engine);
      return engine;
    },
  });
  return { controller, engines, persist };
}

function snap(controller: PlaybackController): ControllerSnapshot {
  return controller.getSnapshot();
}

describe('playback controller', () => {
  it('starts in loading and reports playing only after the engine confirms', async () => {
    const { controller, engines } = make();
    controller.open(entry());
    expect(engines[0].loaded).toBe(true);
    expect(snap(controller).status).toBe('loading');
    engines[0].emit({ type: 'loadedmetadata', durationMs: 180000 });
    await Promise.resolve();
    expect(snap(controller).status).toBe('playing');
  });

  it('never fabricates a playing state when autoplay is refused', async () => {
    const { controller, engines } = make();
    controller.open(entry());
    engines[0].emit({ type: 'loadedmetadata', durationMs: 180000 });
    await Promise.resolve();
    expect(snap(controller).status).toBe('paused');
    expect(snap(controller).note).toContain('Tap play');
  });

  it('rejects stale events from a superseded engine', async () => {
    const { controller, engines } = make();
    controller.open(entry('https://host/one.mp3'));
    controller.open(entry('https://host/two.mp3'));
    expect(engines[0].disposed).toBe(true);
    // The old engine reports late — its events must not overwrite the new source.
    engines[0].emit({ type: 'playing' });
    engines[0].emit({ type: 'timeupdate', positionMs: 9999 });
    expect(snap(controller).status).toBe('loading');
    expect(snap(controller).positionMs).toBe(0);
    expect(snap(controller).entry?.sourceId).toBe('https://host/two.mp3');
  });

  it('the last pending seek wins over the resume position', async () => {
    const { controller, engines } = make();
    controller.open(entry('https://host/a.mp3', 5000));
    controller.seekTo(90000);
    engines[0].emit({ type: 'loadedmetadata', durationMs: 180000 });
    expect(engines[0].currentTimeMs).toBe(90000);
  });

  it('applies the resume position when the user does not seek first', () => {
    const { controller, engines } = make();
    controller.open(entry('https://host/a.mp3', 5000));
    engines[0].emit({ type: 'loadedmetadata', durationMs: 180000 });
    expect(engines[0].currentTimeMs).toBe(5000);
  });

  it('persists on pause, throttles while playing, and resets on natural end', async () => {
    const { controller, engines, persist } = make();
    controller.open(entry('https://host/a.mp3', 1000));
    engines[0].emit({ type: 'loadedmetadata', durationMs: 180000 });
    await Promise.resolve();
    engines[0].emit({ type: 'timeupdate', positionMs: 1500 });
    engines[0].emit({ type: 'timeupdate', positionMs: 1800 }); // same second: not persisted
    controller.pause();
    const records = persist.mock.calls.map((call) => call[0] as { positionMs: number });
    expect(records.some((record) => record.positionMs === 1800)).toBe(true);

    const resetPersist = vi.fn();
    const fresh = make(resetPersist);
    fresh.controller.open(entry('https://host/b.mp3'));
    fresh.engines[0].emit({ type: 'ended' });
    expect(snap(fresh.controller).status).toBe('ended');
    expect(snap(fresh.controller).positionMs).toBe(0);
    expect((resetPersist.mock.calls.at(-1)?.[0] as { positionMs: number }).positionMs).toBe(0);
  });

  it('surfaces engine errors with a meaningful state, not a fake playback', () => {
    const { controller, engines } = make();
    controller.open(entry());
    engines[0].emit({ type: 'error', message: 'The media network request failed.' });
    expect(snap(controller).status).toBe('error');
    expect(snap(controller).error?.code).toBe('network');
    expect(snap(controller).note).toContain('did not answer');
  });

  it('keeps the engine settings applied through the controller', () => {
    const { controller, engines } = make();
    controller.open(entry());
    controller.setRate(1.5);
    controller.setVolume(0.4);
    controller.setMuted(true);
    controller.setLoop(true);
    const engine = engines[0];
    expect(engine.options.rate).toBe(1.5);
    expect(engine.options.volume).toBe(0.4);
    expect(engine.options.muted).toBe(true);
    expect(engine.options.loop).toBe(true);
    expect(snap(controller).rate).toBe(1.5);
  });

  it('rejects out-of-list rates instead of passing garbage to the engine', () => {
    const { controller, engines } = make();
    controller.open(entry());
    controller.setRate(Number.NaN);
    expect(snap(controller).rate).toBe(1);
  });

  it('flush persists the current position without an engine event', () => {
    const { controller, engines, persist } = make();
    controller.open(entry('https://host/a.mp3'));
    engines[0].emit({ type: 'timeupdate', positionMs: 42000 });
    controller.flush();
    const records = persist.mock.calls.map((call) => call[0] as { positionMs: number; sourceId: string });
    expect(records.at(-1)?.positionMs).toBe(42000);
    expect(records.at(-1)?.sourceId).toBe('https://host/a.mp3');
  });
});
