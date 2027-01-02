// Benchmark evidence for the harmonic ranking (ticket f16545a4).
// CI records these timings in the job log at 1k / 50k / 100k tracks; the Rust
// batch comparison in an independent experiment is only justified if the
// optimized JS below is still the bottleneck.

import { describe, expect, it } from 'vitest';
import {
  pickBestUpcomingTrack,
  rankUpcomingTracks,
  rankUpcomingTracksLimited,
} from '../src/utils/harmonicMix';
import type { Track } from '../src/types/audio';

function makeCatalog(count: number): Track[] {
  let seed = 7;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const moods = ['Luminous', 'Deep Focus', 'Ethereal', 'Euphoric', 'Atmospheric'] as const;
  const catalog: Track[] = [];
  for (let i = 0; i < count; i += 1) {
    catalog.push({
      id: `t${i}`,
      title: `T${i}`,
      artist: 'S',
      album: 'B',
      duration: 200,
      bpm: rand() < 0.15 ? null : Math.round(70 + rand() * 80),
      camelotKey: rand() < 0.15 ? null : `${1 + Math.floor(rand() * 12)}${rand() < 0.5 ? 'A' : 'B'}`,
      musicalKey: '—',
      mood: moods[Math.floor(rand() * moods.length)],
      coverUrl: '',
      fallbackPalette: {
        primary: 'hsl(220 50% 18%)',
        secondary: 'hsl(240 40% 12%)',
        accent: 'hsl(210 75% 62%)',
        glow: 'hsla(210 75% 54% / 0.48)',
      },
      synth: {
        rootHz: 110,
        scaleIntervals: [0, 3, 7],
        padWaveform: 'sine',
        arpWaveform: 'triangle',
        filterCutoffHz: 1200,
        pulseIntensity: 0.4,
      },
      lyrics: [],
    });
  }
  return catalog;
}

function measure(fn: () => void, runs = 3): number {
  let best = Number.POSITIVE_INFINITY;
  for (let run = 0; run < runs; run += 1) {
    const start = performance.now();
    fn();
    best = Math.min(best, performance.now() - start);
  }
  return Number(best.toFixed(2));
}

describe('harmonic ranking benchmark', () => {
  it('measures full rank vs best-pick vs top-k at 1k, 50k and 100k tracks', () => {
    const results: Array<Record<string, number | string>> = [];
    const current: Track = { ...makeCatalog(1)[0], id: 'current' };

    for (const size of [1000, 50000, 100000]) {
      const catalog = makeCatalog(size);
      // Warm up JIT paths once.
      pickBestUpcomingTrack(current, catalog, 'All');

      const fullMs = measure(() => rankUpcomingTracks(current, catalog, 'All'), size >= 50000 ? 1 : 3);
      const bestMs = measure(() => pickBestUpcomingTrack(current, catalog, 'All'));
      const topKMs = measure(() => rankUpcomingTracksLimited(current, catalog, 'All', 8));

      results.push({
        catalog: size,
        fullRankMs: fullMs,
        bestPickMs: bestMs,
        topKMs,
      });
    }

    // Evidence goes straight into the CI log.
    // eslint-disable-next-line no-console
    console.log('HARMONIC_BENCH ' + JSON.stringify(results));

    // Sanity: the optimized paths must not be slower than the full sort.
    for (const row of results) {
      expect(row.bestPickMs as number).toBeLessThanOrEqual(row.fullRankMs as number * 1.1);
      expect(row.topKMs as number).toBeLessThanOrEqual(row.fullRankMs as number * 1.1);
    }
  }, 60000);
});
