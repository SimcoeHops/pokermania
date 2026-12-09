#!/usr/bin/env python3
"""Post-process generated art. usage: python3 tools/process_art.py chip <raw.png> <out.png> [size]
chip: keys the solid magenta background (only the parts connected to the image corners) to transparency, crops to the chip and resizes to a square."""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

def key_magenta(im):
    a = np.asarray(im.convert('RGB')).astype(float)
    R, G, B = a[..., 0], a[..., 1], a[..., 2]
    mag = (np.minimum(R, B) - G) / 255.0
    m = Image.fromarray(((mag > 0.55) * 255).astype(np.uint8)).convert('L')
    for pt in [(0, 0), (m.width - 1, 0), (0, m.height - 1), (m.width - 1, m.height - 1)]:
        if m.getpixel(pt) == 255: ImageDraw.floodfill(m, pt, 128)
    bg = np.asarray(m) == 128
    near = np.asarray(Image.fromarray((bg * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(7))) > 0
    band = near & ~bg
    alpha = np.ones(bg.shape); alpha[bg] = 0
    alpha[band] = (1 - np.clip((mag - 0.08) / 0.40, 0, 1))[band]
    M = np.array([255, 0, 255.0]); al = np.clip(alpha, 0.05, 1)[..., None]
    fg = np.clip((a - (1 - al) * M) / al, 0, 255); out = np.where(band[..., None], fg, a)
    img = Image.fromarray(np.dstack([out, alpha * 255]).astype(np.uint8), 'RGBA')
    return img.crop(img.getchannel('A').getbbox())

if __name__ == '__main__':
    if len(sys.argv) < 4 or sys.argv[1] != 'chip': sys.exit(__doc__)
    size = int(sys.argv[4]) if len(sys.argv) > 4 else 200
    c = key_magenta(Image.open(sys.argv[2])); s = max(c.size)
    sq = Image.new('RGBA', (s, s), (0, 0, 0, 0)); sq.paste(c, ((s - c.width) // 2, (s - c.height) // 2))
    sq.resize((size, size), Image.LANCZOS).save(sys.argv[3], optimize=True); print('wrote', sys.argv[3])
