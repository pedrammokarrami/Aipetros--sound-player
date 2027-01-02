import { AnimatePresence, motion } from 'framer-motion';
import { useMemo } from 'react';
import type { LyricLine } from '../types/audio';
import { findActiveLyricIndex } from '../utils/harmonicMix';
import { springPanel } from '../motion';

interface LyricsTickerProps {
  isOpen: boolean;
  lyrics: LyricLine[];
  currentTime: number;
  translatedLines?: string[];
  translationLang?: string;
  accentColor: string;
  onSeek: (timeSec: number) => void;
}

/**
 * Bottom lyrics stage: instead of a large overlay, the live lyric lives in a
 * slim glass band between the four corner orbs — previous line dimmed above,
 * the live line large with an accent glow and a per-line progress edge, and
 * the upcoming line below. Every line change slides up with a spring.
 */
export function LyricsTicker({
  isOpen,
  lyrics,
  currentTime,
  translatedLines,
  translationLang,
  accentColor,
  onSeek,
}: LyricsTickerProps) {
  const activeIndex = useMemo(() => findActiveLyricIndex(lyrics, currentTime), [lyrics, currentTime]);

  const lineStart = lyrics[activeIndex]?.time ?? 0;
  const lineEnd = lyrics[activeIndex + 1]?.time ?? lineStart + 6;
  const linePct = Math.min(
    100,
    Math.max(0, ((currentTime - lineStart) / Math.max(0.001, lineEnd - lineStart)) * 100)
  );

  const previous = activeIndex > 0 ? lyrics[activeIndex - 1] : null;
  const current = lyrics[activeIndex];
  const upcoming = activeIndex >= 0 && activeIndex + 1 < lyrics.length ? lyrics[activeIndex + 1] : null;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          role="region"
          aria-label={`Live lyrics${translationLang ? ` · ${translationLang}` : ''}`}
          aria-live="polite"
          data-testid="lyrics-ticker"
          initial={{ opacity: 0, y: 26, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 22, scale: 0.97 }}
          transition={springPanel}
          className="spatial-glass fixed bottom-[1.9rem] left-[5.5rem] right-[5.5rem] z-[45] rounded-[20px] px-3.5 py-2.5"
        >
          {/* Compact: no header — the band sits between the four corner orbs */}

          {lyrics.length === 0 ? (
            <p className="py-2 text-center text-xs text-white/55">
              Instrumental track — no lyrics.
            </p>
          ) : (
            <div className="relative h-[80px] overflow-hidden">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.div
                  key={activeIndex}
                  initial={{ y: 34, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: -34, opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                  className="absolute inset-x-0 top-0"
                >
                  {/* Previous line — dimmed, tappable to jump back */}
                  {previous ? (
                    <button
                      type="button"
                      onClick={() => onSeek(previous.time)}
                      aria-label={`Seek to ${previous.text}`}
                      className="block w-full truncate text-left text-[11px] leading-tight text-white/35 transition-colors hover:text-white/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                    >
                      {previous.text}
                    </button>
                  ) : (
                    <div className="h-[15px]" />
                  )}

                  {/* Live line — glowing, with per-line progress edge */}
                  <div className="mt-0.5">
                    <div
                      className="text-[15px] font-semibold leading-snug text-white"
                      style={{ textShadow: '0 0 14px rgba(255, 255, 255, 0.4)' }}
                      data-testid="live-lyric-line"
                    >
                      {current?.text}
                      {translatedLines?.[activeIndex] ? (
                        <span className="block text-[11px] font-normal leading-snug text-white/70">
                          {translatedLines[activeIndex]}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-1 h-[2px] w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${linePct}%`,
                          background: 'linear-gradient(90deg, rgba(255,255,255,0.9), rgba(255,255,255,0.95))',
                          transition: 'width 200ms linear',
                        }}
                      />
                    </div>
                  </div>

                  {/* Upcoming line — quiet, tappable to jump forward */}
                  {upcoming ? (
                    <button
                      type="button"
                      onClick={() => onSeek(upcoming.time)}
                      aria-label={`Seek to ${upcoming.text}`}
                      className="mt-1 block w-full truncate text-left text-[11px] leading-tight text-white/50 transition-colors hover:text-white/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                    >
                      {upcoming.text}
                    </button>
                  ) : null}
                </motion.div>
              </AnimatePresence>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
