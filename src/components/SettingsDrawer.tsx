import { AnimatePresence, motion } from 'framer-motion';
import { BatteryCharging, SlidersHorizontal, Upload, X } from 'lucide-react';
import { useRef } from 'react';
import { EQ_PRESETS } from '../data/tracks';
import type { EqPresetId } from '../types/audio';

interface SettingsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  eqPreset: EqPresetId;
  onSelectEqPreset: (preset: EqPresetId) => void;
  adaptiveBalance: number;
  onChangeAdaptiveBalance: (value: number) => void;
  lowSpecMode: boolean;
  onToggleLowSpecMode: () => void;
  onUploadAudioFile: (file: File) => void;
}

export function SettingsDrawer({
  isOpen,
  onClose,
  eqPreset,
  onSelectEqPreset,
  adaptiveBalance,
  onChangeAdaptiveBalance,
  lowSpecMode,
  onToggleLowSpecMode,
  onUploadAudioFile,
}: SettingsDrawerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Settings and Adaptive Audio"
          data-testid="settings-drawer"
          initial={{ opacity: 0, y: 24, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.98 }}
          transition={{ type: 'spring', stiffness: 360, damping: 30 }}
          className="spatial-glass fixed inset-x-4 bottom-24 z-50 mx-auto flex max-h-[72dvh] max-w-lg flex-col overflow-hidden rounded-3xl p-5 sm:inset-x-auto sm:right-8 sm:bottom-28 sm:w-[420px] sm:p-6"
        >
          <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-3.5">
            <div>
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-white/80" />
                <h2 className="text-base font-semibold tracking-tight text-white">
                  Adaptive Audio &amp; Performance
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-white/60">
                Real-time acoustic shaping and device energy profile
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close settings drawer"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="no-scrollbar mt-4 flex-1 space-y-5 overflow-y-auto pr-1">
            {/* EQ Frequency Presets */}
            <section>
              <h3 className="text-xs font-medium text-white/75">
                Equalizer &amp; Frequency Profile
              </h3>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                {EQ_PRESETS.map((preset) => {
                  const active = eqPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onSelectEqPreset(preset.id)}
                      className={`flex min-h-[54px] flex-col justify-center rounded-2xl border px-3.5 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                        active
                          ? 'border-white/40 bg-white/16 text-white'
                          : 'border-white/10 bg-white/[0.03] text-white/75 hover:bg-white/[0.07]'
                      }`}
                    >
                      <span className="text-xs font-semibold">{preset.label}</span>
                      <span className="mt-0.5 truncate text-[11px] text-white/55">
                        {preset.description}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Adaptive Environment Sound Balancing */}
            <section className="border-t border-white/10 pt-4">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="adaptive-balance-slider" className="font-medium text-white/80">
                  Ambient Room Warmth
                </label>
                <span className="font-mono-tabular text-white/60">
                  {Math.round(adaptiveBalance * 100)}%
                </span>
              </div>
              <input
                id="adaptive-balance-slider"
                type="range"
                min={0}
                max={100}
                value={Math.round(adaptiveBalance * 100)}
                onChange={(e) => onChangeAdaptiveBalance(Number(e.target.value) / 100)}
                className="spatial-range mt-3 w-full"
              />
              <div className="mt-1.5 flex justify-between text-[11px] text-white/45">
                <span>Open Studio Air</span>
                <span>Intimate Warmth</span>
              </div>
            </section>

            {/* Low-Spec / Battery Saver Toggle */}
            <section className="border-t border-white/10 pt-4">
              <button
                type="button"
                role="switch"
                aria-checked={lowSpecMode}
                data-testid="low-spec-toggle"
                onClick={onToggleLowSpecMode}
                className="flex w-full items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 text-left transition-colors hover:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <div className="flex items-start gap-3">
                  <BatteryCharging className="mt-0.5 h-4 w-4 shrink-0 text-white/80" />
                  <div>
                    <div className="text-xs font-semibold text-white">
                      Low-Spec &amp; Battery Saver
                    </div>
                    <div className="mt-0.5 text-[11px] text-white/55">
                      Caps aura visualizer to 20 fps and disables heavy glass blur
                    </div>
                  </div>
                </div>

                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                    lowSpecMode ? 'bg-emerald-400/90' : 'bg-white/20'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      lowSpecMode ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </span>
              </button>
            </section>

            {/* Optional Local Audio File Loader */}
            <section className="border-t border-white/10 pt-4">
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    onUploadAudioFile(file);
                    e.target.value = '';
                  }
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/[0.05] px-4 py-2.5 text-xs font-medium text-white/85 transition-colors hover:bg-white/[0.1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <Upload className="h-4 w-4" />
                <span>Play Local Audio File (.mp3, .wav, .flac)</span>
              </button>
            </section>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
