export type SpatialMood = 'Luminous' | 'Deep Focus' | 'Ethereal' | 'Euphoric' | 'Atmospheric';

export type EqPresetId = 'flat' | 'warm-spatial' | 'deep-sub' | 'vocal-air';

export type ActiveOverlay = 'none' | 'ai-dj' | 'lyrics' | 'settings' | 'gestures';

export interface AmbientPalette {
  primary: string;
  secondary: string;
  accent: string;
  glow: string;
}

export interface LyricLine {
  time: number;
  text: string;
}

export interface SynthProfile {
  rootHz: number;
  scaleIntervals: number[];
  padWaveform: OscillatorType;
  arpWaveform: OscillatorType;
  filterCutoffHz: number;
  pulseIntensity: number;
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  /** Null when the real tempo is unknown (never guess — UI shows “—”). */
  bpm: number | null;
  camelotKey: string | null;
  musicalKey: string;
  mood: SpatialMood;
  coverUrl: string;
  fallbackPalette: AmbientPalette;
  synth: SynthProfile;
  lyrics: LyricLine[];
  isCustomUpload?: boolean;
  objectUrl?: string;
}

export interface HarmonicSuggestion {
  track: Track;
  harmonicScore: number;
  tempoScore: number;
  totalScore: number;
  compatibilityLabel: string;
  bpmDelta: number;
  recommendedCrossfadeSec: number;
}

export interface AudioMetrics {
  bass: number;
  mid: number;
  treble: number;
  energy: number;
  bins: Uint8Array;
}

export interface EqPresetConfig {
  id: EqPresetId;
  label: string;
  description: string;
  lowGainDb: number;
  midGainDb: number;
  highGainDb: number;
}
