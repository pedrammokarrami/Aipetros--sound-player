// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { HANDOFF_KEY, readHandoff, savePosition, type Handoff } from '../src/handoff';

function setUrl(query: string): void {
  window.history.replaceState(null, '', `/${query}`);
}

function stored(): Handoff | null {
  const raw = localStorage.getItem(HANDOFF_KEY);
  return raw ? (JSON.parse(raw) as Handoff) : null;
}

beforeEach(() => {
  localStorage.clear();
  setUrl('');
});

describe('URL handoff (F-1 fix: the record must exist so resume works)', () => {
  it('persists a record for a plain link, so savePosition can update it', () => {
    setUrl('?src=https%3A%2F%2Fhost%2Ftrack.mp3&t=42&title=Track');
    const handoff = readHandoff();
    expect(handoff?.src).toBe('https://host/track.mp3');
    expect(handoff?.startAt).toBe(42);
    // The record now exists — the previously silent no-op is gone.
    savePosition('https://host/track.mp3', 87.4, 201.6);
    const record = stored();
    expect(record?.startAt).toBe(87);
    expect(record?.durationSec).toBe(202);
  });

  it('keeps cues from a stored record of the same source', () => {
    localStorage.setItem(
      HANDOFF_KEY,
      JSON.stringify({
        kind: 'audio',
        src: 'https://host/track.mp3',
        workId: 'w1',
        cues: [{ start: 1, end: 2, text: 'line', translated: 'خط' }],
      })
    );
    setUrl('?src=https%3A%2F%2Fhost%2Ftrack.mp3&t=5');
    const handoff = readHandoff();
    expect(handoff?.cues?.length).toBe(1);
    expect(handoff?.workId).toBe('w1');
    expect(handoff?.startAt).toBe(5);
  });

  it('an explicit URL timestamp wins over the stored position', () => {
    localStorage.setItem(
      HANDOFF_KEY,
      JSON.stringify({ kind: 'audio', src: 'https://host/track.mp3', startAt: 120 })
    );
    setUrl('?src=https%3A%2F%2Fhost%2Ftrack.mp3&t=7');
    expect(readHandoff()?.startAt).toBe(7);
  });

  it('does not overwrite a record for a different source', () => {
    localStorage.setItem(HANDOFF_KEY, JSON.stringify({ kind: 'audio', src: 'https://host/a.mp3', startAt: 9 }));
    setUrl('?src=https%3A%2F%2Fhost%2Fb.mp3');
    const handoff = readHandoff();
    expect(handoff?.src).toBe('https://host/b.mp3');
    expect(handoff?.cues).toEqual([]);
  });
});

describe('handoff validation', () => {
  it('rejects non-http sources and falls back to storage', () => {
    localStorage.setItem(HANDOFF_KEY, JSON.stringify({ kind: 'audio', src: 'https://host/a.mp3' }));
    setUrl('?src=javascript%3Aalert(1)');
    expect(readHandoff()?.src).toBe('https://host/a.mp3');

    setUrl('?src=data%3Atext%2Fplain%2Cx');
    expect(readHandoff()?.src).toBe('https://host/a.mp3');

    setUrl('?src=%2Frelative.mp3');
    expect(readHandoff()?.src).toBe('https://host/a.mp3');
  });

  it('ignores invalid and missing timestamps', () => {
    setUrl('?src=https%3A%2F%2Fhost%2Fa.mp3&t=-5');
    expect(readHandoff()?.startAt).toBeUndefined();
    setUrl('?src=https%3A%2F%2Fhost%2Fa.mp3&t=abc');
    expect(readHandoff()?.startAt).toBeUndefined();
    setUrl('?src=https%3A%2F%2Fhost%2Fa.mp3');
    expect(readHandoff()?.startAt).toBeUndefined();
    expect(readHandoff()?.src).toBe('https://host/a.mp3');
  });

  it('returns null with no URL source and no record', () => {
    expect(readHandoff()).toBeNull();
  });

  it('returns null for a corrupted record', () => {
    localStorage.setItem(HANDOFF_KEY, '{not json');
    setUrl('');
    expect(readHandoff()).toBeNull();
  });
});

describe('position persistence', () => {
  it('rounds the position and stamps the write', () => {
    setUrl('?src=https%3A%2F%2Fhost%2Fa.mp3');
    readHandoff();
    savePosition('https://host/a.mp3', 12.6, 200.4);
    const record = stored();
    expect(record?.startAt).toBe(13);
    expect(record?.durationSec).toBe(200);
    expect(typeof record?.at).toBe('number');
  });

  it('does nothing for an unknown source instead of corrupting the record', () => {
    setUrl('?src=https%3A%2F%2Fhost%2Fa.mp3');
    readHandoff();
    savePosition('https://host/other.mp3', 50);
    expect(stored()?.startAt).toBeUndefined();
  });

  it('keeps the record untouched when storage is unavailable', () => {
    setUrl('?src=https%3A%2F%2Fhost%2Fa.mp3');
    readHandoff();
    const original = localStorage.setItem;
    localStorage.setItem = () => {
      throw new Error('private mode');
    };
    expect(() => savePosition('https://host/a.mp3', 12)).not.toThrow();
    localStorage.setItem = original;
  });
});
