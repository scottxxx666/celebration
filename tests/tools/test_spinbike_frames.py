import glob
import os
import re
import unittest

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SCALE = 2  # the shipped images are authored at 2x logical size


def const(name):
    with open(os.path.join(ROOT, 'src/config/gameConfig.js')) as f:
        return int(re.search(r'export const ' + name + r'\s*=\s*(-?\d+)', f.read()).group(1))


def blobs(path):
    """Bounding boxes of the connected opaque areas bigger than a few specks."""
    with Image.open(path) as im:
        mask = im.getchannel('A').point(lambda a: 1 if a > 100 else 0)
    boxes = []
    while mask.getbbox():
        x0, y0, x1, _ = mask.getbbox()
        seed = next(x for x in range(x0, x1) if mask.getpixel((x, y0)))
        ImageDraw.floodfill(mask, (seed, y0), 2)
        blob = mask.point(lambda v: 1 if v == 2 else 0)
        if sum(blob.histogram()[1:]) > 30:
            boxes.append(blob.getbbox())
        mask = mask.point(lambda v: 0 if v == 2 else v)
    return boxes


class SpinBikeFramesTest(unittest.TestCase):
    def test_every_frame_is_exactly_the_five_riders(self):
        """One whole blob per rider at the game's spacing: nobody missing, no piece of a neighbour's arm."""
        centres = [SCALE * (const('SPINBIKE_ROW_PAD') + i * const('BIKE_SPACING')) for i in range(const('BIKE_COUNT'))]
        paths = sorted(glob.glob(os.path.join(ROOT, 'public/assets/sprites/spinbike/upper-*.png')))
        self.assertEqual(len(paths), 2 + 2 * const('SPINBIKE_WAVE_STEPS_MAX') + 1)
        for path in paths:
            with self.subTest(os.path.basename(path)):
                boxes = sorted(blobs(path))
                self.assertEqual(len(boxes), len(centres), boxes)
                for cx, (x0, y0, x1, y1) in zip(centres, boxes):
                    self.assertTrue(x0 < cx - 30 and x1 > cx + 30, (cx, x0, x1))
                    self.assertGreater(y1 - y0, 80)  # the bowed head is the lowest pose
                with Image.open(path) as im:
                    width = im.width
                self.assertTrue(boxes[0][0] > 0 and boxes[-1][2] < width, 'a hand is cut off at the image edge')
