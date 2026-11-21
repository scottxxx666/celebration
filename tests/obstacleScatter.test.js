import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasPassedPlayer, scatterPose } from '../src/obstacleScatter.js';
import { SECTIONS } from '../src/config/sections.js';
import { snapToTrackBeat } from '../src/Conductor.js';
import { PLAYER_X, PLAYER_HW, SCATTER_PASS_MARGIN_PX, SCATTER_DELAY_JITTER_MS, SCATTER_LIFE_MS } from '../src/config/gameConfig.js';

const END = SCATTER_DELAY_JITTER_MS + SCATTER_LIFE_MS;

test('scatterPose is deterministic and differs between seeds', () => {
  assert.deepEqual(scatterPose(700, 3), scatterPose(700, 3));
  const poses = new Set([1, 2, 3, 4, 5, 6].map(seed => JSON.stringify(scatterPose(700, seed))));
  assert.ok(poses.size > 1);
});

test('no offset or fade before the burst (elapsed <= 0 or negative)', () => {
  for (const elapsed of [-5000, -1, 0]) {
    assert.deepEqual(scatterPose(elapsed, 7), { dx: 0, dy: 0, rotation: 0, alpha: 1 });
  }
});

test('alpha never increases and reaches 0 by the end of life + max delay', () => {
  let prev = 1;
  for (let ms = 0; ms <= END; ms += 10) {
    const { alpha } = scatterPose(ms, 11);
    assert.ok(alpha <= prev && alpha >= 0);
    prev = alpha;
  }
  assert.equal(scatterPose(END, 11).alpha, 0);
});

test('huge, NaN and negative-huge elapsed are safe', () => {
  assert.equal(scatterPose(1e12, 2).alpha, 0);
  assert.equal(scatterPose(-1e12, 2).alpha, 1);
  const nan = scatterPose(NaN, 2);
  assert.ok(Object.values(nan).every(v => Number.isFinite(v)));
});

test('the scatter section exists, sits within 29-35 s and starts/ends on track beats', () => {
  const section = SECTIONS.find(s => s.scatter);
  assert.ok(section);
  assert.ok(section.startMs >= 29000 && section.endMs <= 35000);
  assert.ok(Math.abs(snapToTrackBeat(section.startMs) - section.startMs) < 1);
  assert.ok(Math.abs(snapToTrackBeat(section.endMs) - section.endMs) < 1);
});

test('an obstacle has passed only when clearly left of the player', () => {
  const hw = 30;
  const playerLeft = PLAYER_X - PLAYER_HW;
  assert.equal(hasPassedPlayer(PLAYER_X + 200, hw), false);
  assert.equal(hasPassedPlayer(PLAYER_X, hw), false);
  const edge = playerLeft - hw - SCATTER_PASS_MARGIN_PX; // obstacle centre where it just touches the margin line
  assert.equal(hasPassedPlayer(edge, hw), false); // exactly on the line
  assert.equal(hasPassedPlayer(edge - 1, hw), true); // just past it
  assert.equal(hasPassedPlayer(playerLeft - hw - 100, hw), true);
});
