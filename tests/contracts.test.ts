import { describe, expect, it } from 'vitest';
import {
  isValidMs,
  newSessionId,
  parseSourceUrl,
  sanitizeCues,
  toMs,
  toSeconds,
  validateCue,
} from '../src/contracts/playback';

describe('canonical time (integer milliseconds)', () => {
  it('accepts finite, non-negative, in-range values', () => {
    expect(isValidMs(0)).toBe(true);
    expect(isValidMs(42)).toBe(true);
    expect(isValidMs(24 * 60 * 60 * 1000)).toBe(true);
  });

  it('rejects negative, fractional-infinity, NaN and out-of-range values', () => {
    expect(isValidMs(-1)).toBe(false);
    expect(isValidMs(Number.NaN)).toBe(false);
    expect(isValidMs(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isValidMs(24 * 60 * 60 * 1000 + 1)).toBe(false);
    expect(isValidMs('42')).toBe(false);
  });

  it('converts seconds to ms only at the boundary, rounding to integers', () => {
    expect(toMs(42)).toBe(42000);
    expect(toMs(1.2345)).toBe(1235);
    expect(toMs(0)).toBeNull();
    expect(toMs(-5)).toBeNull();
    expect(toMs(Number.NaN)).toBeNull();
    expect(toMs(Number.POSITIVE_INFINITY)).toBeNull();
    expect(toMs(undefined)).toBeNull();
  });

  it('round-trips seconds through ms without drift beyond rounding', () => {
    for (const seconds of [1, 17.97, 42.5, 3600]) {
      expect(toSeconds(toMs(seconds) as number)).toBeCloseTo(seconds, 2);
    }
  });

  it('zeroes out invalid ms in toSeconds instead of throwing', () => {
    expect(toSeconds(-3)).toBe(0);
    expect(toSeconds(Number.NaN)).toBe(0);
  });
});

describe('source URL validation', () => {
  it('accepts absolute http(s) URLs', () => {
    expect(parseSourceUrl('https://host/track.mp3')?.href).toBe('https://host/track.mp3');
    expect(parseSourceUrl('http://host/track.mp3')).not.toBeNull();
  });

  it('rejects non-http schemes, relative paths and garbage', () => {
    expect(parseSourceUrl('javascript:alert(1)')).toBeNull();
    expect(parseSourceUrl('data:text/html,hi')).toBeNull();
    expect(parseSourceUrl('file:///etc/hosts')).toBeNull();
    expect(parseSourceUrl('/relative/track.mp3')).toBeNull();
    expect(parseSourceUrl('')).toBeNull();
    expect(parseSourceUrl(null)).toBeNull();
  });
});

describe('subtitle cues', () => {
  it('validates and converts cue timings to ms', () => {
    expect(validateCue({ start: 1, end: 2.5, text: 'hi' })).toEqual({
      startMs: 1000,
      endMs: 2500,
      text: 'hi',
    });
  });

  it('rejects empty text, inverted or invalid ranges', () => {
    expect(validateCue({ start: 1, end: 2.5, text: '  ' })).toBeNull();
    expect(validateCue({ start: 3, end: 2.5, text: 'x' })).toBeNull();
    expect(validateCue({ start: 'a', end: 2.5, text: 'x' })).toBeNull();
    expect(validateCue(null)).toBeNull();
  });

  it('sanitizes lists and caps the number of cues', () => {
    const many = Array.from({ length: 1000 }, (_, i) => ({ start: i, end: i + 0.5, text: `line ${i}` }));
    const cues = sanitizeCues(many);
    expect(cues.length).toBe(800);
    expect(cues[0].startMs).toBe(0);
  });
});

describe('session identity', () => {
  it('produces distinct hex ids', () => {
    expect(newSessionId()).not.toBe(newSessionId());
    expect(newSessionId()).toMatch(/^[0-9a-f]{16}$/);
  });
});
