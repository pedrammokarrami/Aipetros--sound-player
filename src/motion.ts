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
