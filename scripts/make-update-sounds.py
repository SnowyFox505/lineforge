"""Makes the sound of the update film (src/ui/update/sounds/*.m4a). Everything is synthesised here, no samples, no foreign rights.

    python scripts/make-update-sounds.py [folder for wav files]        needs numpy and ffmpeg

The film's clock: the head reaches the stations at 2.33, 3.33 and 4.33 s and the terminal at 6.33 s, so the music runs at 120 bpm.
`finale` starts with the arrival, `shut` with the first move of the doors, `open` with the class `ready` (see scene.ts, doors.ts).
"""
import os, subprocess, sys, tempfile, wave
import numpy as np

SR = 48000
OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'ui', 'update', 'sounds')
rs = np.random.default_rng(7)
D = 73.416  # D2, the home note


def note(semi, base=D):
    return base * 2 ** (semi / 12)


def T(d):
    return np.arange(int(d * SR)) / SR


def env(t, pts):
    x, y = zip(*pts)
    return np.interp(t, x, y)


def smooth(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def pan(m, p):
    """equal power, p from -1 (left) to 1 (right), a number or a curve"""
    a = (np.asarray(p) + 1) * np.pi / 4
    return np.stack([m * np.cos(a), m * np.sin(a)]) * 1.2


def shaped(d, gain, bands=44, lo=28, hi=17000, stereo=True):
    """noise whose spectrum moves: gain(f, t) for each of the bands"""
    n = int(d * SR)
    t = np.arange(n) / SR
    ct = np.linspace(0, d, max(8, int(d * 160)))
    f = np.fft.rfftfreq(n, 1 / SR)
    lf = np.log2(np.maximum(f, 1))
    c = np.linspace(np.log2(lo), np.log2(hi), bands)
    w = c[1] - c[0]
    out = np.zeros((2 if stereo else 1, n))
    for ch in out:
        spec = np.fft.rfft(rs.standard_normal(n))
        # pink: the same power in every band
        spec /= np.sqrt(np.maximum(f, 20) / 1000)
        for b in c:
            g = gain(2 ** b, ct)
            if np.max(g) < 1e-4:
                continue
            m = np.clip(1 - np.abs(lf - b) / w, 0, 1)
            ch += np.fft.irfft(spec * np.sqrt(m), n) * np.interp(t, ct, g)
    return out if stereo else out[0]


def bell(f, c, width):
    """a hump around frequency c, width in octaves"""
    return np.exp(-(np.log2(f / np.maximum(c, 1)) / width) ** 2)


def hall(d=3.2, low=2.8, high=0.9, pre=0.018):
    n = int(d * SR)
    t = np.arange(n) / SR
    out = np.zeros((2, n))
    f = np.fft.rfftfreq(n, 1 / SR)
    edges = [60, 180, 400, 900, 2000, 4500, 9000, 16000]
    for ch in out:
        for i in range(len(edges) - 1):
            rt = low + (high - low) * i / (len(edges) - 2)
            s = np.fft.rfft(rs.standard_normal(n)) * ((f >= edges[i]) & (f < edges[i + 1]))
            x = np.fft.irfft(s, n)
            ch += x / np.std(x) * 10 ** (-3 * t / rt) * [1, 1, 0.9, 0.75, 0.55, 0.35, 0.2][i]
        ch *= smooth(t / 0.03)
        for k in range(9):  # first reflections
            j = int((0.011 + 0.061 * rs.random()) * SR)
            ch[j] += (1.0 - k * 0.08) * rs.choice([-1, 1]) * 6
    out = np.pad(out, ((0, 0), (int(pre * SR), 0)))
    return out / np.sqrt(np.sum(out ** 2) / 2)


HALL = hall()
ROOM = hall(0.7, 0.5, 0.18, 0.004)


def verb(x, wet, ir=None, tail=True):
    ir = HALL if ir is None else ir
    n = x.shape[1] + ir.shape[1]
    m = 1 << int(np.ceil(np.log2(n)))
    y = np.stack([np.fft.irfft(np.fft.rfft(x[c], m) * np.fft.rfft(ir[c], m), m)[:n] for c in (0, 1)])
    y[:, : x.shape[1]] += x / max(wet, 1e-6)
    y *= wet
    return y if tail else y[:, : x.shape[1]]


class Mix:
    def __init__(self, d):
        self.x = np.zeros((2, int(d * SR)))

    def add(self, s, at=0.0, gain=1.0):
        if s.ndim == 1:
            s = np.stack([s, s])
        i = int(round(at * SR))
        a = max(0, -i)
        n = min(s.shape[1] - a, self.x.shape[1] - max(0, i))
        if n > 0:
            self.x[:, max(0, i) : max(0, i) + n] += s[:, a : a + n] * gain
        return self


# ---- instruments --------------------------------------------------------------------------------------------------


def strings(freqs, d, amp, bright, voices=7, ah=0.0, seed=1):
    """an ensemble: detuned voices with their own vibrato, `bright` (0..1 over time) opens the overtones, `ah` = a choir's formants"""
    r = np.random.default_rng(seed)
    t = T(d)
    out = np.zeros((2, t.size))
    ct = np.linspace(0, d, int(d * 100))
    a, b = amp(ct), bright(ct)
    for f0 in freqs:
        for v in range(voices):
            f = f0 * 2 ** ((r.normal(0, 5.5)) / 1200)
            vib = 0.0028 * np.sin(2 * np.pi * (4.7 + r.random() * 1.1) * t + r.random() * 6.28) * smooth(t / 0.7)
            drift = 0.0012 * np.sin(2 * np.pi * (0.2 + r.random() * 0.3) * t + r.random() * 6.28)
            ph = 2 * np.pi * np.cumsum(f * (1 + vib + drift)) / SR
            m = np.zeros(t.size)
            for k in range(1, 26):
                fk = f * k
                if fk > 9000:
                    break
                cut = 300 * 2 ** (b * 5.4)
                g = a / k ** 0.92 / (1 + (fk / cut) ** 2.1)
                if ah:
                    form = 0.25 + 1.5 * bell(fk, 780, 0.35) + 1.0 * bell(fk, 1180, 0.25) + 0.7 * bell(fk, 2850, 0.22)
                    g = g * ((1 - ah) + ah * form)
                m += np.interp(t, ct, g) * np.sin(k * ph + r.random() * 6.28)
            out += pan(m, (v / (voices - 1) * 2 - 1) * 0.75)
    return out / np.sqrt(len(freqs) * voices)


def drum(f=52, d=1.5, body=1.0, seed=1):
    r = np.random.default_rng(seed)
    t = T(d)
    ph = 2 * np.pi * np.cumsum(f * (1 + 1.1 * np.exp(-t * 26) + 0.12 * np.exp(-t * 5))) / SR
    x = np.sin(ph) * np.exp(-t * 3.6) + 0.45 * np.sin(ph * 1.59 + 1) * np.exp(-t * 8) + 0.34 * np.sin(ph * 2.3) * np.exp(-t * 11) + 0.22 * np.sin(ph * 3.6 + 2) * np.exp(-t * 15) + 0.12 * np.sin(ph * 5.1) * np.exp(-t * 22)
    n = r.standard_normal(t.size)
    k = np.exp(-np.arange(300) / 22.0)
    skin = np.convolve(n, k / k.sum(), 'same') * 5
    return np.tanh(1.5 * (x + body * skin * np.exp(-t * 42) + 0.35 * n * np.exp(-t * 210)))


def sub(d=2.2, f0=58, f1=29):
    t = T(d)
    f = f1 + (f0 - f1) * np.exp(-t * 2.4)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 1.7) * smooth(t / 0.008)


def anvil(f, d=2.6, seed=3, hard=1.0):
    """struck steel: the partials of a free bar, split in pairs that beat, the high ones die first"""
    r = np.random.default_rng(seed)
    t = T(d)
    out = np.zeros((2, t.size))
    for i, q in enumerate([0.5, 1.0, 1.506, 2.0, 2.756, 3.51, 4.11, 5.404, 6.79, 8.933, 11.3, 13.34]):
        if f * q > 18000:
            break
        g = [0.22, 1, 0.34, 0.5, 0.8, 0.3, 0.26, 0.5, 0.24, 0.3, 0.16, 0.12][i] * (1 if i < 4 else hard)
        for s in (-1, 1):
            fp = f * q * (1 + s * 0.0007 * (1 + r.random()))
            out += pan(g * np.sin(2 * np.pi * fp * t + r.random() * 6.28) * np.exp(-t * (1.5 + 0.85 * q ** 1.05)), s * 0.35 * r.random())
    tick = r.standard_normal(t.size) * np.exp(-t * 900) * 1.6
    return (out * 0.4 + tick * hard) * smooth(t / 0.0006)


def glass(f, d=2.0, seed=5):
    t = T(d)
    r = np.random.default_rng(seed)
    x = sum(g * np.sin(2 * np.pi * f * q * t + r.random() * 6.28) * np.exp(-t * k) for q, g, k in [(1, 1, 2.4), (2.0, 0.35, 3.6), (3.01, 0.22, 6), (5.4, 0.1, 11)])
    return x * smooth(t / 0.004)


def pluck(f, d=0.42, seed=1, hard=0.5):
    """a short bow stroke (spiccato) of a small section"""
    return strings([f], d, lambda t: smooth(t / 0.018) * np.exp(-t * 11), lambda t: 0.62 * hard + 0.45 * hard * np.exp(-t * 16), voices=5, seed=seed)


def crackle(d, rate, seed=2, tone=(2200, 9500)):
    """single sparks: every one with its own pitch, length, loudness and place"""
    r = np.random.default_rng(seed)
    n = int(d * SR)
    out = np.zeros((2, n + SR // 4))
    for _ in range(int(d * rate)):
        i = int(r.random() * n)
        m = int(SR * (0.002 + 0.02 * r.random() ** 3))
        t = np.arange(m) / SR
        f = tone[0] * (tone[1] / tone[0]) ** r.random()
        s = (0.6 * np.sin(2 * np.pi * f * t) + 0.7 * r.standard_normal(m)) * np.exp(-t * 5 / (m / SR))
        out[:, i : i + m] += pan(s * min(3.0, 0.22 * r.pareto(1.7) + 0.05), r.uniform(-0.8, 0.8))
    return out


def wrap(x, n):
    """folds the tail back to the start: a loop without a seam"""
    y = np.zeros((2, n))
    for i in range(0, x.shape[1], n):
        p = x[:, i : i + n]
        y[:, : p.shape[1]] += p
    return y


def slide(d, seed=0):
    """a door leaf on its rail, driven by a small motor"""
    t = T(d)
    v = np.sin(np.pi * np.clip(t / d, 0, 1)).clip(0) ** 0.7
    roll = shaped(d, lambda f, c: (0.7 * bell(f, 420, 0.9) + 0.7 * bell(f, 1500, 0.8) + 0.34 * bell(f, 4200, 0.7)) * np.sin(np.pi * np.clip(c / d, 0, 1)).clip(0) ** 0.8)
    f = 118 + 190 * v
    ph = 2 * np.pi * np.cumsum(f) / SR
    motor = (np.sin(ph) + 0.5 * np.sin(2 * ph + 1) + 0.35 * np.sin(3 * ph) + 0.2 * np.sin(5 * ph)) * v * 0.10
    return roll * 0.32 + motor * (1 + 0.25 * np.sin(2 * np.pi * 31 * t))


def clunk(weight=1.0, seed=0):
    """rubber, then steel, then the panel that keeps on trembling"""
    r = np.random.default_rng(seed + 40)
    t = T(0.9)
    x = 1.1 * np.sin(2 * np.pi * np.cumsum(62 + 45 * np.exp(-t * 40)) / SR) * np.exp(-t * 13)
    for f, g, k in [(143, 0.5, 17), (231, 0.42, 22), (388, 0.3, 30), (642, 0.2, 38), (1130, 0.14, 52), (2310, 0.07, 80)]:
        x += g * np.sin(2 * np.pi * f * t + r.random() * 6) * np.exp(-t * k)
    n = r.standard_normal(t.size)
    n = np.convolve(n, np.ones(9) / 9, 'same')
    x += n * (1.3 * np.exp(-t * 95) + 0.5 * np.exp(-np.maximum(0, t - 0.045) * 70) * (t > 0.045))
    return np.tanh(x * 1.2 * weight)


def hiss(d, seed=0):
    return shaped(d, lambda f, c: (bell(f, 5200 - 1800 * c / d, 0.9) + 0.35 * bell(f, 1500, 0.8)) * smooth(c / 0.012) * np.exp(-c * 4.2 / d)) * 0.9


def whoosh(d, peak, lo, mid, hi, p0=-0.7, p1=0.7, body=1.0):
    def g(f, t):
        x = np.where(t < peak, t / peak, 1 + (t - peak) / (d - peak))
        c = np.where(x < 1, lo * (mid / lo) ** np.clip(x, 0, 1) ** 1.6, mid * (hi / mid) ** np.clip(x - 1, 0, 1) ** 0.7)
        a = np.where(x < 1, np.clip(x, 0, 1) ** 2.6, np.exp(-(x - 1) * 4.2))
        return a * (bell(f, c, 0.75) + body * 0.55 * bell(f, c * 0.28, 0.8) + 0.16 * bell(f, c * 3.4, 0.7))

    x = shaped(d, g)
    t = T(d)
    q = np.interp(t, [0, peak * 0.7, peak * 1.15, d], [p0, p0 * 0.5, p1 * 0.6, p1])
    return np.stack([x[0] * np.cos((q + 1) * np.pi / 4), x[1] * np.sin((q + 1) * np.pi / 4)]) * 1.3


# ---- the cues -----------------------------------------------------------------------------------------------------


def enter():
    m = Mix(4.4)
    t = T(0.08)
    m.add(np.sin(2 * np.pi * 1450 * t) * np.exp(-t * 95) * 0.25 + np.sin(2 * np.pi * 210 * t) * np.exp(-t * 60) * 0.6)
    # the porthole opens: a ring of glass
    for i, s in enumerate([24, 31, 36, 43, 48]):
        m.add(pan(glass(note(s), 1.8, i), -0.6 + 0.3 * i), 0.02 + i * 0.065, 0.055)
    m.add(verb(whoosh(0.7, 0.4, 500, 2600, 5200, -0.3, 0.3, 0.2), 0.25), 0.0, 0.12)
    # the dive: air, a rising chord, and the fall into the depth
    m.add(verb(whoosh(2.3, 1.33, 130, 1500, 240, -0.55, 0.75), 0.3), 0.2, 0.62)
    m.add(strings([note(x) for x in (0, 7, 12, 19, 24)], 1.75, lambda c: smooth(c / 1.5) ** 2 * (1 - smooth((c - 1.45) / 0.28)), lambda c: 0.1 + 0.6 * (c / 1.6) ** 2, seed=3), 0.0, 0.34)
    m.add(verb(np.stack([drum(44, 1.8, 0.5, 9)] * 2), 0.42), 1.5, 0.5)
    m.add(sub(2.6), 1.48, 0.6)
    return m.x


def bed():
    """eight seconds that go round: a deep drone, a pulse of low strings in eighths, and a heart beat"""
    n = 8 * SR
    d = 8.0
    lo = Mix(12)
    swell = lambda c: 0.75 + 0.25 * np.sin(2 * np.pi * c / 4 - 1.5)
    # whole periods of the loop overlap by a cross-fade of two seconds
    fade = lambda c: smooth(c / 2) * (1 - smooth((c - 8) / 2)) * swell(c)
    lo.add(strings([D / 2, D, note(7), note(12)], 10, fade, lambda c: 0.24 + 0.1 * np.sin(2 * np.pi * c / 8), voices=8, seed=11), 0, 0.5)
    lo.add(strings([note(19), note(24), note(26)], 10, fade, lambda c: 0.33 + 0.1 * np.sin(2 * np.pi * c / 8 + 2), voices=7, ah=0.7, seed=12), 0, 0.12)
    seq = [0, 12, 7, 12, 0, 12, 7, 14, 0, 12, 7, 12, 3, 12, 10, 7]
    dry = Mix(12)
    for i in range(32):
        a = seq[i % 16]
        acc = 1.0 if i % 4 == 0 else 0.62 + 0.08 * (i % 2)
        dry.add(pluck(note(a + 12), 0.42, i % 5, 0.75 * acc + 0.1), i * 0.25, 0.42 * acc)
        dry.add(pluck(note(a), 0.42, i % 5 + 9, 0.62 * acc), i * 0.25, 0.36 * acc)
    for i in range(8):
        dry.add(drum(47, 0.9, 0.35, i), i * 1.0, 0.24)
        dry.add(drum(61, 0.6, 0.3, i + 20), i * 1.0 + 0.75, 0.10)
    lo.add(verb(dry.x, 0.2)[:, : 12 * SR])
    return loop(wrap(lo.x, n))


def forge():
    """the fire at the head, and the ground that breaks open for the houses"""
    d = 4.0
    n = int(d * SR)
    f = np.fft.rfftfreq(n, 1 / SR)
    x = np.zeros((2, n))
    for ch in x:  # noise with exactly the length of the loop goes round by itself
        s = np.fft.rfft(rs.standard_normal(n)) / np.sqrt(np.maximum(f, 20) / 1000)
        g = 0.9 * bell(np.maximum(f, 1), 75, 0.7) + 0.35 * bell(np.maximum(f, 1), 260, 0.8) + 0.20 * bell(np.maximum(f, 1), 1700, 0.8) + 0.26 * bell(np.maximum(f, 1), 6200, 0.7)
        ch += np.fft.irfft(s * g, n)
    t = np.arange(n) / SR
    x *= 1 + 0.22 * np.sin(2 * np.pi * 2.25 * t) * np.sin(2 * np.pi * 0.75 * t) + 0.14 * np.sin(2 * np.pi * 13 * t) * np.sin(2 * np.pi * 0.5 * t)
    x = x * 0.42 + wrap(crackle(d, 170, 4), n) * 0.30
    r = np.random.default_rng(8)
    stones = Mix(6)
    for i in range(26):
        h = drum(70 + r.random() * 70, 0.35, 1.6, i)
        stones.add(pan(h * np.exp(-T(0.35) * 9), r.uniform(-0.9, 0.9)), r.random() * d, 0.06 + 0.10 * r.random())
    return loop(x + wrap(verb(stones.x, 0.3), n))


def loop(x, margin=0.25):
    """a bit of the neighbouring rounds on both sides: compressed files add silence at the ends, the player loops inside of it"""
    k = int(margin * SR)
    return np.concatenate([x[:, -k:], x, x[:, :k]], axis=1)


def hit(i):
    """a station: hammer on steel, a drum below it, and the next chord"""
    chord = [(-4, 3, 8, 12, 15, 20), (3, 10, 15, 19, 22, 27), (-2, 5, 10, 14, 17, 26)][i]  # Bb, F, C (add 9)
    m = Mix(5.2)
    m.add(verb(anvil([note(36), note(39), note(41)][i], 2.6, 3 + i, 1.0), 0.34), 0, 0.62)
    m.add(verb(anvil([note(36), note(39), note(41)][i] * 1.01, 1.2, 13 + i, 0.6), 0.4), 0.125, 0.14)
    m.add(verb(np.stack([drum(50, 1.6, 1.3, i)] * 2), 0.28), 0, 0.85)
    m.add(verb(np.stack([drum(82, 0.8, 1.8, i + 5)] * 2), 0.3), 0.0, 0.42)
    m.add(sub(1.6, 60, 34), 0, 0.38)
    top = 0.44 + 0.07 * i
    m.add(verb(strings([note(x) for x in chord], 2.0, lambda c: smooth(c / 0.05) * np.exp(-c * 1.9) * (1 - smooth((c - 1.5) / 0.5)), lambda c: top * np.exp(-c * 0.5) + 0.12, voices=8, seed=30 + i), 0.3), 0, 0.40 + 0.07 * i)
    m.add(verb(strings([note(x + 12) for x in chord[2:5]], 2.0, lambda c: smooth(c / 0.25) * (1 - smooth((c - 1.2) / 0.8)), lambda c: 0.5 + 0 * c, voices=6, ah=0.85, seed=50 + i), 0.45), 0, 0.10 + 0.04 * i)
    m.add(verb(crackle(0.8, 260, 60 + i) * np.exp(-np.arange(int(0.8 * SR) + SR // 4) / SR * 5), 0.3), 0, 0.34)
    return fade_out(m.x, 1.8)


def fade_out(x, d):
    k = int(d * SR)
    x[:, -k:] *= 1 - smooth(np.arange(k) / k)
    return x


def train(d=5.4):
    """what the platform hears of the train (the same way as `placeTrain`: 34 * u ^ 2.3 from 0.45 to 2.75 s)"""
    t = T(d)
    u = 1 - np.clip((t - 0.45) / 2.3, 0, 1)
    back = 34 * u ** 2.3
    v = 34 * 2.3 * u ** 1.3 / 2.3 * (t > 0.45)
    dist = np.abs(back - 2.6)  # its head, seen from the listener
    near = 1 / (1 + (np.where(back > 2.6, back - 2.6, 0) / 5.5) ** 1.5)
    come = smooth((t - 0.35) / 0.8)
    ct = np.linspace(0, d, int(d * 160))
    V, N = np.interp(ct, t, v) / 34, np.interp(ct, t, near * come)
    roll = shaped(d, lambda f, c: N * (1.0 * V ** 0.6 * bell(f, 70, 0.8) + 1.1 * V ** 0.9 * bell(f, 330 + 500 * V, 0.8) + 0.8 * V ** 1.2 * bell(f, 1250 + 900 * V, 0.7) + 0.32 * V ** 1.3 * N * bell(f, 4300, 0.8)))
    out = Mix(d)
    out.add(roll, 0, 1.25)
    # the converter of the motors sings its way down
    ph = 2 * np.pi * np.cumsum(62 + 21 * v) / SR
    sing = sum(g * np.sin(k * ph + k) for k, g in [(2, 0.5), (3, 0.35), (4, 0.4), (6, 0.24), (9, 0.12), (13, 0.07)])
    sing *= near * come * smooth(v / 2.0) * (1 + 0.2 * np.sin(2 * np.pi * 17 * t))
    out.add(pan(sing, np.interp(t, [0.45, 2.2], [0.35, -0.1])), 0, 0.10)
    # wheels over the joints of the rails
    trav = 34 - back
    for ax in (0.0, 0.32, 1.25, 1.57, 2.02, 2.34, 3.27, 3.59, 4.04, 4.36):
        for j in range(9):
            i = np.searchsorted(trav, 4.0 * j + ax + 0.6)
            if i < t.size - 1 and v[i] > 0.8:
                k = drum(120, 0.16, 2.0, j) * np.exp(-T(0.16) * 22)
                out.add(pan(k, 0.2 * np.sin(ax * 7)), i / SR, 0.30 * near[i] * min(1, v[i] / 14))
    # brakes: thin, high, never quite steady
    b = env(t, [(0, 0), (1.55, 0), (2.25, 1), (2.6, 0.8), (2.76, 0), (d, 0)])
    wob = np.cumsum(rs.standard_normal(t.size)) / SR ** 0.5 * 0.6
    sq = sum(g * np.sin(2 * np.pi * np.cumsum(f * (1 - 0.018 * smooth((t - 1.6) / 1.1))) / SR + wob * k) for f, g, k in [(1870, 0.5, 1), (2790, 0.8, 1.4), (4230, 0.35, 2), (5660, 0.16, 3)])
    out.add(pan(sq * b ** 1.5 * (0.7 + 0.3 * np.sin(2 * np.pi * 23 * t)), 0.1), 0, 0.028)
    return out.x


def finale():
    m = Mix(7.0)
    # the arrival: everything at once, and home in D major
    for k, (f, g) in enumerate([(41, 1.1), (55, 0.75), (78, 0.55)]):
        m.add(verb(np.stack([drum(f, 2.2, 1.2, k + 70)] * 2), 0.45), 0.0, g)
    m.add(sub(3.2, 64, 27), 0, 0.85)
    m.add(verb(anvil(note(36), 3.0, 77, 1.0), 0.42), 0, 0.85)
    m.add(verb(anvil(note(24), 3.0, 78, 0.6), 0.42), 0, 0.36)
    m.add(verb(crackle(1.6, 420, 79) * np.exp(-np.arange(int(1.6 * SR) + SR // 4) / SR * 2.6), 0.35), 0, 0.55)
    m.add(verb(whoosh(2.0, 0.22, 500, 3200, 260, 0, 0, 1.2), 0.35), -0.12, 0.42)
    big = [-12, 0, 7, 12, 16, 19, 24]
    m.add(verb(strings([note(x) for x in big], 4.6, lambda c: smooth(c / 0.06) * (0.22 + 0.78 * np.exp(-c * 1.35)) * (1 - smooth((c - 2.9) / 1.7)), lambda c: 0.2 + 0.58 * np.exp(-c * 0.7), voices=9, seed=80), 0.3), 0, 0.72)
    m.add(verb(strings([note(x) for x in (24, 28, 31, 36)], 4.4, lambda c: smooth(c / 0.35) * (1 - smooth((c - 1.6) / 2.8)), lambda c: 0.55 - 0.05 * c, voices=8, ah=0.9, seed=81), 0.5), 0, 0.26)
    # the train keeps the middle of the picture for itself
    m.add(verb(train(), 0.16, ROOM)[:, : int(5.4 * SR)], 0, 1.5)
    m.add(verb(train(), 0.12)[:, : int(5.4 * SR)] * 0.25, 0, 1)
    # it stands: air, a chime, the door
    m.add(verb(hiss(0.75), 0.2, ROOM), 2.72, 0.42)
    m.add(verb(np.stack([clunk(0.6, 1)] * 2), 0.2, ROOM), 2.74, 0.16)
    for i, s in enumerate([28, 31, 36]):
        m.add(verb(pan(glass(note(s), 1.5, i), 0.1 * (i - 1)), 0.25), 2.8 + i * 0.13, 0.15)
    m.add(verb(slide(0.55), 0.15, ROOM), 2.82, 0.8)
    m.add(verb(np.stack([clunk(0.8, 2)] * 2), 0.18, ROOM), 3.31, 0.26)
    # in we go
    m.add(verb(whoosh(1.5, 0.85, 160, 800, 200, 0, 0, 1.0), 0.18), 2.98, 0.40)
    m.add(cabin(3.0) * smooth(T(3.0) / 0.8), 3.35, 0.5)
    return fade_out(m.x, 2.2)


def cabin(d):
    """inside the train: soft air and a floor that hums"""
    t = T(d)
    x = shaped(d, lambda f, c: (0.9 * bell(f, 62, 0.7) + 0.32 * bell(f, 240, 0.9) + 0.07 * bell(f, 1400, 1.1)) * (1 + 0.12 * np.sin(2 * np.pi * 0.9 * c)))
    return x * 0.6 + 0.05 * np.sin(2 * np.pi * 98 * t) + 0.03 * np.sin(2 * np.pi * 196.5 * t)


def shut():
    m = Mix(2.6)
    m.add(verb(slide(0.68), 0.16, ROOM), 0.0, 0.62)
    m.add(verb(np.stack([clunk(1.25, 3)] * 2), 0.24, ROOM), 0.63, 0.72)
    m.add(verb(np.stack([drum(43, 1.2, 0.5, 91)] * 2), 0.2, ROOM), 0.63, 0.42)
    m.add(verb(hiss(0.4), 0.2, ROOM), 0.7, 0.10)
    c = cabin(2.0)
    m.add(c * env(T(2.0), [(0, 0), (0.5, 1), (2, 1)]), 0.6, 0.75)
    # a light goes by outside
    m.add(whoosh(0.8, 0.36, 180, 640, 170, 0.5, -0.6, 1.0), 0.72, 0.30)
    m.add(strings([D, note(7), note(12), note(14)], 2.0, lambda c: smooth(c / 0.9), lambda c: 0.22 + 0.1 * c, voices=6, seed=95), 0.6, 0.20)
    return fade_out(m.x, 0.5)


def arrive():
    """`ready` comes 0.65 s after the start (`openDoors`)"""
    m = Mix(6.2)
    ride = cabin(2.0) * env(T(2.0), [(0, 0), (0.25, 1), (0.7, 0.8), (2, 0)])
    m.add(ride, 0, 0.8)
    m.add(whoosh(0.8, 0.32, 180, 640, 170, 0.5, -0.6, 1.0), 0.02, 0.24)
    r = Mix(5.55)
    for i, s in enumerate([24, 28, 31, 36]):
        r.add(verb(pan(glass(note(s), 2.2, i), -0.3 + 0.2 * i), 0.35), 0.02 + i * 0.14, 0.12)
    r.add(verb(hiss(0.6), 0.2, ROOM), 0.6, 0.22)
    r.add(verb(np.stack([clunk(0.7, 4)] * 2), 0.2, ROOM), 0.66, 0.26)
    r.add(verb(slide(1.0), 0.18, ROOM), 0.7, 0.5)
    # home: the chord the whole film has been looking for
    r.add(verb(strings([note(x) for x in (-12, 0, 7, 12, 16, 21, 24)], 4.0, lambda c: smooth(c / 0.85) * (1 - smooth((c - 1.5) / 2.4)), lambda c: 0.18 + 0.32 * smooth(c / 1.0) * np.exp(-np.maximum(0, c - 1) * 0.8), voices=9, seed=97), 0.38), 0.55, 0.80)
    r.add(verb(strings([note(x) for x in (28, 31, 36)], 3.6, lambda c: smooth(c / 1.0) * (1 - smooth((c - 1.3) / 2.2)), lambda c: 0.5 + 0 * c, voices=7, ah=0.9, seed=98), 0.5), 0.65, 0.18)
    r.add(verb(whoosh(1.7, 0.95, 170, 1000, 260, 0, 0, 0.9), 0.3), 0.8, 0.34)
    r.add(verb(np.stack([drum(44, 1.8, 0.4, 99)] * 2), 0.4), 1.7, 0.30)
    for i, s in enumerate([36, 43, 48, 52]):
        r.add(verb(pan(glass(note(s), 2.4, i + 9), 0.5 - 0.3 * i), 0.5), 1.7 + i * 0.125, 0.05)
    m.add(r.x, 0.65)
    return fade_out(m.x, 1.8)


CUES = {'enter': (enter, 0.80), 'bed': (bed, 0.60), 'forge': (forge, 0.70), 'hit1': (lambda: hit(0), 0.84), 'hit2': (lambda: hit(1), 0.90), 'hit3': (lambda: hit(2), 0.96), 'finale': (finale, 0.94), 'shut': (shut, 0.80), 'open': (arrive, 0.80)}


def main():
    wavs = sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp()
    only = sys.argv[2].split(',') if len(sys.argv) > 2 else CUES
    os.makedirs(wavs, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    for name in only:
        make, peak = CUES[name]
        x = make()
        x = x - x.mean(axis=1, keepdims=True)
        # clear on a phone, not boomy on big speakers: a little less below 45 Hz, a gentle lift above 1.5 kHz
        n = x.shape[1]
        f = np.fft.rfftfreq(n, 1 / SR)
        tilt = (0.45 + 0.55 * smooth(f / 45)) * (1 + 1.1 * smooth((np.log2(np.maximum(f, 1)) - 9.6) / 2.4))
        x = np.fft.irfft(np.fft.rfft(x, axis=1) * tilt, n)
        # the very tips lean softly against the ceiling, like tape
        x = x / np.abs(x).max() * 1.5
        x = np.tanh(x) / np.tanh(1.5) * peak
        k = 96
        if name not in ('bed', 'forge'):
            x[:, :k] *= np.linspace(0, 1, k)
        x = np.clip(x, -0.98, 0.98)
        path = os.path.join(wavs, name + '.wav')
        with wave.open(path, 'wb') as w:
            w.setnchannels(2)
            w.setsampwidth(2)
            w.setframerate(SR)
            w.writeframes((x.T * 32767 + rs.uniform(-0.5, 0.5, x.T.shape)).astype('<i2').tobytes())
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', path, '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', '-map_metadata', '-1', os.path.join(OUT, name + '.m4a')], check=True)
        print(name, round(x.shape[1] / SR, 2), 's')


main()
