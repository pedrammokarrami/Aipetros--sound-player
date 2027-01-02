// Aether Motion System — shared motion tokens so every surface moves with the
// same physics: instant press, springy release with a slight overshoot.
// Panel expansions, icon morphs and track transitions all inherit from here.

/** Pressed state for touchable glass: shrink and sink into the glass. */
export const pressGesture = { scale: 0.9, y: 2 };

/** Release/back gesture: fast spring with a small overshoot. */
export const springRelease = { type: 'spring' as const, stiffness: 420, damping: 22, mass: 0.9 };

/** Panel / capsule expansion from its anchor. */
export const springPanel = { type: 'spring' as const, stiffness: 420, damping: 26 };

/** Icon morphs (play ↔ pause, plus ↔ check). */
export const springIcon = { type: 'spring' as const, stiffness: 400, damping: 24 };

/** Track artwork / hero transitions. */
export const springTrack = { type: 'spring' as const, stiffness: 320, damping: 30 };

/** Slow ambient blends (palette, glow). */
export const ambientBlend = { duration: 0.9, ease: 'easeOut' as const };

// Entrance choreography: the six corner controls fade in across a total
// 3-second window in a random order, regenerated once per page load.
const ENTRANCE_SLOTS = 6;
const entranceOrder: number[] = (() => {
  const order = Array.from({ length: ENTRANCE_SLOTS }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
})();
const ENTRANCE_LAST_START_S = 2.3;
const ENTRANCE_DURATION_S = 0.7;

/** Per-orb mount animation; spread it on a motion.div wrapper around the orb. */
export function orbEntrance(slot: number) {
  const rank = entranceOrder[((slot % ENTRANCE_SLOTS) + ENTRANCE_SLOTS) % ENTRANCE_SLOTS];
  return {
    initial: { opacity: 0, scale: 0.86, y: 8 },
    animate: { opacity: 1, scale: 1, y: 0 },
    transition: {
      delay: (rank / (ENTRANCE_SLOTS - 1)) * ENTRANCE_LAST_START_S,
      duration: ENTRANCE_DURATION_S,
      ease: 'easeOut' as const,
    },
  };
}
