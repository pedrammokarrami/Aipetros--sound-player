import { AnimatePresence, motion } from 'framer-motion';
import {
  AlignLeft,
  Disc3,
  Hand,
  Heart,
  Plus,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { ActiveOverlay } from '../types/audio';

interface RadialActionMenuProps {
  isOpen: boolean;
  onToggleOpen: () => void;
  activeOverlay: ActiveOverlay;
  onSelectOverlay: (overlay: ActiveOverlay) => void;
  isFavorite: boolean;
  onToggleFavorite: () => void;
  accentColor: string;
}

interface RadialModuleItem {
  id: 'ai-dj' | 'gestures' | 'lyrics' | 'settings' | 'favorite';
  label: string;
  angleDeg: number;
  radiusPx: number;
}

const RADIAL_ITEMS: RadialModuleItem[] = [
  { id: 'ai-dj', label: 'AI DJ Mix', angleDeg: 90, radiusPx: 204 },
  { id: 'gestures', label: 'Gestures', angleDeg: 112.5, radiusPx: 204 },
  { id: 'lyrics', label: 'Lyrics', angleDeg: 135, radiusPx: 204 },
  { id: 'settings', label: 'Audio EQ', angleDeg: 157.5, radiusPx: 204 },
  { id: 'favorite', label: 'Favorite', angleDeg: 180, radiusPx: 204 },
];

export function RadialActionMenu({
  isOpen,
  onToggleOpen,
  activeOverlay,
  onSelectOverlay,
  isFavorite,
  onToggleFavorite,
  accentColor,
}: RadialActionMenuProps) {
  const handleItemClick = (id: RadialModuleItem['id']) => {
    if (id === 'favorite') {
      onToggleFavorite();
      return;
    }
    onSelectOverlay(activeOverlay === id ? 'none' : id);
    onToggleOpen();
  };

  const renderIcon = (id: RadialModuleItem['id']) => {
    switch (id) {
      case 'ai-dj':
        return <Disc3 className="h-5 w-5" />;
      case 'gestures':
        return <Hand className="h-5 w-5" />;
      case 'lyrics':
        return <AlignLeft className="h-5 w-5" />;
      case 'settings':
        return <SlidersHorizontal className="h-5 w-5" />;
      case 'favorite':
        return (
          <Heart
            className={`h-5 w-5 transition-transform duration-200 ${
              isFavorite ? 'fill-rose-400 text-rose-400 scale-110' : ''
            }`}
          />
        );
    }
  };

  return (
    <div
      className="fixed bottom-6 right-5 z-40 sm:bottom-8 sm:right-8"
      data-testid="radial-menu-root"
    >
      {/* Subtle scrim when radial menu is open to aid legibility & click-away */}
      <AnimatePresence>
        {isOpen && (
          <motion.button
            type="button"
            aria-label="Close radial menu"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onToggleOpen}
            className="fixed inset-0 z-30 bg-black/60"
          />
        )}
      </AnimatePresence>

      <div className="relative z-40 flex items-center justify-center">
        {/* Radial Fan Items */}
        <AnimatePresence>
          {isOpen &&
            RADIAL_ITEMS.map((item, idx) => {
              const rad = (item.angleDeg * Math.PI) / 180;
              const tx = Math.round(Math.cos(rad) * item.radiusPx);
              const ty = Math.round(-Math.sin(rad) * item.radiusPx);
              const isItemActive =
                item.id === 'favorite' ? isFavorite : activeOverlay === item.id;

              return (
                <motion.div
                  key={item.id}
                  initial={{ opacity: 0, x: 0, y: 0, scale: 0.5 }}
                  animate={{ opacity: 1, x: tx, y: ty, scale: 1 }}
                  exit={{ opacity: 0, x: 0, y: 0, scale: 0.5 }}
                  transition={{
                    type: 'spring',
                    stiffness: 420,
                    damping: 26,
                    delay: idx * 0.028,
                  }}
                  className="absolute flex flex-col items-center"
                >
                  <button
                    type="button"
                    aria-label={
                      item.id === 'favorite'
                        ? isFavorite
                          ? 'Remove from Favorites'
                          : 'Add to Favorites'
                        : item.label
                    }
                    aria-pressed={isItemActive}
                    onClick={() => handleItemClick(item.id)}
                    className={`group relative flex h-12 w-12 items-center justify-center rounded-full transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 ${
                      isItemActive
                        ? 'spatial-glass text-white ring-1 ring-white/50'
                        : 'spatial-glass-subtle text-white/85 hover:text-white'
                    }`}
                    style={
                      isItemActive
                        ? { boxShadow: `0 0 24px ${accentColor}` }
                        : undefined
                    }
                  >
                    {renderIcon(item.id)}
                  </button>
                  <span className="pointer-events-none mt-1.5 whitespace-nowrap text-[11px] font-medium tracking-tight text-white/85 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
                    {item.label}
                  </span>
                </motion.div>
              );
            })}
        </AnimatePresence>

        {/* Luminous Floating Glass Trigger Orb */}
        <motion.button
          type="button"
          onClick={onToggleOpen}
          aria-expanded={isOpen}
          aria-label={isOpen ? 'Close spatial radial menu' : 'Open spatial radial menu'}
          data-testid="radial-orb-trigger"
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.94 }}
          className="spatial-glass relative flex h-14 w-14 items-center justify-center rounded-full text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          style={{
            boxShadow: isOpen
              ? `0 0 32px ${accentColor}, inset 0 1px 0 rgba(255,255,255,0.45)`
              : `0 12px 32px rgba(0,0,0,0.55), 0 0 22px ${accentColor}, inset 0 1px 0 rgba(255,255,255,0.32)`,
          }}
        >
          <motion.span
            animate={{ rotate: isOpen ? 90 : 0 }}
            transition={{ type: 'spring', stiffness: 360, damping: 24 }}
            className="flex items-center justify-center"
          >
            {isOpen ? <X className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
          </motion.span>
        </motion.button>
      </div>
    </div>
  );
}
