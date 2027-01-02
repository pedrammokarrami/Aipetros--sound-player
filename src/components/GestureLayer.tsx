import { AnimatePresence, animate, motion, type MotionValue } from 'framer-motion';
import { useEffect, useRef, useState, type ReactNode } from 'react';

interface GestureLayerProps {
  children: ReactNode;
  volume: number;
  /** Shared swipe offset (px). Written here, read by the artwork stage. */
  swipeX: MotionValue<number>;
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

/** Horizontal span that maps a full swipe; Apple-scale distance and velocity. */
export function swipeSpan(): number {
  if (typeof window === 'undefined') return 400;
  return Math.max(320, Math.min(window.innerWidth, 560));
}

const COMMIT_DISTANCE_RATIO = 0.32;
const COMMIT_VELOCITY = 500;
const RUBBER = 0.92;

export function GestureLayer({
  children,
  volume,
  swipeX,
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
  const panRef = useRef({ active: false, vertical: false, hapticDir: 0 });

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

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const now = Date.now();
      if (now - lastTwoFingerRef.current > 350) {
        lastTwoFingerRef.current = now;
        onToggleGesturesGuide();
      }
    }
  };

  // ---- Apple-style horizontal swipe: the artwork tracks the finger 1:1 with
  // mild rubber-band resistance, a light haptic tick exactly when the drag
  // crosses the commit threshold, and a distance-or-velocity commit so quick
  // flicks work like slow drags. Vertical intent never hijacks the swipe.

  const handlePanStart = () => {
    if (isGesturesLocked) return;
    panRef.current = { active: true, vertical: false, hapticDir: 0 };
  };

  const handlePan = (_e: MouseEvent | TouchEvent | PointerEvent, info: { offset: { x: number; y: number } }) => {
    const pan = panRef.current;
    if (!pan.active) return;
    if (!pan.vertical && Math.abs(info.offset.y) > 8 && Math.abs(info.offset.y) > Math.abs(info.offset.x)) {
      pan.vertical = true;
      swipeX.set(0);
      return;
    }
    if (pan.vertical) return;
    const limit = swipeSpan() * 0.9;
    const offset = Math.max(-limit, Math.min(limit, info.offset.x * RUBBER));
    swipeX.set(offset);

    // Light selection haptic exactly when the commit threshold is crossed.
    const threshold = swipeSpan() * COMMIT_DISTANCE_RATIO;
    const dir = offset > threshold ? -1 : offset < -threshold ? 1 : 0;
    if (dir !== 0 && dir !== pan.hapticDir) {
      pan.hapticDir = dir;
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(8);
        } catch {
          // haptics are best-effort
        }
      }
    } else if (dir === 0 && pan.hapticDir !== 0) {
      pan.hapticDir = 0;
    }
  };

  const handlePanEnd = (
    _e: MouseEvent | TouchEvent | PointerEvent,
    info: { offset: { x: number }; velocity: { x: number } }
  ) => {
    const pan = panRef.current;
    pan.active = false;
    if (!pan.active && pan.vertical) {
      swipeX.set(0);
      return;
    }
    const offset = swipeX.get();
    const shouldCommit =
      Math.abs(info.offset.x) > swipeSpan() * COMMIT_DISTANCE_RATIO ||
      Math.abs(info.velocity.x) > COMMIT_VELOCITY;
    if (shouldCommit && !pan.vertical) {
      const direction = info.offset.x < 0 ? 1 : -1; // drag left = next
      // Place the incoming cover exactly where the finger left it; the new
      // track then springs to center from that continuous position.
      swipeX.jump(direction > 0 ? swipeSpan() : -swipeSpan());
      if (direction > 0) onNextTrack();
      else onPrevTrack();
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(10);
        } catch {
          // haptics are best-effort
        }
      }
      animate(swipeX, 0, { type: 'spring', stiffness: 340, damping: 34 });
    } else {
      // Rubber-band back to center.
      animate(swipeX, 0, { type: 'spring', stiffness: 380, damping: 30 });
    }
  };

  return (
    <div
      className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden"
      onTouchStart={handleTouchStart}
    >
      {/* Horizontal Swipe Gesture Stage */}
      <motion.div
        onPanStart={handlePanStart}
        onPan={handlePan}
        onPanEnd={handlePanEnd}
        onPanCancel={handlePanEnd}
        onTap={() => {
          if (!isGesturesLocked) {
            setTapRippleKey((k) => k + 1);
          }
        }}
        className="relative flex h-full w-full flex-1 items-center justify-center touch-pan-y"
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
