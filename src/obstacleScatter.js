import {
  PLAYER_X, PLAYER_HW,
  SCATTER_PASS_MARGIN_PX, SCATTER_SPEED_X_MIN, SCATTER_SPEED_X_MAX, SCATTER_SPEED_Y_MIN, SCATTER_SPEED_Y_MAX,
  SCATTER_GRAVITY, SCATTER_SPIN_MIN_DEG, SCATTER_SPIN_MAX_DEG, SCATTER_DELAY_JITTER_MS, SCATTER_LIFE_MS,
  SCATTER_FADE_FRACTION,
} from './config/gameConfig.js';
import { rand } from './cameraDance.js';

const STILL = Object.freeze({ dx: 0, dy: 0, rotation: 0, alpha: 1 });
const GONE = Object.freeze({ dx: 0, dy: 0, rotation: 0, alpha: 0 });

// True once an obstacle (centre x, collision half-width hw) is clearly left of the player's hitbox.
export function hasPassedPlayer(obsX, obsHw) {
  return obsX + obsHw < PLAYER_X - PLAYER_HW - SCATTER_PASS_MARGIN_PX;
}

const between = (min, max, r) => min + (max - min) * r;

// Offset of a scattering obstacle `elapsedMs` after it passed the player, relative to where the
// world scroll alone would put it: { dx, dy } in px (+x right, +y down), rotation in radians,
// alpha 0..1 (0 = finished, remove it). Pure and deterministic from `seed` (a per-obstacle number).
export function scatterPose(elapsedMs, seed) {
  const delay = rand(seed * 5.31 + 0.1) * SCATTER_DELAY_JITTER_MS;
  const t = (elapsedMs - delay) / 1000;
  if (!(t > 0)) return STILL;
  const lifeS = SCATTER_LIFE_MS / 1000;
  if (t >= lifeS) return GONE;

  const side = rand(seed * 5.31 + 1.1) < 0.5 ? -1 : 1;
  const vx = side * between(SCATTER_SPEED_X_MIN, SCATTER_SPEED_X_MAX, rand(seed * 5.31 + 2.1));
  const vy = -between(SCATTER_SPEED_Y_MIN, SCATTER_SPEED_Y_MAX, rand(seed * 5.31 + 3.1));
  const spinSide = rand(seed * 5.31 + 4.1) < 0.5 ? -1 : 1;
  const spin = spinSide * between(SCATTER_SPIN_MIN_DEG, SCATTER_SPIN_MAX_DEG, rand(seed * 5.31 + 5.1));

  const fadeS = lifeS * SCATTER_FADE_FRACTION;
  const alpha = fadeS > 0 ? Math.min(1, (lifeS - t) / fadeS) : 1;
  return {
    dx: vx * t,
    dy: vy * t + 0.5 * SCATTER_GRAVITY * t * t,
    rotation: (spin * t * Math.PI) / 180,
    alpha,
  };
}
