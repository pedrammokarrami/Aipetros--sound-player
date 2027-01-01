import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBeatAlignedCrossfadeDuration,
  circularCamelotDistance,
  computeHarmonicCompatibility,
  computeTempoCompatibility,
  extractPaletteFromPixels,
  findActiveLyricIndex,
  formatTimecode,
  parseCamelotKey,
  rankUpcomingTracks,
} from './harmonicMix';
import type { AmbientPalette, Track } from '../types/audio';

const FALLBACK_PALETTE: AmbientPalette = {
  primary: 'hsl(220, 50%, 18%)',
  secondary: 'hsl(240, 40%, 12%)',
  accent: 'hsl(210, 75%, 62%)',
  glow: 'hsla(210, 75%, 54%, 0.48)',
};

function makeTrack(
  id: string,
  camelotKey: string,
  bpm: number,
  mood: Track['mood']
): Track {
  return {
    id,
    title: id,
    artist: 'Artist',
    album: 'Album',
    duration: 180,
    bpm,
    camelotKey,
    musicalKey: 'A minor',
    mood,
    coverUrl: '',
    fallbackPalette: FALLBACK_PALETTE,
    synth: {
      rootHz: 110,
      scaleIntervals: [0, 3, 7, 10],
      padWaveform: 'sine',
      arpWaveform: 'triangle',
      filterCutoffHz: 1200,
      pulseIntensity: 0.6,
    },
    lyrics: [],
  };
}

test('parseCamelotKey handles valid and wrap-around keys', () => {
  assert.deepEqual(parseCamelotKey('8A'), { number: 8, letter: 'A' });
  assert.deepEqual(parseCamelotKey('12b'), { number: 12, letter: 'B' });
  assert.equal(parseCamelotKey('13A'), null);
  assert.equal(parseCamelotKey('0B'), null);
  assert.equal(circularCamelotDistance(12, 1), 1);
  assert.equal(circularCamelotDistance(1, 11), 2);
});

test('computeHarmonicCompatibility scores Camelot wheel relationships accurately', () => {
  assert.equal(computeHarmonicCompatibility('8A', '8A').score, 1.0);
  assert.equal(computeHarmonicCompatibility('8A', '8B').label, 'Relative Key Shift');
  assert.equal(computeHarmonicCompatibility('12A', '1A').label, 'Harmonic +1');
  assert.equal(computeHarmonicCompatibility('1A', '12A').label, 'Harmonic -1');
  assert.ok(
    computeHarmonicCompatibility('8A', '9A').score >
      computeHarmonicCompatibility('8A', '3B').score
  );
});

test('computeTempoCompatibility rewards close BPM and half/double time', () => {
  const close = computeTempoCompatibility(120, 122);
  const far = computeTempoCompatibility(120, 138);
  const halfTime = computeTempoCompatibility(120, 60);
  assert.ok(close.score > far.score);
  assert.equal(halfTime.score, 1);
});

test('rankUpcomingTracks filters by mood and orders best harmonic match first', () => {
  const current = makeTrack('current', '8A', 120, 'Luminous');
  const perfect = makeTrack('perfect', '9A', 121, 'Luminous');
  const clash = makeTrack('clash', '3B', 142, 'Euphoric');
  const differentMood = makeTrack('other', '8B', 119, 'Ethereal');

  const rankedAll = rankUpcomingTracks(current, [current, clash, differentMood, perfect]);
  assert.equal(rankedAll.length, 3);
  assert.equal(rankedAll[0].track.id, 'perfect');
  assert.equal(rankedAll[2].track.id, 'clash');

  const rankedEthereal = rankUpcomingTracks(
    current,
    [current, clash, differentMood, perfect],
    'Ethereal'
  );
  assert.equal(rankedEthereal.length, 1);
  assert.equal(rankedEthereal[0].track.id, 'differentMood'.replace('differentMood', 'other'));
});

test('calculateBeatAlignedCrossfadeDuration stays within musical bounds', () => {
  const dur120 = calculateBeatAlignedCrossfadeDuration(120, 8);
  assert.equal(dur120, 4);
  assert.ok(calculateBeatAlignedCrossfadeDuration(60, 8) <= 6.5);
  assert.ok(calculateBeatAlignedCrossfadeDuration(180, 4) >= 2.0);
});

test('formatTimecode and findActiveLyricIndex work deterministically', () => {
  assert.equal(formatTimecode(0), '0:00');
  assert.equal(formatTimecode(65.9), '1:05');
  assert.equal(formatTimecode(-4), '0:00');

  const lyrics = [
    { time: 0, text: 'First line' },
    { time: 12, text: 'Second line' },
    { time: 24, text: 'Third line' },
  ];
  assert.equal(findActiveLyricIndex(lyrics, 0), 0);
  assert.equal(findActiveLyricIndex(lyrics, 15.2), 1);
  assert.equal(findActiveLyricIndex(lyrics, 30), 2);
});

test('extractPaletteFromPixels extracts saturated chroma and handles empty buffers', () => {
  assert.deepEqual(extractPaletteFromPixels([], FALLBACK_PALETTE), FALLBACK_PALETTE);

  // Rich cobalt blue & warm amber pixels
  const pixels = new Uint8ClampedArray([
    30, 90, 210, 255,
    35, 95, 215, 255,
    32, 92, 205, 255,
    215, 140, 45, 255,
  ]);
  const extracted = extractPaletteFromPixels(pixels, FALLBACK_PALETTE);
  assert.ok(extracted.primary.startsWith('hsl('));
  assert.ok(extracted.glow.startsWith('hsla('));
  assert.notEqual(extracted.primary, FALLBACK_PALETTE.primary);
});
