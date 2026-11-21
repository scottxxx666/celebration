import test from 'node:test';
import assert from 'node:assert/strict';
import { spriteFor } from '../src/objects/ObstacleSpawner.js';
import { OBSTACLE_SPRITES } from '../src/config/obstacleSprites.js';

test('spriteFor cycles through every sprite as the wave index grows', () => {
  const seen = new Set();
  for (let wi = 0; wi < OBSTACLE_SPRITES.length; wi++) seen.add(spriteFor(wi, 0).key);
  assert.equal(seen.size, OBSTACLE_SPRITES.length);
});

test('spriteFor never repeats a sprite within a wave', () => {
  for (let wi = 0; wi < 30; wi++) {
    for (let oi = 1; oi < 4; oi++) {
      assert.notEqual(spriteFor(wi, oi).key, spriteFor(wi, oi - 1).key);
    }
  }
});
