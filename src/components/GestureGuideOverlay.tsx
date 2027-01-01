import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeftRight,
  Hand,
  MousePointerClick,
  Sliders,
  Sparkles,
  Vibrate,
  X,
} from 'lucide-react';

interface GestureGuideOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  showHintsOnCanvas: boolean;
  onToggleHintsOnCanvas: () => void;
  hapticsEnabled: boolean;
  onToggleHaptics: () => void;
  hapticPulseCount: number;
  hapticIntensity: number;
  accentColor: string;
}

const GESTURE_ITEMS = [
  {
    icon: MousePointerClick,
    gesture: 'Center Tap · Space',
    action: 'Play or pause the active spatial stream',
  },
  {
    icon: ArrowLeftRight,
    gesture: 'Horizontal Swipe · ← / →',
    action: 'Spring-glide to previous or next track',
  },
  {
    icon: Sliders,
    gesture: 'Bottom Edge Drag · ↑ / ↓',
    action: 'Adjust acoustic volume without obscuring art',
  },
  {
    icon: Hand,
    gesture: 'Two-Finger Tap · G',
    action: 'Reveal or dismiss this gesture & haptic guide',
  },
];

export function GestureGuideOverlay({
  isOpen,
  onClose,
  showHintsOnCanvas,
  onToggleHintsOnCanvas,
  hapticsEnabled,
  onToggleHaptics,
  hapticPulseCount,
  hapticIntensity,
  accentColor,
}: GestureGuideOverlayProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Gestures and Haptics Guide"
          data-testid="gestures-overlay"
          initial={{ opacity: 0, y: 24, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.98 }}
          transition={{ type: 'spring', stiffness: 360, damping: 30 }}
          className="spatial-glass fixed inset-x-4 bottom-24 z-50 mx-auto flex max-h-[72dvh] max-w-lg flex-col overflow-hidden rounded-3xl p-5 sm:inset-x-auto sm:right-8 sm:bottom-28 sm:w-[420px] sm:p-6"
        >
          <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-3.5">
            <div>
              <div className="flex items-center gap-2">
                <Hand className="h-4 w-4 text-white/80" />
                <h2 className="text-base font-semibold tracking-tight text-white">
                  Gestures &amp; Haptics
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-white/60">
                Thumb-ergonomic controls and frequency-synced tactile pulses
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close gestures guide"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="no-scrollbar mt-4 flex-1 space-y-4 overflow-y-auto pr-1">
            {/* Gesture List */}
            <div className="space-y-2">
              {GESTURE_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.gesture}
                    className="flex items-center gap-3.5 rounded-2xl border border-white/8 bg-white/[0.03] px-3.5 py-2.5"
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/8 text-white/85">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white">
                        {item.gesture}
                      </div>
                      <div className="text-[11px] text-white/60">{item.action}</div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Frequency-Synced Haptic Feedback & Visual Pulse Monitor */}
            <div className="space-y-2.5 border-t border-white/10 pt-3.5">
              <button
                type="button"
                role="switch"
                aria-checked={hapticsEnabled}
                onClick={onToggleHaptics}
                className="flex w-full items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 text-left transition-colors hover:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <div className="flex items-center gap-3">
                  <div className="relative flex h-9 w-9 items-center justify-center">
                    <Vibrate className="relative z-10 h-4 w-4 text-white/85" />
                    {hapticsEnabled && hapticPulseCount > 0 && (
                      <motion.span
                        key={hapticPulseCount}
                        aria-hidden="true"
                        initial={{ opacity: 0.75, scale: 0.7 }}
                        animate={{ opacity: 0, scale: 1.55 }}
                        transition={{ duration: 0.38, ease: 'easeOut' }}
                        className="absolute inset-0 rounded-full border"
                        style={{
                          borderColor: accentColor,
                          boxShadow: `0 0 14px ${accentColor}`,
                        }}
                      />
                    )}
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-white">
                      Frequency-Synced Haptics
                    </div>
                    <div className="text-[11px] text-white/55">
                      {hapticsEnabled
                        ? `Active · Sub-bass pulse ${Math.round(hapticIntensity * 100)}%`
                        : 'Paused · Visual & vibration transients muted'}
                    </div>
                  </div>
                </div>

                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                    hapticsEnabled ? 'bg-emerald-400/90' : 'bg-white/20'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      hapticsEnabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </span>
              </button>

              {/* Subtle Canvas Gesture Hint Toggle */}
              <button
                type="button"
                role="switch"
                aria-checked={showHintsOnCanvas}
                onClick={onToggleHintsOnCanvas}
                className="flex w-full items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 text-left transition-colors hover:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <div className="flex items-center gap-3">
                  <Sparkles className="h-4 w-4 shrink-0 text-white/80" />
                  <div>
                    <div className="text-xs font-semibold text-white">
                      Canvas Gesture Hints
                    </div>
                    <div className="text-[11px] text-white/55">
                      Show subtle whisper cues on the main player
                    </div>
                  </div>
                </div>

                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                    showHintsOnCanvas ? 'bg-emerald-400/90' : 'bg-white/20'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      showHintsOnCanvas ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </span>
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
