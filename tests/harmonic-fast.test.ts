import { describe, expect, it } from 'vitest';
import {
  pickBestUpcomingTrack,
  rankUpcomingTracks,
  rankUpcomingTracksLimited,
  scoreUpcomingTrack,
} from '../src/utils/harmonicMix';
import type { Track } from '../src/types/audio';

// Deterministic pseudo-random dataset so every run compares the same catalog.
function makeCatalog(count: number): Track[] {
  let seed = 42;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const moods = ['Luminous', 'Deep Focus', 'Ethereal', 'Euphoric', 'Atmospheric'] as const;
  const out: Track[] = [];
  for (let i = 0; i < count; i += 1) {
    out.push({
      id: `track-${i}`,
      title: `Track ${i}`,
      artist: 'Seed',
      album: 'Bench',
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
  return out;
}

const current = makeCatalog(1)[0];

describe('fast harmonic ranking (ticket f16545a4)', () => {
  it('pickBest equals the first entry of a full stable sort', () => {
    const catalog = makeCatalog(500);
    const full = rankUpcomingTracks(current, catalog, 'All');
    const best = pickBestUpcomingTrack(current, catalog, 'All');
    expect(best?.track.id).toBe(full[0]?.track.id);
    expect(best?.totalScore).toBe(full[0]?.totalScore);
  });

  it('limited top-k matches the head of the full sort, ties included', () => {
    const catalog = makeCatalog(500);
    const full = rankUpcomingTracks(current, catalog, 'All');
    const limited = rankUpcomingTracksLimited(current, catalog, 'All', 8);
    expect(limited.length).toBe(8);
    for (let i = 0; i < 8; i += 1) {
      expect(limited[i].track.id).toBe(full[i].track.id);
      expect(limited[i].totalScore).toBe(full[i].totalScore);
    }
  });

  it('unknown bpm/key never produce NaN and count as neutral', () => {
    const unknown: Track = {
      ...current,
      id: 'unknown-1',
      bpm: null,
      camelotKey: null,
    };
    const suggestion = scoreUpcomingTrack(current, unknown, 'All');
    expect(Number.isFinite(suggestion.totalScore)).toBe(true);
    expect(suggestion.compatibilityLabel).toBe('Freeform Blend');
    expect(suggestion.recommendedCrossfadeSec).toBeGreaterThan(0);
  });

  it('respects the mood filter and excludes the current track', () => {
    const catalog = makeCatalog(200);
    const mood = current.mood;
    const ranked = rankUpcomingTracks(current, catalog, mood);
    expect(ranked.every((s) => s.track.id !== current.id)).toBe(true);
    expect(ranked.every((s) => s.track.mood === mood)).toBe(true);
    const limited = rankUpcomingTracksLimited(current, catalog, mood, 10);
    expect(limited.every((s) => s.track.mood === mood)).toBe(true);
  });
});
