import { GAME_WIDTH, PLANET_START_MS, PLANET_END_MS, PLANET_DIAMETER, PLANET_DRIFT_PX_PER_S } from './config/gameConfig.js';

// Centre x of the planet at song time, or null before it starts. Enters just past the right edge and drifts left at
// the backdrop's speed; time is clamped at PLANET_END_MS (the run-out freezes the world there).
export function planetX(songMs) {
  if (!(songMs >= PLANET_START_MS)) return null;
  const startX = GAME_WIDTH + PLANET_DIAMETER / 2 + 10;
  const elapsed = Math.min(songMs, PLANET_END_MS) - PLANET_START_MS;
  return startX - PLANET_DRIFT_PX_PER_S * (elapsed / 1000);
}
