import { AnimatePresence, motion } from 'framer-motion';
import { AlignLeft } from 'lucide-react';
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
          aria-label="Live lyrics"
          aria-live="polite"
          data-testid="lyrics-ticker"
          initial={{ opacity: 0, y: 26, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 22, scale: 0.97 }}
          transition={springPanel}
          className="spatial-glass fixed inset-x-4 bottom-[11.5rem] z-[45] mx-auto max-w-md rounded-[22px] px-4 pb-3 pt-2.5"
        >
          <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/50">
            <AlignLeft className="h-3 w-3" />
            Live lyrics
            {translationLang ? <span className="normal-case tracking-normal">· {translationLang}</span> : null}
          </div>

          {lyrics.length === 0 ? (
            <p className="py-3 text-center text-xs text-white/55">
              Instrumental spatial track — no lyric lines embedded.
            </p>
          ) : (
            <div className="relative h-[86px] overflow-hidden">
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
                      className="block w-full truncate text-left text-[13px] leading-tight text-white/35 transition-colors hover:text-white/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                    >
                      {previous.text}
                    </button>
                  ) : (
                    <div className="h-[17px]" />
                  )}

                  {/* Live line — large, glowing, with per-line progress edge */}
                  <div className="mt-0.5">
                    <div
                      className="text-[17px] font-semibold leading-snug text-white"
                      style={{ textShadow: `0 0 18px ${accentColor}` }}
                      data-testid="live-lyric-line"
                    >
                      {current?.text}
                      {translatedLines?.[activeIndex] ? (
                        <span className="block text-xs font-normal leading-snug text-white/70">
                          {translatedLines[activeIndex]}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-1.5 h-[2px] w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${linePct}%`,
                          background: `linear-gradient(90deg, ${accentColor}, rgba(255,255,255,0.95))`,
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
                      className="mt-1.5 block w-full truncate text-left text-[13px] leading-tight text-white/50 transition-colors hover:text-white/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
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
