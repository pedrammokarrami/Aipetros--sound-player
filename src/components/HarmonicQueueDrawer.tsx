import { AnimatePresence, motion } from 'framer-motion';
import { Disc3, Play, Sparkles, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { HarmonicSuggestion, SpatialMood, Track } from '../types/audio';
import { rankUpcomingTracks } from '../utils/harmonicMix';

interface HarmonicQueueDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  currentTrack: Track;
  catalog: Track[];
  autoMixEnabled: boolean;
  onToggleAutoMix: () => void;
  isCrossfading: boolean;
  onHarmonicTransition: (suggestion: HarmonicSuggestion) => void;
  accentColor: string;
}

const MOOD_FILTERS: Array<SpatialMood | 'All'> = [
  'All',
  'Luminous',
  'Deep Focus',
  'Ethereal',
  'Euphoric',
  'Atmospheric',
];

export function HarmonicQueueDrawer({
  isOpen,
  onClose,
  currentTrack,
  catalog,
  autoMixEnabled,
  onToggleAutoMix,
  isCrossfading,
  onHarmonicTransition,
  accentColor,
}: HarmonicQueueDrawerProps) {
  const [selectedMood, setSelectedMood] = useState<SpatialMood | 'All'>('All');

  const suggestions = useMemo(
    () => rankUpcomingTracks(currentTrack, catalog, selectedMood),
    [currentTrack, catalog, selectedMood]
  );

  const topMatch = suggestions[0] ?? null;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="AI DJ and Harmonic Mix"
          data-testid="ai-dj-drawer"
          initial={{ opacity: 0, y: 24, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.98 }}
          transition={{ type: 'spring', stiffness: 360, damping: 30 }}
          className="spatial-glass fixed inset-x-4 bottom-24 z-50 mx-auto flex max-h-[72dvh] max-w-xl flex-col overflow-hidden rounded-3xl p-5 sm:inset-x-auto sm:right-8 sm:bottom-28 sm:w-[476px] sm:p-6"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Disc3 className="h-4 w-4 text-white/80" />
                <h2 className="text-base font-semibold tracking-tight text-white">
                  AI DJ &amp; Harmonic Mix
                </h2>
              </div>
              <p className="mt-1 font-mono-tabular text-xs text-white/60">
                {currentTrack.bpm ?? '—'} BPM · Key {currentTrack.camelotKey ?? '—'} ({currentTrack.musicalKey}) · {currentTrack.mood}
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close AI DJ drawer"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Controls: Auto-Mix + Beat-Aligned Transition Preview */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              role="switch"
              aria-checked={autoMixEnabled}
              onClick={onToggleAutoMix}
              className={`flex min-h-[40px] items-center gap-2.5 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                autoMixEnabled
                  ? 'bg-white/18 text-white'
                  : 'bg-white/6 text-white/70 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full transition-colors ${
                  autoMixEnabled ? 'bg-emerald-400' : 'bg-white/30'
                }`}
              />
              <span>Auto-Harmonic Mix: {autoMixEnabled ? 'On' : 'Off'}</span>
            </button>

            {topMatch && (
              <button
                type="button"
                disabled={isCrossfading}
                onClick={() => onHarmonicTransition(topMatch)}
                data-testid="mix-next-button"
                className="flex min-h-[40px] items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-slate-950 transition-transform hover:bg-white/90 active:scale-[0.98] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                style={{ boxShadow: `0 8px 24px ${accentColor}` }}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>
                  {isCrossfading
                    ? 'Crossfading...'
                    : `Mix Next (${topMatch.recommendedCrossfadeSec}s)`}
                </span>
              </button>
            )}
          </div>

          {/* Interactive Mood Filter Tabs */}
          <div
            role="tablist"
            aria-label="Filter mixes by mood"
            className="mt-4 flex flex-wrap items-center gap-1.5"
          >
            {MOOD_FILTERS.map((mood) => {
              const active = selectedMood === mood;
              return (
                <button
                  key={mood}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedMood(mood)}
                  className={`min-h-[34px] shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                    active
                      ? 'bg-white/20 text-white'
                      : 'text-white/60 hover:bg-white/8 hover:text-white'
                  }`}
                >
                  {mood}
                </button>
              );
            })}
          </div>

          {/* Ranked Harmonic Track Suggestions */}
          <div className="no-scrollbar mt-3 flex-1 space-y-2 overflow-y-auto pr-1">
            {suggestions.length === 0 ? (
              <p className="py-8 text-center text-sm text-white/55">
                No other tracks match the {selectedMood} mood filter.
              </p>
            ) : (
              suggestions.map((item) => (
                <button
                  key={item.track.id}
                  type="button"
                  onClick={() => onHarmonicTransition(item)}
                  className="group flex w-full items-center gap-3.5 rounded-2xl border border-white/8 bg-white/[0.03] p-2.5 text-left transition-colors hover:border-white/20 hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-white/10">
                    <img
                      src={item.track.coverUrl}
                      alt={item.track.album}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100">
                      <Play className="h-4 w-4 fill-white text-white" />
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="truncate text-sm font-medium text-white">
                        {item.track.title}
                      </p>
                      <span className="font-mono-tabular shrink-0 text-[11px] text-white/65">
                        {Math.round(item.totalScore * 100)}% match
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-white/60">
                      {item.track.artist} · {item.track.mood}
                    </p>
                    <p className="mt-1 truncate font-mono-tabular text-[11px] text-white/50">
                      {item.compatibilityLabel} · {item.track.camelotKey ?? '—'} ·{' '}
                      {item.bpmDelta >= 0 ? `+${item.bpmDelta}` : item.bpmDelta} BPM ·{' '}
                      {item.recommendedCrossfadeSec}s
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
