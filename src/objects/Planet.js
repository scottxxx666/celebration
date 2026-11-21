import Phaser from 'phaser';
import { PLANET_IMAGE, PLANET_DIAMETER, PLANET_SPHERE_FRACTION, PLANET_ANGLE, PLANET_Y, PLANET_DEPTH } from '../config/gameConfig.js';
import { planetX } from '../planetPose.js';

// The planet (see PLANET_* in gameConfig.js): one preloaded image (tools/prep-planet-image.py), ADD-blended so its black (and the unlit side) is transparent, rotated so the unlit side faces the screen's top-right corner, which the planet is cut off by,
// positioned each frame from song time by planetX().
export class Planet {
  constructor(scene) {
    const size = PLANET_DIAMETER / PLANET_SPHERE_FRACTION;
    this.image = scene.add.image(0, PLANET_Y, PLANET_IMAGE.key)
      .setDisplaySize(size, size)
      .setAngle(PLANET_ANGLE)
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
