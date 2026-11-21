import Phaser from 'phaser';
import { PLANET_DIAMETER, PLANET_Y, PLANET_DEPTH } from '../config/gameConfig.js';
import { planetX } from '../planetPose.js';

const KEY = 'planet-moon';
const SIZE = 384; // texture px, drawn at PLANET_DIAMETER (about 2x)
const CRATERS = 46;

// Deterministic 0..1 hash noise, value-noise fbm on a plane
function hash(ix, iy) {
  let h = (ix * 374761393 + iy * 668265263) ^ 0x5bd1e995;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function valueNoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
function fbm(x, y) {
  return valueNoise(x, y) * 0.55 + valueNoise(x * 2.1, y * 2.1) * 0.3 + valueNoise(x * 4.3, y * 4.3) * 0.15;
}

// Procedural placeholder moon: lilac-grey sphere lit from the upper left, lower right falling into pure black, mottled
// albedo, bowl craters with a bright rim, a thin cool rim light on the lit edge. Black outside and in the shadow.
function drawMoon(ctx) {
  const img = ctx.createImageData(SIZE, SIZE);
  const r = SIZE / 2 - 2;
  const L = [-0.62, -0.55, 0.56];
  const ln = Math.hypot(...L);
  L[0] /= ln; L[1] /= ln; L[2] /= ln;
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const craters = [];
  for (let i = 0; i < CRATERS; i++) {
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * 0.92;
    craters.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, r: 0.025 + rnd() * rnd() * 0.12 });
  }
  for (let py = 0; py < SIZE; py++) {
    for (let px = 0; px < SIZE; px++) {
      const x = (px + 0.5 - SIZE / 2) / r, y = (py + 0.5 - SIZE / 2) / r;
      const d2 = x * x + y * y;
      if (d2 >= 1) continue;
      const z = Math.sqrt(1 - d2);
      const lam = x * L[0] + y * L[1] + z * L[2];
      let albedo = 0.55 + (fbm(x * 3 + 5, y * 3 + 9) - 0.5) * 0.7;
      for (const c of craters) {
        const dd = Math.hypot(x - c.x, y - c.y) / c.r;
        if (dd < 1) albedo -= (1 - dd * dd) * 0.28;
        else if (dd < 1.35) albedo += (1 - (dd - 1) / 0.35) * 0.12;
      }
      const lit = Math.min(1, Math.max(0, (lam + 0.08) / 0.55));
      const shade = lit * lit * (3 - 2 * lit);
      const rim = Math.pow(1 - z, 4) * Math.max(0, lam + 0.3) * 0.5;
      const v = Math.max(0, albedo) * shade + rim;
      const o = (py * SIZE + px) * 4;
      img.data[o] = Math.min(255, v * 205);
      img.data[o + 1] = Math.min(255, v * 200);
      img.data[o + 2] = Math.min(255, v * 236);
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

// The planet (see PLANET_* in gameConfig.js): one generated image, ADD-blended so its black is transparent,
// positioned each frame from song time by planetX().
export class Planet {
  constructor(scene) {
    if (!scene.textures.exists(KEY)) {
      const tex = scene.textures.createCanvas(KEY, SIZE, SIZE);
      drawMoon(tex.getContext());
      tex.refresh();
    }
    this.image = scene.add.image(0, PLANET_Y, KEY)
      .setDisplaySize(PLANET_DIAMETER, PLANET_DIAMETER)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(PLANET_DEPTH)
      .setVisible(false);
  }

  update(songMs) {
    const x = planetX(songMs);
    this.image.setVisible(x !== null);
    if (x !== null) this.image.setX(x);
  }
}
