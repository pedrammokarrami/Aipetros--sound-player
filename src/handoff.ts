// What PETROS -ART hands to the sound player when a track is played.
//
// The page writes one small record into this origin's localStorage just before
// it opens ./audio/ (and the same record can be passed as URL parameters), so
// the player opens on the very track that was pressed: its stream, its name, its
// artwork, the second to start from and the translated lines that were prepared.
//
// Time format: this record is the HOST boundary, so it speaks seconds (rounded,
// finite, positive). Milliseconds exist only inside the player's contracts —
// conversion happens in one direction at each edge, never mixed internally.

import { parseSourceUrl } from './contracts/playback';

export const HANDOFF_KEY = 'petros-art.playback.v1';

export interface HandoffCue {
  start: number;
  end: number;
  text: string;
  translated?: string;
}

export interface Handoff {
  kind: 'video' | 'audio';
  src: string;
  embed?: boolean;
  workId?: string;
  title?: string;
  subtitle?: string;
  poster?: string;
  startAt?: number;
  /** Declared here as of the contract fix; written by savePosition, read by hosts. */
  durationSec?: number;
  cues?: HandoffCue[];
  at?: number;
}

function cleanCues(input: unknown): HandoffCue[] {
  if (!Array.isArray(input)) return [];
  const cues: HandoffCue[] = [];
  for (const one of input) {
    if (!one || typeof one !== 'object') continue;
    const row = one as Record<string, unknown>;
    const start = Number(row.start);
    const end = Number(row.end);
    const text = String(row.text || '').trim();
    const translated = row.translated ? String(row.translated).trim() : undefined;
    if (!text || !Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    cues.push({ start, end, text, translated });
    if (cues.length >= 800) break;
  }
  return cues;
}

function writeHandoff(handoff: Handoff): void {
  try {
    localStorage.setItem(HANDOFF_KEY, JSON.stringify(handoff));
  } catch {
    /* the position is not stored on a private page */
  }
}

/** The playback this page was opened for, from the URL when given, else the handoff. */
export function readHandoff(): Handoff | null {
  let stored: Handoff | null = null;
  try {
    const raw = localStorage.getItem(HANDOFF_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Handoff;
      if (parsed && typeof parsed === 'object' && /^https?:\/\//.test(String(parsed.src || ''))) {
        stored = { ...parsed, cues: cleanCues(parsed.cues) };
      }
    }
  } catch {
    stored = null;
  }

  try {
    const params = new URLSearchParams(window.location.search);
    const src = params.get('src') || '';
    const url = parseSourceUrl(src);
    if (url) {
      const startAt = Number(params.get('t') || 0);
      const startAtValid = Number.isFinite(startAt) && startAt > 0 ? Math.round(startAt) : undefined;
      // URL handoff: reconcile with any stored record for the SAME source, then
      // persist the result so savePosition has a record to update (resume works
      // for plain links too, not only for handoffs written by PETROS -ART).
      if (stored && stored.src === url.href) {
        const merged: Handoff = {
          ...stored,
          kind: params.get('kind') === 'video' ? 'video' : 'audio',
          title: params.get('title') || stored.title,
          subtitle: params.get('subtitle') || stored.subtitle,
          poster: params.get('poster') || stored.poster,
          workId: params.get('work') || stored.workId,
          startAt: startAtValid ?? stored.startAt,
        };
        writeHandoff(merged);
        return merged;
      }
      const urlOnly: Handoff = {
        kind: params.get('kind') === 'video' ? 'video' : 'audio',
        src: url.href,
        title: params.get('title') || undefined,
        subtitle: params.get('subtitle') || undefined,
        poster: params.get('poster') || undefined,
        workId: params.get('work') || undefined,
        startAt: startAtValid,
        cues: stored && stored.src === url.href ? stored.cues : [],
      };
      writeHandoff(urlOnly);
      return urlOnly;
    }
  } catch {
    /* the address bar is not readable here */
  }

  return stored;
}

/** The player writes where the track has reached, so PETROS -ART resumes from there. */
export function savePosition(src: string, seconds: number, durationSec?: number): void {
  try {
    const raw = localStorage.getItem(HANDOFF_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Handoff;
    if (!parsed || parsed.src !== src) return;
    parsed.startAt = Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds) : 0;
    if (durationSec && Number.isFinite(durationSec) && durationSec > 0) {
      parsed.durationSec = Math.round(durationSec);
    }
    parsed.at = Date.now();
    localStorage.setItem(HANDOFF_KEY, JSON.stringify(parsed));
  } catch {
    /* the position is not stored on a private page */
  }
}

/** Back to the PETROS -ART page that opened this player. */
export function leavePlayer(): void {
  if (window.history.length > 1) {
    window.history.back();
    return;
  }
  window.location.href = '../';
}
