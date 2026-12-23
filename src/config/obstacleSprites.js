// Character obstacle sprites (docs/image-assets.md "Obstacle character
// sprites"). Prepped with `tools/prep-obstacle-image.py` from the raw source
// art into public/assets/sprites/obstacles/<slug>.png at a uniform height
// (280px = 2x logical) so every sprite scales consistently in
// `ObstacleSpawner.js`. `BootScene` preloads every entry here.
//
// Note: height comes only from `hh` here. Since wall sections spawn two
// obstacles per beat, a wide `hw` makes walls block a row for longer; if walls
// feel unfair, lower OBSTACLE_HITBOX_SCALE (gameConfig.js) to narrow every
// hitbox around its centre.
export const OBSTACLE_SPRITES = [
  {
    key: 'obs-eunchae-shock',
    file: 'assets/sprites/obstacles/eunchae-shock.png',
    hh: 60, // sitting on the floor, cut at the lap, so shorter than standing
    hw: 54, // ~0.9 aspect: wide-eyed look up at the camera, knee out to the
            // right (video frame, no legs below the lap)
  },
  {
    key: 'obs-princess-trio',
    file: 'assets/sprites/obstacles/princess-trio.png',
    hh: 56, // wide group shot, squat like princess-group
    hw: 101, // ~1.8 aspect: Ariel, Belle and Rapunzel crouched together
             // (image 11 of the Instagram post)
  },
  {
    key: 'obs-chaewon-princess',
    file: 'assets/sprites/obstacles/chaewon-princess.png',
    hh: 70,
    hw: 37, // ~0.53 aspect: yellow princess gown, tiara, red roses held out
            // in front (image 1 of the Instagram post)
  },
  {
    key: 'obs-princess-group',
    file: 'assets/sprites/obstacles/princess-group.png',
    hh: 56, // wide group shot, so squat like eunchae-mama rather than standing height
    hw: 98, // ~1.75 aspect: five princess costumes seated in a row (bottom
            // panel of the Instagram post's image 1)
  },
  {
    key: 'obs-kazuha-princess',
    file: 'assets/sprites/obstacles/kazuha-princess.png',
    hh: 70,
    hw: 52, // ~0.75 aspect: mermaid-princess costume, one hand in her long
            // hair, bow on the head
  },
  {
    key: 'obs-eunchae-princess',
    file: 'assets/sprites/obstacles/eunchae-princess.png',
    hh: 70,
    hw: 31, // ~0.44 aspect: tall, narrow light-blue princess gown, one arm
            // out to each side
  },
  {
    key: 'obs-eunchae-mama',
    file: 'assets/sprites/obstacles/eunchae-mama.png',
    hh: 56, // low-angle selfie, so squat and wide rather than standing height
    hw: 80, // ~1.43 aspect: a gold trophy held out on each side
  },
  {
    key: 'obs-eunchae-pizza',
    file: 'assets/sprites/obstacles/eunchae-pizza.png',
    hh: 70,
    hw: 56, // ~0.8 aspect: pepperoni-pizza costume with the bottom quarter cut
            // off so the face fills more of the height; crust sticks out at
            // the shoulders
  },
  {
    key: 'obs-kazuha-dance',
    file: 'assets/sprites/obstacles/kazuha-dance.png',
    hh: 62, // cropped at the camisole hem (no jeans), so the head is large
            // for the height
    hw: 56, // ~0.9 aspect, arms and splayed hands out wide
  },
  {
    key: 'obs-chaewon-flamingo',
    file: 'assets/sprites/obstacles/chaewon-flamingo.png',
    hh: 70, // logical half-height at front-row scale; drives the uniform
            // scale applied to the sprite (width follows the image aspect)
    hw: 35, // art half-width: art placement, shadow and spawn-timing
            // distance — tuned per image from its displayed half-width at
            // this hh. The collision AABB is this × OBSTACLE_HITBOX_SCALE;
            // its height is still fixed to one row (see COLLISION_HH)
  },
  {
    key: 'obs-kazuha-zombie',
    file: 'assets/sprites/obstacles/kazuha-zombie.png',
    hh: 66,
    hw: 58,
  },
  {
    key: 'obs-sakura-chainsaw',
    file: 'assets/sprites/obstacles/sakura-chainsaw.png',
    hh: 66,
    hw: 60,
  },
  {
    key: 'obs-sakura-pikmin',
    file: 'assets/sprites/obstacles/sakura-pikmin.png',
    hh: 60, // crouching, so shorter than the standing obstacles
    hw: 30,
  },
  {
    key: 'obs-tomato-squad',
    file: 'assets/sprites/obstacles/tomato-squad.png',
    hh: 75,
    hw: 54, // group shot: outstretched arms reach past the body mass
  },
  {
    key: 'obs-yunjin-mask',
    file: 'assets/sprites/obstacles/yunjin-mask.png',
    hh: 50, // waist-up close-up: big head, no legs, so kept shorter than the
            // full-body sprites or it reads as thin and tall
    hw: 31, // widest at the scarf/shoulders
  },
  {
    key: 'obs-chaewon-girl',
    file: 'assets/sprites/obstacles/chaewon-girl.png',
    hh: 70,
    hw: 32, // ~0.45 aspect, widest at the sleeves
  },
];
