import Phaser from 'phaser';
import { Player } from '../objects/Player.js';
import { ObstacleSpawner } from '../objects/ObstacleSpawner.js';
import { Enemy } from '../objects/Enemy.js';
import { DiscoLights } from '../objects/DiscoLights.js';
import { Afterimages } from '../objects/Afterimages.js';
import { Scenery } from '../objects/Scenery.js';
import { stageAt, stageBlend } from '../config/stages.js';
import { SpinBikes } from '../objects/SpinBikes.js';
import { WallBreak } from '../objects/WallBreak.js';
import { StationBuilding } from '../objects/StationBuilding.js';
import { Planet } from '../objects/Planet.js';
import { wallShake } from '../wallBreak.js';
import { runOutX, runOutDone } from '../winRunOut.js';
import { addFullscreenButton } from '../objects/FullscreenButton.js';
import { addVolumeSlider } from '../objects/VolumeSlider.js';
import { Conductor } from '../Conductor.js';
import { ghostFade, ghostOffset } from '../ghostWorld.js';
import { dancePose } from '../cameraDance.js';
import { jitterOffset } from '../cameraJitter.js';
import { pushZoom } from '../cameraPush.js';
import { lampFlicker } from '../lampFlicker.js';
import { beatPulse } from '../beatPulse.js';
import { crowdFrame } from '../crowdSway.js';
import { rotateTurns, sectionAt, strobeRate, strobeScale } from '../config/sections.js';
import { HUD_DEPTH } from '../config/ui.js';
import { getStartMs, formatSongTime } from '../songTime.js';
import { addDirectionKeys } from '../input.js';
import { isDebugMode } from '../debugMode.js';
import { getDifficulty } from '../difficulty.js';
import { WAVES } from '../config/waves.js';
import { WAVES_HARD } from '../config/wavesHard.js';
import {
  GAME_WIDTH,
  GAME_HEIGHT,
  PLAYER_X,
  ENEMY_START_X,
  WALK_ZONE_TOP,
  OBSTACLE_TIMING_SPEED,
  OBSTACLE_TIMING_SWITCH_MS,
  BEAT_SYNC_START_MS,
  PLAYER_RUN_STEPS_PER_BEAT,
  ENEMY_RUN_STEPS_PER_BEAT,
  DISCO_FLASH_ALPHA,
  BEAT_FLASH_ALPHA,
  BEAT_FLASH_OFFBEAT_RATIO,
  DISCO_FLASH_OFFBEAT_RATIO,
  BEAT_FLASH_DECAY,
  ROTATE_BEATS_PER_TURN,
  ROTATE_ZOOM,
  DISCO_DIM_ALPHA,
  DIM_ROW_LINE_COLOR,
  DISCO_ROW_LINE_COLOR,
  DIM_ROW_LINE_BLINK_BEATS,
  DISCO_DIM_FADE_MS,
  DISCO_HUE_BEATS,
  DISCO_COLORS,
  STROBE_ALPHA,
  STROBE_DECAY,
  LIGHTS_OUT_FADE_MS,
  LIGHTS_OUT_STROBE_ALPHA,
  LIGHTS_OUT_SILHOUETTE_BG,
  ZOOM_PUNCH_AMOUNT,
  ZOOM_PUNCH_BEATS,
  ZOOM_PUNCH_DECAY_MS,
  GHOST_COUNT,
  GHOST_ALPHA,
  GHOST_SWAY_BEATS,
  TRAIL_DRIFT,
  WIN_MS,
  STAGE_FADE_BEATS,
  BEAT_MS,
  CROWD_SWAPS_PER_BEAT,
  WALL_FLASH_ALPHA,
  CAUGHT_FREEZE_MS,
} from '../config/gameConfig.js';

const HUD_REFRESH_MS = 100; // debug readout re-renders a text texture, so throttle it

export class GameScene extends Phaser.Scene {
  constructor() {
    super('GameScene');
  }

  create() {
    // Background layers sit below the fake-3D depth range (shadows start at −0.5).
    // Road + scenery strip (themed pair, oversized for the rotate section's
    // zoom-out) — see src/objects/Scenery.js. No horizon divider needed: the
    // scenery PNG's bottom row and the road PNG's top row are the same colour
    // by construction (docs/image-assets.md).
    this.scenery = new Scenery(this, stageAt(getStartMs()).theme);

    // Song = level: the track plays once; reaching its end clears the run
    this.music = this.sound.add('music', { loop: false });
    this.music.once(Phaser.Sound.Events.COMPLETE, () => this.startRunOut());
    // ms into the win run-out; null while the run is still being played
    this.runOutMs = null;
    // True from the losing collision on: the world stays frozen on that frame
    this.caught = false;
    // Dev/testing deep-link (?t=): seek the music and skip past already-passed
    // obstacles so a jump forward doesn't dump a pile of them on the first frame.
    const startMs = getStartMs();
    if (startMs > 0) {
      this.music.play({ seek: startMs / 1000 });
    } else {
      this.music.play();
    }
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.sound.remove(this.music);
    });
    this.conductor = new Conductor(this.music);
    this.spinBikes = new SpinBikes(this, this.conductor);

    // Beat flash — white overlay over the walk zone, pulsed on each beat;
    // above the background but below shadows and game objects. Additive so it
    // brightens mid-tone road art visibly instead of a faint normal-blend wash
    this.beatOverlay = this.add
      .rectangle(0, WALK_ZONE_TOP, GAME_WIDTH, GAME_HEIGHT - WALK_ZONE_TOP, 0xffffff)
      .setOrigin(0, 0)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0)
      .setDepth(-5);

    // Disco dim — black overlay darkening the world so beams/lasers pop;
    // below the lights (-4) and beat overlay (-5), above the background (-10)
    this.discoDim = this.add
      .rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000)
      .setOrigin(0, 0)
      .setAlpha(0)
      .setDepth(-6);

    // Strobe — full-screen white flash on the beat (frequency per section), above
    // gameplay (depth 8), below the HUD (10)
    this.strobeOverlay = this.add
      .rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0xffffff)
      .setOrigin(0, 0)
      .setAlpha(0)
      .setDepth(8);
    this.strobeIndex = -1;

    // Lights out — full-screen black hiding all gameplay on the dark part of each
    // cycle; above the strobe (8), below the glowing shadows (9.5) and the HUD (10).
    // In 'silhouettes' reveal it drops behind gameplay instead (see update)
    this.lightsOutOverlay = this.add
      .rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000)
      .setOrigin(0, 0)
      .setAlpha(0)
      .setDepth(9);

    const difficulty = getDifficulty();
    this.player = new Player(this, PLAYER_X, { autoRun: isDebugMode() || difficulty === 'easy' });
    this.player.attachTouch(this);
    this.keys = addDirectionKeys(this);
    this.spawner = new ObstacleSpawner(this, difficulty === 'hard' ? WAVES_HARD : WAVES);
    if (startMs > 0) this.spawner.skipTo(startMs);
    this.enemy = new Enemy(this, ENEMY_START_X);
    this.disco = new DiscoLights(this);
    this.wallBreak = new WallBreak(this);
    this.station = new StationBuilding(this);
    this.planet = new Planet(this);

    // Speed + song-time readout (debug HUD) — above all gameplay depths
    this.speedText = this.add.text(10, 10, '', { fontSize: '14px', color: '#ffffff' }).setDepth(10);
    this.hudTimer = HUD_REFRESH_MS;

    // Fullscreen button first: it returns where the slider's right edge goes.
    addVolumeSlider(this, addFullscreenButton(this));

    this.afterimages = new Afterimages(this);
    this.trailSources = [];
    // Rolled once per run (so also per restart): every run gets a different camera dance and jitter
    this.danceSeed = Math.random() * 1000;

    // Ghost cameras last, so they draw every object above; each skips the HUD (the
    // debug readout plus everything the HUD helpers put at HUD_DEPTH) to keep it single.
    // inputEnabled off: only the main camera takes part in pointer hit-testing/worldX.
    const hud = [this.speedText, ...this.children.list.filter(child => child.depth >= HUD_DEPTH)];
    this.ghostCams = Array.from({ length: GHOST_COUNT }, () => {
      const ghostCam = this.cameras.add(0, 0, GAME_WIDTH, GAME_HEIGHT).setVisible(false);
      ghostCam.inputEnabled = false;
      ghostCam.ignore(hud);
      return ghostCam;
    });
  }

  update(time, delta) {
    if (this.caught) return;
    if (this.runOutMs !== null) {
      this.updateRunOut(delta);
      return;
    }
    this.conductor.update();
    const songMs = this.conductor.songMs;
    // Original intro behavior until the beat-sync layer switches on
    const beatSyncOn = songMs >= BEAT_SYNC_START_MS;
    // Song-section effects (src/config/sections.js) — gated purely on song time,
    // independent of the enemy ramp / beat-sync gate above
    const section = sectionAt(songMs);

    this.player.update(this.keys, delta);
    if (this.conductor.beatTimeMs >= 0) {
      // Walk frames step (character's steps per beat)×speedMult times per
      // beat so feet keep pace with the faster world; the phase may jump once
      // when entering/leaving a section with a different speedMult.
      // Idempotent per index, so calling every frame is fine.
      const { speedMult } = section;
      this.player.syncFrame(this.conductor.gridIndex(PLAYER_RUN_STEPS_PER_BEAT * speedMult));
      this.enemy.syncFrame(this.conductor.gridIndex(ENEMY_RUN_STEPS_PER_BEAT * speedMult));
    }
    if (this.conductor.halfBeatCrossed) {
      // both bounce once beat sync is on
      if (beatSyncOn) {
        this.player.pulse();
        this.enemy.pulse();
      }
    }

    // Coordinated disco palette base index, advancing per bar (DISCO_HUE_BEATS):
    // the beat flash uses this base hue; DiscoLights spreads beams/pools/lasers
    // across the palette offset from it, so the whole set shifts together per bar
    const discoColorIndex = Math.floor(this.conductor.beatIndex / DISCO_HUE_BEATS) % DISCO_COLORS.length;
    const discoColor = DISCO_COLORS[discoColorIndex];

    // Beat flash: brighter on the downbeat of each bar, then fade out; during
    // lights sections it uses the base disco hue instead of white. Gated per
    // section (section.beatFlash); the fade below stays unconditional so a flash
    // in progress dies out naturally when entering a beatFlash:false section
    this.beatOverlay.setFillStyle(section.lights ? discoColor : 0xffffff);
    if (beatSyncOn && section.beatFlash && this.conductor.beatCrossed) {
      const onBeat = this.conductor.beatIndex % 4 === 0;
      const peakAlpha = section.lights ? DISCO_FLASH_ALPHA : BEAT_FLASH_ALPHA;
      const offAlpha = peakAlpha * (section.lights ? DISCO_FLASH_OFFBEAT_RATIO : BEAT_FLASH_OFFBEAT_RATIO);
      this.beatOverlay.setAlpha(onBeat ? peakAlpha : offAlpha);
    } else {
      this.beatOverlay.setAlpha(Math.max(0, this.beatOverlay.alpha - BEAT_FLASH_DECAY * (delta / 1000)));
    }
    this.disco.update(this.conductor.beatCrossed, section.lights, discoColorIndex);

    // Dim — beat-aligned fade in/out across the contiguous dimmed span (back-to-back
    // dimmed sections fade as one), gated purely on song time
    let dimFade = 0;
    if (section.dim) {
      const edgeMs = Math.min(songMs - section.dimStartMs, section.dimEndMs - songMs);
      dimFade = Phaser.Math.Clamp(edgeMs / DISCO_DIM_FADE_MS, 0, 1);
    }
    this.discoDim.setAlpha(DISCO_DIM_ALPHA * dimFade);
    // Row lines: under `lights` they take their own fixed colour and blink on the
    // beat grid (shown on even cells, hidden on odd ones); in any other dimmed
    // section they stay on — the lights-out overlay covers them while dark
    this.scenery.setRowLines(
      dimFade,
      section.lights ? DISCO_ROW_LINE_COLOR : DIM_ROW_LINE_COLOR,
      !section.lights || this.conductor.gridIndex(1 / DIM_ROW_LINE_BLINK_BEATS) % 2 === 0,
    );

    // Strobe — flash white section.strobe times per beat during the section (may be
    // sub-beat, and stepped over the section: strobeRate), aligned to the beat grid,
    // then a fast fade tail; gated on song time. The peak follows section.strobeRamp
    // (faint at the section start, full at its end).
    let strobeFlash = false;
    const strobePerBeat = strobeRate(section, songMs, this.conductor.beatMs);
    if (strobePerBeat) {
      const idx = this.conductor.gridIndex(strobePerBeat);
      strobeFlash = idx !== this.strobeIndex;
      this.strobeIndex = idx;
    } else {
      this.strobeIndex = -1;
    }
    if (strobeFlash) {
      this.strobeOverlay.setAlpha(STROBE_ALPHA * strobeScale(section, songMs));
    } else {
      this.strobeOverlay.setAlpha(Math.max(0, this.strobeOverlay.alpha - STROBE_DECAY * (delta / 1000)));
    }

    // Lights out — cycle anchored to the section start: lightsOut.bursts lit
    // blinks of lightsOut.lit beats, lightsOut.gap beats of black between them,
    // then black for lightsOut.dark beats (quick fade in, snaps back on).
    // lightsOut.reveal picks what stays readable while dark: 'shadows' = drop
    // shadows glow above the black; 'silhouettes' = the overlay becomes a
    // near-black backdrop behind gameplay (depth −1, above the lights, below the
    // row-0 shadow) and sprites tint solid black. Stateless, gated on song time
    let lightsOutAlpha = 0;
    let reveal = null;
    if (section.lightsOut) {
      const { lit, dark, gap = 0, bursts = 1 } = section.lightsOut;
      const { beatMs } = this.conductor;
      const litMs = lit * beatMs;
      const burstMs = (lit + gap) * beatMs; // one blink + the gap after it
      const burstsMs = bursts * burstMs - gap * beatMs; // the last blink has no gap, the long dark follows
      const phaseMs = (songMs - section.startMs) % (burstsMs + dark * beatMs);
      // ms since the current (or last) blink began: lit while < litMs, black after
      const sinceLitMs = phaseMs < burstsMs ? phaseMs % burstMs : phaseMs - burstsMs + litMs;
      if (sinceLitMs >= litMs) {
        // lit: 0 = dark throughout — no fade, or it would dip at every cycle wrap
        lightsOutAlpha = lit > 0 ? Math.min(1, (sinceLitMs - litMs) / LIGHTS_OUT_FADE_MS) : 1;
        reveal = section.lightsOut.reveal ?? null;
      } else if (section.lightsOut.strobe) {
        // The lights come on with a strobe flash: own peak, same decay as the
        // section strobe above, derived from time since the blink began
        const litFlash = LIGHTS_OUT_STROBE_ALPHA - STROBE_DECAY * (sinceLitMs / 1000);
        this.strobeOverlay.setAlpha(Math.max(this.strobeOverlay.alpha, litFlash));
      }
    }
    const silhouettes = section.lightsOut?.reveal === 'silhouettes';
    this.lightsOutOverlay
      .setFillStyle(silhouettes ? LIGHTS_OUT_SILHOUETTE_BG : 0x000000)
      .setDepth(silhouettes ? -1 : 9)
      .setAlpha(lightsOutAlpha);
    this.player.setReveal(reveal);
    this.enemy.setReveal(reveal);
    this.spawner.reveal = reveal;

    // Scroll background — global world multiplier from the current section
    const worldDx = this.player.speed * section.speedMult * (delta / 1000);
    const { from, to, t } = stageBlend(songMs, STAGE_FADE_BEATS * BEAT_MS);
    this.scenery.setFlicker(lampFlicker(songMs, BEAT_MS));
    this.scenery.setPulse(beatPulse(this.conductor.beatTimeMs, BEAT_MS));
    // crowd-only windows hold the crowd still (frame 0); it sways again once the concert stage starts
    const crowdSwaps = stageAt(songMs).theme === 'crowdOnly' ? 0 : CROWD_SWAPS_PER_BEAT;
    this.scenery.setCrowdFrame(crowdFrame(this.conductor.beatTimeMs, BEAT_MS, crowdSwaps));
    this.scenery.setBlend(from, to, t);
    this.scenery.scroll(worldDx);
    this.spinBikes.update(section, songMs, worldDx);
    this.station.update(songMs);
    this.planet.update(songMs);
    // The runner smashes through the wall: a one-shot white flash covers the stage's hard cut
    if (this.wallBreak.update(songMs, worldDx, this.player.row)) {
      this.strobeOverlay.setAlpha(Math.max(this.strobeOverlay.alpha, WALL_FLASH_ALPHA));
      this.sound.play('breakwall');
    }

    this.enemy.trackRow(this.player.row, this.conductor.beatCrossed, beatSyncOn);
    this.enemy.update(delta / 1000, this.player.speed, songMs, section.speedMult);

    // Once the enemy pins the player into the speed band, time spawns off the
    // band average instead of the instantaneous player speed (docs/speed-design.md)
    const timingSpeed =
      (songMs >= OBSTACLE_TIMING_SWITCH_MS ? OBSTACLE_TIMING_SPEED : this.player.speed) *
      section.speedMult;
    this.spawner.update(songMs, this.player.speed * section.speedMult, delta, timingSpeed, section.scatter);

    // Trails — afterimages stamped from this frame's positions and run-cycle frames
    const sources = this.trailSources;
    sources.length = 0;
    if (section.trails) {
      sources.push(this.player.runCycle.sprite, this.enemy.runCycle.sprite);
      for (const obs of this.spawner.obstacles) sources.push(obs.rect);
    }
    this.afterimages.update(delta, section.trails, sources, worldDx * TRAIL_DRIFT);

    // Continuous camera spin during the final highlight — visual only, collision/rows untouched.
    // Negative camera.rotation makes the world spin counterclockwise on screen — the direction
    // we want (confirmed by play-testing); after each half turn it reverses (rotateTurns).
    const cam = this.cameras.main;
    let rotation = 0;
    if (section.rotate) {
      const turnMs = this.conductor.beatMs * ROTATE_BEATS_PER_TURN;
      rotation = -rotateTurns(section, songMs, turnMs) * Math.PI * 2;
    }

    // Camera dance — a random left/right tilt and sideways slide snapped on each beat, added on
    // top of the spin — and camera jitter, a decaying scroll shake kicked on each beat, added on top of the slide.
    // Stateless within a run: both derive from song time and the run's seed (all 0 outside their sections).
    const dance = dancePose(section, songMs, this.conductor.beatMs, this.danceSeed);
    const jitter = jitterOffset(section, songMs, this.conductor.beatMs, this.danceSeed);
    const shake = wallShake(songMs);
    cam.setRotation(rotation + dance.rotation).setScroll(dance.x + jitter.x + shake.x, dance.y + jitter.y + shake.y);

    // Zoom punch — subtle pulse on the (down)beat that decays, multiplied onto the
    // base zoom (1, the dance's own zoom, or ROTATE_ZOOM) so it composes. Stateless: derived from beat phase.
    const baseZoom = section.rotate ? ROTATE_ZOOM : dance.zoom;
    let zoomPunch = 1;
    if (section.zoomPunch) {
      const decay = Math.max(0, 1 - this.conductor.phaseMs(ZOOM_PUNCH_BEATS) / ZOOM_PUNCH_DECAY_MS);
      zoomPunch = 1 + ZOOM_PUNCH_AMOUNT * decay;
    }
    // The zoom pump (zoomPush sections) multiplies on too.
    cam.setZoom(baseZoom * zoomPunch * pushZoom(section, songMs, this.conductor.beatMs));

    // Ghost double vision — extra translucent cameras copy the main camera, each offset
    // on an orbit. Stateless: fade and orbit phase both derive from song time.
    const fade = ghostFade(section, songMs, this.conductor.beatMs);
    if (fade > 0) {
      const swayMs = this.conductor.beatMs * GHOST_SWAY_BEATS;
      const phase = this.conductor.phaseMs(GHOST_SWAY_BEATS) / swayMs;
      this.ghostCams.forEach((ghostCam, i) => {
        const offset = ghostOffset(i, GHOST_COUNT, phase);
        ghostCam
          .setVisible(true)
          .setAlpha(GHOST_ALPHA * fade)
          .setRotation(cam.rotation)
          .setZoom(cam.zoom * (1 + offset.zoom * fade))
          .setScroll(cam.scrollX + offset.x * fade, cam.scrollY + offset.y * fade);
      });
    } else {
      this.ghostCams.forEach(ghostCam => ghostCam.setVisible(false));
    }

    // Collision
    if (this.player.overlaps(this.enemy)) {
      this.startCaught();
      return;
    }

    for (const obs of this.spawner.obstacles) {
      if (!obs.scatter && this.player.overlaps(obs)) {
        this.startCaught();
        return;
      }
    }

    if (songMs >= WIN_MS) {
      this.startRunOut();
      return;
    }

    this.hudTimer += delta;
    if (this.hudTimer >= HUD_REFRESH_MS) {
      this.hudTimer = 0;
      this.speedText.setText(
        `speed: ${Math.floor(this.player.speed)}   time: ${formatSongTime(songMs)}`
      );
    }
  }

  // The run is won: the world freezes where it is (no scroll, no song-time
  // effects, the chaser gives up) while the runner carries on off the right
  // edge; the music is left to play out. Then the ending video takes over.
  // Also the track's COMPLETE handler, which may fire mid run-out — hence the guard.
  startRunOut() {
    if (this.caught || this.runOutMs !== null) return;
    this.runOutMs = 0;
    this.player.startRunOut();
    // Flashes caught mid-fade would otherwise stay frozen on screen
    this.beatOverlay.setAlpha(0);
    this.strobeOverlay.setAlpha(0);
  }

  updateRunOut(delta) {
    this.runOutMs += delta;
    this.player.runOut(runOutX(this.runOutMs), delta);
    if (runOutDone(this.runOutMs)) this.endRun(this.runResult(true));
  }

  // The run is lost: everything freezes on the collision frame (update() stops)
  // and the music cuts, so the player can see what got them before GameOverScene.
  startCaught() {
    this.caught = true;
    this.player.frozen = true;
    this.player.markCaught();
    // Read the song clock before the music stops and resets it
    const result = this.runResult(false);
    this.music.stop();
    // Flashes caught mid-fade would otherwise stay frozen on screen, and the
    // lights-out black (when it covers gameplay, depth 9) would hide the cause
    this.beatOverlay.setAlpha(0);
    this.strobeOverlay.setAlpha(0);
    if (this.lightsOutOverlay.depth > 0) this.lightsOutOverlay.setAlpha(0);
    this.time.delayedCall(CAUGHT_FREEZE_MS, () => this.endRun(result));
  }

  runResult(won) {
    const durationMs = this.music.duration * 1000;
    // A win is at WIN_MS, or at the track's end when WIN_MS lies past it (on
    // COMPLETE the sound's seek has already reset, so it can't be read back);
    // song time starts slightly negative (output latency), hence the clamp
    const songMs = won ? Math.min(durationMs, WIN_MS) : Math.max(0, this.conductor.songMs);
    const progress = won ? 1 : Math.min(1, durationMs > 0 ? songMs / durationMs : 0);
    return { won, score: Math.floor(songMs / 1000), progress };
  }

  endRun(result) {
    this.music.stop();
    this.enemy.destroy();
    this.spawner.destroyAll();
    this.disco.destroy();
    this.afterimages.destroy();
    // Both go on to GameOverScene, which is handed the same data
    this.scene.start(result.won ? 'EndingScene' : 'GameOverScene', result);
  }
}
