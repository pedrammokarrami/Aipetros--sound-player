import { AnimatePresence, motion, type PanInfo } from 'framer-motion';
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
  const [tapRippleKey, setTapRippleKey] = useState(0);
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
    </div>
  );
}
