import { AnimatePresence, motion, useTransform, type MotionValue } from 'framer-motion';
import {
  Disc3,
  Heart,
  Pause,
  Play,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { AudioEngine } from '../audio/AudioEngine';
import type { AmbientPalette, Track } from '../types/audio';
import { formatTimecode } from '../utils/harmonicMix';
import { AdaptiveAuraVisualizer } from './AdaptiveAuraVisualizer';
import { pressGesture, springIcon, springRelease, springTrack } from '../motion';
import { swipeSpan } from './GestureLayer';

interface NowPlayingCanvasProps {
  track: Track;
  palette: AmbientPalette;
  isPlaying: boolean;
  currentTime: number;
  isFavorite: boolean;
  isCrossfading: boolean;
  lowSpecMode: boolean;
  hapticsEnabled: boolean;
  showHintsOnCanvas: boolean;
  swipeDirection: number;
  audioEngine: AudioEngine;
  /** Shared swipe offset written by the GestureLayer (px, 0 when idle). */
  swipeX: MotionValue<number>;
  prevTrack?: Track;
  nextTrack?: Track;
  onTogglePlay: () => void;
  onPrevTrack: () => void;
  onNextTrack: () => void;
  onSeek: (timeSec: number) => void;
  onHapticTransient: (intensity: number) => void;
}

export function NowPlayingCanvas({
  track,
  palette,
  isPlaying,
  currentTime,
  isFavorite,
  isCrossfading,
  lowSpecMode,
  hapticsEnabled,
  showHintsOnCanvas,
  swipeDirection,
  swipeX,
  prevTrack,
  nextTrack,
  audioEngine,
  onTogglePlay,
  onPrevTrack,
  onNextTrack,
  onSeek,
  onHapticTransient,
}: NowPlayingCanvasProps) {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  const [imageError, setImageError] = useState(false);
  const progressRef = useRef<HTMLDivElement | null>(null);

  // A failed cover must not poison the next track's artwork.
  useEffect(() => {
    setImageError(false);
  }, [track.id]);

  // Apple-style swipe: neighbor covers ride in from the edges, tracking the
  // same shared offset the finger writes, and fade in as the drag progresses.
  const span = swipeSpan();
  const nextPreviewX = useTransform(swipeX, (v) => (v < 0 ? v + span : span));
  const nextPreviewOpacity = useTransform(swipeX, (v) =>
    v < -6 ? Math.min(1, -v / (span * 0.55)) : 0
  );
  const prevPreviewX = useTransform(swipeX, (v) => (v > 0 ? v - span : -span));
  const prevPreviewOpacity = useTransform(swipeX, (v) =>
    v > 6 ? Math.min(1, v / (span * 0.55)) : 0
  );

  const handleHeroClick = () => {
    // A swipe must never end as an accidental play/pause tap.
    if (Math.abs(swipeX.get()) > 18) return;
    onTogglePlay();
  };

  const progressPct =
    track.duration > 0 ? Math.min(100, Math.max(0, (currentTime / track.duration) * 100)) : 0;

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (lowSpecMode || e.pointerType === 'touch') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rx: Number((-ny * 8).toFixed(2)),
      ry: Number((nx * 8).toFixed(2)),
    });
  };

  const handlePointerLeave = () => {
    setTilt({ rx: 0, ry: 0 });
  };

  const handleScrub = (clientX: number) => {
    const el = progressRef.current;
    if (!el || track.duration <= 0) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    onSeek(ratio * track.duration);
  };

  return (
    <main className="relative flex h-full w-full flex-col items-center justify-center px-6 pb-16 pt-8 select-none">
      {/* Adaptive Living Ambient Gradient Layer */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 transition-colors duration-1000"
        style={{
          background: lowSpecMode
            ? `radial-gradient(circle at 50% 42%, ${palette.primary} 0%, #06070a 74%)`
            : `
              radial-gradient(circle at 50% 38%, ${palette.glow} 0%, transparent 58%),
              radial-gradient(circle at 18% 22%, ${palette.primary} 0%, transparent 66%),
              radial-gradient(circle at 84% 76%, ${palette.secondary} 0%, transparent 68%),
              #06070a
            `,
        }}
      />

      {/* Quiet Top Status Whisper (only active for Harmonic Crossfade or Optional Gesture Hint) */}
      <div className="pointer-events-none fixed top-5 left-0 right-0 z-20 flex justify-center px-6">
        <AnimatePresence mode="wait">
          {isCrossfading ? (
            <motion.div
              key="crossfading"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="flex items-center gap-2 text-xs font-medium tracking-wide text-white/80"
            >
              <Disc3 className="h-3.5 w-3.5 animate-spin" />
              <span>Harmonic Crossfade · {track.camelotKey ?? '—'}</span>
            </motion.div>
          ) : showHintsOnCanvas ? (
            <motion.p
              key="hints"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="text-center text-xs text-white/50"
            >
              Tap center to {isPlaying ? 'pause' : 'play'} · Swipe left or right to skip · Drag bottom edge for volume
            </motion.p>
          ) : null}
        </AnimatePresence>
      </div>

      {/* Central Spatial Stage: Visualizer Halo + Floating Album Art */}
      <div className="relative flex items-center justify-center">
        {/* Generous reactive visualizer aura behind artwork */}
        <div className="pointer-events-none absolute -inset-24 sm:-inset-32">
          <AdaptiveAuraVisualizer
            audioEngine={audioEngine}
            palette={palette}
            isPlaying={isPlaying}
            lowSpecMode={lowSpecMode}
            hapticsEnabled={hapticsEnabled}
            onHapticTransient={onHapticTransient}
          />
        </div>

        {/* Fixed-size stage: outgoing and incoming covers crossfade in place
            instead of the page reflowing between them. */}
        <div className="relative z-10 h-60 w-60 sm:h-76 sm:w-76 lg:h-84 lg:w-84">
          {/* Incoming neighbor covers while the finger drags */}
          <motion.div
            aria-hidden="true"
            style={{ x: nextPreviewX, opacity: nextPreviewOpacity }}
            className="absolute inset-0 overflow-hidden rounded-[28px] ring-1 ring-white/15"
          >
            {nextTrack ? (
              <img
                src={nextTrack.coverUrl}
                alt=""
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            ) : null}
          </motion.div>
          <motion.div
            aria-hidden="true"
            style={{ x: prevPreviewX, opacity: prevPreviewOpacity }}
            className="absolute inset-0 overflow-hidden rounded-[28px] ring-1 ring-white/15"
          >
            {prevTrack ? (
              <img
                src={prevTrack.coverUrl}
                alt=""
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            ) : null}
          </motion.div>

        <AnimatePresence initial={false} custom={swipeDirection}>
          <motion.button
            key={track.id}
            type="button"
            onClick={handleHeroClick}
            onPointerMove={handlePointerMove}
            onPointerLeave={handlePointerLeave}
            aria-label={isPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
            data-testid="hero-play-toggle"
            custom={swipeDirection}
            initial={{
              opacity: 0,
              x: swipeDirection >= 0 ? 48 : -48,
              scale: 0.94,
            }}
            animate={{
              opacity: 1,
              x: 0,
              scale: isPlaying ? 1 : 0.975,
              rotateX: tilt.rx,
              rotateY: tilt.ry,
            }}
            exit={{
              opacity: 0,
              x: swipeDirection >= 0 ? -48 : 48,
              scale: 0.94,
              transition: { opacity: { duration: 0.12 }, default: { duration: 0.2 } },
            }}
            transition={springTrack}
            whileTap={{ scale: 0.96 }}
            style={{
              x: swipeX,
              transformPerspective: 1000,
              boxShadow: `0 2px 6px rgba(0, 0, 0, 0.5), 0 32px 72px -12px rgba(0, 0, 0, 0.78), 0 0 64px -18px ${palette.glow}`,
            }}
            className="group absolute inset-0 z-10 overflow-hidden rounded-[28px] ring-1 ring-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            {!imageError && track.coverUrl ? (
              <img
                src={track.coverUrl}
                alt={`${track.title} album artwork`}
                referrerPolicy="no-referrer"
                onError={() => setImageError(true)}
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
              />
            ) : (
              <div
                className="flex h-full w-full flex-col items-center justify-center p-6 text-center"
                style={{
                  background: `linear-gradient(145deg, ${palette.primary}, ${palette.secondary})`,
                }}
              >
                <Disc3 className="h-12 w-12 text-white/70" />
                <span className="mt-3 text-sm font-medium text-white/80">
                  {track.album}
                </span>
              </div>
            )}

            {/* Specular top-edge highlight */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-[28px] ring-1 ring-inset ring-white/20"
            />

            {/* Uncluttered Center Indicator: visible clearly when paused or on hover */}
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 flex items-center justify-center transition-opacity duration-200 ${
                isPlaying
                  ? 'bg-black/0 opacity-0 group-hover:bg-black/25 group-hover:opacity-100'
                  : 'bg-black/25 opacity-100'
              }`}
            >
              <span className="spatial-glass flex h-16 w-16 items-center justify-center rounded-full text-white">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={isPlaying ? 'pause' : 'play'}
                    initial={{ opacity: 0, scale: 0.55, rotate: isPlaying ? -35 : 35 }}
                    animate={{ opacity: 1, scale: 1, rotate: 0 }}
                    exit={{ opacity: 0, scale: 0.55, rotate: isPlaying ? 35 : -35 }}
                    transition={springIcon}
                    className="flex items-center justify-center"
                  >
                    {isPlaying ? (
                      <Pause className="h-6 w-6 fill-white" />
                    ) : (
                      <Play className="ml-0.5 h-6 w-6 fill-white" />
                    )}
                  </motion.span>
                </AnimatePresence>
              </span>
            </span>
          </motion.button>
        </AnimatePresence>
        </div>
      </div>

      {/* Crisp Typographic Hierarchy — title block morphs with the track */}
      <div className="relative z-10 mt-8 flex w-full max-w-sm flex-col items-center text-center sm:mt-10 sm:max-w-md">
        <AnimatePresence mode="wait">
          <motion.div
            key={track.id}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={springTrack}
            className="flex w-full flex-col items-center"
          >
            <div className="flex max-w-full items-center justify-center gap-2">
              <h1
                data-testid="track-title"
                className="truncate text-2xl font-semibold tracking-tight text-white [text-wrap:balance] sm:text-3xl"
              >
                {track.title}
              </h1>
              {isFavorite && (
                <Heart
                  aria-label="Favorited track"
                  className="h-4 w-4 shrink-0 fill-rose-400 text-rose-400"
                />
              )}
            </div>

            <p
              data-testid="track-subtitle"
              className="mt-1.5 max-w-full truncate text-sm text-white/65"
            >
              {track.artist} · {track.album}
            </p>
          </motion.div>
        </AnimatePresence>

        {/* Minimal Whisper Scrub Timeline & Tabular Timecode */}
        <div className="mt-6 w-full">
          <div
            ref={progressRef}
            role="slider"
            tabIndex={0}
            aria-label="Track playback position"
            aria-valuemin={0}
            aria-valuemax={Math.round(track.duration)}
            aria-valuenow={Math.round(currentTime)}
            onClick={(e) => handleScrub(e.clientX)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') {
                e.preventDefault();
                onSeek(Math.min(track.duration, currentTime + 5));
              } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                onSeek(Math.max(0, currentTime - 5));
              }
            }}
            className="group relative flex h-6 cursor-pointer items-center"
          >
            <div className="h-[3px] w-full overflow-hidden rounded-full bg-white/15 transition-all group-hover:h-[5px]">
              <div
                className="h-full w-full origin-left rounded-full bg-white/85"
                style={{
                  transform: `scaleX(${progressPct / 100})`,
                  transition: 'transform 160ms linear',
                }}
              />
            </div>
          </div>

          <div className="mt-0.5 flex items-center justify-between font-mono-tabular text-[11px] text-white/50">
            <span data-testid="time-current">{formatTimecode(currentTime)}</span>
            <span className="text-white/35">
              {track.bpm ?? '—'} BPM · {track.camelotKey ?? '—'}
            </span>
            <span data-testid="time-duration">{formatTimecode(track.duration)}</span>
          </div>
        </div>

        {/* Minimal Ergonomic Transport Controls — play is the visual anchor */}
        <div className="mt-4 flex items-center justify-center gap-6">
          <motion.button
            type="button"
            onClick={onPrevTrack}
            aria-label="Previous track"
            data-testid="prev-track-button"
            whileTap={pressGesture}
            transition={springRelease}
            className="flex h-11 w-11 items-center justify-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <SkipBack className="h-5 w-5" />
          </motion.button>

          <motion.button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause playback' : 'Start playback'}
            data-testid="transport-play-button"
            whileTap={pressGesture}
            transition={springRelease}
            className="spatial-glass flex h-14 w-14 items-center justify-center rounded-full text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={isPlaying ? 'pause' : 'play'}
                initial={{ opacity: 0, scale: 0.55, rotate: isPlaying ? -35 : 35 }}
                animate={{ opacity: 1, scale: 1, rotate: 0 }}
                exit={{ opacity: 0, scale: 0.55, rotate: isPlaying ? 35 : -35 }}
                transition={springIcon}
                className="flex items-center justify-center"
              >
                {isPlaying ? (
                  <Pause className="h-6 w-6 fill-white" />
                ) : (
                  <Play className="ml-0.5 h-6 w-6 fill-white" />
                )}
              </motion.span>
            </AnimatePresence>
          </motion.button>

          <motion.button
            type="button"
            onClick={onNextTrack}
            aria-label="Next track"
            data-testid="next-track-button"
            whileTap={pressGesture}
            transition={springRelease}
            className="flex h-11 w-11 items-center justify-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <SkipForward className="h-5 w-5" />
          </motion.button>
        </div>
      </div>
    </main>
  );
}
