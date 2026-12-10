#!/usr/bin/env python3
"""Synthesise the gentle 'your turn' chimes and the soft 'lose' sigh offline (numpy + ffmpeg, no API, no cost).
 turn_1..4: two soft felt-mallet notes rising a fifth (glassy, short, 8 ms attack, tiny room reverb), four pitch pairs so it never repeats exactly
 lose_1..3: two mellow notes stepping down, slow attack, warm low-passed tone, longer room tail
Originals (bell + trombone) stay in tools/sfx_orig/."""
import os, subprocess, numpy as np, wave, tempfile
SR = 44100; D = os.path.join(os.path.dirname(__file__), '..', 'assets', 'sfx')
rng = np.random.default_rng(7)
def note(f, dur, partials, att=0.008, tail=None):
    t = np.arange(int(SR * dur)) / SR; y = np.zeros_like(t)
    for ratio, amp, dec in partials:
        y += amp * np.sin(2 * np.pi * f * ratio * t + rng.uniform(0, 6.28)) * np.exp(-t / dec)
    env = np.minimum(1, t / att) ** 1.5; return y * env
def lowpass(y, fc):  # one-pole, twice
    a = np.exp(-2 * np.pi * fc / SR)
    for _ in range(2):
        o = np.zeros_like(y); s = 0.0
        for i, v in enumerate(y): s = (1 - a) * v + a * s; o[i] = s
        y = o
    return y
def reverb(y, secs, wet):
    n = int(SR * secs); t = np.arange(n) / SR
    ir = rng.standard_normal(n) * np.exp(-t / (secs / 4.5)); ir = lowpass(ir, 3500); ir[0] = 0
    out = np.convolve(y, ir)[:len(y) + n] * (wet / np.sqrt(np.sum(ir ** 2) + 1e-9)); dry = np.concatenate([y, np.zeros(len(out) - len(y))])
    return dry + out
def place(parts, total):
    y = np.zeros(int(SR * total))
    for at, s in parts: i = int(SR * at); y[i:i + len(s)] += s[:len(y) - i]
    return y
def finish(y, name, peak_db, fade=0.06):
    y = y / (np.max(np.abs(y)) + 1e-9) * 10 ** (peak_db / 20)
    n = int(SR * fade); y[-n:] *= np.linspace(1, 0, n) ** 2
    tmp = os.path.join(tempfile.gettempdir(), name + '.wav')
    with wave.open(tmp, 'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((y * 32767).astype(np.int16).tobytes())
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tmp, '-ac', '2', '-ar', '44100', '-b:a', '160k', os.path.join(D, name + '.mp3')], check=True); os.remove(tmp)
GLASS = [(1, 1.0, 0.42), (2.0, 0.16, 0.22), (3.01, 0.05, 0.12), (1.003, 0.35, 0.5)]   # soft, slightly shimmery, mostly fundamental
WARM = [(1, 1.0, 0.8), (2, 0.28, 0.5), (3, 0.09, 0.3), (0.5, 0.12, 0.7), (1.004, 0.4, 0.9)]
# your turn: rising fifth, second note a little quieter and a hair later than a metronome
for k, (a, b) in enumerate([(659.3, 987.8), (587.3, 880.0), (783.99, 1174.7), (523.25, 783.99)], 1):
    y = place([(0, note(a, 0.9, GLASS)), (0.17, 0.8 * note(b, 0.9, GLASS))], 1.2)
    y = reverb(lowpass(y, 5200), 0.55, 0.22); finish(y[:int(SR * 1.15)], 'turn' if k == 1 else f'turn_{k}', -19)
# lose: a graceful two-note step down, not a joke
for k, (a, b) in enumerate([(440.0, 349.2), (392.0, 311.1), (349.2, 293.7)], 1):
    y = place([(0, note(a, 1.3, WARM, att=0.02)), (0.42, 0.85 * note(b, 1.4, WARM, att=0.03))], 2.0)
    y = reverb(lowpass(y, 2600), 0.9, 0.3); finish(y[:int(SR * 1.9)], 'lose' if k == 1 else f'lose_{k}', -17, fade=0.25)

# your turn, with a mood (the coach's advice, as pitch): bright rising arpeggio = bet; the plain rising fifth above = check / close call; low, slow, flat-ish pair = fold
BRIGHT = [(1, 1.0, 0.5), (2.0, 0.22, 0.26), (3.01, 0.08, 0.14), (4.02, 0.03, 0.08), (1.003, 0.35, 0.55)]
for k, ns in enumerate([(783.99, 987.77, 1318.5), (698.46, 880.0, 1174.7), (880.0, 1108.7, 1480.0)], 1):
    y = place([(0, note(ns[0], 0.8, BRIGHT, att=0.006)), (0.1, 0.9 * note(ns[1], 0.8, BRIGHT, att=0.006)), (0.2, 0.85 * note(ns[2], 1.0, BRIGHT, att=0.006))], 1.3)
    y = reverb(lowpass(y, 6500), 0.55, 0.2); finish(y[:int(SR * 1.2)], 'turn_hi' if k == 1 else f'turn_hi_{k}', -19)
LOW = [(1, 1.0, 0.7), (2, 0.2, 0.35), (3, 0.05, 0.2), (0.5, 0.18, 0.7), (1.004, 0.4, 0.8)]
for k, (a, b) in enumerate([(293.66, 349.23), (261.63, 311.13), (329.63, 392.0)], 1):
    y = place([(0, note(a, 1.1, LOW, att=0.012)), (0.26, 0.85 * note(b, 1.2, LOW, att=0.014))], 1.6)
    y = reverb(lowpass(y, 2400), 0.7, 0.22); finish(y[:int(SR * 1.5)], 'turn_lo' if k == 1 else f'turn_lo_{k}', -19, fade=0.15)
print('done')
