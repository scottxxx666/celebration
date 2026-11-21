#!/usr/bin/env python3
"""Turn a generated character cutout into an obstacle sprite.

    python3 tools/prep-obstacle-image.py original_images/kazuha_zombie.png
    python3 tools/prep-obstacle-image.py original_images/"chaewon_ flamingo.png" \
        --out public/assets/sprites/obstacles/chaewon-flamingo.png --height 280

Unlike the scenery images (crop_band + force_seam), these source images are
already single subjects on a transparent background at large, uneven sizes —
they just need a tight alpha crop and a uniform height so every obstacle
sprite scales consistently in `ObstacleSpawner.js` (see `OBSTACLE_SPRITES` in
`src/config/obstacleSprites.js` and docs/image-assets.md).

  1. open as RGBA; refuse it unless all four corners are transparent (an
     opaque backdrop or drawn checkerboard would defeat the crop)
  2. zero faint alpha noise (`clean_alpha`), then crop to the alpha bounding
     box (`Image.getbbox()`) — no padding, feet
     (bottom of the art) end up on the bottom edge of the crop
  3. resize with LANCZOS so the output height == --height, keeping aspect
     (width follows); default 280 = 2x the tallest logical obstacle height
     (140, the wall sprite, docs/image-assets.md)
  4. optionally darken with --brightness (RGB multiply, alpha untouched)
  5. save as PNG with optimize=True

Needs pillow (pip3 install --user pillow).
"""
import argparse
import os

from PIL import Image

from prep_common import clean_alpha, require_transparency

DEFAULT_HEIGHT = 280


def slugify(path):
    base = os.path.splitext(os.path.basename(path))[0]
    return base.lower().replace(' ', '').replace('_', '-')


def main():
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('image', help='source PNG (RGBA, transparent background)')
    ap.add_argument('--out', help='output path (default: '
                                  'public/assets/sprites/obstacles/<slug>.png)')
    ap.add_argument('--height', type=int, default=DEFAULT_HEIGHT,
                    help=f'output height in px (default {DEFAULT_HEIGHT})')
    ap.add_argument('--brightness', type=float, default=1.0,
                    help='multiply RGB by this (<1 darkens a too-bright '
                         'photo cutout; alpha untouched; default 1.0)')
    args = ap.parse_args()

    src = Image.open(args.image).convert('RGBA')
    print(f'{args.image}: {src.width}x{src.height}')

    require_transparency(src, args.image)
    src = clean_alpha(src)
    bbox = src.getbbox()
    if bbox is None:
        raise SystemExit('image is fully transparent, nothing to crop')
    cropped = src.crop(bbox)
    print(f'  cropped to alpha bbox {cropped.width}x{cropped.height}')

    scale = args.height / cropped.height
    out_w = round(cropped.width * scale)
    out = cropped.resize((out_w, args.height), Image.LANCZOS)

    if args.brightness != 1.0:
        r, g, b, a = out.split()
        lut = [min(255, round(v * args.brightness)) for v in range(256)]
        out = Image.merge('RGBA', (r.point(lut), g.point(lut), b.point(lut), a))

    dest = args.out or f'public/assets/sprites/obstacles/{slugify(args.image)}.png'
    os.makedirs(os.path.dirname(dest) or '.', exist_ok=True)
    out.save(dest, optimize=True)
    print(f'  wrote {dest} ({out.width}x{out.height})')


if __name__ == '__main__':
    main()
