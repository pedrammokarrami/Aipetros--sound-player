import { AnimatePresence, motion, type PanInfo } from 'framer-motion';
import { Volume2 } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

interface GestureLayerProps {
  children: ReactNode;
  volume: number;
  onVolumeChange: (nextVolume: number) => void;
  onPrevTrack: () => void;
  onNextTrack: () => void;
  onTogglePlay: () => void;
  onToggleGesturesGuide: () => void;
  onToggleLyrics: () => void;
  onToggleAiDj: () => void;
  onToggleSettings: () => void;
  onToggleFavorite: () => void;
  onToggleRadialMenu: () => void;
  isGesturesLocked?: boolean;
}

export function GestureLayer({
  children,
  volume,
  onVolumeChange,
  onPrevTrack,
  onNextTrack,
  onTogglePlay,
  onToggleGesturesGuide,
  onToggleLyrics,
  onToggleAiDj,
  onToggleSettings,
  onToggleFavorite,
  onToggleRadialMenu,
  isGesturesLocked = false,
}: GestureLayerProps) {
  const [isDraggingVolume, setIsDraggingVolume] = useState(false);
  const [tapRippleKey, setTapRippleKey] = useState(0);
  const volumeStartRef = useRef<{ x: number; vol: number } | null>(null);
  const lastTwoFingerRef = useRef(0);

  // Global keyboard shortcuts for spatial ergonomics on desktop
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        onTogglePlay();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        onPrevTrack();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        onNextTrack();
      } else if (e.code === 'ArrowUp') {
        e.preventDefault();
        onVolumeChange(Math.min(1, volume + 0.05));
      } else if (e.code === 'ArrowDown') {
        e.preventDefault();
        onVolumeChange(Math.max(0, volume - 0.05));
      } else if (e.key.toLowerCase() === 'g') {
        onToggleGesturesGuide();
      } else if (e.key.toLowerCase() === 'l') {
        onToggleLyrics();
      } else if (e.key.toLowerCase() === 'd') {
        onToggleAiDj();
      } else if (e.key.toLowerCase() === 's') {
        onToggleSettings();
      } else if (e.key.toLowerCase() === 'f') {
        onToggleFavorite();
      } else if (e.key.toLowerCase() === 'm') {
        onToggleRadialMenu();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    volume,
    onVolumeChange,
    onPrevTrack,
    onNextTrack,
    onTogglePlay,
    onToggleGesturesGuide,
    onToggleLyrics,
    onToggleAiDj,
    onToggleSettings,
    onToggleFavorite,
    onToggleRadialMenu,
  ]);

  const handleStageDragEnd = (
    _event: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo
  ) => {
    if (isGesturesLocked) return;
    if (info.offset.x > 65 || info.velocity.x > 420) {
      onPrevTrack();
    } else if (info.offset.x < -65 || info.velocity.x < -420) {
      onNextTrack();
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const now = Date.now();
      if (now - lastTwoFingerRef.current > 350) {
        lastTwoFingerRef.current = now;
        onToggleGesturesGuide();
      }
    }
  };

  const handleVolumePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDraggingVolume(true);
    volumeStartRef.current = { x: e.clientX, vol: volume };
  };

  const handleVolumePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingVolume || !volumeStartRef.current) return;
    const deltaX = e.clientX - volumeStartRef.current.x;
    const span = Math.max(160, Math.min(340, window.innerWidth * 0.5));
    const next = Math.max(0, Math.min(1, volumeStartRef.current.vol + deltaX / span));
    onVolumeChange(next);
  };

  const handleVolumePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingVolume) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if not captured
    }
    setIsDraggingVolume(false);
    volumeStartRef.current = null;
  };

  return (
    <div
      className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden"
      onTouchStart={handleTouchStart}
    >
      {/* Horizontal Swipe Gesture Stage */}
      <motion.div
        drag={isGesturesLocked ? false : 'x'}
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.28}
        onDragEnd={handleStageDragEnd}
        onTap={() => {
          if (!isGesturesLocked) {
            setTapRippleKey((k) => k + 1);
          }
        }}
        className="relative flex h-full w-full flex-1 items-center justify-center"
      >
        {children}

        {/* Subtle center tap ripple feedback */}
        <AnimatePresence>
          {tapRippleKey > 0 && (
            <motion.span
              key={tapRippleKey}
              aria-hidden="true"
              initial={{ opacity: 0.35, scale: 0.7 }}
              animate={{ opacity: 0, scale: 1.45 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.45, ease: 'easeOut' }}
              className="pointer-events-none absolute h-36 w-36 rounded-full border border-white/30"
            />
          )}
        </AnimatePresence>
      </motion.div>

      {/* Bottom Edge Drag Volume Strip (leaves bottom-right corner clear for radial orb) */}
      <div
        role="slider"
        aria-label="Acoustic volume drag edge"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(volume * 100)}
        tabIndex={0}
        data-testid="bottom-volume-edge"
        onPointerDown={handleVolumePointerDown}
        onPointerMove={handleVolumePointerMove}
        onPointerUp={handleVolumePointerUp}
        onPointerCancel={handleVolumePointerUp}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
            e.preventDefault();
            onVolumeChange(Math.min(1, volume + 0.05));
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
            e.preventDefault();
            onVolumeChange(Math.max(0, volume - 0.05));
          }
        }}
        className="fixed bottom-0 left-0 right-24 z-30 flex h-12 cursor-ew-resize touch-none items-end justify-center pb-3 pl-6 pr-2 focus-visible:outline-none sm:right-28"
      >
        <div className="flex w-full max-w-xs flex-col items-center gap-1.5">
          <AnimatePresence>
            {isDraggingVolume && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 6 }}
                transition={{ duration: 0.15 }}
                className="flex items-center gap-1.5 text-xs font-medium text-white/90 drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]"
              >
                <Volume2 className="h-3.5 w-3.5 text-white/80" />
                <span className="font-mono-tabular">{Math.round(volume * 100)}%</span>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="relative h-1 w-full overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full rounded-full bg-white/75 transition-[width] duration-75"
              style={{ width: `${Math.round(volume * 100)}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
