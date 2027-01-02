import { AnimatePresence, motion } from 'framer-motion';
import { AlignLeft, Languages, Loader2, RotateCcw, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { orbEntrance, pressGesture, springRelease } from '../motion';

interface BottomLeftActionsProps {
  isLyricsOpen: boolean;
  onToggleLyrics: () => void;
  accentColor: string;
  hasLyrics: boolean;
  translationStatus: {
    status: 'idle' | 'loading' | 'error' | 'done';
    done?: number;
    total?: number;
    message?: string;
  };
  appliedLangLabel: string | null;
  onTranslate: (code: string, label: string) => void;
  onClearTranslation: () => void;
}

const LANGUAGES: Array<{ code: string; label: string }> = [
  { code: 'fa', label: 'Persian — فارسی' },
  { code: 'en', label: 'English' },
  { code: 'ar', label: 'Arabic — العربية' },
  { code: 'tr', label: 'Turkish — Türkçe' },
  { code: 'es', label: 'Spanish — Español' },
  { code: 'fr', label: 'French — Français' },
  { code: 'de', label: 'German — Deutsch' },
  { code: 'ru', label: 'Russian — Русский' },
  { code: 'hi', label: 'Hindi — हिन्दी' },
  { code: 'ur', label: 'Urdu — اردو' },
  { code: 'zh-CN', label: 'Chinese — 中文' },
  { code: 'ja', label: 'Japanese — 日本語' },
  { code: 'ko', label: 'Korean — 한국어' },
  { code: 'pt', label: 'Portuguese — Português' },
  { code: 'it', label: 'Italian — Italiano' },
];

/** Soft neutral glow: whites and soft grays only — no colored casts. */
const ORB_GLOW = (): string =>
  '0 12px 32px rgba(8, 12, 18, 0.30), 0 0 22px rgba(255, 255, 255, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.5)';

const ORB_GLOW_ACTIVE = (): string =>
  '0 0 30px rgba(255, 255, 255, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.6)';

/**
 * Bottom-left glass orb stack, mirroring the right-side orbs: one opens the
 * live synced lyrics, one opens the translate menu where a target language is
 * searched and the song lyrics are translated (result shown inside the
 * lyrics overlay).
 */
export function BottomLeftActions({
  isLyricsOpen,
  onToggleLyrics,
  accentColor,
  hasLyrics,
  translationStatus,
  appliedLangLabel,
  onTranslate,
  onClearTranslation,
}: BottomLeftActionsProps) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [query, setQuery] = useState('');

  const filteredLanguages = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return LANGUAGES;
    return LANGUAGES.filter((lang) => lang.label.toLowerCase().includes(needle) || lang.code.includes(needle));
  }, [query]);

  return (
    <div
      className="fixed bottom-6 left-5 z-[60] flex flex-col items-start gap-3.5 sm:bottom-8 sm:left-8"
      data-testid="bottom-left-actions"
    >
      <AnimatePresence>
        {isMenuOpen && (
          <motion.div
            role="dialog"
            aria-label="Translate lyrics"
            initial={{ opacity: 0, y: 16, scaleY: 0.65 }}
            animate={{ opacity: 1, y: 0, scaleY: 1 }}
            exit={{ opacity: 0, y: 14, scaleY: 0.7 }}
            style={{
              transformOrigin: 'bottom left',
              boxShadow:
                '0 0 24px rgba(255, 255, 255, 0.25), 0 18px 42px rgba(10, 14, 20, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.5)',
            }}
            transition={{ type: 'spring', stiffness: 420, damping: 26 }}
            className="spatial-glass mb-3 w-64 rounded-[24px] p-3"
            data-testid="translate-menu"
          >
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold tracking-tight text-white/95">
                <Languages className="h-3.5 w-3.5" /> Translate lyrics
              </span>
              <button
                type="button"
                aria-label="Close translate menu"
                onClick={() => setIsMenuOpen(false)}
                className="rounded-full p-0.5 text-white/60 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Language search */}
            <div className="relative mb-2">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/50" />
              <input
                type="text"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search language…"
                aria-label="Search language"
                className="w-full rounded-lg border border-white/15 bg-white/10 py-1.5 pl-8 pr-2 text-xs text-white placeholder:text-white/45 focus:border-white/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
              />
            </div>

            <div className="no-scrollbar flex max-h-44 flex-col gap-0.5 overflow-y-auto">
              {filteredLanguages.map((lang) => (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => onTranslate(lang.code, lang.label)}
                  disabled={translationStatus.status === 'loading' || !hasLyrics}
                  className="flex items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs text-white/85 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                >
                  <span className="truncate">{lang.label}</span>
                  {appliedLangLabel === lang.label ? (
                    <span className="ml-2 shrink-0 rounded-full bg-emerald-400/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">
                      ON
                    </span>
                  ) : null}
                </button>
              ))}
              {filteredLanguages.length === 0 ? (
                <p className="px-2 py-2 text-[11px] text-white/55">No language matches “{query}”.</p>
              ) : null}
            </div>

            {/* Status strip */}
            <div className="mt-2 border-t border-white/10 pt-2 text-[11px] text-white/75">
              {translationStatus.status === 'loading' ? (
                <span className="flex items-center gap-1.5" data-testid="translate-progress">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-white/80" />
                  {typeof translationStatus.done === 'number' &&
                  typeof translationStatus.total === 'number'
                    ? `Translating ${translationStatus.done}/${translationStatus.total}…`
                    : 'Translating with Petros AI…'}
                </span>
              ) : translationStatus.status === 'error' ? (
                <span className="text-rose-300" data-testid="translate-error">
                  {translationStatus.message}
                </span>
              ) : appliedLangLabel ? (
                <span className="flex items-center justify-between gap-2" data-testid="translate-applied">
                  <span className="truncate text-emerald-300">{appliedLangLabel} shown under each line</span>
                  <button
                    type="button"
                    onClick={onClearTranslation}
                    className="flex shrink-0 items-center gap-1 rounded-full border border-white/25 px-2 py-0.5 text-[10px] font-semibold text-white/85 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                  >
                    <RotateCcw className="h-3 w-3" /> Original
                  </button>
                </span>
              ) : (
                <span className="text-white/55">
                  {hasLyrics
                    ? 'Pick a language — Petros AI translates each line.'
                    : 'This track has no lyrics to translate.'}
                </span>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Live lyrics orb */}
      <motion.div {...orbEntrance(2)} className="flex">
      <motion.button
        type="button"
        aria-label={isLyricsOpen ? 'Close live lyrics' : 'Show live lyrics'}
        aria-pressed={isLyricsOpen}
        data-testid="lyrics-orb"
        title="Live lyrics"
        whileHover={{ scale: 1.05 }}
        whileTap={pressGesture}
        transition={springRelease}
        onClick={onToggleLyrics}
        className={`spatial-glass relative flex h-14 w-14 items-center justify-center rounded-full text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
          isLyricsOpen ? 'ring-1 ring-white/50' : ''
        }`}
        style={{
          boxShadow: isLyricsOpen ? ORB_GLOW_ACTIVE() : ORB_GLOW(),
        }}
      >
        <span
          className="flex items-center justify-center"
          style={{ filter: 'drop-shadow(0 0 6px rgba(255,255,255,0.55))' }}
        >
          <AlignLeft className="h-5 w-5" />
        </span>
      </motion.button>
      </motion.div>

      {/* Translate orb */}
      <motion.div {...orbEntrance(3)} className="flex">
      <motion.button
        type="button"
        aria-label="Translate lyrics"
        aria-expanded={isMenuOpen}
        data-testid="translate-orb"
        title="Translate lyrics"
        whileHover={{ scale: 1.05 }}
        whileTap={pressGesture}
        transition={springRelease}
        onClick={() => setIsMenuOpen((open) => !open)}
        className={`spatial-glass relative flex h-14 w-14 items-center justify-center rounded-full text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
          appliedLangLabel ? 'ring-1 ring-white/50' : ''
        }`}
        style={{
          boxShadow: appliedLangLabel ? ORB_GLOW_ACTIVE() : ORB_GLOW(),
        }}
      >
        <span
          className="flex items-center justify-center"
          style={{ filter: 'drop-shadow(0 0 6px rgba(255,255,255,0.55))' }}
        >
          <Languages className="h-5 w-5" />
        </span>
      </motion.button>
      </motion.div>
    </div>
  );
}
