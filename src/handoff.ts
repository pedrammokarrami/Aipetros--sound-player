// What PETROS -ART hands to the sound player when a track is played.
//
// The page writes one small record into this origin's localStorage just before
// it opens ./audio/ (and the same record can be passed as URL parameters), so
// the player opens on the very track that was pressed: its stream, its name,
// its artwork, the second to start from and the translated lines that were
// prepared. The UI on top is the Aether Spatial Audio canvas; the handoff is
// the part that ties it back to PETROS -ART.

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

/** The playback this page was opened for, from the URL when given, else the handoff. */
export function readHandoff(): Handoff | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const src = params.get('src') || '';
    if (/^https?:\/\//.test(src)) {
      const startAt = Number(params.get('t') || 0);
      const handoff: Handoff = {
        kind: params.get('kind') === 'video' ? 'video' : 'audio',
        src,
        title: params.get('title') || undefined,
        subtitle: params.get('subtitle') || undefined,
        poster: params.get('poster') || undefined,
        workId: params.get('work') || undefined,
        startAt: Number.isFinite(startAt) && startAt > 0 ? startAt : undefined,
      };
      try {
        const stored = localStorage.getItem(HANDOFF_KEY);
        if (stored) {
          const parsed = JSON.parse(stored) as Handoff;
          if (parsed && parsed.src === src) handoff.cues = cleanCues(parsed.cues);
        }
      } catch {
        /* the URL is enough to play the track */
      }
      return handoff;
    }
  } catch {
    /* the address bar is not readable here */
  }

  try {
    const raw = localStorage.getItem(HANDOFF_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Handoff;
    if (!parsed || typeof parsed !== 'object') return null;
    const src = String(parsed.src || '');
    if (!/^https?:\/\//.test(src)) return null;
    return {
      ...parsed,
      src,
      cues: cleanCues(parsed.cues),
    };
  } catch {
    return null;
  }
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
