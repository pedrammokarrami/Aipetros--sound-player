import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { animate, useMotionValue } from 'framer-motion';
import { AudioEngine } from './audio/AudioEngine';
import { BottomLeftActions } from './components/BottomLeftActions';
import { swipeSpan } from './components/GestureLayer';
import { GestureGuideOverlay } from './components/GestureGuideOverlay';
import { GestureLayer } from './components/GestureLayer';
import { HarmonicQueueDrawer } from './components/HarmonicQueueDrawer';
import { LyricsTicker } from './components/LyricsTicker';
import { NowPlayingCanvas } from './components/NowPlayingCanvas';
import { RadialActionMenu } from './components/RadialActionMenu';
import { VolumeFaderControl } from './components/VolumeFaderControl';
import { SettingsDrawer } from './components/SettingsDrawer';
import { TopRightActions } from './components/TopRightActions';
import { INITIAL_TRACKS } from './data/tracks';
import type {
  ActiveOverlay,
  AmbientPalette,
  EqPresetId,
  HarmonicSuggestion,
  Track,
} from './types/audio';
import type { AudioMetadata } from './audio/metadata';
import { extractAmbientPalette } from './utils/colorExtractor';
import { pickBestUpcomingTrack } from './utils/harmonicMix';

const STORAGE_KEYS = {
  favorites: 'aether_favorites_v1',
  playlist: 'aether_playlist_v1',
  lowSpec: 'aether_low_spec_v1',
  eqPreset: 'aether_eq_preset_v1',
  volume: 'aether_volume_v1',
  haptics: 'aether_haptics_v1',
  hints: 'aether_hints_v1',
};

const LYRIC_TRANSLATION_CACHE_KEY = 'aether_lyric_translation_v1';
/** Petros AI gateway — OpenAI-compatible, keyless, CORS-open: every user's
 * browser calls it directly, no server needed (see petros-ai-api FRONTEND.md). */
const PETROS_AI_BASE_URL = 'https://aipetros.xyz/v1';
const PETROS_AI_MODEL = 'petros-auto';

/**
 * Translate all lyric lines in one Petros AI chat completion. The model is
 * asked for a strict JSON array so the lines stay aligned with the original.
 */
async function translateLinesWithPetros(texts: string[], langLabel: string): Promise<string[]> {
  const numbered = texts.map((text, index) => `${index + 1}. ${text}`).join('\n');
  const prompt =
    `Translate these song lyric lines into ${langLabel}. Keep the poetic tone. ` +
    'Reply ONLY with a JSON array of strings — the translated lines, same order, ' +
    'no numbering, no commentary.\n\n' +
    numbered;
  const response = await fetch(`${PETROS_AI_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer petros-open' },
    body: JSON.stringify({
      model: PETROS_AI_MODEL,
      messages: [{ role: 'user', content: prompt }],
      max_tokens: 2048,
    }),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    throw new Error(body?.error?.message ?? `Petros AI HTTP ${response.status}`);
  }
  const body = (await response.json()) as {
    choices?: Array<{ message?: { content?: unknown } }>;
  };
  const content = body.choices?.[0]?.message?.content;
  if (typeof content !== 'string') throw new Error('Petros AI returned no content');
  const start = content.indexOf('[');
  const end = content.lastIndexOf(']');
  if (start === -1 || end <= start) throw new Error('Petros AI reply was not a JSON list');
  const parsed: unknown = JSON.parse(content.slice(start, end + 1));
  if (!Array.isArray(parsed)) throw new Error('Petros AI reply was not a JSON list');
  return texts.map((text, index) =>
    typeof parsed[index] === 'string' && parsed[index] ? (parsed[index] as string) : text
  );
}

function readStoredJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [tracks, setTracks] = useState<Track[]>(INITIAL_TRACKS);
  const [currentTrackIndex, setCurrentTrackIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [swipeDirection, setSwipeDirection] = useState(1);

  const [radialMenuOpen, setRadialMenuOpen] = useState(false);
  const [activeOverlay, setActiveOverlay] = useState<ActiveOverlay>('none');

  const [favorites, setFavorites] = useState<string[]>(() =>
    readStoredJson<string[]>(STORAGE_KEYS.favorites, [])
  );
  const [playlistIds, setPlaylistIds] = useState<string[]>(() =>
    readStoredJson<string[]>(STORAGE_KEYS.playlist, [])
  );
  const [volume, setVolume] = useState<number>(() =>
    readStoredJson<number>(STORAGE_KEYS.volume, 0.78)
  );
  const [eqPreset, setEqPreset] = useState<EqPresetId>(() =>
    readStoredJson<EqPresetId>(STORAGE_KEYS.eqPreset, 'warm-spatial')
  );
  const [adaptiveBalance, setAdaptiveBalance] = useState(0.62);
  const [lowSpecMode, setLowSpecMode] = useState<boolean>(() =>
    readStoredJson<boolean>(STORAGE_KEYS.lowSpec, false)
  );
  const [hapticsEnabled, setHapticsEnabled] = useState<boolean>(() =>
    readStoredJson<boolean>(STORAGE_KEYS.haptics, true)
  );
  const [showHintsOnCanvas, setShowHintsOnCanvas] = useState<boolean>(() =>
    readStoredJson<boolean>(STORAGE_KEYS.hints, false)
  );

  const [autoMixEnabled, setAutoMixEnabled] = useState(true);
  const [isCrossfading, setIsCrossfading] = useState(false);
  const [hapticPulseCount, setHapticPulseCount] = useState(0);
  const [hapticIntensity, setHapticIntensity] = useState(0);

  const [translatedLyrics, setTranslatedLyrics] = useState<{
    lang: string;
    langLabel: string;
    lines: string[];
  } | null>(null);
  const [translationStatus, setTranslationStatus] = useState<{
    status: 'idle' | 'loading' | 'error' | 'done';
    done?: number;
    total?: number;
    message?: string;
  }>({ status: 'idle' });

  const currentTrack = tracks[currentTrackIndex] ?? tracks[0];
  const [palette, setPalette] = useState<AmbientPalette>(currentTrack.fallbackPalette);

  const audioEngineRef = useRef<AudioEngine | null>(null);
  if (!audioEngineRef.current) {
    audioEngineRef.current = new AudioEngine();
  }
  const audioEngine = audioEngineRef.current;

  const crossfadeLockRef = useRef(false);
  const currentTimeRef = useRef(0);
  currentTimeRef.current = currentTime;

  /** Shared swipe offset: written by gestures, read by the artwork stage. */
  const swipeX = useMotionValue(0);

  // Persist user preferences in localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(favorites));
      window.localStorage.setItem(STORAGE_KEYS.playlist, JSON.stringify(playlistIds));
      window.localStorage.setItem(STORAGE_KEYS.lowSpec, JSON.stringify(lowSpecMode));
      window.localStorage.setItem(STORAGE_KEYS.eqPreset, JSON.stringify(eqPreset));
      window.localStorage.setItem(STORAGE_KEYS.volume, JSON.stringify(volume));
      window.localStorage.setItem(STORAGE_KEYS.haptics, JSON.stringify(hapticsEnabled));
      window.localStorage.setItem(STORAGE_KEYS.hints, JSON.stringify(showHintsOnCanvas));
    } catch {
      // Ignore storage quota errors
    }
  }, [favorites, playlistIds, lowSpecMode, eqPreset, volume, hapticsEnabled, showHintsOnCanvas]);

  // Extract living ambient palette whenever active track changes
  useEffect(() => {
    let cancelled = false;
    setPalette(currentTrack.fallbackPalette);
    void extractAmbientPalette(currentTrack.coverUrl, currentTrack.fallbackPalette).then(
      (extracted) => {
        if (!cancelled) setPalette(extracted);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [currentTrack]);

  // A fresh track starts with its original lyrics again.
  useEffect(() => {
    setTranslatedLyrics(null);
    setTranslationStatus({ status: 'idle' });
  }, [currentTrack.id]);

  // Sync audio parameters to Web Audio Engine
  useEffect(() => {
    audioEngine.setVolume(volume);
  }, [audioEngine, volume]);

  useEffect(() => {
    audioEngine.applyEqPreset(eqPreset);
  }, [audioEngine, eqPreset]);

  useEffect(() => {
    audioEngine.applyAdaptiveBalance(adaptiveBalance);
  }, [audioEngine, adaptiveBalance]);

  // Dispose audio engine on unmount
  useEffect(() => {
    return () => {
      audioEngine.dispose();
    };
  }, [audioEngine]);

  const handleTogglePlay = useCallback(() => {
    if (isPlaying) {
      audioEngine.pause();
      setIsPlaying(false);
    } else {
      audioEngine.resume(currentTrack, currentTimeRef.current);
      setIsPlaying(true);
    }
  }, [audioEngine, currentTrack, isPlaying]);

  const switchTrackByIndex = useCallback(
    (nextIndex: number, direction: number) => {
      const wrapped = (nextIndex + tracks.length) % tracks.length;
      const target = tracks[wrapped];
      setSwipeDirection(direction);
      setCurrentTrackIndex(wrapped);
      setCurrentTime(0);
      setIsCrossfading(false);
      crossfadeLockRef.current = false;
      // The incoming cover starts exactly where the gesture/button points
      // from and springs to center, so every transition is continuous.
      swipeX.jump(direction >= 0 ? swipeSpan() : -swipeSpan());
      animate(swipeX, 0, { type: 'spring', stiffness: 340, damping: 34 });

      if (isPlaying) {
        audioEngine.startTrack(target, 0);
      }
    },
    [audioEngine, isPlaying, swipeX, tracks]
  );

  const handlePrevTrack = useCallback(() => {
    if (currentTimeRef.current > 4) {
      setCurrentTime(0);
      audioEngine.seek(0);
      if (isPlaying) audioEngine.startTrack(currentTrack, 0);
      return;
    }
    switchTrackByIndex(currentTrackIndex - 1, -1);
  }, [audioEngine, currentTrack, currentTrackIndex, isPlaying, switchTrackByIndex]);

  const handleNextTrack = useCallback(() => {
    switchTrackByIndex(currentTrackIndex + 1, 1);
  }, [currentTrackIndex, switchTrackByIndex]);

  /** Play a playlist entry directly from the playlist capsule. */
  const handlePlayPlaylistTrack = useCallback(
    (trackId: string) => {
      const targetIdx = tracks.findIndex((track) => track.id === trackId);
      if (targetIdx === -1) return;
      const target = tracks[targetIdx];
      setSwipeDirection(1);
      setCurrentTrackIndex(targetIdx);
      setCurrentTime(0);
      setIsCrossfading(false);
      crossfadeLockRef.current = false;
      audioEngine.startTrack(target, 0);
      setIsPlaying(true);
    },
    [audioEngine, tracks]
  );

  const handleSeek = useCallback(
    (timeSec: number) => {
      const clamped = Math.max(0, Math.min(currentTrack.duration, timeSec));
      setCurrentTime(clamped);
      audioEngine.seek(clamped);
    },
    [audioEngine, currentTrack.duration]
  );

  const handleHarmonicTransition = useCallback(
    (suggestion: HarmonicSuggestion) => {
      const targetIdx = tracks.findIndex((t) => t.id === suggestion.track.id);
      if (targetIdx === -1) return;

      crossfadeLockRef.current = true;
      setIsCrossfading(true);
      setSwipeDirection(1);
      setCurrentTrackIndex(targetIdx);
      setCurrentTime(0);
      setIsPlaying(true);

      audioEngine.triggerBeatAlignedCrossfade(
        suggestion.track,
        suggestion.recommendedCrossfadeSec
      );

      window.setTimeout(() => {
        setIsCrossfading(false);
        crossfadeLockRef.current = false;
      }, suggestion.recommendedCrossfadeSec * 1000);
    },
    [audioEngine, tracks]
  );

  // Playback clock + automatic harmonic mix at end of track
  useEffect(() => {
    if (!isPlaying) return;
    let lastTick = performance.now();

    const timer = window.setInterval(() => {
      const now = performance.now();
      const deltaSec = (now - lastTick) / 1000;
      lastTick = now;

      setCurrentTime((prev) => {
        const next = prev + deltaSec;
        if (
          autoMixEnabled &&
          !crossfadeLockRef.current &&
          currentTrack.duration - next <= 4.5 &&
          tracks.length > 1
        ) {
          const best = pickBestUpcomingTrack(currentTrack, tracks, 'All');
          if (best) {
            handleHarmonicTransition(best);
            return 0;
          }
        }
        if (next >= currentTrack.duration) {
          switchTrackByIndex(currentTrackIndex + 1, 1);
          return 0;
        }
        return next;
      });
    }, 200);

    return () => window.clearInterval(timer);
  }, [
    autoMixEnabled,
    currentTrack,
    currentTrackIndex,
    handleHarmonicTransition,
    isPlaying,
    switchTrackByIndex,
    tracks,
  ]);

  const isFavorite = useMemo(
    () => favorites.includes(currentTrack.id),
    [favorites, currentTrack.id]
  );

  const isInPlaylist = useMemo(
    () => playlistIds.includes(currentTrack.id),
    [playlistIds, currentTrack.id]
  );

  const playlistTracks = useMemo(
    () => tracks.filter((track) => playlistIds.includes(track.id)),
    [tracks, playlistIds]
  );

  const handleTogglePlaylist = useCallback(() => {
    setPlaylistIds((prev) =>
      prev.includes(currentTrack.id)
        ? prev.filter((id) => id !== currentTrack.id)
        : [...prev, currentTrack.id]
    );
  }, [currentTrack.id]);

  const handleRemoveFromPlaylist = useCallback((trackId: string) => {
    setPlaylistIds((prev) => prev.filter((id) => id !== trackId));
  }, []);

  const handleToggleFavorite = useCallback(() => {
    setFavorites((prev) =>
      prev.includes(currentTrack.id)
        ? prev.filter((id) => id !== currentTrack.id)
        : [...prev, currentTrack.id]
    );
  }, [currentTrack.id]);

  const handleHapticTransient = useCallback((intensity: number) => {
    setHapticIntensity(intensity);
    setHapticPulseCount((c) => c + 1);
  }, []);

  /** Translate the lyrics with Petros AI (cached per track + language). */
  const handleTranslateLyrics = useCallback(
    async (langCode: string, langLabel: string) => {
      const lines = currentTrack.lyrics;
      if (!lines.length) return;

      const cache = readStoredJson<Record<string, Record<string, string[]>>>(
        LYRIC_TRANSLATION_CACHE_KEY,
        {}
      );
      const cached = cache[currentTrack.id]?.[langCode];
      if (cached) {
        setTranslatedLyrics({ lang: langCode, langLabel, lines: cached });
        setTranslationStatus({ status: 'done' });
        return;
      }

      setTranslationStatus({ status: 'loading' });
      try {
        const translated = await translateLinesWithPetros(
          lines.map((line) => line.text),
          langLabel
        );
        cache[currentTrack.id] = { ...(cache[currentTrack.id] ?? {}), [langCode]: translated };
        try {
          window.localStorage.setItem(LYRIC_TRANSLATION_CACHE_KEY, JSON.stringify(cache));
        } catch {
          // Cache is best effort
        }
        setTranslatedLyrics({ lang: langCode, langLabel, lines: translated });
        setTranslationStatus({ status: 'done' });
      } catch {
        setTranslationStatus({
          status: 'error',
          message: 'Petros AI did not answer. Try again.',
        });
      }
    },
    [currentTrack]
  );

  const handleClearTranslation = useCallback(() => {
    setTranslatedLyrics(null);
    setTranslationStatus({ status: 'idle' });
  }, []);

  /** Reads tags/cover off the main thread via a worker; failures → null. */
  const readMetadataSafe = useCallback(async (file: File): Promise<AudioMetadata | null> => {
    try {
      const worker = new Worker(new URL('./audio/metadata.worker.ts', import.meta.url), {
        type: 'module',
      });
      return await new Promise<AudioMetadata | null>((resolve) => {
        const timer = window.setTimeout(() => {
          worker.terminate();
          resolve(null);
        }, 8000);
        worker.onmessage = (event: MessageEvent<{ ok: boolean; metadata: AudioMetadata | null }>) => {
          window.clearTimeout(timer);
          worker.terminate();
          resolve(event.data?.metadata ?? null);
        };
        worker.onerror = () => {
          window.clearTimeout(timer);
          worker.terminate();
          resolve(null);
        };
        worker.postMessage({ file });
      });
    } catch {
      return null;
    }
  }, []);

  const handleUploadAudioFile = useCallback(
    (file: File) => {
      const objectUrl = URL.createObjectURL(file);
      const cleanName = file.name.replace(/\.[^/.]+$/, '');
      const probe = new Audio(objectUrl);
      let coverUrl: string | null = null;

      const finalizeUpload = async (durationSec: number) => {
        const metadata = await readMetadataSafe(file);
        if (metadata?.coverBlob && !coverUrl) {
          coverUrl = URL.createObjectURL(metadata.coverBlob);
        }
        const customTrack: Track = {
          id: `local-${Date.now()}`,
          title: metadata?.title || cleanName || 'Local Spatial Audio',
          artist: metadata?.artist || 'Local Library',
          album: metadata?.album || 'Imported File',
          duration: durationSec > 0 && Number.isFinite(durationSec) ? Math.round(durationSec) : 180,
          // Real tag values or “unknown” — never invented defaults.
          bpm: metadata?.bpm ?? null,
          camelotKey: metadata?.camelotKey ?? null,
          musicalKey: '—',
          mood: 'Atmospheric',
          coverUrl: coverUrl || INITIAL_TRACKS[0].coverUrl,
          fallbackPalette: INITIAL_TRACKS[0].fallbackPalette,
          synth: INITIAL_TRACKS[0].synth,
          lyrics: [],
          isCustomUpload: true,
          objectUrl,
        };

        setTracks((prev) => {
          const next = [...prev, customTrack];
          setCurrentTrackIndex(next.length - 1);
          return next;
        });
        setCurrentTime(0);
        setIsPlaying(true);
        audioEngine.startTrack(customTrack, 0);
        setActiveOverlay('none');
      };

      probe.onloadedmetadata = () => {
        void finalizeUpload(probe.duration);
      };
      probe.onerror = () => {
        void finalizeUpload(180);
      };
    },
    [audioEngine, readMetadataSafe]
  );

  const toggleOverlay = useCallback((target: ActiveOverlay) => {
    setActiveOverlay((prev) => (prev === target ? 'none' : target));
    setRadialMenuOpen(false);
  }, []);

  return (
    <div
      data-testid="spatial-app-root"
      data-playing={isPlaying ? 'true' : 'false'}
      data-low-spec={lowSpecMode ? 'true' : 'false'}
      data-track-id={currentTrack.id}
      className="relative h-[100dvh] w-full overflow-hidden bg-[#06070a] text-white"
    >
      <GestureLayer
        volume={volume}
        swipeX={swipeX}
        onVolumeChange={setVolume}
        onPrevTrack={handlePrevTrack}
        onNextTrack={handleNextTrack}
        onTogglePlay={handleTogglePlay}
        onToggleGesturesGuide={() => toggleOverlay('gestures')}
        onToggleLyrics={() => toggleOverlay('lyrics')}
        onToggleAiDj={() => toggleOverlay('ai-dj')}
        onToggleSettings={() => toggleOverlay('settings')}
        onToggleFavorite={handleToggleFavorite}
        onToggleRadialMenu={() => setRadialMenuOpen((o) => !o)}
        isGesturesLocked={activeOverlay !== 'none' || radialMenuOpen}
      >
        <NowPlayingCanvas
          track={currentTrack}
          palette={palette}
          isPlaying={isPlaying}
          currentTime={currentTime}
          isFavorite={isFavorite}
          isCrossfading={isCrossfading}
          lowSpecMode={lowSpecMode}
          hapticsEnabled={hapticsEnabled}
          showHintsOnCanvas={showHintsOnCanvas}
          swipeDirection={swipeDirection}
          swipeX={swipeX}
          prevTrack={tracks[(currentTrackIndex - 1 + tracks.length) % tracks.length]}
          nextTrack={tracks[(currentTrackIndex + 1) % tracks.length]}
          audioEngine={audioEngine}
          onTogglePlay={handleTogglePlay}
          onPrevTrack={handlePrevTrack}
          onNextTrack={handleNextTrack}
          onSeek={handleSeek}
          onHapticTransient={handleHapticTransient}
        />
      </GestureLayer>

      {/* Signature Bottom-Right Luminous Glass Radial Menu */}
      <RadialActionMenu
        isOpen={radialMenuOpen}
        onToggleOpen={() => setRadialMenuOpen((o) => !o)}
        activeOverlay={activeOverlay}
        onSelectOverlay={setActiveOverlay}
        isFavorite={isFavorite}
        onToggleFavorite={handleToggleFavorite}
        accentColor={palette.glow}
      />

      {/* Vertical glass volume fader, sitting right above the radial orb */}
      <VolumeFaderControl
        volume={volume}
        onVolumeChange={setVolume}
        accentColor={palette.glow}
        hapticsEnabled={hapticsEnabled}
      />

      {/* Top-right glass orbs: add to playlist (with capsule), toggle Favorite */}
      <TopRightActions
        isFavorite={isFavorite}
        onToggleFavorite={handleToggleFavorite}
        accentColor={palette.glow}
        playlistTracks={playlistTracks}
        isInPlaylist={isInPlaylist}
        onTogglePlaylist={handleTogglePlaylist}
        onRemovePlaylistTrack={handleRemoveFromPlaylist}
        onPlayPlaylistTrack={handlePlayPlaylistTrack}
      />

      {/* Hidden On-Demand Spatial Layers */}
      <HarmonicQueueDrawer
        isOpen={activeOverlay === 'ai-dj'}
        onClose={() => setActiveOverlay('none')}
        currentTrack={currentTrack}
        catalog={tracks}
        autoMixEnabled={autoMixEnabled}
        onToggleAutoMix={() => setAutoMixEnabled((v) => !v)}
        isCrossfading={isCrossfading}
        onHarmonicTransition={handleHarmonicTransition}
        accentColor={palette.glow}
      />

      {/* Live lyrics live in a slim animated band between the corner orbs */}
      <LyricsTicker
        isOpen={activeOverlay === 'lyrics'}
        lyrics={currentTrack.lyrics}
        currentTime={currentTime}
        translatedLines={translatedLyrics?.lines}
        translationLang={translatedLyrics?.langLabel}
        accentColor={palette.glow}
        onSeek={handleSeek}
      />

      {/* Bottom-left glass orbs: live lyrics + translate menu */}
      <BottomLeftActions
        isLyricsOpen={activeOverlay === 'lyrics'}
        onToggleLyrics={() => toggleOverlay('lyrics')}
        accentColor={palette.glow}
        hasLyrics={currentTrack.lyrics.length > 0}
        translationStatus={translationStatus}
        appliedLangLabel={translatedLyrics?.langLabel ?? null}
        onTranslate={handleTranslateLyrics}
        onClearTranslation={handleClearTranslation}
      />

      <SettingsDrawer
        isOpen={activeOverlay === 'settings'}
        onClose={() => setActiveOverlay('none')}
        eqPreset={eqPreset}
        onSelectEqPreset={setEqPreset}
        adaptiveBalance={adaptiveBalance}
        onChangeAdaptiveBalance={setAdaptiveBalance}
        lowSpecMode={lowSpecMode}
        onToggleLowSpecMode={() => setLowSpecMode((v) => !v)}
        onUploadAudioFile={handleUploadAudioFile}
      />

      <GestureGuideOverlay
        isOpen={activeOverlay === 'gestures'}
        onClose={() => setActiveOverlay('none')}
        showHintsOnCanvas={showHintsOnCanvas}
        onToggleHintsOnCanvas={() => setShowHintsOnCanvas((v) => !v)}
        hapticsEnabled={hapticsEnabled}
        onToggleHaptics={() => setHapticsEnabled((v) => !v)}
        hapticPulseCount={hapticPulseCount}
        hapticIntensity={hapticIntensity}
        accentColor={palette.accent}
      />
      {/* Pre-warm every bundled cover so track transitions never flash */}
      <div aria-hidden="true" className="pointer-events-none fixed h-0 w-0 overflow-hidden opacity-0">
        {tracks.map((track) => (
          <img key={track.id} src={track.coverUrl} alt="" loading="eager" />
        ))}
      </div>
    </div>
  );
}
