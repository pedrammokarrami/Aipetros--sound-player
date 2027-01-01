import { motion } from 'framer-motion';
import { Heart, Plus } from 'lucide-react';
import { useRef } from 'react';

interface TopRightActionsProps {
  isFavorite: boolean;
  onToggleFavorite: () => void;
  onUploadAudioFile: (file: File) => void;
  accentColor: string;
}

const ORB_GLOW = (accentColor: string): string =>
  `0 12px 32px rgba(0,0,0,0.55), 0 0 22px ${accentColor}, inset 0 1px 0 rgba(255,255,255,0.32)`;

/**
 * Top-right stack of dark glassmorphism orbs, matching the bottom-right orb
 * theme: one imports an audio file into the player, one toggles the current
 * track's favorite state.
 */
export function TopRightActions({
  isFavorite,
  onToggleFavorite,
  onUploadAudioFile,
  accentColor,
}: TopRightActionsProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handlePickFile = () => {
    fileInputRef.current?.click();
  };

  return (
    <div
      className="fixed right-5 top-6 z-40 flex flex-col items-center gap-3.5 sm:right-8 sm:top-8"
      data-testid="top-right-actions"
    >
      {/* Add a track: opens the platform file picker, imports into the player */}
      <motion.button
        type="button"
        aria-label="Add a track from a file"
        data-testid="add-track-orb"
        title="Add a track"
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.94 }}
        onClick={handlePickFile}
        className="spatial-glass relative flex h-14 w-14 items-center justify-center rounded-full text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        style={{ boxShadow: ORB_GLOW(accentColor) }}
      >
        <span
          className="flex items-center justify-center"
          style={{ filter: 'drop-shadow(0 0 6px rgba(255,255,255,0.55))' }}
        >
          <Plus className="h-5 w-5" />
        </span>
      </motion.button>

      {/* Add to Favorites */}
      <motion.button
        type="button"
        aria-label={isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}
        aria-pressed={isFavorite}
        data-testid="favorite-orb"
        title={isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.94 }}
        onClick={onToggleFavorite}
        className={`spatial-glass relative flex h-14 w-14 items-center justify-center rounded-full text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
          isFavorite ? 'ring-1 ring-white/50' : ''
        }`}
        style={{
          boxShadow: isFavorite
            ? `0 0 30px ${accentColor}, inset 0 1px 0 rgba(255,255,255,0.42)`
            : ORB_GLOW(accentColor),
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

      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onUploadAudioFile(file);
          event.target.value = '';
        }}
      />
    </div>
  );
}
