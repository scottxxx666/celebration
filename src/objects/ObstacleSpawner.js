import { GAME_WIDTH, PLAYER_X, MIN_SPEED, ROW_HEIGHT, PLAYER_HH, TRACK_BEAT_MS, OBSTACLE_HITBOX_SCALE } from '../config/gameConfig.js';
import { WAVES } from '../config/waves.js';
import { OBSTACLE_SPRITES } from '../config/obstacleSprites.js';
import { hasPassedPlayer, scatterPose } from '../obstacleScatter.js';
import { rowLayout, addShadow, styleShadow, styleSilhouette, fitSpriteScale } from '../rowLayout.js';

// Deterministic sprite pick for wave `wi`, obstacle index `oi` — avoids
// repeating the previous obstacle's sprite within the same wave (when
// there's more than one to choose from) so consecutive obstacles read as
// different characters.
// Must stay 1 mod OBSTACLE_SPRITES.length (a multiple of it makes the index
// ignore the wave, so only the first few sprites ever show): 17 for 16 sprites.
const SPRITE_WAVE_STRIDE = 17;

export function spriteFor(wi, oi) {
  if (OBSTACLE_SPRITES.length === 0) return null;
  const index = (wi * SPRITE_WAVE_STRIDE + oi) % OBSTACLE_SPRITES.length;
  if (oi > 0 && OBSTACLE_SPRITES.length >= 2) {
    const prevIndex = (wi * SPRITE_WAVE_STRIDE + oi - 1) % OBSTACLE_SPRITES.length;
    if (index === prevIndex) {
      return OBSTACLE_SPRITES[(index + 1) % OBSTACLE_SPRITES.length];
    }
  }
  return OBSTACLE_SPRITES[index];
}

// Song time an authored obstacle reaches the runner (timeOffset is in real track beats after its wave's songTime).
export function obstacleArrivalMs(wave, obs) {
  return wave.songTime + obs.timeOffset * TRACK_BEAT_MS;
}

// Collision uses the row-center y and a hh that strictly blocks only one row:
// PLAYER_HH + collisionHh < ROW_HEIGHT → collisionHh < ROW_HEIGHT - PLAYER_HH = 19
const COLLISION_HH = ROW_HEIGHT - PLAYER_HH - 1;

// Half-width of the placeholder rectangle (half-height is PLAYER_HH), used only
// when no character sprites are configured.
const FALLBACK_HW = 25;
// Darker than the player's shadow so the ground contact — which marks the
// blocked row — reads at a glance despite tall art.
const SHADOW_ALPHA = 0.5;

// Every obstacle is spawned ahead of its arrival by its travel time; this is
// the longest travel any obstacle can have (widest hitbox at MIN_SPEED), so
// the per-frame scan only needs to look this far ahead of the cursor.
const MAX_HW = Math.max(FALLBACK_HW, ...OBSTACLE_SPRITES.map(s => s.hw));
const MAX_TRAVEL_MS = ((GAME_WIDTH + MAX_HW - PLAYER_X) / MIN_SPEED) * 1000;

export class ObstacleSpawner {
  constructor(scene, waves = WAVES) {
    this.scene = scene;
    this.obstacles = []; // live { rect, shadow, sprite, x, y, hw, hh, artHw, depth, seed, scatter } — hw/hh are the collision AABB
    this.reveal = null; // lights-out dark beats: 'shadows' | 'silhouettes' | null (sections.js lightsOut.reveal)

    // Authored waves flattened once into arrival order, sprite/hitbox resolved
    // up front; `next` is the first entry that hasn't spawned yet.
    this.pending = [];
    waves.forEach((wave, wi) => {
      wave.obstacles.forEach((obs, oi) => {
        const sprite = spriteFor(wi, oi);
        this.pending.push({
          seed: this.pending.length + 1,
          arrivalMs: obstacleArrivalMs(wave, obs),
          row: obs.row,
          hw: sprite ? sprite.hw : FALLBACK_HW,
          sprite,
          spawned: false,
        });
      });
    });
    this.pending.sort((a, b) => a.arrivalMs - b.arrivalMs);
    this.next = 0;
  }

  // songMs: song time from the Conductor; speed: actual scroll speed;
  // timingSpeed: assumed speed for on-beat spawn timing; scatter: the section's
  // `scatter` flag (obstacles already past the player burst apart)
  update(songMs, speed, delta, timingSpeed, scatter = false) {
    // Spawn everything due within the lookahead window (wider obstacles are
    // due slightly earlier than narrower ones with the same arrival, so the
    // window is scanned rather than just the head)
    for (let i = this.next; i < this.pending.length; i++) {
      const p = this.pending[i];
      if (p.arrivalMs - songMs > MAX_TRAVEL_MS) break;
      if (p.spawned) continue;
      const travelMs = ((GAME_WIDTH + p.hw - PLAYER_X) / timingSpeed) * 1000;
      if (songMs >= p.arrivalMs - travelMs) {
        this._spawn(p);
        p.spawned = true;
      }
    }
    while (this.next < this.pending.length && this.pending[this.next].spawned) this.next++;

    const dx = speed * (delta / 1000);
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const obs = this.obstacles[i];
      obs.x -= dx;
      if (scatter && !obs.scatter && hasPassedPlayer(obs.x, obs.hw)) this._startScatter(obs, songMs);
      let gone = false;
      if (obs.scatter) {
        const pose = scatterPose(songMs - obs.scatter.startMs, obs.seed);
        obs.rect.setPosition(obs.x + obs.scatter.cx + pose.dx, obs.scatter.cy + pose.dy).setRotation(pose.rotation).setAlpha(pose.alpha);
        obs.shadow.setX(obs.x);
        gone = pose.alpha <= 0;
      } else {
        obs.rect.setX(obs.sprite ? obs.x - obs.artHw : obs.x);
        obs.shadow.setX(obs.x);
      }
      styleShadow(obs.shadow, obs.depth, this.reveal === 'shadows', SHADOW_ALPHA);
      if (obs.scatter) obs.shadow.setAlpha(obs.rect.alpha);
      styleSilhouette(obs.rect, this.reveal === 'silhouettes');
      if (gone || obs.x + obs.artHw < 0) {
        obs.rect.destroy();
        obs.shadow.destroy();
        this.obstacles.splice(i, 1);
      }
    }
  }

  // Re-origin the art to its centre (so rotation pivots there) without moving it:
  // cx is the centre's offset from obs.x, cy its y; the burst offsets are added on top.
  _startScatter(obs, songMs) {
    const { rect } = obs;
    if (obs.sprite) {
      const cx = rect.displayWidth / 2 - obs.artHw;
      const cy = rect.y - rect.displayHeight / 2;
      rect.setOrigin(0.5, 0.5);
      obs.scatter = { startMs: songMs, cx, cy };
    } else {
      obs.scatter = { startMs: songMs, cx: 0, cy: rect.y };
    }
  }

  // Dev deep-link (?t=): mark every obstacle whose arrival is at or before
  // songMs as already spawned, so jumping forward doesn't dump a pile of
  // obstacles on the first frame. Obstacles arriving shortly after songMs still
  // spawn normally next frame (they're spawned ahead of arrival by travel time).
  skipTo(songMs) {
    while (this.next < this.pending.length && this.pending[this.next].arrivalMs <= songMs) {
      this.pending[this.next].spawned = true;
      this.next++;
    }
  }

  _spawn({ row, hw, sprite, seed }) {
    const { y, scale, depth } = rowLayout(row);
    const x = GAME_WIDTH + hw;
    // Base-anchored: the bottom edge sits on the row's feet line (same line as
    // the player's feet/shadow), so shadow position always shows the blocked row;
    // tall art extends upward, even past the walk zone into scenery.
    const feetY = y + PLAYER_HH * scale;
    // Depth and fill are set per frame in update() (styleShadow)
    const shadow = addShadow(this.scene, hw, SHADOW_ALPHA).setPosition(x, feetY).setScale(scale);

    let rect;
    if (sprite) {
      // Origin (0, 1): left edge at the full art half-width (x - hw), bottom
      // edge on the feet line — same anchoring the shadow uses.
      rect = this.scene.add.image(x - hw, feetY, sprite.key).setOrigin(0, 1).setDepth(depth);
      rect.setScale(fitSpriteScale(rect, sprite.hh, scale));
    } else {
      // Fallback placeholder when no character sprites are configured.
      rect = this.scene.add
        .rectangle(x, y, hw * 2, PLAYER_HH * 2, 0xff4444)
        .setScale(scale)
        .setDepth(depth);
    }
    // Collision is narrower than the art (OBSTACLE_HITBOX_SCALE), centred on
    // the same x; `artHw` keeps the full width for art placement and culling.
    this.obstacles.push({ rect, shadow, sprite, x, y, hw: hw * OBSTACLE_HITBOX_SCALE, hh: COLLISION_HH, artHw: hw, depth, seed, scatter: null });
  }

  destroyAll() {
    this.obstacles.forEach(obs => {
      obs.rect.destroy();
      obs.shadow.destroy();
    });
    this.obstacles = [];
  }
}
