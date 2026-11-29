# Original background music for the promo video (synthesised here, so no licensing questions).
# Calm, confident corporate feel: D major, I-V-vi-IV, soft pads, piano-like arpeggio, light pulse.
# Usage: python3 music.py <seconds> <out.wav>
import sys, wave, numpy as np
SR = 44100
DUR = float(sys.argv[1]); OUT = sys.argv[2]
BPM = 96; BEAT = 60 / BPM; BAR = 4 * BEAT
N = int((DUR + 4) * SR)
L = np.zeros(N); R = np.zeros(N)
rng = np.random.default_rng(3)
f = lambda m: 440 * 2 ** ((m - 69) / 12)

def add(sig, start, pan=0.0, gain=1.0):
    i = int(start * SR)
    if i >= N: return
    sig = sig[: N - i] * gain
    L[i:i + len(sig)] += sig * np.sqrt(0.5 * (1 - pan)); R[i:i + len(sig)] += sig * np.sqrt(0.5 * (1 + pan))

def env(n, a, d, s_level, r, total):
    t = np.arange(n) / SR; e = np.ones(n) * s_level
    e[t < a] = t[t < a] / a
    m = (t >= a) & (t < a + d); e[m] = 1 - (1 - s_level) * (t[m] - a) / d
    rel = t > total - r; e[rel] *= np.clip((total - t[rel]) / r, 0, 1)
    return e

def pad(midi, dur):
    n = int(dur * SR); t = np.arange(n) / SR; s = np.zeros(n)
    for det in (-0.06, 0.0, 0.06):
        fr = f(midi + det)
        for h in range(1, 7): s += np.sin(2 * np.pi * fr * h * t + h) / (h ** 1.6)
    lfo = 0.85 + 0.15 * np.sin(2 * np.pi * 0.2 * t)
    return s * env(n, 0.9, 0.5, 0.8, 1.2, dur) * lfo / 6

def pluck(midi, dur=1.6):
    n = int(dur * SR); t = np.arange(n) / SR; fr = f(midi)
    s = np.sin(2 * np.pi * fr * t) + 0.35 * np.sin(2 * np.pi * 2 * fr * t) * np.exp(-t * 6) + 0.12 * np.sin(2 * np.pi * 3 * fr * t) * np.exp(-t * 9)
    return s * np.exp(-t * 3.2) * np.minimum(1, t / 0.004)

def bass(midi, dur):
    n = int(dur * SR); t = np.arange(n) / SR; fr = f(midi)
    s = np.sin(2 * np.pi * fr * t) + 0.25 * np.sin(2 * np.pi * 2 * fr * t)
    return s * env(n, 0.02, 0.3, 0.6, 0.3, dur)

def kick():
    n = int(0.45 * SR); t = np.arange(n) / SR
    fr = 45 + 90 * np.exp(-t * 30); ph = 2 * np.pi * np.cumsum(fr) / SR
    return np.sin(ph) * np.exp(-t * 8)

def hat():
    n = int(0.08 * SR); t = np.arange(n) / SR
    x = rng.standard_normal(n); x = np.diff(np.concatenate([[0], x]))
    return x * np.exp(-t * 55) * 0.5

def shaker():
    n = int(0.12 * SR); t = np.arange(n) / SR
    x = rng.standard_normal(n); x = np.diff(np.concatenate([[0], x]))
    return x * np.sin(np.pi * t / 0.12) * 0.25

# D  A  Bm  G   (chord tones for pad, arpeggio, bass root)
CH = [([62, 66, 69], 38), ([61, 64, 69], 45), ([62, 66, 71], 47), ([62, 67, 71], 43)]
bars = int(DUR / BAR) + 2
final_bar = int((DUR - 5) / BAR)
for b in range(bars):
    t0 = b * BAR
    if t0 > DUR: break
    tones, root = CH[b % 4]
    last = b >= final_bar
    for m in tones: add(pad(m, BAR + 1.2), t0, pan=(m % 3 - 1) * 0.3, gain=0.55)
    if b >= 2 and not last:
        pat = [tones[0] + 12, tones[1] + 12, tones[2] + 12, tones[1] + 12, tones[0] + 24, tones[2] + 12, tones[1] + 12, tones[2] + 12]
        for k, m in enumerate(pat): add(pluck(m), t0 + k * BEAT / 2, pan=0.35 if k % 2 else -0.35, gain=0.16 if b < 4 else 0.2)
    if b >= 4 and not last:
        add(bass(root, BEAT * 1.9), t0, gain=0.5); add(bass(root, BEAT * 1.9), t0 + 2 * BEAT, gain=0.42)
    if b >= 6 and not last and (b % 16) not in (14, 15):
        for k in range(4): add(kick(), t0 + k * BEAT, gain=0.55 if k % 2 == 0 else 0.32)
        for k in range(8): add(hat(), t0 + k * BEAT / 2 + BEAT / 4, pan=0.25, gain=0.5)
        for k in range(16): add(shaker(), t0 + k * BEAT / 4, pan=-0.3, gain=0.35 if k % 2 else 0.2)
# closing chord
end_t = final_bar * BAR
for m in [50, 62, 66, 69, 74]: add(pad(m, DUR - end_t + 2), end_t, gain=0.5)
add(pluck(74, 4), end_t, gain=0.25); add(pluck(78, 4), end_t + .25, gain=0.2); add(pluck(81, 4), end_t + .5, gain=0.18)

# simple stereo reverb (decaying noise impulse) via FFT convolution
ir_n = int(2.4 * SR); tt = np.arange(ir_n) / SR
def rev(x, seed):
    ir = np.random.default_rng(seed).standard_normal(ir_n) * np.exp(-tt * 2.6); ir[0] = 0
    m = 1 << int(np.ceil(np.log2(len(x) + ir_n)))
    y = np.fft.irfft(np.fft.rfft(x, m) * np.fft.rfft(ir, m), m)[: len(x)]
    return y / np.max(np.abs(y) + 1e-9)
wl, wr = rev(L, 1), rev(R, 2)
pk = max(np.max(np.abs(L)), np.max(np.abs(R)))
L2 = L / pk + 0.35 * wl; R2 = R / pk + 0.35 * wr
n_out = int(DUR * SR); L2, R2 = L2[:n_out], R2[:n_out]
fade_in = np.minimum(1, np.arange(n_out) / (1.5 * SR)); fade_out = np.minimum(1, (n_out - np.arange(n_out)) / (4 * SR))
L2 *= fade_in * fade_out; R2 *= fade_in * fade_out
pk = max(np.max(np.abs(L2)), np.max(np.abs(R2))); L2 /= pk / 0.89; R2 /= pk / 0.89
data = (np.stack([L2, R2], 1) * 32767).astype(np.int16)
with wave.open(OUT, 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(data.tobytes())
print('ok', OUT, DUR)
