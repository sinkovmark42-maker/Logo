"""Soundtrack for «Тот, что стоит спиной». Everything except the voice is synthesized here,
so the music is original and royalty-free.

Levels follow the brief:
  voice peaks -3 dBFS (each phrase levelled, then limited)
  music bed -28 dB rising to -24 dB as the monster gets closer (RMS), ducked by 6 dB under the voice
  breathing/whisper under mirror shots around -30 dB
  1.5 s of digital silence (music + heartbeat cut), then the jumpscare - the loudest thing in the mix

Usage: python3 audio.py <work_dir> <out.wav>
"""
import json, os, subprocess, sys, wave
import numpy as np

SR = 48000
work, out_path = sys.argv[1], sys.argv[2]
tl = json.load(open(os.path.join(work, "timeline.json"), encoding="utf-8"))
S = {s["id"]: s for s in tl["scenes"]}
E = tl["events"]
DUR = tl["duration"]
N = int(round(DUR * SR))
t = np.arange(N) / SR
rng = np.random.default_rng(11)
db = lambda x: 20 * np.log10(np.sqrt(np.mean(np.square(x))) + 1e-12)
pk = lambda x: 20 * np.log10(np.max(np.abs(x)) + 1e-12)
I = lambda sec: int(round(sec * SR))


def decode(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         check=True, capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)


def tt(d):
    return np.arange(int(d * SR)) / SR


def fades(x, a=0.006, b=0.006):
    x = x.copy(); na, nb = int(a * SR), int(b * SR)
    if na: x[:na] *= np.linspace(0, 1, na)
    if nb: x[-nb:] *= np.linspace(1, 0, nb)
    return x


def place(track, sig, t0, gain=1.0):
    i = I(t0)
    if i < 0: sig, i = sig[-i:], 0
    n = min(len(sig), len(track) - i)
    if n > 0: track[i:i + n] += sig[:n] * gain


def band(x, lo=None, hi=None):
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR); m = np.ones_like(f)
    if lo: m *= 1 / (1 + (lo / np.maximum(f, 1e-3)) ** 4)
    if hi: m *= 1 / (1 + (f / hi) ** 4)
    return np.fft.irfft(X * m, len(x))


def norm(x):
    return x / (np.max(np.abs(x)) + 1e-12)


def noise(d):
    return rng.standard_normal(int(d * SR))


def sweep(f0, f1, d):
    x = tt(d); f = f0 * (f1 / f0) ** (x / d)
    return np.sin(2 * np.pi * np.cumsum(f) / SR)


def env_exp(d, decay, attack=0.004):
    x = tt(d); return np.minimum(1, x / attack) * np.exp(-x / decay)


def smooth(x, sec):
    n = max(1, int(sec * SR)); k = np.ones(n) / n
    return np.convolve(np.pad(x, (n, n), mode="edge"), k, mode="same")[n:-n]


def follower(x, att, rel, hop=48):
    """peak envelope follower on a 1 ms grid (attack/release in seconds)"""
    a = np.abs(x); m = a[: len(a) // hop * hop].reshape(-1, hop).max(axis=1)
    ka, kr = 1 - np.exp(-hop / (att * SR)), 1 - np.exp(-hop / (rel * SR))
    e = np.empty_like(m); cur = 0.0
    for i, v in enumerate(m):
        cur += (v - cur) * (ka if v > cur else kr); e[i] = cur
    return np.interp(np.arange(len(x)), np.arange(len(e)) * hop + hop / 2, e)


def limiter(x, ceil_db, look=0.004, rel=0.08):
    from numpy.lib.stride_tricks import sliding_window_view
    ceil = 10 ** (ceil_db / 20); w = int(look * SR)
    peak = sliding_window_view(np.concatenate([np.abs(x), np.zeros(w)]), w + 1).max(axis=1)
    gt = np.minimum(1.0, ceil / np.maximum(peak, 1e-12))
    blk = 48; gb = np.minimum.reduceat(gt, np.arange(0, len(gt), blk))
    k = 1 - np.exp(-blk / (rel * SR)); g = np.empty_like(gb); cur = 1.0
    for i, v in enumerate(gb):
        cur = v if v < cur else cur + (1 - cur) * k; g[i] = cur
    gs = np.interp(np.arange(len(x)), np.arange(len(gb)) * blk + blk / 2, g)
    return np.clip(x * np.minimum(gs, gt), -ceil, ceil)


# ================= voice =================
voice = decode(os.path.join(work, "voice.mp3"))
vt = np.zeros(N)
for p in tl["pieces"]:
    pre = min(0.02, p["src0"])
    seg = voice[I(p["src0"] - pre): I(p["src1"] + 0.05)]
    act = seg[np.abs(seg) > 10 ** (-40 / 20)]
    g = 10 ** (np.clip(-17.0 - db(act), -6, 6) / 20)          # level each phrase to about -17 dBFS RMS
    place(vt, fades(seg * g, 0.01, 0.03), p["dst0"] - pre)
vt = limiter(vt, -3.0)                                          # voice peaks at -3 dBFS

# ================= music (original, synthesized) =================
s7, s8 = S["s7"]["start"], S["s8"]["start"]
prox_steps = [(0, 0.0), (E["s3_mirror"], 0.25), (E["s3_face"], 0.4), (S["s4"]["start"], 0.55), (E["s4_closer"], 0.75),
              (E["s5_he"], 1.0), (s7, 1.0)]
prox = np.zeros(N)
for k0, v in prox_steps: prox[t >= k0] = v
prox = smooth(smooth(prox, 1.2), 0.6)                           # smooth build, no jumps
f0 = 49.0 * 2 ** (3 * prox / 12)                                # drone rises ~3 semitones as he gets closer
ph = 2 * np.pi * np.cumsum(f0) / SR
drone = np.sin(ph) + 0.5 * np.sin(2 * ph + 0.3)
for det in (0.996, 1.004):                                       # warm detuned "saw" an octave up
    drone += 0.35 * sum(np.exp(-n / 3.5) / n * np.sin(n * 2 * ph * det) for n in range(1, 10))
drone *= 0.75 + 0.25 * np.sin(2 * np.pi * 0.07 * t)
pad = np.zeros(N)
for mult, amp, lfo, off in [(4, 1.0, 0.05, 0.0), (4 * 1.189, 0.7, 0.083, 1.3), (6, 0.55, 0.061, 2.1), (4 * 1.0595, 0.3, 0.11, 0.7), (8, 0.25, 0.043, 3.3)]:
    pad += amp * np.sin(mult * ph + off) * (0.5 + 0.5 * np.sin(2 * np.pi * lfo * t + off)) ** 2
air = band(noise(DUR), lo=1800, hi=6000) * (0.5 + 0.5 * np.sin(2 * np.pi * 0.09 * t + 1))
creaks = np.zeros(N)
ct = 2.4
while ct < s7 - 1.0:                                             # rare metallic creaks (stick-slip through resonators)
    d = 0.5 + 0.5 * rng.random(); base = 260 + 380 * rng.random(); seg = np.zeros(I(d) + I(1.2))
    for k in range(int(6 + 10 * rng.random())):
        i0 = I(d * k / 14 + 0.01 * rng.random())
        if i0 < len(seg) - 10: seg[i0] += 0.6 + 0.4 * rng.random()
    x = tt(len(seg) / SR); res = np.zeros_like(x)
    for r, a in zip((1, 2.31, 3.89, 5.47), (1, 0.6, 0.4, 0.25)):
        fr = base * r * (1 + 0.03 * np.sin(2 * np.pi * (0.7 + rng.random()) * x))
        res += a * np.sin(2 * np.pi * np.cumsum(fr) / SR) * np.exp(-x / 0.35)
    cr = np.convolve(seg, np.exp(-np.arange(int(0.06 * SR)) / (0.012 * SR)))[: len(x)] * res
    place(creaks, norm(cr), ct, 0.5 + 0.3 * rng.random())
    ct += 5.5 + 3.5 * rng.random()
music = 0.55 * norm(drone) + 0.35 * norm(pad) + 0.06 * norm(air) + 0.22 * creaks
# set the bed to -28 dB RMS, rising to -24 dB with proximity
quiet = (t > 0.5) & (t < E["s3_mirror"])
music *= 10 ** ((-28.0 - db(music[quiet] / 1.0)) / 20)
music *= 10 ** (3.2 * prox / 20)
music *= np.clip(t / 0.35, 0, 1)
# ducking: -6 dB while the narrator speaks, back up in the pauses
vact = follower(vt, 0.03, 0.30)
gate = np.clip((20 * np.log10(vact + 1e-9) + 42) / 10, 0, 1)
gate = smooth(gate, 0.06)
music_open = music.copy()
music *= 10 ** (-6 * gate / 20)

# ================= sfx =================
sfx = np.zeros(N + SR)
spd = np.interp(t, [p[0] for p in tl["speed"]], [p[1] for p in tl["speed"]])
road = band(np.cumsum(rng.standard_normal(N)), lo=25, hi=420); road = norm(road - np.mean(road))
grit = norm(band(noise(DUR), lo=700, hi=2200))
eng_ph = 2 * np.pi * np.cumsum(32 + 0.12 * spd) / SR
engine = np.sin(eng_ph) + 0.5 * np.sin(2 * eng_ph) + 0.25 * np.sin(3 * eng_ph)
cabin = (0.16 * road + 0.025 * grit + 0.05 * engine) * 10 ** ((spd - 90) / 30 * 3 / 20)
sfx[:N] += cabin * 10 ** (-12 / 20)
# car passing by in the side shot
pb = band(noise(1.6), lo=60, hi=1600) * np.interp(tt(1.6), [0, 0.7, 0.8, 1.6], [0, 1, 0.9, 0])
place(sfx, pb + 0.4 * sweep(110, 70, 1.6) * np.interp(tt(1.6), [0, 0.75, 1.6], [0, 1, 0]), E["s2_cut"] - 0.1, 0.09)
# radio with interference (s1-s2), fading out before the first look
rd = E["s3_mirror"]
radio = band(noise(rd), lo=900, hi=4200) * (0.4 + 0.6 * (rng.random(I(rd)) ** 8))
ghost = sum(np.sin(2 * np.pi * f * tt(rd)) for f in (392, 466.2, 587.3)) * (0.5 + 0.5 * np.sin(2 * np.pi * 0.31 * tt(rd)))
radio = band(radio + 0.5 * ghost * (np.sin(2 * np.pi * 7.3 * tt(rd)) > -0.2), lo=300, hi=3500)
radio *= np.interp(tt(rd), [0, 0.3, E["s2_cut"], E["s2_cut"] + 0.2, rd - 1.0, rd], [0, 1, 1, 1.8, 0.6, 0])
sfx[: len(radio)] += norm(radio) * 0.018
# heartbeat: lub-dub on every beat, louder as the pulse rises
pulse = lambda x: float(np.interp(x, [p[0] for p in tl["pulse"]], [p[1] for p in tl["pulse"]]))
lub = sweep(72, 36, 0.18) * env_exp(0.18, 0.05)
dub = sweep(88, 44, 0.14) * env_exp(0.14, 0.04)
for b in tl["beats"]:
    bpm = pulse(b); g = 0.10 + 0.16 * np.clip((bpm - 75) / 75, 0, 1)
    place(sfx, lub, b, g); place(sfx, dub, b + max(0.15, 0.3 * 60 / bpm), g * 0.65)
# low boom on every new appearance in the mirror
for bm in tl["booms"]:
    d = 1.6
    boom = sweep(95, 30, d) * env_exp(d, 0.38, 0.003) + 0.25 * band(noise(d), hi=300) * env_exp(d, 0.2, 0.002)
    place(sfx, boom, bm["t"], 0.32 * bm["a"])
# glitch bursts
for gl in tl["glitches"]:
    if gl["t"] >= s7 - 0.01 and gl["t"] < s8 - 0.01: continue
    d = gl["d"] + 0.05; x = tt(d)
    sq = np.sign(np.sin(2 * np.pi * (180 + 900 * rng.random()) * x)) * (np.sin(2 * np.pi * 37 * x) > 0)
    bz = band(noise(d), lo=2000) * (rng.random(len(x)) > 0.6)
    place(sfx, fades((0.6 * sq + bz) * np.exp(-x / (d * 0.6)), 0.002, 0.02), gl["t"], 0.035 * gl["a"])
# zoom whooshes into the mirror
for sh in tl["shots"]:
    if sh["type"] == "mirror" and sh.get("zoomIn"):
        d = 0.35; w = band(noise(d), lo=400, hi=5000) * np.interp(tt(d), [0, 0.28, 0.35], [0, 1, 0]) ** 2
        place(sfx, w + 0.3 * sweep(250, 1400, d) * np.interp(tt(d), [0, 0.3, 0.35], [0, 1, 0]), sh["t0"] - 0.05, 0.05)
# hand slaps over the mirror
cov = next(sh for sh in tl["shots"] if sh.get("cover"))["cover"] + 0.5
place(sfx, band(noise(0.12), lo=150, hi=2500) * env_exp(0.12, 0.025, 0.001), cov, 0.12)
sfx = sfx[:N]

# breathing / whisper under mirror shots, about -30 dB
breath = np.zeros(N)
for sh in tl["shots"]:
    if sh["type"] != "mirror": continue
    d = sh["t1"] - sh["t0"]; x = tt(d); ph_b = 2 * np.pi * x / (1.7 + 0.3 * rng.random())
    envb = np.clip(np.sin(ph_b), 0, None) ** 1.5 + 0.7 * np.clip(-np.sin(ph_b), 0, None) ** 1.5
    envb *= 1 + 0.25 * np.sin(2 * np.pi * 9 * x)                                    # shaky
    br = band(noise(d), lo=350, hi=2600) * envb
    wh = band(noise(d), lo=1800, hi=7000) * (np.clip(np.sin(2 * np.pi * 6.5 * x + 3 * np.sin(2 * np.pi * 1.1 * x)), 0, None) ** 3)
    layer = norm(br) + (0.5 * norm(wh) if sh.get("stage") in ("150", "closer", "run") else 0)
    layer = fades(layer, 0.15, 0.1)
    place(breath, layer * 10 ** ((-30 - db(layer)) / 20), sh["t0"])

# ================= jumpscare =================
scare = np.zeros(N)
d = DUR - s8
x = tt(d)
hit = sweep(110, 26, d) * np.exp(-x / 0.55) * np.minimum(1, x / 0.002)
burst = band(noise(d), lo=80) * np.exp(-x / 0.12) * np.minimum(1, x / 0.001)
stab = np.zeros(len(x))
for f in (311.1, 329.6, 466.2, 622.3, 659.3, 932.3):
    vib = 1 + 0.012 * np.sin(2 * np.pi * (5 + rng.random() * 2) * x)
    stab += sum(np.sin(2 * np.pi * n * np.cumsum(f * vib) / SR) / n for n in range(1, 6))
stab = band(stab, lo=200) * np.exp(-x / 0.45) * np.minimum(1, x / 0.004)
scr_d = 0.5
screech = (sweep(2600, 4300, scr_d) + 0.4 * sweep(5200, 8600, scr_d) + 0.3 * band(noise(scr_d), lo=3000)) * np.interp(tt(scr_d), [0, 0.03, 0.25, 0.5], [0, 1, 0.8, 0])
scream = np.zeros(len(x)); scream[: len(screech)] += screech
rumble = band(noise(d), hi=120) * np.interp(x, [0, 0.6, d - 0.6, d], [0, 1, 0.6, 0])
scare[I(s8): I(s8) + len(x)] = (0.95 * norm(hit) + 0.55 * norm(burst) + 0.5 * norm(stab) + 0.42 * norm(scream) + 0.2 * norm(rumble))[: N - I(s8)]

# ================= mix =================
mix = vt + music + breath + sfx
# hard cut 1.5 s before the jumpscare: music and heartbeat stop, then true digital silence
cut0, cut1 = I(s7), I(s8)
mix[cut0 - 240: cut0] *= np.linspace(1, 0, 240)
mix[cut0:] = 0.0
tail = (music + breath + sfx)[cut1:] * 0.0       # nothing but the scare after the silence
mix[cut1:] = scare[cut1:] + tail
end_fade = I(0.4); mix[-end_fade:] *= np.linspace(1, 0, end_fade)
mix = limiter(mix, -1.5)
mix[cut0:cut1] = 0.0

pcm = (np.clip(mix, -1, 1) * 32767).astype(np.int16)
pcm[cut0:cut1] = 0
with wave.open(out_path, "wb") as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())

# ================= report =================
spk = np.abs(vt) > 10 ** (-40 / 20)
print("voice peak %.1f dBFS" % pk(vt))
print("music RMS without ducking: start %.1f dB, max proximity %.1f dB" % (db(music_open[(t > 1) & (prox < 0.02)]), db(music_open[(prox > 0.98) & (t < s7)])))
print("music RMS under voice: %.1f dB (ducked)" % db(music[(gate > 0.95) & (t < s7)]))
print("breathing RMS in mirror shots: %.1f dB" % db(breath[np.abs(breath) > 0][: I(1)]))
print("silence %.2f-%.2f s: max sample %d" % (s7, s8, int(np.max(np.abs(pcm[cut0:cut1])))))
print("jumpscare peak %.1f dBFS, RMS first 0.5 s %.1f dB (voice RMS %.1f dB)" % (pk(mix[cut1:]), db(mix[cut1:cut1 + I(0.5)]), db(vt[spk])))
print("wrote", out_path, "%.2f s" % (len(pcm) / SR))
