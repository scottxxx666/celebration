import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planetX } from '../src/planetPose.js';
import { sectionAt } from '../src/config/sections.js';
import {
  GAME_WIDTH, PLANET_START_MS, PLANET_END_MS, PLANET_DIAMETER, PLANET_DRIFT_PX_PER_S, PLANET_DEPTH, PLANET_Y,
  WALK_ZONE_TOP, BIKE_DEPTH, OBSTACLE_TIMING_SPEED, SCENERY_PARALLAX,
} from '../src/config/gameConfig.js';

test('hidden before the start, including negative and NaN times', () => {
  assert.equal(planetX(PLANET_START_MS - 1), null);
  assert.equal(planetX(-500), null);
  assert.equal(planetX(NaN), null);
});

test('starts fully off the right edge', () => {
  assert.ok(planetX(PLANET_START_MS) - PLANET_DIAMETER / 2 >= GAME_WIDTH);
});

test('drifts left linearly at the backdrop speed', () => {
  assert.equal(PLANET_DRIFT_PX_PER_S, OBSTACLE_TIMING_SPEED * SCENERY_PARALLAX);
  const dx = planetX(PLANET_START_MS) - planetX(PLANET_START_MS + 1000);
  assert.ok(Math.abs(dx - PLANET_DRIFT_PX_PER_S) < 1e-9);
});

test('is fully on screen before the win, and stays put after it (run-out, seeks past it)', () => {
  const end = planetX(PLANET_END_MS);
  assert.ok(end + PLANET_DIAMETER / 2 <= GAME_WIDTH + PLANET_DIAMETER / 2 && end - PLANET_DIAMETER / 2 < GAME_WIDTH - PLANET_DIAMETER / 2, 'well into the screen at the win');
  assert.equal(planetX(PLANET_END_MS + 5000), end);
});

test('enters only once the camera effects are over (a plain section, world speed multiplier 1)', () => {
  const s = sectionAt(PLANET_START_MS);
  assert.equal(s.speedMult, 1);
  assert.ok(!s.rotate && !s.dance && !s.jitter && !s.zoomPush);
  assert.ok(!sectionAt(PLANET_END_MS - 1).rotate);
});

test('sits inside the sky, below the SpinBikes depth', () => {
  assert.ok(PLANET_Y + PLANET_DIAMETER / 2 <= WALK_ZONE_TOP);
  assert.ok(PLANET_DEPTH < BIKE_DEPTH);
});
