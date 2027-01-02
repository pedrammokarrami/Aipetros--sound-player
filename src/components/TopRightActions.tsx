import { AnimatePresence, motion } from 'framer-motion';
import { Check, Heart, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Track } from '../types/audio';
import { pressGesture, orbEntrance, springPanel, springRelease } from '../motion';

interface TopRightActionsProps {
  isFavorite: boolean;
  onToggleFavorite: () => void;
  accentColor: string;
  /** Current tracks saved in the playlist (already resolved to Track objects). */
  playlistTracks: Track[];
  isInPlaylist: boolean;
  onTogglePlaylist: () => void;
  onRemovePlaylistTrack: (trackId: string) => void;
  onPlayPlaylistTrack: (trackId: string) => void;
}

/** Soft neutral glow: whites and soft grays only — no colored casts. */
const ORB_GLOW = (): string =>
  '0 12px 32px rgba(8, 12, 18, 0.30), 0 0 22px rgba(255, 255, 255, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.5)';

const ORB_GLOW_ACTIVE = (): string =>
  '0 0 30px rgba(255, 255, 255, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.6)';

/**
 * Top-right stack of dark glassmorphism orbs, matching the bottom-right orb
 * theme: the add orb saves the current track into the persistent playlist
 * (opening a glass playlist capsule above it), the heart toggles the
 * favorite state.
 */
export function TopRightActions({
  isFavorite,
  onToggleFavorite,
  accentColor,
  playlistTracks,
  isInPlaylist,
  onTogglePlaylist,
  onRemovePlaylistTrack,
  onPlayPlaylistTrack,
}: TopRightActionsProps) {
  const [isPlaylistOpen, setIsPlaylistOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  // Outside press closes the playlist capsule softly.
  useEffect(() => {
    if (!isPlaylistOpen) return undefined;
    const handleOutsidePointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setIsPlaylistOpen(false);
      }
    };
    window.addEventListener('pointerdown', handleOutsidePointerDown);
    return () => window.removeEventListener('pointerdown', handleOutsidePointerDown);
  }, [isPlaylistOpen]);

  return (
    <div
      ref={rootRef}
      className="fixed right-5 top-6 z-40 flex flex-col items-center gap-3.5 sm:right-8 sm:top-8"
      data-testid="top-right-actions"
    >
      {/* Add to playlist: saves the current track; tap again to remove it.
          The capsule is absolutely anchored above the stack, so the orbs
          themselves never shift when it opens. */}
      <AnimatePresence>
        {isPlaylistOpen && (
            <motion.div
              role="dialog"
              aria-label="Playlist"
              initial={{ opacity: 0, y: 14, scaleY: 0.6 }}
              animate={{ opacity: 1, y: 0, scaleY: 1 }}
              exit={{ opacity: 0, y: 12, scaleY: 0.65 }}
              style={{
                left: '50%',
                marginLeft: '-7rem',
                transformOrigin: 'bottom center',
                boxShadow:
                  '0 0 24px rgba(255, 255, 255, 0.25), 0 18px 42px rgba(10, 14, 20, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.5)',
              }}
              transition={springPanel}
              className="spatial-glass absolute bottom-full mb-3 w-56 rounded-[24px] p-3"
              data-testid="playlist-capsule"
            >
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="text-[11px] font-semibold tracking-tight text-white/95">
                Playlist · {playlistTracks.length}
              </span>
              <button
                type="button"
                aria-label="Close playlist"
                onClick={() => setIsPlaylistOpen(false)}
                className="rounded-full p-0.5 text-white/60 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {playlistTracks.length === 0 ? (
              <p className="px-1 pb-1 text-[11px] leading-relaxed text-white/70">
                Playlist is empty — tap the + orb to add the current track.
              </p>
            ) : (
              <div className="no-scrollbar flex max-h-56 flex-col gap-1 overflow-y-auto">
                {playlistTracks.map((track) => (
                  <div
                    key={track.id}
                    className="flex items-center gap-2 rounded-xl px-1.5 py-1.5 transition-colors hover:bg-white/10"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onPlayPlaylistTrack(track.id);
                        setIsPlaylistOpen(false);
                      }}
                      className="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                    >
                      <span className="block truncate text-xs font-semibold text-white/95">
                        {track.title}
                      </span>
                      <span className="block truncate text-[10px] text-white/60">
                        {track.artist} · {track.album}
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${track.title} from playlist`}
                      onClick={() => onRemovePlaylistTrack(track.id)}
                      className="rounded-full p-1 text-white/55 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Add to playlist: saves the current track; tap again to remove it.
          The small badge opens/closes the playlist capsule. */}
      <motion.div {...orbEntrance(0)} className="relative flex">
        <motion.button
          type="button"
          aria-label={isInPlaylist ? 'Remove from playlist' : 'Add to playlist'}
          aria-pressed={isInPlaylist}
          data-testid="playlist-orb"
          title={isInPlaylist ? 'Remove from playlist' : 'Add to playlist'}
          whileHover={{ scale: 1.05 }}
          whileTap={pressGesture}
          transition={springRelease}
          onClick={onTogglePlaylist}
          className={`spatial-glass relative flex h-14 w-14 items-center justify-center rounded-full text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
            isInPlaylist ? 'ring-1 ring-white/50' : ''
          }`}
          style={{
            boxShadow: isInPlaylist ? ORB_GLOW_ACTIVE() : ORB_GLOW(),
          }}
        >
          <motion.span
            animate={{ scale: isInPlaylist ? 1.12 : 1 }}
            transition={{ type: 'spring', stiffness: 360, damping: 22 }}
            className="flex items-center justify-center"
            style={{ filter: 'drop-shadow(0 0 6px rgba(255,255,255,0.55))' }}
          >
            {isInPlaylist ? (
              <Check className="h-5 w-5 text-emerald-300" />
            ) : (
              <Plus className="h-5 w-5" />
            )}
          </motion.span>
        </motion.button>

        <button
          type="button"
          aria-label={isPlaylistOpen ? 'Close playlist' : 'Open playlist'}
          aria-expanded={isPlaylistOpen}
          data-testid="playlist-badge"
          onClick={() => setIsPlaylistOpen((open) => !open)}
          className="font-mono-tabular absolute -bottom-1.5 left-1/2 flex h-5 min-w-5 -translate-x-1/2 items-center justify-center rounded-full border border-white/40 bg-[#101623]/95 px-1 text-[10px] font-bold text-white/90 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
        >
          {playlistTracks.length}
        </button>
      </motion.div>

      {/* Add to Favorites */}
      <motion.div {...orbEntrance(1)} className="flex">
      <motion.button
        type="button"
        aria-label={isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}
        aria-pressed={isFavorite}
        data-testid="favorite-orb"
        title={isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}
        whileHover={{ scale: 1.05 }}
        whileTap={pressGesture}
        transition={springRelease}
        onClick={onToggleFavorite}
        className={`spatial-glass relative flex h-14 w-14 items-center justify-center rounded-full text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
          isFavorite ? 'ring-1 ring-white/50' : ''
        }`}
        style={{
          boxShadow: isFavorite ? ORB_GLOW_ACTIVE() : ORB_GLOW(),
        }}
      >
        <motion.span
          animate={{ scale: isFavorite ? 1.12 : 1 }}
          transition={{ type: 'spring', stiffness: 360, damping: 22 }}
          className="flex items-center justify-center"
          style={{ filter: 'drop-shadow(0 0 6px rgba(255,255,255,0.4))' }}
        >
          <Heart
            className={`h-5 w-5 transition-colors duration-200 ${
              isFavorite ? 'fill-rose-400 text-rose-400' : ''
            }`}
          />
        </motion.span>
      </motion.button>
      </motion.div>
    </div>
  );
}
