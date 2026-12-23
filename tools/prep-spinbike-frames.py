"""Prep the spin-bike rider frames (docs/image-assets.md "Spin-bike riders").

Turns the blue-screen photos in original_images/spinbike/ (one row of 5 riders each, identical framing) into
transparent two-layer frames of the whole row at the in-game spacing, 2x logical size:

    public/assets/sprites/spinbike/lower-<0|1|3>.png    legs + bike
    public/assets/sprites/spinbike/upper-<pose>.png     torso, arms, handlebar

    uv run --with pillow --with numpy python tools/prep-spinbike-frames.py
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'original_images' / 'spinbike'
OUT = ROOT / 'public' / 'assets' / 'sprites' / 'spinbike'

UPPER = ['grip-up', 'grip-nod', 'wave-centre', 'wave-left', 'wave-right', 'wave-half-left', 'wave-half-right']

# Source pixels (1248 x 832 photos)
SOURCE_SIZE = (1248, 832)
RIDER_X = [156, 390, 624, 858, 1092]  # each bike's centre
RIDER_HALF = 108
TOP, SPLIT, FLOOR = 330, 592, 815     # above the raised hands, just under the handlebar, under the floor bar
TORSO_HALF, HANDS_Y, KNEE_Y = 45, 430, 640  # pink / violet clothes and hair sit only inside this box around each centre
RAISED_SOLE, LEVEL_SOLE = 722, 748    # sole of the raised foot, and where it goes in the level frame

# Output, 2x logical. SPACING and PAD mirror BIKE_SPACING and SPINBIKE_ROW_PAD in gameConfig.js.
SPACING = 300
PAD = 72
SCALE = 246 / 380                     # head-to-floor 380 px in the photos -> 123 logical px

# Night grade: keep it near neutral, a coloured tint or a strong coloured rim makes the skin look undead on the grey street
DESATURATE = 0.08
NIGHT_TINT = np.array([0.76, 0.75, 0.78])
HIVIS_GAIN = 0.92                     # hi-vis green / orange socks keep this much of their own colour
RIM_COLOR = np.array([150, 160, 180])
RIM_STRENGTH = 0.15


def key_blue(rgb):
    """(rgb, alpha 0..1) with the pure-blue backdrop removed and its spill taken off the edges and the dark bike."""
    rgb = rgb.astype(float).copy()
    warm = np.maximum(rgb[..., 0], rgb[..., 1])
    alpha = 1 - np.clip((rgb[..., 2] - warm - 90) / 90, 0, 1)
    eroded = Image.fromarray((alpha * 255).astype('uint8')).filter(ImageFilter.MinFilter(5))
    spill = (np.asarray(eroded) < 250) | (rgb[..., 0] < 70)
    rgb[..., 2] = np.where(spill, np.minimum(rgb[..., 2], warm * 1.05), rgb[..., 2])
    return clean_limbs(rgb), alpha


def clean_limbs(rgb):
    """Take the backdrop's blue bounce off the arms, hands and lower legs, where it turns the skin purple."""
    limbs = np.ones(rgb.shape[:2], bool)
    for cx in RIDER_X:
        limbs[HANDS_Y:KNEE_Y, cx - TORSO_HALF:cx + TORSO_HALF] = False
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    limit = np.where(r > g * 1.12, g * 0.88, g * 1.02)  # skin is warmer than the neutral shoes, socks and bike
    rgb[..., 2] = np.where(limbs, np.minimum(b, limit), b)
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
    orange = np.clip((chroma - 130) / 50, 0, 1) * (r > g * 1.6)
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


def row_image(rgb, alpha, y0, y1):
    """The 5 riders at the game's spacing; only source rows y0..y1 are kept, the canvas is the same for every frame."""
    alpha = alpha.copy()
    alpha[:y0] = 0
    alpha[y1:] = 0
    w, h = round(2 * RIDER_HALF * SCALE), round((FLOOR - TOP) * SCALE)
    out = Image.new('RGBA', (SPACING * (len(RIDER_X) - 1) + 2 * PAD, h))
    for i, cx in enumerate(RIDER_X):
        box = np.s_[TOP:FLOOR, cx - RIDER_HALF:cx + RIDER_HALF]
        rider = premultiplied(rgb[box], alpha[box]).resize((w, h), Image.LANCZOS).convert('RGBA')
        out.alpha_composite(rider, (PAD + i * SPACING - w // 2, 0))
    return out


def load(name):
    img = Image.open(SRC / f'{name}.jpg').convert('RGB')
    if img.size != SOURCE_SIZE:
        raise SystemExit(f'{name}.jpg is {img.size}, expected {SOURCE_SIZE}: the crop constants assume that framing')
    return key_blue(np.asarray(img))


def main():
    right_up, left_up = load('pedal-1'), load('pedal-3')
    lower = {'0': level_legs(right_up, left_up), '1': right_up, '3': left_up}
    OUT.mkdir(parents=True, exist_ok=True)
    for name, (rgb, alpha) in lower.items():
        row_image(grade(rgb, alpha), alpha, SPLIT - 2, FLOOR).save(OUT / f'lower-{name}.png', optimize=True)
    for name in UPPER:
        rgb, alpha = load(name)
        row_image(grade(rgb, alpha), alpha, TOP, SPLIT).save(OUT / f'upper-{name}.png', optimize=True)


if __name__ == '__main__':
    main()
