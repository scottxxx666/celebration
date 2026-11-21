#!/usr/bin/env python3
"""Prep the planet overlay (src/objects/Planet.js) from a generated image of a moon on pure black.

    python3 tools/prep-planet-image.py "temp/Lavender Moon in Cinematic Shadow.png" [--out public/assets/planet.png]

Crops a square around the sphere and resizes it to 384x384 RGB. The game draws it with ADD blending, so the black
background and the shadowed side are transparent: no cut-out is needed, but the background must be pure black.
"""
import argparse

from PIL import Image

CROP = (80, 80, 1160, 1160)  # square around the sphere, source px (sphere ~97% of it)
SIZE = 384


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('src')
    ap.add_argument('--out', default='public/assets/planet.png')
    args = ap.parse_args()
    Image.open(args.src).convert('RGB').crop(CROP).resize((SIZE, SIZE), Image.LANCZOS).save(args.out, optimize=True)
    print(f'wrote {args.out}')


if __name__ == '__main__':
    main()
