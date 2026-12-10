#!/usr/bin/env python3
"""The three 'your turn' tones: ONE chime (assets/sfx/turn.mp3), pitch-shifted, so the only difference you hear is pitch.
 turn_lo = the chime a fifth DOWN  (fold)
 turn    = the chime as it is      (check / call)
 turn_hi = the chime a fifth UP    (bet / raise)
Same sound, same length, same loudness. Needs ffmpeg with the rubberband filter. Re-run after changing turn.mp3."""
import os, subprocess, tempfile
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'sfx')
tmp = tempfile.mkdtemp(); mid = os.path.join(tmp, 'mid.wav')
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', os.path.join(D, 'turn.mp3'), mid], check=True)
for name, ratio in (('turn_hi', 1.5), ('turn_lo', 2 / 3)):
    w = os.path.join(tmp, name + '.wav')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', mid, '-af', f'rubberband=pitch={ratio:.4f}:pitchq=quality', w], check=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', w, '-ac', '2', '-ar', '44100', '-b:a', '160k', os.path.join(D, name + '.mp3')], check=True)
print('done')
