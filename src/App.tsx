import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { AudioEngine } from './audio/AudioEngine';
import { GestureGuideOverlay } from './components/GestureGuideOverlay';
import { GestureLayer } from './components/GestureLayer';
import { HarmonicQueueDrawer } from './components/HarmonicQueueDrawer';
import { LyricsOverlay } from './components/LyricsOverlay';
import { NowPlayingCanvas } from './components/NowPlayingCanvas';
import { RadialActionMenu } from './components/RadialActionMenu';
import { SettingsDrawer } from './components/SettingsDrawer';
import { INITIAL_TRACKS } from './data/tracks';
import { Handoff, leavePlayer, readHandoff, savePosition } from './handoff';
import type {
  ActiveOverlay,
  AmbientPalette,
  EqPresetId,
  HarmonicSuggestion,
  Track,
} from './types/audio';
import { extractAmbientPalette } from './utils/colorExtractor';
import { rankUpcomingTracks } from './utils/harmonicMix';

const STORAGE_KEYS = {
  favorites: 'aether_favorites_v1',
  lowSpec: 'aether_low_spec_v1',
  eqPreset: 'aether_eq_preset_v1',
  volume: 'aether_volume_v1',
  haptics: 'aether_haptics_v1',
  hints: 'aether_hints_v1',
};

function readStoredJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** The work PETROS -ART handed over, when the canvas opened this player on a track. */
const HANDOFF: Handoff | null = readHandoff();

/** The handed recording as a track of this canvas, so the Aether UI plays it. */
const HANDOFF_TRACK: Track | null = HANDOFF
  ? {
      id: `petros-${HANDOFF.workId || HANDOFF.src}`,
      title: HANDOFF.title || 'From PETROS -ART',
      artist: HANDOFF.subtitle || 'PETROS -ART',
      album: 'PETROS -ART',
      duration:
        HANDOFF.durationSec && HANDOFF.durationSec > 1 ? HANDOFF.durationSec : 180,
      bpm: 116,
      camelotKey: '8A',
      musicalKey: '—',
      mood: 'Atmospheric',
      coverUrl: HANDOFF.poster || INITIAL_TRACKS[0].coverUrl,
      fallbackPalette: INITIAL_TRACKS[0].fallbackPalette,
      synth: INITIAL_TRACKS[0].synth,
      lyrics: (HANDOFF.cues || []).map((cue) => ({
        time: cue.start,
        text: cue.translated ? `${cue.text} — ${cue.translated}` : cue.text,
      })),
      isHandoffStream: true,
      streamUrl: HANDOFF.src,
    }
  : null;

export default function App() {
  const [tracks, setTracks] = useState<Track[]>(
    HANDOFF_TRACK ? [HANDOFF_TRACK, ...INITIAL_TRACKS] : INITIAL_TRACKS
  );
  const [currentTrackIndex, setCurrentTrackIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(() => {
    const start = HANDOFF?.startAt || 0;
    if (start > 1 && HANDOFF_TRACK && start < HANDOFF_TRACK.duration) return start;
    return 0;
  });
  const [swipeDirection, setSwipeDirection] = useState(1);

  const [radialMenuOpen, setRadialMenuOpen] = useState(false);
  const [activeOverlay, setActiveOverlay] = useState<ActiveOverlay>('none');

  const [favorites, setFavorites] = useState<string[]>(() =>
    readStoredJson<string[]>(STORAGE_KEYS.favorites, [])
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

  // A stream handed over by PETROS -ART: the player remembers where it reached,
  // so the canvas resumes from that second the next time the work opens.
  const streamPosRef = useRef({ at: 0, length: 0 });
  const lastSavedSecondRef = useRef(-1);
  const durationFixedRef = useRef(false);
  const rememberStreamPosition = useCallback((at: number, length: number) => {
    streamPosRef.current = { at, length };
    const stamp = Math.floor(at);
    if (stamp !== lastSavedSecondRef.current) {
      lastSavedSecondRef.current = stamp;
      savePosition(HANDOFF?.src || '', at, length);
    }
  }, []);

  // Leaving the page while the handed track plays still remembers the second.
  useEffect(() => {
    return () => {
      const { at, length } = streamPosRef.current;
      if (at > 0) savePosition(HANDOFF?.src || '', at, length);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist user preferences in localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(favorites));
      window.localStorage.setItem(STORAGE_KEYS.lowSpec, JSON.stringify(lowSpecMode));
      window.localStorage.setItem(STORAGE_KEYS.eqPreset, JSON.stringify(eqPreset));
      window.localStorage.setItem(STORAGE_KEYS.volume, JSON.stringify(volume));
      window.localStorage.setItem(STORAGE_KEYS.haptics, JSON.stringify(hapticsEnabled));
      window.localStorage.setItem(STORAGE_KEYS.hints, JSON.stringify(showHintsOnCanvas));
    } catch {
      // Ignore storage quota errors
    }
  }, [favorites, lowSpecMode, eqPreset, volume, hapticsEnabled, showHintsOnCanvas]);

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
      const element = audioEngine.activeAudioElement();
      if (element && currentTrack.streamUrl) {
        rememberStreamPosition(
          element.currentTime,
          Number.isFinite(element.duration) ? element.duration : 0
        );
      }
      audioEngine.pause();
      setIsPlaying(false);
    } else {
      audioEngine.resume(currentTrack, currentTimeRef.current);
      setIsPlaying(true);
    }
  }, [audioEngine, currentTrack, isPlaying, rememberStreamPosition]);

  const switchTrackByIndex = useCallback(
    (nextIndex: number, direction: number) => {
      const wrapped = (nextIndex + tracks.length) % tracks.length;
      const target = tracks[wrapped];
      setSwipeDirection(direction);
      setCurrentTrackIndex(wrapped);
      setCurrentTime(0);
      setIsCrossfading(false);
      crossfadeLockRef.current = false;

      if (isPlaying) {
        audioEngine.startTrack(target, 0);
      }
    },
    [audioEngine, isPlaying, tracks]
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

  const handleSeek = useCallback(
    (timeSec: number) => {
      const clamped = Math.max(0, Math.min(currentTrack.duration, timeSec));
      setCurrentTime(clamped);
      audioEngine.seek(clamped);
      if (currentTrack.streamUrl) {
        rememberStreamPosition(clamped, currentTrack.duration);
      }
    },
    [audioEngine, currentTrack, rememberStreamPosition]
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
        // A handed stream is its own clock: the element holds the real position.
        const element = currentTrack.streamUrl ? audioEngine.activeAudioElement() : null;
        if (element) {
          const at = element.currentTime || prev;
          const length =
            Number.isFinite(element.duration) && element.duration > 0
              ? element.duration
              : currentTrack.duration;
          rememberStreamPosition(at, length);
          if (!durationFixedRef.current && length > 1 && Math.abs(length - currentTrack.duration) > 1) {
            durationFixedRef.current = true;
            setTracks((list) =>
              list.map((one) =>
                one.id === currentTrack.id ? { ...one, duration: Math.round(length) } : one
              )
            );
          }
          if (element.ended) {
            setIsPlaying(false);
            lastSavedSecondRef.current = -1;
            rememberStreamPosition(0, length);
            return length > 0 ? Math.max(0, length - 0.5) : prev;
          }
          return at;
        }
        const next = prev + deltaSec;
        // A handed work never auto-mixes into the demo library.
        if (currentTrack.streamUrl) return next;
        if (
          autoMixEnabled &&
          !crossfadeLockRef.current &&
          currentTrack.duration - next <= 4.5 &&
          tracks.length > 1
        ) {
          const ranked = rankUpcomingTracks(currentTrack, tracks, 'All');
          if (ranked[0]) {
            handleHarmonicTransition(ranked[0]);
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

  const handleUploadAudioFile = useCallback(
    (file: File) => {
      const objectUrl = URL.createObjectURL(file);
      const cleanName = file.name.replace(/\.[^/.]+$/, '');
      const probe = new Audio(objectUrl);

      const finalizeUpload = (durationSec: number) => {
        const customTrack: Track = {
          id: `local-${Date.now()}`,
          title: cleanName || 'Local Spatial Audio',
          artist: 'Local Library',
          album: 'Imported File',
          duration: durationSec > 0 && Number.isFinite(durationSec) ? Math.round(durationSec) : 180,
          bpm: 116,
          camelotKey: '8A',
          musicalKey: 'A Minor',
          mood: 'Atmospheric',
          coverUrl: INITIAL_TRACKS[0].coverUrl,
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

      probe.onloadedmetadata = () => finalizeUpload(probe.duration);
      probe.onerror = () => finalizeUpload(180);
    },
    [audioEngine]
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
          audioEngine={audioEngine}
          onTogglePlay={handleTogglePlay}
          onPrevTrack={handlePrevTrack}
          onNextTrack={handleNextTrack}
          onSeek={handleSeek}
          onHapticTransient={handleHapticTransient}
        />
      </GestureLayer>

      {/* A way back to the PETROS -ART page that opened this player */}
      {HANDOFF_TRACK ? (
        <button
          type="button"
          onClick={leavePlayer}
          aria-label="Back to PETROS -ART"
          className="absolute z-[60] flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white/85 backdrop-blur-md transition-transform active:scale-95"
          style={{
            left: 'calc(12px + env(safe-area-inset-left))',
            top: 'calc(12px + env(safe-area-inset-top))',
          }}
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
      ) : null}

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

      <LyricsOverlay
        isOpen={activeOverlay === 'lyrics'}
        onClose={() => setActiveOverlay('none')}
        trackTitle={currentTrack.title}
        artist={currentTrack.artist}
        lyrics={currentTrack.lyrics}
        currentTime={currentTime}
        onSeek={handleSeek}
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
    </div>
  );
}
