import type {
  AmbientPalette,
  HarmonicSuggestion,
  LyricLine,
  SpatialMood,
  Track,
} from '../types/audio';

export interface ParsedCamelot {
  number: number; // 1..12
  letter: 'A' | 'B';
}

export function parseCamelotKey(key: string | null | undefined): ParsedCamelot | null {
  if (!key) return null;
  const match = key.trim().toUpperCase().match(/^(1[0-2]|[1-9])([AB])$/);
  if (!match) return null;
  return {
    number: Number(match[1]),
    letter: match[2] as 'A' | 'B',
  };
}

export function circularCamelotDistance(a: number, b: number): number {
  const diff = Math.abs(a - b) % 12;
  return Math.min(diff, 12 - diff);
}

export function computeHarmonicCompatibility(
  currentKey: string | null | undefined,
  candidateKey: string | null | undefined
): { score: number; label: string } {
  const a = parseCamelotKey(currentKey);
  const b = parseCamelotKey(candidateKey);
  if (!a || !b) {
    return { score: 0.4, label: 'Freeform Blend' };
  }

  const dist = circularCamelotDistance(a.number, b.number);

  if (a.number === b.number && a.letter === b.letter) {
    return { score: 1.0, label: 'Perfect Key Match' };
  }
  if (a.number === b.number && a.letter !== b.letter) {
    return { score: 0.92, label: 'Relative Key Shift' };
  }
  if (dist === 1 && a.letter === b.letter) {
    const step = (b.number - a.number + 12) % 12 === 1 ? '+1' : '-1';
    return { score: 0.9, label: `Harmonic ${step}` };
  }
  if (dist === 2 && a.letter === b.letter) {
    return { score: 0.72, label: 'Energy Lift' };
  }
  if (dist === 1 && a.letter !== b.letter) {
    return { score: 0.65, label: 'Modal Bridge' };
  }

  return { score: 0.35, label: 'Contrast Cut' };
}

export function computeTempoCompatibility(
  currentBpm: number | null | undefined,
  candidateBpm: number | null | undefined
): { score: number; delta: number } {
  if (
    currentBpm === null ||
    currentBpm === undefined ||
    candidateBpm === null ||
    candidateBpm === undefined ||
    currentBpm <= 0 ||
    candidateBpm <= 0
  ) {
    return { score: 0.5, delta: 0 };
  }

  const directDelta = Math.abs(candidateBpm - currentBpm);
  const doubleDelta = Math.abs(candidateBpm * 2 - currentBpm);
  const halfDelta = Math.abs(candidateBpm / 2 - currentBpm);
  const effectiveDelta = Math.min(directDelta, doubleDelta, halfDelta);

  const normalized = Math.max(0, 1 - effectiveDelta / 24);
  return {
    score: Number(normalized.toFixed(3)),
    delta: Math.round(candidateBpm - currentBpm),
  };
}

export function calculateBeatAlignedCrossfadeDuration(
  bpm: number | null | undefined,
  beats: number = 8
): number {
  const safeBpm = Math.max(60, Math.min(180, bpm && bpm > 0 ? bpm : 110));
  const seconds = (60 / safeBpm) * beats;
  return Number(Math.max(2.0, Math.min(6.5, seconds)).toFixed(2));
}

/** Scores one candidate against the current track. Unknown values contribute
 * neutral weight — they are never treated as a real match or a real miss. */
export function scoreUpcomingTrack(
  currentTrack: Track,
  track: Track,
  moodFilter: SpatialMood | 'All' = 'All'
): HarmonicSuggestion {
  const harmonic = computeHarmonicCompatibility(currentTrack.camelotKey, track.camelotKey);
  const tempo = computeTempoCompatibility(currentTrack.bpm, track.bpm);
  const moodBonus = track.mood === currentTrack.mood ? 0.08 : 0;
  const totalScore = Number(
    Math.min(1, harmonic.score * 0.62 + tempo.score * 0.3 + moodBonus).toFixed(3)
  );
  const averageBpm =
    currentTrack.bpm !== null &&
    track.bpm !== null &&
    currentTrack.bpm > 0 &&
    track.bpm > 0
      ? (currentTrack.bpm + track.bpm) / 2
      : 0;

  return {
    track,
    harmonicScore: harmonic.score,
    tempoScore: tempo.score,
    totalScore,
    compatibilityLabel: harmonic.label,
    bpmDelta: tempo.delta,
    recommendedCrossfadeSec: calculateBeatAlignedCrossfadeDuration(averageBpm, 8),
  };
}

function candidateFilter(
  currentTrack: Track,
  catalog: Track[],
  moodFilter: SpatialMood | 'All'
): Track[] {
  return catalog.filter(
    (t) => t.id !== currentTrack.id && (moodFilter === 'All' || t.mood === moodFilter)
  );
}

/** The single best candidate in one pass — no full sort, O(n). */
export function pickBestUpcomingTrack(
  currentTrack: Track,
  catalog: Track[],
  moodFilter: SpatialMood | 'All' = 'All'
): HarmonicSuggestion | null {
  let best: HarmonicSuggestion | null = null;
  const candidates = candidateFilter(currentTrack, catalog, moodFilter);
  for (const track of candidates) {
    const suggestion = scoreUpcomingTrack(currentTrack, track, moodFilter);
    // Strictly greater keeps the earliest of equals — the same order a stable
    // full sort would produce.
    if (best === null || suggestion.totalScore > best.totalScore) best = suggestion;
  }
  return best;
}

/** Stable partial top-k: identical ordering to a full sort, O(n·k). */
export function rankUpcomingTracksLimited(
  currentTrack: Track,
  catalog: Track[],
  moodFilter: SpatialMood | 'All' = 'All',
  limit: number = 8
): HarmonicSuggestion[] {
  if (limit <= 0) return [];
  const top: HarmonicSuggestion[] = [];
  const candidates = candidateFilter(currentTrack, catalog, moodFilter);
  for (const track of candidates) {
    const suggestion = scoreUpcomingTrack(currentTrack, track, moodFilter);
    let position = top.length;
    while (position > 0 && top[position - 1].totalScore < suggestion.totalScore) {
      position -= 1;
    }
    if (position < limit) {
      top.splice(position, 0, suggestion);
      if (top.length > limit) top.pop();
    }
  }
  return top;
}

export function rankUpcomingTracks(
  currentTrack: Track,
  catalog: Track[],
  moodFilter: SpatialMood | 'All' = 'All'
): HarmonicSuggestion[] {
  return candidateFilter(currentTrack, catalog, moodFilter)
    .map((track) => scoreUpcomingTrack(currentTrack, track, moodFilter))
    .sort((a, b) => b.totalScore - a.totalScore);
}

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function findActiveLyricIndex(lyrics: LyricLine[], currentTime: number): number {
  if (!lyrics.length) return -1;
  let active = -1;
  for (let i = 0; i < lyrics.length; i++) {
    if (currentTime >= lyrics[i].time) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hslToCss(h: number, s: number, l: number, alpha = 1): string {
  const hd = Math.round(((h % 360) + 360) % 360);
  const sp = Math.round(Math.max(0, Math.min(1, s)) * 100);
  const lp = Math.round(Math.max(0, Math.min(1, l)) * 100);
  return alpha < 1
    ? `hsla(${hd}, ${sp}%, ${lp}%, ${alpha})`
    : `hsl(${hd}, ${sp}%, ${lp}%)`;
}

/**
 * Pure pixel buffer analyzer that extracts deep spatial ambient colors
 * suitable for dark glassmorphic backdrops (ensuring rich chroma without
 * washing out white foreground text).
 */
export function extractPaletteFromPixels(
  rgbaData: Uint8ClampedArray | number[],
  fallback: AmbientPalette
): AmbientPalette {
  if (!rgbaData || rgbaData.length < 4) return fallback;

  const buckets = new Map<
    number,
    { weight: number; rSum: number; gSum: number; bSum: number }
  >();

  for (let i = 0; i + 3 < rgbaData.length; i += 4) {
    const a = rgbaData[i + 3];
    if (a < 128) continue;
    const r = rgbaData[i];
    const g = rgbaData[i + 1];
    const b = rgbaData[i + 2];
    const [h, s, l] = rgbToHsl(r, g, b);

    // Favor mid-luminance saturated pixels; avoid pure black/white dominating
    if (l < 0.08 || l > 0.92) continue;
    const hueBucket = Math.floor(h / 24);
    const weight = 0.25 + s * 2.2 * (1 - Math.abs(l - 0.5));
    const entry = buckets.get(hueBucket) ?? {
      weight: 0,
      rSum: 0,
      gSum: 0,
      bSum: 0,
    };
    entry.weight += weight;
    entry.rSum += r * weight;
    entry.gSum += g * weight;
    entry.bSum += b * weight;
    buckets.set(hueBucket, entry);
  }

  if (buckets.size === 0) return fallback;

  const sorted = [...buckets.values()].sort((a, b) => b.weight - a.weight);
  const top = sorted[0];
  const second = sorted[1] ?? sorted[0];

  const [h1, s1, l1] = rgbToHsl(
    top.rSum / top.weight,
    top.gSum / top.weight,
    top.bSum / top.weight
  );
  const [h2, s2, l2] = rgbToHsl(
    second.rSum / second.weight,
    second.gSum / second.weight,
    second.bSum / second.weight
  );

  return {
    primary: hslToCss(h1, Math.min(0.72, Math.max(0.28, s1)), Math.min(0.28, Math.max(0.14, l1 * 0.55))),
    secondary: hslToCss(h2, Math.min(0.65, Math.max(0.22, s2)), Math.min(0.22, Math.max(0.1, l2 * 0.45))),
    accent: hslToCss(h1, Math.min(0.85, Math.max(0.45, s1 * 1.15)), 0.62),
    glow: hslToCss(h1, Math.min(0.85, Math.max(0.4, s1 * 1.1)), 0.54, 0.48),
  };
}
