import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crankAngle, legIK, frontLeg, armPose, armLean, gripDip, headNod, gripArm, laggedBeat, shade, bikeRowStartX, lowerFrame, upperFrame } from '../src/spinBikes.js';
import { existsSync, readFileSync } from 'node:fs';
import { SPINBIKE_FRAMES, spinBikeKey } from '../src/config/spinBikeFrames.js';
import {
  GAME_WIDTH, ENEMY_CRUISE_SPEED, SCENERY_PARALLAX, BIKE_ARM_HIT_FRAC, BIKE_ARM_HOLD_FRAC, BIKE_ARM_REST_FRAC, BIKE_WAVE_HITS_PER_BEAT, BIKE_HAIR_LAG_MS, BIKE_ARM_RELAX, BIKE_ARM_FORWARD_DEG, BIKE_ARM_OVERSHOOT, BIKE_ARM_SETTLE_FRAC, BIKE_DIP_HIT_MS, BIKE_GRIP_HUNCH_PX,
  BIKE_NOD_DROP_PX, BIKE_NOD_HAIR_REST, BIKE_NOD_HAIR_FULL, BIKE_NOD_SQUASH,
  BIKE_FLOOR_Y, BIKE_SHOULDER_RISE, BIKE_SHOULDER_HALF, BIKE_HIP_HALF, BIKE_HIP_RISE, BIKE_SPLAY,
  BIKE_THIGH_LEN, BIKE_SHIN_LEN, BIKE_UPPER_ARM_LEN, BIKE_FOREARM_LEN, BIKE_PEDAL_RADIUS, BIKE_BAR_RISE, BIKE_BAR_HALF, BIKE_GRIP_LEN, BIKE_GRIP_FORESHORTEN,
  BIKE_COUNT, BIKE_SPACING, BIKE_WIDTH, SPINBIKE_ROW_PAD, SPINBIKE_WAVE_STEPS_MAX,
} from '../src/config/gameConfig.js';

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);

test('legIK keeps both segment lengths when the foot is reachable', () => {
  const hip = { x: 0, y: 0 };
  for (const foot of [{ x: 4, y: 34 }, { x: -9, y: 40 }, { x: 10, y: 30 }]) {
    const knee = legIK(hip, foot, 24, 26);
    near(dist(hip, knee), 24);
    near(dist(knee, foot), 26);
  }
});

test('legIK bends the knee forward (+x) for a downward leg', () => {
  assert.ok(legIK({ x: 0, y: 0 }, { x: 0, y: 40 }, 24, 26).x > 0);
  assert.ok(legIK({ x: 0, y: 0 }, { x: 0, y: 40 }, 24, 26, -1).x < 0);
});

test('legIK clamps unreachable targets: thigh length kept, no NaN', () => {
  const hip = { x: 0, y: 0 };
  for (const foot of [{ x: 0, y: 100 }, { x: 0, y: 0 }, { x: 1, y: 0 }]) {
    const knee = legIK(hip, foot, 24, 26);
    assert.ok(Number.isFinite(knee.x) && Number.isFinite(knee.y));
    near(dist(hip, knee), 24, 1e-3);
  }
  // too far: straight leg along the hip-foot line
  near(legIK(hip, { x: 0, y: 100 }, 24, 26).y, 24, 1e-3);
});

test('crank completes one turn per period and the two pedals are opposite', () => {
  const period = 2 * 400;
  near(crankAngle(0, period), 0);
  near(crankAngle(period / 4, period), Math.PI / 2);
  near(crankAngle(period - 1e-9, period), 2 * Math.PI, 1e-6);
  const a = crankAngle(123, period);
  const p1 = { x: Math.cos(a), y: Math.sin(a) };
  const p2 = { x: Math.cos(a + Math.PI), y: Math.sin(a + Math.PI) };
  near(p1.x + p2.x, 0);
  near(p1.y + p2.y, 0);
});

test('bikeRowStartX is GAME_WIDTH at the section start and decreases with time', () => {
  const section = { startMs: 14000, speedMult: 1 };
  near(bikeRowStartX(section, 14000), GAME_WIDTH);
  near(bikeRowStartX(section, 13000), GAME_WIDTH); // before the start: no overshoot to the right
  near(bikeRowStartX(section, 15000), GAME_WIDTH - ENEMY_CRUISE_SPEED * SCENERY_PARALLAX);
  assert.ok(bikeRowStartX(section, 16000) < bikeRowStartX(section, 15000));
  assert.ok(bikeRowStartX({ ...section, speedMult: 1.5 }, 15000) < bikeRowStartX(section, 15000));
});

const BEAT = 398;
const BIKE_ARM_HIT_MS = BIKE_ARM_HIT_FRAC * BEAT; // hit timing at one hit per beat
const sh = { x: 100, y: 100 };

test('arms reach the hit pose by BIKE_ARM_HIT_MS and hold it', () => {
  const settleMs = BIKE_ARM_SETTLE_FRAC * BEAT;
  const holdEnd = BIKE_ARM_HIT_MS + BIKE_ARM_HOLD_FRAC * BEAT - 1; // last ms of the hold
  near(armLean(0, BIKE_ARM_HIT_MS, BEAT), 1 + BIKE_ARM_OVERSHOOT); // snap peaks past the hit pose
  near(armLean(1, BIKE_ARM_HIT_MS, BEAT), -(1 + BIKE_ARM_OVERSHOOT));
  near(armLean(0, BIKE_ARM_HIT_MS + settleMs, BEAT), 1); // sprung back
  near(armLean(0, holdEnd, BEAT), 1); // still held
  // it snaps: most of the way there within the first third of the hit window
  assert.ok(armLean(0, BIKE_ARM_HIT_MS / 3, BEAT) > 0.5);
  // pose at the hit is the same pose a little later in the hold
  const a = armPose(sh, 0, BIKE_ARM_HIT_MS + settleMs, BEAT, 1, BIKE_UPPER_ARM_LEN, BIKE_FOREARM_LEN);
  const b = armPose(sh, 0, holdEnd, BEAT, 1, BIKE_UPPER_ARM_LEN, BIKE_FOREARM_LEN);
  near(a.hand.x, b.hand.x);
  assert.ok(a.hand.x > sh.x + 5);
});

test('arm timings scale with the wave period', () => {
  const TRACK_BEAT_MS = 60000 / 150.55;
  for (const P of [TRACK_BEAT_MS, TRACK_BEAT_MS / BIKE_WAVE_HITS_PER_BEAT]) {
    near(armLean(0, BIKE_ARM_HIT_FRAC * P, P), 1 + BIKE_ARM_OVERSHOOT);
    assert.ok(armLean(0, BIKE_ARM_HIT_FRAC * P * 0.9, P) < 1 + BIKE_ARM_OVERSHOOT);
    near(armLean(0, (BIKE_ARM_HIT_FRAC + BIKE_ARM_SETTLE_FRAC) * P, P), 1); // settled
    near(armLean(0, (BIKE_ARM_HIT_FRAC + BIKE_ARM_HOLD_FRAC) * P - 1, P), 1); // still held
    assert.ok(armLean(0, (BIKE_ARM_HIT_FRAC + BIKE_ARM_HOLD_FRAC) * P + 0.1 * P, P) < 1); // relaxing
  }
});

test('overshoot: the peak exceeds the hit pose and settles to exactly 1 before the hold ends', () => {
  assert.ok(BIKE_ARM_OVERSHOOT > 0);
  assert.ok(BIKE_ARM_SETTLE_FRAC <= BIKE_ARM_HOLD_FRAC);
  const TRACK_BEAT_MS = 60000 / 150.55;
  for (const P of [TRACK_BEAT_MS, TRACK_BEAT_MS / BIKE_WAVE_HITS_PER_BEAT]) {
    const peakT = BIKE_ARM_HIT_FRAC * P, doneT = (BIKE_ARM_HIT_FRAC + BIKE_ARM_SETTLE_FRAC) * P;
    const holdEnd = (BIKE_ARM_HIT_FRAC + BIKE_ARM_HOLD_FRAC) * P;
    assert.ok(armLean(0, peakT, P) > 1);
    let prev = armLean(0, peakT, P);
    for (let t = peakT; t < doneT; t += P / 200) { // settle is monotonic non-increasing
      const lean = armLean(0, t, P);
      assert.ok(lean <= prev + 1e-12 && lean >= 1 - 1e-12);
      prev = lean;
    }
    for (let t = doneT; t <= holdEnd; t += P / 100) near(armLean(0, t, P), 1);
  }
});

test('half-beat wave period: relax phase exists and the lean is continuous across hits, alternating sides', () => {
  const P = 60000 / 150.55 / 2;
  assert.ok(BIKE_ARM_HIT_FRAC + BIKE_ARM_HOLD_FRAC + BIKE_ARM_REST_FRAC < 1);
  assert.ok(BIKE_HAIR_LAG_MS < P);
  for (let i = -2; i < 4; i++) {
    near(armLean(i, P, P), BIKE_ARM_RELAX * Math.sign(armLean(i, P / 2, P)));
    near(armLean(i, P - 1e-6, P), armLean(i + 1, 0, P), 1e-6); // end of this hit == start of next (which then snaps the other way)
    assert.equal(Math.sign(armLean(i, P / 2, P)), -Math.sign(armLean(i + 1, P / 2, P)));
    let prev = armLean(i, 0, P);
    for (let t = 1; t <= P; t++) {
      const lean = armLean(i, t, P);
      assert.ok(Math.abs(lean) <= 1 + BIKE_ARM_OVERSHOOT + 1e-9);
      if (t > BIKE_ARM_HIT_FRAC * P) assert.ok(Math.abs(lean - prev) < 0.15, `${i}@${t}`);
      prev = lean;
    }
  }
});

test('odd beats mirror even beats', () => {
  for (const t of [0, 30, 100, 200, 300, BEAT]) {
    for (const side of [-1, 1]) {
      const e = armPose(sh, 4, t, BEAT, side, BIKE_UPPER_ARM_LEN, BIKE_FOREARM_LEN);
      const o = armPose(sh, 5, t, BEAT, -side, BIKE_UPPER_ARM_LEN, BIKE_FOREARM_LEN);
      near(e.hand.x - sh.x, -(o.hand.x - sh.x), 1e-9);
      near(e.hand.y, o.hand.y, 1e-9);
      near(e.elbow.x - sh.x, -(o.elbow.x - sh.x), 1e-9);
    }
  }
  assert.equal(Math.sign(armLean(-3, 200, BEAT)), -1); // negative (pre-first-beat) indices keep alternating
  assert.equal(Math.sign(armLean(-2, 200, BEAT)), 1);
});

test('arms stay raised, lengths hold, and the lean is bounded and continuous', () => {
  for (let beat = -2; beat < 4; beat++) {
    let prev = null;
    for (let t = 0; t <= BEAT; t += 2) {
      const lean = armLean(beat, t, BEAT);
      assert.ok(Number.isFinite(lean) && Math.abs(lean) <= 1 + BIKE_ARM_OVERSHOOT + 1e-9);
      // no jumps except the snap at the very start of the beat
      if (prev !== null && t > BIKE_ARM_HIT_MS) assert.ok(Math.abs(lean - prev) < 0.05, `${beat}@${t}`);
      prev = lean;
      for (const side of [-1, 1]) {
        const p = armPose(sh, beat, t, BEAT, side, BIKE_UPPER_ARM_LEN, BIKE_FOREARM_LEN);
        assert.ok(Number.isFinite(p.hand.x) && Number.isFinite(p.hand.y));
        assert.ok(Math.hypot(p.elbow.x - sh.x, p.elbow.y - sh.y) <= BIKE_UPPER_ARM_LEN + 1e-9); // foreshortened, never longer
        assert.ok(p.handScale >= 1);
        assert.ok(p.elbow.y < sh.y && p.hand.y < sh.y);
      }
    }
  }
});

test('lean relaxes to BIKE_ARM_RELAX by the end of the beat and the next beat starts from its opposite', () => {
  near(armLean(0, BEAT, BEAT), BIKE_ARM_RELAX);
  near(armLean(1, 0, BEAT), BIKE_ARM_RELAX); // continuous with the previous beat's end; the snap then goes the other way
  near(armLean(0, BEAT + 500, BEAT), BIKE_ARM_RELAX); // clamped past the beat
  assert.ok(Number.isFinite(armLean(0, 100, 50))); // beat shorter than the hit+hold window
});

test('shade scales channels and clamps', () => {
  assert.equal(shade(0xff8040, 0.5), 0x804020);
  assert.equal(shade(0x808080, 10), 0xffffff);
});

const R = BIKE_PEDAL_RADIUS;
const hipL = { x: -BIKE_HIP_HALF, y: -BIKE_HIP_RISE };
const hipR = { x: BIKE_HIP_HALF, y: -BIKE_HIP_RISE };
const crankC = { x: 6, y: -28 };
const legs = a => ({
  l: frontLeg(hipL, crankC, R, a, -1, BIKE_THIGH_LEN, BIKE_SHIN_LEN, BIKE_SPLAY),
  r: frontLeg(hipR, crankC, R, a + Math.PI, 1, BIKE_THIGH_LEN, BIKE_SHIN_LEN, BIKE_SPLAY),
});

test('frontLeg: feet differ by the crank diameter at the stroke ends and match at the midpoints', () => {
  near(Math.abs(legs(Math.PI / 2).l.foot.y - legs(Math.PI / 2).r.foot.y), 2 * R);
  near(Math.abs(legs(-Math.PI / 2).l.foot.y - legs(-Math.PI / 2).r.foot.y), 2 * R);
  near(legs(0).l.foot.y, legs(0).r.foot.y);
  near(legs(Math.PI).l.foot.y, legs(Math.PI).r.foot.y);
  assert.equal(legs(0.7).l.foot.x, hipL.x);
  assert.equal(legs(0.7).r.foot.x, hipR.x);
});

test('frontLeg: the knee rises as the foot rises', () => {
  let prev = null;
  for (let a = Math.PI / 2; a <= 1.5 * Math.PI + 1e-9; a += 0.1) { // bottom of the stroke to the top
    const { knee, foot } = frontLeg(hipL, crankC, R, a, -1, BIKE_THIGH_LEN, BIKE_SHIN_LEN, BIKE_SPLAY);
    if (prev) {
      assert.ok(foot.y <= prev.foot.y + 1e-9);
      assert.ok(knee.y <= prev.knee.y + 0.5, // near full extension the knee barely moves, so allow sub-pixel wobble
         `knee ${knee.y} vs ${prev.knee.y} @${a}`);
    }
    prev = { knee, foot };
  }
  const bottom = frontLeg(hipL, crankC, R, Math.PI / 2, -1, BIKE_THIGH_LEN, BIKE_SHIN_LEN, BIKE_SPLAY);
  assert.ok(prev.knee.y < bottom.knee.y - 5);
});

test('frontLeg: knees pump visibly over a crank turn and feet stay above the floor bar', () => {
  let lo = Infinity; let hi = -Infinity; let lowFoot = -Infinity;
  for (let a = 0; a < 2 * Math.PI; a += 0.02) {
    const { l, r } = legs(a);
    for (const p of [l, r]) { lo = Math.min(lo, p.knee.y); hi = Math.max(hi, p.knee.y); lowFoot = Math.max(lowFoot, p.foot.y); }
  }
  assert.ok(hi - lo >= 8, `knee travel ${hi - lo}`);
  assert.ok(-lowFoot - 8 >= 8, `lowest sole at rise ${-lowFoot - 8}`); // shoe sole sits ~8 px under the foot point; floor bar tops out ~8 px
});

test('frontLeg: knees splay outward, bounded by the splay fraction of the thigh', () => {
  for (let a = 0; a < 2 * Math.PI; a += 0.1) {
    const { l, r } = legs(a);
    for (const [k, hip, side] of [[l.knee, hipL, -1], [r.knee, hipR, 1]]) {
      assert.ok(Number.isFinite(k.x) && Number.isFinite(k.y));
      assert.ok(side * (k.x - hip.x) >= 0);
      assert.ok(Math.abs(k.x - hip.x) <= BIKE_SPLAY * BIKE_THIGH_LEN + 1e-9);
    }
  }
});

test('raised hands stay clear of the HUD strip (y >= 50) at every point of the beat', () => {
  const shY = BIKE_FLOOR_Y - BIKE_SHOULDER_RISE;
  let top = Infinity;
  for (let beat = 0; beat < 2; beat++) {
    for (let t = 0; t <= BEAT; t++) {
      for (const [side, x] of [[-1, -BIKE_SHOULDER_HALF], [1, BIKE_SHOULDER_HALF]]) {
        top = Math.min(top, armPose({ x, y: shY }, beat, t, BEAT, side, BIKE_UPPER_ARM_LEN, BIKE_FOREARM_LEN).hand.y);
      }
    }
  }
  assert.ok(top >= 50, `highest hand at y=${top}`);
});

test('both arms always have the same angle (parallel)', () => {
  const angle = (p) => Math.atan2(p.hand.x - sh.x, sh.y - p.hand.y);
  for (const beat of [0, 1]) {
    for (let t = 0; t <= 2 * BEAT; t += 7) {
      const l = armPose(sh, beat, t, BEAT, -1, BIKE_UPPER_ARM_LEN, BIKE_FOREARM_LEN);
      const r = armPose(sh, beat, t, BEAT, 1, BIKE_UPPER_ARM_LEN, BIKE_FOREARM_LEN);
      near(angle(l), angle(r), 1e-9);
    }
  }
});

test('wave-mode arms are always straight', () => {
  const shY = BIKE_FLOOR_Y - BIKE_SHOULDER_RISE;
  for (const beat of [0, 1]) {
    for (const t of [0, 30, BIKE_ARM_HIT_MS, 200, 300, BEAT]) {
      for (const side of [-1, 1]) {
        const x = side * BIKE_SHOULDER_HALF;
        const p = armPose({ x, y: shY }, beat, t, BEAT, side, BIKE_UPPER_ARM_LEN, BIKE_FOREARM_LEN);
        // elbow on the shoulder -> hand line: cross product ~ 0
        const cross = (p.elbow.x - x) * (p.hand.y - shY) - (p.elbow.y - shY) * (p.hand.x - x);
        near(cross, 0, 1e-6);
      }
    }
  }
});

test('the rider row spans roughly 600-700 px', () => {
  const span = (BIKE_COUNT - 1) * BIKE_SPACING + BIKE_WIDTH;
  assert.ok(span >= 600 && span <= 700, `${span}`);
});

test('gripDip is fully down on the beat, back up by mid-beat, bounded and finite', () => {
  near(gripDip(0, BEAT), 1);
  near(gripDip(BIKE_DIP_HIT_MS, BEAT), 1);
  for (let t = Math.ceil(BEAT / 2); t <= BEAT; t++) near(gripDip(t, BEAT), 0);
  let prev = 1;
  for (let t = 0; t <= BEAT; t++) {
    const d = gripDip(t, BEAT);
    assert.ok(Number.isFinite(d) && d >= 0 && d <= 1);
    assert.ok(d <= prev + 1e-9); // never re-descends within a beat
    prev = d;
  }
  assert.ok(Number.isFinite(gripDip(-5, BEAT)) && Number.isFinite(gripDip(BEAT + 50, BEAT)));
  assert.ok(Number.isFinite(gripDip(10, 100))); // beat shorter than the hit window
});

test('gripArm lands the hand on the grip with both bones intact, elbow flared outward, with the shoulders fixed', () => {
  const barY = BIKE_FLOOR_Y - BIKE_BAR_RISE - BIKE_GRIP_LEN / 2;
  {
    const dip = 0;
    const shY = BIKE_FLOOR_Y - BIKE_SHOULDER_RISE + BIKE_GRIP_HUNCH_PX; // shoulders no longer move with the nod
    const upper = BIKE_UPPER_ARM_LEN * BIKE_GRIP_FORESHORTEN; // as drawn by SpinBikes
    const fore = BIKE_FOREARM_LEN * BIKE_GRIP_FORESHORTEN;
    for (const side of [-1, 1]) {
      const shoulder = { x: side * BIKE_SHOULDER_HALF, y: shY };
      const grip = { x: side * BIKE_BAR_HALF, y: barY };
      const { elbow, hand } = gripArm(shoulder, grip, side, upper, fore);
      near(hand.x, grip.x); near(hand.y, grip.y);
      near(dist(shoulder, elbow), upper);
      near(dist(elbow, hand), fore);
      assert.ok(elbow.y > shoulder.y, 'elbow hangs below the shoulder');
      assert.ok(grip.y > shoulder.y, 'hands sit below the shoulders');
      assert.ok(side * (grip.x - shoulder.x) > 0, 'grips are wider than the shoulders');
      // outward of the shoulder->grip line: the cross product has the outward sign
      const cross = (grip.x - shoulder.x) * (elbow.y - shoulder.y) - (grip.y - shoulder.y) * (elbow.x - shoulder.x);
      assert.ok(side * cross < 0, `elbow outside the shoulder-grip line (dip ${dip})`);
      assert.ok(side * (elbow.x - grip.x) > 0, 'forearm runs down-inward to the grip');
    }
  }
});

test('headNod: upright at dip 0, fully bowed at 1, monotonic, bounded and clamped', () => {
  const up = headNod(0);
  assert.deepEqual(up, { dropPx: 0, hairEdge: BIKE_NOD_HAIR_REST, eyesVisible: true, squash: 1 });
  const down = headNod(1);
  near(down.dropPx, BIKE_NOD_DROP_PX);
  near(down.hairEdge, BIKE_NOD_HAIR_FULL);
  assert.ok(down.hairEdge > 0.85 && down.hairEdge < 1);
  assert.equal(down.eyesVisible, false);
  near(down.squash, BIKE_NOD_SQUASH);
  let prev = up;
  for (let d = 0; d <= 1.0001; d += 0.01) {
    const n = headNod(d);
    assert.ok(n.dropPx >= prev.dropPx && n.hairEdge >= prev.hairEdge && n.squash <= prev.squash);
    assert.ok(!n.eyesVisible || prev.eyesVisible); // once hidden, stays hidden
    assert.ok(n.squash > 0 && n.hairEdge <= 1);
    prev = n;
  }
  assert.deepEqual(headNod(-1), up);
  assert.deepEqual(headNod(5), down);
});

test('laggedBeat replays the beat late and falls back into the previous beat before the lag has elapsed', () => {
  assert.deepEqual(laggedBeat(4, 300, 400, 90), { beatIndex: 4, msSinceBeat: 210 });
  assert.deepEqual(laggedBeat(4, 40, 400, 90), { beatIndex: 3, msSinceBeat: 350 });
  assert.deepEqual(laggedBeat(4, 90, 400, 90), { beatIndex: 4, msSinceBeat: 0 });
  assert.deepEqual(laggedBeat(4, 10, 50, 90), { beatIndex: 3, msSinceBeat: 0 }); // lag longer than the beat: clamped
  // the lagged lean equals the live lean one lag earlier, across the beat boundary
  const a = laggedBeat(5, 20, 400, 90);
  near(armLean(a.beatIndex, a.msSinceBeat, 400), armLean(4, 330, 400));
});

test('wave arms swing toward the camera: shorter, lower, bigger fist at full lean', () => {
  const full = armPose(sh, 0, BIKE_ARM_HIT_MS + BIKE_ARM_SETTLE_FRAC * BEAT, BEAT, 1, BIKE_UPPER_ARM_LEN, BIKE_FOREARM_LEN);
  const rest = armPose(sh, 0, BEAT, BEAT, 1, BIKE_UPPER_ARM_LEN, BIKE_FOREARM_LEN);
  assert.ok(BIKE_ARM_FORWARD_DEG > 0);
  assert.ok(Math.hypot(full.hand.x - sh.x, full.hand.y - sh.y) < BIKE_UPPER_ARM_LEN + BIKE_FOREARM_LEN);
  assert.ok(full.hand.y > rest.hand.y);
  assert.ok(full.handScale > 1);
  assert.ok(full.hand.x > sh.x); // even hit swings toward screen-right
  const odd = armPose(sh, 1, BIKE_ARM_HIT_MS + BIKE_ARM_SETTLE_FRAC * BEAT, BEAT, 1, BIKE_UPPER_ARM_LEN, BIKE_FOREARM_LEN);
  assert.ok(odd.hand.x < sh.x); // odd hit toward screen-left
  near(odd.handScale, full.handScale, 1e-9); // fist size is symmetric
});

test('at rest the arm is straight up, full length, fist unscaled', () => {
  const rest = armPose(sh, 0, BEAT, BEAT, 1, BIKE_UPPER_ARM_LEN, BIKE_FOREARM_LEN);
  near(rest.hand.x, sh.x, 1e-9);
  near(sh.y - rest.hand.y, BIKE_UPPER_ARM_LEN + BIKE_FOREARM_LEN, 1e-9);
  near(rest.handScale, 1, 1e-9);
});

test('arms rest at the relaxed pose for the last BIKE_ARM_REST_FRAC of each period, relax is monotonic before it', () => {
  assert.ok(BIKE_ARM_REST_FRAC > 0);
  assert.ok(BIKE_ARM_HIT_FRAC + BIKE_ARM_HOLD_FRAC + BIKE_ARM_REST_FRAC < 1);
  assert.ok(BIKE_ARM_SETTLE_FRAC <= BIKE_ARM_HOLD_FRAC);
  for (const P of [BEAT, BEAT / 2]) {
    for (const i of [0, 1, 2, -1]) {
      const dir = Math.abs(i % 2) === 0 ? 1 : -1;
      const restStart = (1 - BIKE_ARM_REST_FRAC) * P;
      for (const f of [0, 0.01, 0.3, 0.5, 0.99, 1]) {
        near(armLean(i, restStart + f * BIKE_ARM_REST_FRAC * P, P), dir * BIKE_ARM_RELAX);
      }
      near(armLean(i, restStart - 1e-6, P), dir * BIKE_ARM_RELAX, 1e-4); // relax lands on the rest pose, no jump
      let prev = armLean(i, (BIKE_ARM_HIT_FRAC + BIKE_ARM_HOLD_FRAC) * P, P);
      for (let t = (BIKE_ARM_HIT_FRAC + BIKE_ARM_HOLD_FRAC) * P; t <= restStart; t += P / 200) {
        const lean = armLean(i, t, P);
        assert.ok(dir * (prev - lean) >= -1e-9, `${i}@${t}`);
        prev = lean;
      }
      near(armLean(i, P, P), armLean(i + 1, 0, P)); // rest value == next hit's start
    }
  }
});

test('lowerFrame: level, right knee up, level, left knee up over one crank turn; safe outside 0..2π', () => {
  const quarter = Math.PI / 2;
  assert.deepEqual([0, 1, 2, 3].map(q => lowerFrame((q + 0.5) * quarter)), ['lower-0', 'lower-1', 'lower-0', 'lower-3']);
  assert.equal(lowerFrame(quarter), 'lower-1'); // boundaries belong to the next quarter
  assert.equal(lowerFrame(2 * Math.PI), 'lower-0');
  assert.equal(lowerFrame(-0.5 * quarter), 'lower-3'); // before the first downbeat
  // 'lower-1' is the screen-left foot at the bottom, as in the code-drawn legs
  assert.ok(legs(1.5 * quarter).l.foot.y > legs(1.5 * quarter).r.foot.y);
});

test('upperFrame: head down on the beat and up by mid-beat while gripping, whatever the lean', () => {
  for (const lean of [-1, 0, 1]) {
    assert.equal(upperFrame(true, gripDip(0, BEAT), lean), 'upper-grip-nod');
    assert.equal(upperFrame(true, gripDip(BEAT / 2, BEAT), lean), 'upper-grip-up');
  }
});

const waveStep = lean => Number(upperFrame(false, 0, lean).replace('upper-wave', ''));

test('upperFrame: both arms go right on even hits, left on odd, straight up at rest', () => {
  assert.equal(upperFrame(false, 0, armLean(0, BEAT, BEAT)), 'upper-wave0');
  assert.equal(upperFrame(false, 0, -0.01), 'upper-wave0'); // no '-0'
  for (const [hit, side] of [[-1, -1], [0, 1], [1, -1], [2, 1]]) {
    assert.equal(waveStep(armLean(hit, BIKE_ARM_HIT_MS, BEAT)), side * SPINBIKE_WAVE_STEPS_MAX); // peaks on the overshoot frame
  }
  assert.equal(waveStep(99), SPINBIKE_WAVE_STEPS_MAX); // clamped to a drawn frame
  assert.equal(waveStep(-99), -SPINBIKE_WAVE_STEPS_MAX);
});

test('upperFrame: the arms ease back one drawn angle at a time', () => {
  for (const hit of [0, 1]) {
    let prev = waveStep(armLean(hit, BIKE_ARM_HIT_MS, BEAT));
    for (let t = BIKE_ARM_HIT_MS; t <= BEAT; t++) {
      const step = waveStep(armLean(hit, t, BEAT));
      assert.ok(Math.abs(step) <= Math.abs(prev) && Math.abs(step - prev) <= 1, `${prev} -> ${step} @${t}`);
      prev = step;
    }
    assert.equal(prev, 0);
  }
});

test('every frame the riders can show is preloaded, exists, and matches the row layout at 2x', { skip: SPINBIKE_FRAMES.length === 0 && 'SPINBIKE_SPRITES is off' }, () => {
  const keys = new Set(SPINBIKE_FRAMES.map(f => f.key));
  for (let a = 0; a < 2 * Math.PI; a += 0.1) assert.ok(keys.has(spinBikeKey(lowerFrame(a))));
  for (const grip of [true, false]) for (const dip of [0, 1]) for (let lean = -1.3; lean <= 1.3; lean += 0.05) {
    assert.ok(keys.has(spinBikeKey(upperFrame(grip, dip, lean))));
  }
  const heights = new Set();
  for (const { file } of SPINBIKE_FRAMES) {
    const path = new URL(`../public/${file}`, import.meta.url);
    assert.ok(existsSync(path), file);
    const png = readFileSync(path);
    assert.equal(png.readUInt32BE(16), 2 * ((BIKE_COUNT - 1) * BIKE_SPACING + 2 * SPINBIKE_ROW_PAD), file);
    heights.add(png.readUInt32BE(20));
  }
  assert.equal(heights.size, 1); // both layers share one canvas, so they stay registered
});
