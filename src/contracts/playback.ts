// Shared playback contract — the single source of truth for every platform family.
//
// Canonical time is INTEGER MILLISECONDS. Seconds exist only at the platform
// boundary (the web handoff record and HTML media element APIs); conversion
// happens only through toMs()/toSeconds() and never inside domain logic.

export const MS_PER_SECOND = 1000;
/** One day is far beyond any legitimate track; anything larger is treated as corrupt. */
export const MAX_TIME_MS = 24 * 60 * 60 * MS_PER_SECOND;

export type WorkId = string;
export type SourceId = string;
export type SessionId = string;

export type PlaybackCommand =
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'seek'; positionMs: number }
  | { type: 'setRate'; rate: number }
  | { type: 'setVolume'; volume: number }
  | { type: 'setMuted'; muted: boolean }
  | { type: 'setLoop'; loop: boolean };

export type PlaybackStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'error';

export type PlaybackErrorCode =
  | 'invalid_source'
  | 'unsupported'
  | 'network'
  | 'interrupted'
  | 'unknown';

export interface PlaybackError {
  code: PlaybackErrorCode;
  message: string;
  sourceId?: SourceId;
}

export interface PlaybackPosition {
  positionMs: number;
  /** null while the engine has not reported a duration yet. */
  durationMs: number | null;
}

export interface SubtitleCue {
  startMs: number;
  endMs: number;
  text: string;
  translated?: string;
}

export interface QueueEntry {
  id: string;
  sourceId: SourceId;
  workId?: WorkId;
  title?: string;
  subtitle?: string;
  poster?: string;
  /** Where playback should start; null means the beginning. */
  startAtMs: number | null;
}

/** What the player writes back to the host (PETROS -ART) after each tick. */
export interface HostSyncRecord {
  workId?: WorkId;
  sourceId: SourceId;
  positionMs: number;
  durationMs: number | null;
  savedAt: number;
}

export const ALLOWED_URL_SCHEMES = ['http:', 'https:'] as const;

/** True when `value` is a finite, non-negative, in-range millisecond quantity. */
export function isValidMs(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= MAX_TIME_MS;
}

/** Boundary conversion: seconds (host/web) → integer milliseconds. */
export function toMs(seconds: number | undefined | null): number | null {
  if (seconds === undefined || seconds === null) return null;
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  const ms = Math.round(seconds * MS_PER_SECOND);
  return ms <= MAX_TIME_MS ? ms : null;
}

/** Boundary conversion: milliseconds → seconds (host/web format). */
export function toSeconds(ms: number): number {
  if (!isValidMs(ms)) return 0;
  return Math.round(ms) / MS_PER_SECOND;
}

/**
 * Validate and normalise a user/host supplied source URL.
 * Only absolute http(s) URLs are accepted; everything else is an invalid source.
 */
export function parseSourceUrl(raw: string | undefined | null): URL | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (!(ALLOWED_URL_SCHEMES as readonly string[]).includes(url.protocol)) return null;
    return url;
  } catch {
    return null;
  }
}

export function validateCue(raw: unknown): SubtitleCue | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const startMs = toMs(typeof row.start === 'number' ? row.start : null);
  const endMs = toMs(typeof row.end === 'number' ? row.end : null);
  const text = String(row.text ?? '').trim();
  const translated = row.translated ? String(row.translated).trim() : undefined;
  if (!text || startMs === null || endMs === null || endMs <= startMs) return null;
  return { startMs, endMs, text, translated };
}

export function sanitizeCues(input: unknown, max = 800): SubtitleCue[] {
  if (!Array.isArray(input)) return [];
  const cues: SubtitleCue[] = [];
  for (const raw of input) {
    const cue = validateCue(raw);
    if (cue) cues.push(cue);
    if (cues.length >= max) break;
  }
  return cues;
}

export function newSessionId(): SessionId {
  const bytes =
    typeof crypto !== 'undefined' && 'getRandomValues' in crypto
      ? crypto.getRandomValues(new Uint8Array(8))
      : new Uint8Array(8).map((_, i) => (Date.now() >> i) & 0xff);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
