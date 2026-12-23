// Spin-bike rider frames (docs/image-assets.md "Spin-bike riders"), made by tools/prep-spinbike-frames.py.
// Each image is the whole row of riders; a `lower` (legs + bike) and an `upper` (torso, arms, bar) are stacked.
// Empty when SPINBIKE_SPRITES is off, so BootScene loads nothing for the code-drawn fallback.
import { SPINBIKE_SPRITES, SPINBIKE_WAVE_STEPS_MAX } from './gameConfig.js';

const NAMES = [
  'lower-0', 'lower-1', 'lower-3',
  'upper-grip-up', 'upper-grip-nod',
  ...Array.from({ length: 2 * SPINBIKE_WAVE_STEPS_MAX + 1 }, (_, i) => `upper-wave${i - SPINBIKE_WAVE_STEPS_MAX}`),
];

export const spinBikeKey = name => `spinbike-${name}`;

export const SPINBIKE_FRAMES = SPINBIKE_SPRITES
  ? NAMES.map(name => ({ key: spinBikeKey(name), file: `assets/sprites/spinbike/${name}.png` }))
  : [];
