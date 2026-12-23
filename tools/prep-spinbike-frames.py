"""Prep the spin-bike rider frames (docs/image-assets.md "Spin-bike riders").

Turns the blue-screen photos in original_images/spinbike/ (one row of 5 riders each, identical framing) into
transparent two-layer frames of the whole row at the in-game spacing, 2x logical size:

    public/assets/sprites/spinbike/lower-<0|1|3>.png    legs + bike
    public/assets/sprites/spinbike/upper-<pose>.png     torso, arms, handlebar (grip-up, grip-nod, wave-5 .. wave5)

    uv run --with pillow --with numpy python tools/prep-spinbike-frames.py
"""
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'original_images' / 'spinbike'
OUT = ROOT / 'public' / 'assets' / 'sprites' / 'spinbike'

UPPER = ['grip-up', 'grip-nod']

# Source pixels (1248 x 832 photos)
SOURCE_SIZE = (1248, 832)
RIDER_X = [156, 390, 624, 858, 1092]  # each bike's centre
RIDER_HALF = 108
WAVE_HALF = 135                       # wide enough for a leaning hand; overlaps the neighbour, see only_rider
TOP, SPLIT, FLOOR = 330, 592, 815     # above the raised hands, just under the handlebar, under the floor bar
TORSO_HALF, HANDS_Y, HIP_Y, KNEE_Y = 60, 430, 570, 640  # head + torso box, then the shorts below it
BLUISH_SHORTS = (1, 3)                # riders whose shorts (sky blue, pink) really have more blue than green
RAISED_SOLE, LEVEL_SOLE = 722, 748    # sole of the raised foot, and where it goes in the level frame

# The wave: straight arms cut from photos of a wide reach and turned about the shoulder. The image model bends the
# elbow when asked for parallel arms beside the head, so the pose is assembled here instead.
SHOULDER_HALF = [40, 33, 47, 33, 42]  # each rider's shoulder, px from the centre
ARM_HALF = [21, 18, 27, 18, 22]       # upper-arm half width
SHOULDER_Y = 503
ARM_BOX = 190
ARM_PHOTO_SHIFT = 36                  # the arm photos are shifted sideways so the outer rider's hand fits
WAVE_DEG = 22                         # on-screen tilt at a full lean, as the code-drawn arms (which also point at the camera)
WAVE_STEPS, WAVE_STEPS_MAX = 4, 5     # frames per unit of lean, and the last one (overshoot); mirror SPINBIKE_WAVE_STEPS*

# Output, 2x logical. SPACING and PAD mirror BIKE_SPACING and SPINBIKE_ROW_PAD in gameConfig.js.
SPACING = 300
PAD = 88
SCALE = 246 / 380                     # head-to-floor 380 px in the photos -> 123 logical px

# Night grade: keep it near neutral, a coloured tint or a strong coloured rim makes the skin look undead on the grey street
DESATURATE = 0.08
NIGHT_TINT = np.array([0.76, 0.75, 0.78])
HIVIS_GAIN = 0.92                     # hi-vis green / orange socks keep this much of their own colour
RIM_COLOR = np.array([150, 160, 180])
RIM_STRENGTH = 0.15


def key_blue(rgb, shift=0):
    """(rgb, alpha 0..1) with the pure-blue backdrop removed and its spill taken off. `shift` is how far the riders
    sit from RIDER_X in this photo."""
    rgb = rgb.astype(float).copy()
    warm = np.maximum(rgb[..., 0], rgb[..., 1])
    alpha = 1 - np.clip((rgb[..., 2] - warm - 90) / 90, 0, 1)
    eroded = Image.fromarray((alpha * 255).astype('uint8')).filter(ImageFilter.MinFilter(5))
    spill = (np.asarray(eroded) < 250) | (rgb[..., 0] < 70)
    rgb[..., 2] = np.where(spill, np.minimum(rgb[..., 2], warm * 1.05), rgb[..., 2])
    return clean_limbs(rgb, shift), alpha


def clean_limbs(rgb, shift=0):
    """Take the backdrop's blue bounce off the skin and clothes, where it reads as purple."""
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    limit = np.where(r > g * 1.12, g * 0.88, g * 1.02)  # skin is warmer than the neutral shoes, socks and bike
    for i, cx in enumerate(RIDER_X):
        cx += shift
        box = np.s_[HANDS_Y:HIP_Y, cx - TORSO_HALF:cx + TORSO_HALF]
        limit[box] = g[box] * 1.12                      # gentler on faces and the coral top
        if i in BLUISH_SHORTS:
            limit[HIP_Y:KNEE_Y, cx - TORSO_HALF:cx + TORSO_HALF] = 255
    rgb[..., 2] = np.minimum(b, limit)
    return rgb


def premultiplied(rgb, alpha):
    return Image.fromarray(np.dstack([rgb * alpha[..., None], alpha * 255]).clip(0, 255).astype('uint8'), 'RGBa')


def level_legs(right_up, left_up):
    """Knees-level frame: each leg from the photo where it is raised, stretched down so both soles meet halfway
    (the generator would not draw this phase)."""
    rgb, alpha = right_up[0].copy(), right_up[1].copy()
    for cx in RIDER_X:
        for (src, a), x0, x1 in ((left_up, cx - 75, cx - 15), (right_up, cx + 17, cx + 77)):
            rgb[SPLIT:FLOOR, x0:x1] = src[SPLIT:FLOOR, x0:x1]
            alpha[SPLIT:FLOOR, x0:x1] = a[SPLIT:FLOOR, x0:x1]
            leg = premultiplied(src[SPLIT:RAISED_SOLE, x0:x1], a[SPLIT:RAISED_SOLE, x0:x1])
            leg = np.asarray(leg.resize((x1 - x0, LEVEL_SOLE - SPLIT), Image.LANCZOS)).astype(float)
            k = leg[..., 3] / 255
            rgb[SPLIT:LEVEL_SOLE, x0:x1] = (leg[..., :3] / np.maximum(k, 1e-3)[..., None]).clip(0, 255)
            alpha[SPLIT:LEVEL_SOLE, x0:x1] = k
    return rgb, alpha


def hivis_mask(rgb):
    """0..1 weight of the pixels that stay bright: saturated green anywhere, saturated orange below the waist (socks)."""
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    chroma = rgb.max(-1) - rgb.min(-1)
    green = np.clip((chroma - 50) / 50, 0, 1) * (g > r * 1.1) * (g > b * 1.1)
    orange = np.clip((chroma - 130) / 50, 0, 1) * (r > g * 1.6) * (b < g * 1.2)  # not the pink shorts
    orange[:SPLIT] = 0
    return np.maximum(green, orange)


def grade(rgb, alpha):
    """Neutral night dimming with a faint cool rim from above; hi-vis kit keeps its colour."""
    lum = rgb.mean(-1, keepdims=True)
    lit = (rgb * (1 - DESATURATE) + lum * DESATURATE) * NIGHT_TINT
    keep = hivis_mask(rgb)[..., None]
    lit = lit * (1 - keep) + rgb * HIVIS_GAIN * keep
    soft = np.asarray(Image.fromarray((alpha * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(4))) / 255
    fall = np.interp(np.arange(len(rgb)), [TOP, FLOOR], [1, 0.35])[:, None]
    rim = np.clip((1 - soft) * 1.7, 0, 1) * fall * RIM_STRENGTH
    return (lit + rim[..., None] * RIM_COLOR * (1 - 0.7 * keep)).clip(0, 255)


def joined(alpha, seed, grow):
    """`alpha` with only the blob joined to the `seed` pixel, plus `grow` px of filter for its soft edge."""
    solid = Image.fromarray(((alpha > 0.25) * 128).astype('uint8')).copy()  # floodfill does nothing on a read-only image
    ImageDraw.floodfill(solid, seed, 255)
    blob = solid.point(lambda v: 255 if v == 255 else 0).filter(ImageFilter.MaxFilter(grow))
    return alpha * (np.asarray(blob) > 0)


def only_rider(alpha, cx):
    """`alpha` without the neighbours, whose hands lean into this rider's column."""
    return joined(alpha, (cx, SPLIT - 40), 5)


def cut_arm(i, side, nominal, photo):
    """Rider i's straight reaching arm (`side` -1 = screen-left) cut out of `photo`, where it points about `nominal`
    degrees from vertical: a 4x image centred on the shoulder, and the arm's measured angle."""
    rgb, alpha = photo
    yy, xx = np.mgrid[0:rgb.shape[0], 0:rgb.shape[1]]
    sx, half, angle = RIDER_X[i] - side * ARM_PHOTO_SHIFT + side * SHOULDER_HALF[i], ARM_HALF[i], nominal
    for _ in range(3):  # settle on the real shoulder-to-hand direction
        ux, uy = math.sin(math.radians(angle)), -math.cos(math.radians(angle))
        along, across = (xx - sx) * ux + (yy - SHOULDER_Y) * uy, (yy - SHOULDER_Y) * ux - (xx - sx) * uy
        arm = (alpha > 0.5) & (along > 70) & (along < 165) & (np.abs(across) < 24)
        angle = math.degrees(math.atan2((xx[arm] - sx).mean(), -(yy[arm] - SHOULDER_Y).mean()))
    width = np.where(along > 95, 26, half * (0.62 + 0.38 * np.clip(along, 0, 30) / 30))  # narrower at the shoulder
    keep = (along < 154) & (np.abs(across) < width) & ((along > 0) | (np.hypot(along, across) < half * 0.62))
    a = joined(alpha * keep, (int(sx + ux * 60), int(SHOULDER_Y + uy * 60)), 3)
    a = np.minimum(a, np.asarray(Image.fromarray((a * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(0.8))) / 255)
    box = (sx - ARM_BOX, SHOULDER_Y - ARM_BOX, sx + ARM_BOX, SHOULDER_Y + ARM_BOX)
    return premultiplied(rgb, a).crop(box).resize((8 * ARM_BOX, 8 * ARM_BOX), Image.LANCZOS), angle


def armless(photo):
    """The upright riders without their arms; the shoulder stubs fade out so the arms behind show through."""
    rgb, alpha = photo
    yy, xx = np.mgrid[0:rgb.shape[0], 0:rgb.shape[1]]
    alpha = alpha.copy()
    for cx, sh in zip(RIDER_X, SHOULDER_HALF):
        d = np.abs(xx - cx)
        near = d <= 112
        alpha[near & (yy < 424)] = 0
        alpha = np.where(near & (d > 28), alpha * np.clip((yy - 484) / 16, 0, 1), alpha)
        edge = sh + 3 - np.clip((yy - 500) / 30, 0, 1) * 2
        alpha = np.where(near & (yy < 524), alpha * np.clip((edge - d) / 4, 0, 1), alpha)
    return premultiplied(rgb, alpha).convert('RGBA')


def wave_frame(body, arms, degrees):
    """(rgb, alpha) of the row with both arms straight and parallel at `degrees` from vertical, behind the still body."""
    out = Image.new('RGBA', SOURCE_SIZE)
    for (i, side), (arm, angle) in arms.items():
        turned = arm.rotate(angle - degrees, Image.BICUBIC).resize((2 * ARM_BOX, 2 * ARM_BOX), Image.LANCZOS)
        layer = Image.new('RGBa', SOURCE_SIZE)
        layer.paste(turned, (RIDER_X[i] + side * SHOULDER_HALF[i] - ARM_BOX, SHOULDER_Y - ARM_BOX))
        out.alpha_composite(layer.convert('RGBA'))
    out.alpha_composite(body)
    a = np.asarray(out).astype(float)
    return a[..., :3], a[..., 3] / 255


def row_image(rgb, alpha, y0, y1, wave=False):
    """The 5 riders at the game's spacing; only source rows y0..y1 are kept, the canvas is the same for every frame."""
    alpha = alpha.copy()
    alpha[:y0] = 0
    alpha[y1:] = 0
    half = WAVE_HALF if wave else RIDER_HALF
    w, h = round(2 * half * SCALE), round((FLOOR - TOP) * SCALE)
    out = Image.new('RGBA', (SPACING * (len(RIDER_X) - 1) + 2 * PAD, h))
    for i, cx in enumerate(RIDER_X):
        box = np.s_[TOP:FLOOR, cx - half:cx + half]
        own = only_rider(alpha, cx) if wave else alpha
        rider = premultiplied(rgb[box], own[box]).resize((w, h), Image.LANCZOS).convert('RGBA')
        out.alpha_composite(rider, (PAD + i * SPACING - w // 2, 0))
    return out


def load(name, shift=0):
    img = Image.open(SRC / f'{name}.jpg').convert('RGB')
    if img.size != SOURCE_SIZE:
        raise SystemExit(f'{name}.jpg is {img.size}, expected {SOURCE_SIZE}: the crop constants assume that framing')
    return key_blue(np.asarray(img), shift)


def main():
    right_up, left_up = load('pedal-1'), load('pedal-3')
    lower = {'0': level_legs(right_up, left_up), '1': right_up, '3': left_up}
    OUT.mkdir(parents=True, exist_ok=True)
    for name, (rgb, alpha) in lower.items():
        row_image(grade(rgb, alpha), alpha, SPLIT - 2, FLOOR).save(OUT / f'lower-{name}.png', optimize=True)
    for name in UPPER:
        rgb, alpha = load(name)
        row_image(grade(rgb, alpha), alpha, TOP, SPLIT).save(OUT / f'upper-{name}.png', optimize=True)

    left, right = load('arms-left', ARM_PHOTO_SHIFT), load('arms-right', -ARM_PHOTO_SHIFT)
    left_rider1 = load('arms-left-rider1', ARM_PHOTO_SHIFT)  # rider 1 wears a stray wristband in arms-left
    arms = {}
    for i in range(len(RIDER_X)):
        arms[i, -1] = cut_arm(i, -1, *((-33, left_rider1) if i == 0 else (-62, left)))
        arms[i, 1] = cut_arm(i, 1, 62, right)
    body = armless(load('wave-body'))
    for step in range(-WAVE_STEPS_MAX, WAVE_STEPS_MAX + 1):
        rgb, alpha = wave_frame(body, arms, WAVE_DEG * step / WAVE_STEPS)
        row_image(grade(rgb, alpha), alpha, TOP, SPLIT, wave=True).save(OUT / f'upper-wave{step}.png', optimize=True)


if __name__ == '__main__':
    main()
