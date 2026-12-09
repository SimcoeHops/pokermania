#!/usr/bin/env python3
"""Offline sound-effect variations (no API, no cost). Re-run after changing sources.
 - makes 4 extra variants of the basic action sounds by re-pitching/re-timing the recorded takes (like a chip landing a little differently each time)
 - softens the 'lose' trombone: about 30% quieter, with a short fade-in so it no longer startles
Originals are kept in tools/sfx_orig/ so the script is repeatable."""
import os, shutil, subprocess, glob
D = os.path.join(os.path.dirname(__file__), '..', 'assets', 'sfx'); O = os.path.join(os.path.dirname(__file__), 'sfx_orig'); os.makedirs(O, exist_ok=True)
def ff(*a): subprocess.run(['ffmpeg', '-v', 'error', '-y'] + list(a), check=True)
# keep pristine copies of the delivered takes
if not os.listdir(O):  # first run only: later runs must not mistake generated variants for originals
    for f in glob.glob(os.path.join(D, '*.mp3')): shutil.copy2(f, os.path.join(O, os.path.basename(f)))
orig = lambda n: sorted(p for p in glob.glob(os.path.join(O, n + '.mp3')) + glob.glob(os.path.join(O, n + '_[0-9].mp3')))
VARS = [(0.93, 0.95, 0), (1.07, 1.0, 0), (0.88, 0.9, 0), (1.12, 0.95, 0)]  # (pitch/speed factor, gain, unused)
for name in ['deal', 'flip', 'chip', 'chips', 'check', 'fold', 'allin', 'shuffle']:
    src = orig(name); n = len(src)
    for k, (r, g, _) in enumerate(VARS):
        out = os.path.join(D, f'{name}_{n + k + 1}.mp3')
        ff('-i', src[(k * 2 + 1) % n], '-af', f'asetrate=48000*{r},aresample=48000,volume={g}', '-ac', '2', '-b:a', '160k', out)
# quieter, gentler trombone (originals untouched in orig/)
for i, f in enumerate(orig('lose')):
    out = os.path.join(D, os.path.basename(f))
    ff('-i', f, '-af', 'volume=0.7,afade=t=in:st=0:d=0.05', '-b:a', '160k', out)
print('done')
