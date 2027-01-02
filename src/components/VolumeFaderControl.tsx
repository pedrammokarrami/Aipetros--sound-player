import { AnimatePresence, motion } from 'framer-motion';
import { Volume2, VolumeX } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { orbEntrance, pressGesture, springRelease } from '../motion';

interface VolumeFaderControlProps {
  volume: number;
  onVolumeChange: (nextVolume: number) => void;
  accentColor: string;
  hapticsEnabled?: boolean;
}

const TICK_COUNT = 11; // 0% … 100%, one tick per 10%
const TICK_HAPTIC_STEP = 0.05; // selection haptic every 5% while sliding
const AUTO_CLOSE_MS = 3000;
const FADE_SPAN_PX = 240; // drag distance that spans the full 0–100% range

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));

/**
 * Bottom-right volume control: a dark glassmorphism orb with a luminous
 * speaker icon, opening a vertical frosted-glass fader capsule above it.
 * Tap opens/closes; press & slide on the orb adjusts volume without lifting
 * the finger; the capsule auto-closes on outside press or a few seconds
 * after the fader is released.
 */
export function VolumeFaderControl({
  volume,
  onVolumeChange,
  accentColor,
  hapticsEnabled = false,
}: VolumeFaderControlProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isSliding, setIsSliding] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const faderRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | undefined>(undefined);
  const orbPressRef = useRef<{ startY: number; startVolume: number; moved: boolean } | null>(null);
  const lastTickRef = useRef(volume);

  const cancelAutoClose = useCallback(() => {
    if (closeTimerRef.current !== undefined) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = undefined;
    }
  }, []);

  const scheduleAutoClose = useCallback(() => {
    cancelAutoClose();
    closeTimerRef.current = window.setTimeout(() => {
      setIsOpen(false);
      closeTimerRef.current = undefined;
    }, AUTO_CLOSE_MS);
  }, [cancelAutoClose]);

  useEffect(
    () => () => {
      cancelAutoClose();
    },
    [cancelAutoClose]
  );

  const setVolume = useCallback(
    (next: number) => {
      const clamped = clamp01(next);
      const before = lastTickRef.current;
      const crossed =
        Math.floor(clamped / TICK_HAPTIC_STEP) !== Math.floor(before / TICK_HAPTIC_STEP) ||
        (before > 0 && clamped === 0) ||
        (before < 1 && clamped === 1);
      if (crossed && hapticsEnabled && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(6); // very light selection tick
        } catch {
          // haptics are best-effort
        }
      }
      lastTickRef.current = clamped;
      onVolumeChange(clamped);
    },
    [hapticsEnabled, onVolumeChange]
  );

  // Click outside closes the capsule softly.
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleOutsidePointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        cancelAutoClose();
        setIsOpen(false);
      }
    };
    window.addEventListener('pointerdown', handleOutsidePointerDown);
    return () => window.removeEventListener('pointerdown', handleOutsidePointerDown);
  }, [isOpen, cancelAutoClose]);

  const toggleOpen = useCallback(() => {
    cancelAutoClose();
    setIsOpen((open) => !open);
  }, [cancelAutoClose]);

  const applyFaderPointer = useCallback(
    (clientY: number) => {
      const fader = faderRef.current;
      if (!fader) return;
      const rect = fader.getBoundingClientRect();
      const ratio = 1 - (clientY - rect.top) / rect.height;
      setVolume(ratio);
    },
    [setVolume]
  );

  // Orb: tap toggles; press & slide adjusts continuously without lifting.
  const handleOrbPointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    orbPressRef.current = { startY: event.clientY, startVolume: volume, moved: false };
    cancelAutoClose();
  };

  const handleOrbPointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    const press = orbPressRef.current;
    if (!press) return;
    const deltaY = press.startY - event.clientY; // up is positive
    if (!press.moved && Math.abs(deltaY) < 12) return;
    if (!press.moved) {
      press.moved = true;
      setIsOpen(true);
      lastTickRef.current = volume;
    }
    setVolume(press.startVolume + deltaY / FADE_SPAN_PX);
  };

  const handleOrbPointerUp = (event: React.PointerEvent<HTMLButtonElement>) => {
    const press = orbPressRef.current;
    orbPressRef.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Ignore if not captured
    }
    if (!press) return;
    if (!press.moved) {
      toggleOpen();
    } else {
      scheduleAutoClose();
    }
  };

  const handleOrbKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      toggleOpen();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      cancelAutoClose();
      setIsOpen(true);
      setVolume(volume + 0.05);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      setVolume(volume - 0.05);
    }
  };

  const handleFaderPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsSliding(true);
    cancelAutoClose();
    lastTickRef.current = volume;
    applyFaderPointer(event.clientY);
  };

  const handleFaderPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!isSliding) return;
    applyFaderPointer(event.clientY);
  };

  const handleFaderPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!isSliding) return;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Ignore if not captured
    }
    setIsSliding(false);
    scheduleAutoClose();
  };

  const percent = Math.round(volume * 100);
  const isMuted = volume <= 0.001;
  // Reactive glow: soft white light that breathes with the level — the orb
  // rim and capsule never take a harsh or colored cast.
  const orbGlow = isMuted
    ? '0 12px 30px rgba(8, 12, 18, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.35)'
    : `0 12px 32px rgba(8, 12, 18, 0.30), 0 0 ${Math.round(12 + 24 * volume)}px rgba(255, 255, 255, ${Math.round((0.14 + 0.2 * volume) * 100) / 100}), inset 0 1px 0 rgba(255, 255, 255, 0.5)`;
  const capsuleGlow = `0 0 ${Math.round(14 + 20 * volume)}px rgba(255, 255, 255, ${Math.round((0.16 + 0.18 * volume) * 100) / 100}), 0 18px 42px rgba(10, 14, 20, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.5)`;
  const ticks = Array.from({ length: TICK_COUNT }, (_, index) => index / (TICK_COUNT - 1));

  return (
    <div
      ref={rootRef}
      className="fixed bottom-[6.35rem] right-5 z-40 flex flex-col items-center sm:bottom-[7.35rem] sm:right-8"
      data-testid="volume-fader-root"
    >
      <AnimatePresence>
        {isOpen && (
          <motion.div
            role="dialog"
            aria-label="Volume fader"
            initial={{ opacity: 0, y: 16, scaleY: 0.55 }}
            animate={{ opacity: 1, y: 0, scaleY: 1 }}
            exit={{ opacity: 0, y: 14, scaleY: 0.6 }}
            style={{ transformOrigin: 'bottom center', boxShadow: capsuleGlow }}
            transition={{ type: 'spring', stiffness: 420, damping: 26 }}
            className="spatial-glass mb-3 flex w-14 flex-col items-center rounded-[28px] px-1.5 pb-3 pt-2.5"
          >
            {/* Precise percentage readout */}
            <span
              data-testid="volume-percent"
              className="font-mono-tabular mb-2 text-[11px] font-semibold tracking-tight text-white/95"
            >
              {percent}%
            </span>

            {/* Vertical fader with pro-mixer tick marks */}
            <div
              ref={faderRef}
              role="slider"
              aria-label="Volume"
              aria-orientation="vertical"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              aria-valuetext={`${percent}%`}
              tabIndex={0}
              data-testid="volume-fader"
              onPointerDown={handleFaderPointerDown}
              onPointerMove={handleFaderPointerMove}
              onPointerUp={handleFaderPointerUp}
              onPointerCancel={handleFaderPointerUp}
              onKeyDown={(event) => {
                if (event.key === 'ArrowUp') {
                  event.preventDefault();
                  setVolume(volume + 0.05);
                  cancelAutoClose();
                } else if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  setVolume(volume - 0.05);
                  cancelAutoClose();
                }
              }}
              className="relative flex h-44 w-full touch-none cursor-ns-resize items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:ring-offset-0"
            >
              {/* Left tick rail */}
              <div className="absolute inset-y-3 left-0 flex flex-col items-start justify-between py-0.5">
                {ticks.map((tick) => (
                  <span
                    key={`l-${tick}`}
                    aria-hidden="true"
                    className={`h-px w-2 rounded-full transition-colors duration-100 ${
                      tick <= volume ? 'bg-white/70' : 'bg-white/20'
                    }`}
                  />
                ))}
              </div>

              {/* Right tick rail */}
              <div className="absolute inset-y-3 right-0 flex flex-col items-end justify-between py-0.5">
                {ticks.map((tick) => (
                  <span
                    key={`r-${tick}`}
                    aria-hidden="true"
                    className={`h-px w-2 rounded-full transition-colors duration-100 ${
                      tick <= volume ? 'bg-white/70' : 'bg-white/20'
                    }`}
                  />
                ))}
              </div>

              {/* Track */}
              <div className="relative h-full w-1.5 overflow-hidden rounded-full bg-white/15">
                <div
                  className="absolute bottom-0 left-0 w-full rounded-full"
                  style={{
                    height: `${percent}%`,
                    background:
                      'linear-gradient(180deg, rgba(255,255,255,0.98) 0%, rgba(255,255,255,0.62) 55%, rgba(228,236,242,0.5) 100%)',
                    boxShadow: isMuted ? 'none' : '0 0 12px rgba(255, 255, 255, 0.35)',
                    transition: isSliding ? 'none' : 'height 120ms ease-out',
                  }}
                />
              </div>

              {/* Thumb */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute h-4 w-4 rounded-full border border-white/70 bg-white"
                style={{
                  bottom: `calc(${percent}% - 8px)`,
                  boxShadow: isMuted ? '0 1px 4px rgba(0,0,0,0.35)' : '0 0 14px rgba(255, 255, 255, 0.45)',
                  transition: isSliding ? 'none' : 'bottom 120ms ease-out',
                }}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Speaker orb — same size as the radial "+" orb above which it sits */}
      <motion.div {...orbEntrance(4)} className="flex">
      <motion.button
        type="button"
        aria-expanded={isOpen}
        aria-label={isMuted ? 'Volume muted — open volume control' : 'Volume control'}
        data-testid="volume-orb"
        whileHover={{ scale: 1.05 }}
        whileTap={pressGesture}
        transition={springRelease}
        onPointerDown={handleOrbPointerDown}
        onPointerMove={handleOrbPointerMove}
        onPointerUp={handleOrbPointerUp}
        onPointerCancel={handleOrbPointerUp}
        onKeyDown={handleOrbKeyDown}
        className="spatial-glass relative flex h-14 w-14 touch-none items-center justify-center rounded-full text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        style={{ boxShadow: orbGlow }}
      >
        <motion.span
          animate={{ opacity: isMuted ? 0.75 : 1 }}
          className="flex items-center justify-center"
          style={{ filter: isMuted ? 'grayscale(1)' : 'drop-shadow(0 0 6px rgba(255,255,255,0.55))' }}
        >
          {isMuted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
        </motion.span>
      </motion.button>
      </motion.div>
    </div>
  );
}
