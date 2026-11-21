#!/usr/bin/env python3
"""Generate the space road + scenery layers (placeholder art, docs/image-assets.md).

    uv run --with pillow --with numpy python tools/gen-space-assets.py [--out DIR]
    python3 tools/prep-scenery-image.py road    DIR/road-raw.png    --lanes --blend 0 --out public/assets/bg/road-space.png
    python3 tools/prep-scenery-image.py scenery DIR/scenery-raw.png --horizon <road top row hex> --out public/assets/bg/scenery-space.png

road-raw.png (1600x540): tools/ref/space-road-src.png, a person-free crop of a supplied still
(1130x345, ~1.5x upscale) in the still's own blue-grey colours, made seamless by cross-fading the
extra ~100 source px at its right end into its left edge, with low blue-grey rocks scattered on top.
scenery-raw.png (1600x360): drawn from scratch, no image scaling — a dark violet sky that glows
purple toward the horizon, soft nebula haze, and many small slightly-motion-blurred star streaks
(wrap-around in x so it tiles). The script prints the road's top-row hex for --horizon.
"""
import argparse
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
SEED = 7

# Whole road scaled down so the engine's drop shadows still read (docs: mid-dark, low contrast)
ROAD_GAIN = 0.9
SEAM_PX = 160  # cross-fade length of the seamless wrap, in output px

ROCKS = 48  # low angular rocks over the road (modest contrast: they sit on the ground, not in the lanes' way)
ROCK_BODY = (30, 37, 46)  # dark blue-grey flank
ROCK_TOP = (74, 88, 100)  # bluish lit top face
ROCK_RIM = (112, 128, 142)  # thin light edge along the upper-left
SS = 4  # supersampling for antialiased edges


def rock_layer(rng, rw, rh):
    """One rock on a (rw, rh) RGBA tile: irregular polygon, lit top face, dark flank, rim light."""
    W, H = rw * SS, rh * SS
    n = int(rng.integers(8, 12))
    ang = np.sort(rng.random(n)) * 2 * np.pi
    rad = 0.78 + 0.22 * rng.random(n)
    pts = [(W / 2 + np.cos(a) * r * W * 0.48, H * 0.55 + np.sin(a) * r * H * (0.42 if np.sin(a) > 0 else 0.5)) for a, r in zip(ang, rad)]
    layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    mask = Image.new('L', (W, H), 0)
    ImageDraw.Draw(mask).polygon(pts, fill=255)
    body = Image.new('RGBA', (W, H), ROCK_BODY + (255,))
    # lit top face: the upper part of the polygon, cut by a jagged slanted line
    cut = Image.new('L', (W, H), 0)
    ys = H * (0.40 + 0.12 * rng.random())
    jag = [(x, ys + (rng.random() - 0.5) * H * 0.18 + (x - W / 2) * 0.10) for x in np.linspace(0, W, 7)]
    ImageDraw.Draw(cut).polygon([(0, 0), (W, 0)] + jag[::-1], fill=255)
    top = Image.composite(Image.new('RGBA', (W, H), ROCK_TOP + (255,)), body, cut)
    layer.paste(top, (0, 0), mask)
    # rim light along the upper-left edge
    rim = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(rim).line([pts[i] for i in range(n) if pts[i][1] < H * 0.55 and pts[i][0] < W * 0.7], fill=ROCK_RIM + (255,), width=max(2, SS))
    layer = Image.alpha_composite(layer, Image.composite(rim, Image.new('RGBA', (W, H), (0, 0, 0, 0)), mask.filter(ImageFilter.MaxFilter(3))))
    return layer.resize((rw, rh), Image.LANCZOS).filter(ImageFilter.GaussianBlur(0.8))


def add_rocks(road, rng):
    """Scatter rocks (smaller toward the horizon) with a soft cast shadow to the lower right; wraps in x."""
    w, h = road.size
    road = road.convert('RGBA')
    shadow = Image.new('RGBA', road.size, (0, 0, 0, 0))
    items = []
    for _ in range(ROCKS):
        y = 30 + rng.random() * (h - 40)
        scale = 0.5 + 0.5 * y / h
        rw = int((14 + 70 * rng.random() ** 2.0) * scale * 2)
        rh = max(8, int(rw * (0.45 + 0.25 * rng.random())))
        items.append((rng.random() * w, y, rock_layer(rng, rw, rh)))
    items.sort(key=lambda t: t[1])
    sh_draw = ImageDraw.Draw(shadow)
    for x, y, lay in items:
        for dx in (-w, 0, w):
            ex, ey = x + dx + lay.width * 0.18, y + lay.height * 0.78
            sh_draw.ellipse((ex - lay.width * 0.55, ey - lay.height * 0.18, ex + lay.width * 0.65, ey + lay.height * 0.30), fill=(0, 0, 0, 90))
    road = Image.alpha_composite(road, shadow.filter(ImageFilter.GaussianBlur(4)))
    for x, y, lay in items:
        for dx in (-w, 0, w):
            _paste_clipped(road, lay, int(x + dx), int(y))
    return road.convert('RGB')


def _paste_clipped(road, lay, x, y):
    w, h = road.size
    x0, y0 = max(x, 0), max(y, 0)
    x1, y1 = min(x + lay.width, w), min(y + lay.height, h)
    if x1 <= x0 or y1 <= y0:
        return
    road.alpha_composite(lay.crop((x0 - x, y0 - y, x1 - x, y1 - y)), (x0, y0))


def make_road():
    src = Image.open(os.path.join(HERE, 'ref', 'space-road-src.png')).convert('RGB')
    scale = 540 / src.height
    wide = src.resize((round(src.width * scale), 540), Image.LANCZOS).filter(ImageFilter.UnsharpMask(2, 80, 2))
    a = np.asarray(wide, np.float32)
    assert a.shape[1] >= 1600 + SEAM_PX, 'source crop too narrow for the seamless wrap'
    out = a[:, :1600].copy()
    t = (np.arange(SEAM_PX, dtype=np.float32) / SEAM_PX)[None, :, None]
    out[:, :SEAM_PX] = a[:, 1600:1600 + SEAM_PX] * (1 - t) + a[:, :SEAM_PX] * t  # x=0 continues x=1599
    rgb = np.clip(out * ROAD_GAIN, 0, 255)
    return add_rocks(Image.fromarray(rgb.astype(np.uint8)), np.random.default_rng(SEED + 1))


def wrap_noise(rng, w, h, sigma):
    n = rng.random((h, w)).astype(np.float32)
    tiled = Image.fromarray((np.tile(n, (1, 3)) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(sigma))
    a = np.asarray(tiled, np.float32)[:, w:2 * w] / 255
    return (a - a.mean()) / (a.std() + 1e-6)


def make_scenery(horizon_rgb):
    w, h = 1600, 360
    rng = np.random.default_rng(SEED)
    y = np.linspace(0, 1, h, dtype=np.float32)[:, None]
    top, mid, bot = np.array((10, 9, 18), np.float32), np.array((22, 16, 38), np.float32), np.array(horizon_rgb, np.float32)
    t = np.clip(y / 0.65, 0, 1)[..., None]
    base = top + (mid - top) * t
    g = np.clip((y - 0.65) / 0.35, 0, 1)[..., None] ** 1.5
    img = np.broadcast_to(base + (bot - base) * g, (h, w, 3)).copy()
    # soft nebula haze, brighter toward the horizon
    haze = wrap_noise(rng, w, h, 40) * 0.6 + wrap_noise(rng, w, h, 14) * 0.4
    img += (haze[..., None] * np.array((7, 4, 11), np.float32)) * (0.4 + y[..., None])
    img = np.clip(img, 0, 255)

    star = np.zeros((h, w, 3), np.float32)
    angle = np.deg2rad(-18)
    dirx, diry = np.cos(angle), np.sin(angle)
    n = 1100
    for _ in range(n):
        sy = (rng.random() ** 1.3) * h * 0.92  # denser high up
        sx = rng.random() * w
        mag = rng.random() ** 4  # most dim, few bright
        length = 1.0 + 3 * rng.random() * (0.4 + mag)
        sigma = 0.55 + 0.7 * mag
        tint = np.array((1.0, 0.97, 0.9)) if rng.random() < 0.6 else np.array((0.85, 0.9, 1.0))
        amp = (50 + 205 * mag) * (1 - 0.5 * sy / h)
        r = int(length + 3 * sigma + 2)
        for dy in range(-r, r + 1):
            yy = int(sy) + dy
            if not 0 <= yy < h:
                continue
            for dx in range(-r, r + 1):
                px, py = dx - (sx % 1), dy - (sy % 1)
                along = px * dirx + py * diry
                across = -px * diry + py * dirx
                v = np.exp(-(across ** 2) / (2 * sigma ** 2)) * np.exp(-(max(abs(along) - length / 2, 0) ** 2) / (2 * sigma ** 2))
                if v > 0.01:
                    star[yy, (int(sx) + dx) % w] += v * amp * tint
    img = np.clip(img + star, 0, 255)
    return Image.fromarray(img.astype(np.uint8))


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default=os.path.join(HERE, '..', 'temp', 'space'))
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    road = make_road()
    road.save(os.path.join(a.out, 'road-raw.png'))
    top = tuple(int(v) for v in np.asarray(road)[0].mean(axis=0))
    print('road top row', '0x%02x%02x%02x' % top, '-> use as --horizon')
    make_scenery(top).save(os.path.join(a.out, 'scenery-raw.png'))
    print('wrote', a.out)
