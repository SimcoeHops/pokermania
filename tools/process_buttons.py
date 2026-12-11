#!/usr/bin/env python3
"""Key the magenta out of the raw button plates (assets/source/btn_<name>_raw.png), crop to the bezel and write assets/gfx/btn_<name>.png (about 3x for a 46px-tall button)."""
import os, numpy as np
from PIL import Image
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
H = 150   # output height of the plate in pixels
for name in ('fold', 'call', 'raise'):
    im = np.asarray(Image.open(os.path.join(root, f'assets/source/btn_{name}_raw.png')).convert('RGB')).astype(np.float32)
    r, g, b = im[..., 0], im[..., 1], im[..., 2]
    f = np.clip((np.minimum(r, b) - g) / 255.0, 0, 1)        # how magenta each pixel is (a neutral or saturated colour scores about 0)
    a = np.clip(1 - f * 1.04, 0, 1)
    m = np.array([255, 0, 255], np.float32)
    c = np.where(a[..., None] > 0.02, (im - (1 - a[..., None]) * m) / np.maximum(a[..., None], 0.02), 0)
    c = np.clip(c, 0, 255)
    ys, xs = np.where(a > 0.6)                                # the bezel itself; the soft baked shadow is dropped (CSS draws a live one)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    rgba = np.dstack([c, a * 255])[y0:y1, x0:x1].astype(np.uint8)
    out = Image.fromarray(rgba, 'RGBA'); s = H / out.height
    out = out.resize((round(out.width * s), H), Image.LANCZOS)
    # hard-cut the faint shadow fringe so the edge is clean
    arr = np.asarray(out).copy(); arr[..., 3] = np.where(arr[..., 3] < 24, 0, arr[..., 3]); out = Image.fromarray(arr, 'RGBA')
    p = os.path.join(root, f'assets/gfx/btn_{name}.png'); out.save(p, optimize=True)
    print(name, out.size, os.path.getsize(p) // 1024, 'KB')
