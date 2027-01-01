import { AnimatePresence, motion } from 'framer-motion';
import { AlignLeft, X } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import type { LyricLine } from '../types/audio';
import { findActiveLyricIndex, formatTimecode } from '../utils/harmonicMix';

interface LyricsOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  trackTitle: string;
  artist: string;
  lyrics: LyricLine[];
  currentTime: number;
  onSeek: (timeSec: number) => void;
  /** Optional per-line translation shown under each original line. */
  translatedLines?: string[];
  translationLang?: string;
}

export function LyricsOverlay({
  isOpen,
  onClose,
  trackTitle,
  artist,
  lyrics,
  currentTime,
  onSeek,
  translatedLines,
  translationLang,
}: LyricsOverlayProps) {
  const activeIndex = useMemo(
    () => findActiveLyricIndex(lyrics, currentTime),
    [lyrics, currentTime]
  );
  const activeLineRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (isOpen && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [activeIndex, isOpen]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Live synced lyrics"
          data-testid="lyrics-overlay"
          initial={{ opacity: 0, y: 22, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 18, scale: 0.98 }}
          transition={{ type: 'spring', stiffness: 360, damping: 30 }}
          className="spatial-glass fixed inset-x-4 bottom-24 z-50 mx-auto flex max-h-[68dvh] max-w-lg flex-col overflow-hidden rounded-3xl p-5 sm:inset-x-auto sm:right-8 sm:bottom-28 sm:w-[420px] sm:p-6"
        >
          <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-3.5">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <AlignLeft className="h-4 w-4 text-white/80" />
                <h2 className="text-base font-semibold tracking-tight text-white">
                  Live Lyrics
                </h2>
              </div>
              <p className="mt-0.5 truncate text-xs text-white/60">
                {trackTitle} · {artist}
                {translatedLines && translationLang ? ` · ${translationLang}` : ''}
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close live lyrics"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="no-scrollbar mt-4 flex-1 space-y-2.5 overflow-y-auto py-2 pr-1">
            {lyrics.length === 0 ? (
              <p className="py-10 text-center text-sm text-white/55">
                Instrumental spatial track — no subtitle track embedded.
              </p>
            ) : (
              lyrics.map((line, index) => {
                const isActive = index === activeIndex;
                const isPast = index < activeIndex;

                return (
                  <button
                    key={`${line.time}-${index}`}
                    ref={isActive ? activeLineRef : null}
                    type="button"
                    onClick={() => onSeek(line.time)}
                    className={`group flex w-full items-baseline gap-3 rounded-xl px-3 py-2 text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                      isActive
                        ? 'bg-white/12 text-white'
                        : isPast
                          ? 'text-white/40 hover:bg-white/6 hover:text-white/75'
                          : 'text-white/65 hover:bg-white/6 hover:text-white'
                    }`}
                  >
                    <span className="font-mono-tabular shrink-0 text-[11px] text-white/40">
                      {formatTimecode(line.time)}
                    </span>
                    <span
                      className={`text-[15px] leading-relaxed transition-all ${
                        isActive ? 'font-semibold text-white' : 'font-normal'
                      }`}
                    >
                      {isActive ? (
                        <motion.span
                          key={`live-${index}`}
                          initial={{ opacity: 0.25, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.4, ease: 'easeOut' }}
                          className="inline-block"
                          data-testid="live-lyric-line"
                        >
                          {line.text}
                          {translatedLines?.[index] ? (
                            <span className="mt-0.5 block text-[12px] font-normal leading-snug text-white/75">
                              {translatedLines[index]}
                            </span>
                          ) : null}
                        </motion.span>
                      ) : (
                        <>
                          {line.text}
                          {translatedLines?.[index] ? (
                            <span className="mt-0.5 block text-[12px] font-normal leading-snug text-white/55">
                              {translatedLines[index]}
                            </span>
                          ) : null}
                        </>
                      )}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
