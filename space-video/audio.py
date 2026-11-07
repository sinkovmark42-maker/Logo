"""Mix the soundtrack: ElevenLabs voice slices + synthesized sound design.

Usage: python3 audio.py <tts_out_dir> <out.wav>
(expects voice.mp3 + timeline.json in <tts_out_dir>)
"""
import json, os, subprocess, sys, wave
import numpy as np

SR = 48000
src, out_path = sys.argv[1], sys.argv[2]
tl = json.load(open(os.path.join(src, "timeline.json"), encoding="utf-8"))
S = {s["id"]: s for s in tl["scenes"]}
EV = tl["events"]
DUR = tl["duration"]
N = int(DUR * SR)
rng = np.random.default_rng(7)


def word(scene, sub, which="s"):
    for w in tl["words"]:
        if w["scene"] == scene and sub in w["w"].lower():
            return w[which]
    raise KeyError((scene, sub))


def decode(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         check=True, capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)


def fades(x, a=0.008, b=0.008):
    x = x.copy(); na, nb = int(a * SR), int(b * SR)
    if na: x[:na] *= np.linspace(0, 1, na)
    if nb: x[-nb:] *= np.linspace(1, 0, nb)
    return x


def place(track, sig, t0, gain=1.0):
    i = int(round(t0 * SR))
    if i >= len(track): return
    if i < 0: sig, i = sig[-i:], 0
    n = min(len(sig), len(track) - i)
    track[i:i + n] += sig[:n] * gain


def band(x, lo=None, hi=None, soft=0.15):
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR); m = np.ones_like(f)
    if lo: m *= 1 / (1 + (lo / np.maximum(f, 1e-3)) ** 4)
    if hi: m *= 1 / (1 + (f / hi) ** 4)
    return np.fft.irfft(X * m, len(x))


def noise(dur):
    return rng.standard_normal(int(dur * SR))


def norm(x):
    return x / (np.max(np.abs(x)) + 1e-9)


tt = lambda dur: np.arange(int(dur * SR)) / SR


def sweep(f0, f1, dur, curve="exp"):
    t = tt(dur)
    f = f0 * (f1 / f0) ** (t / dur) if curve == "exp" else f0 + (f1 - f0) * t / dur
    return np.sin(2 * np.pi * np.cumsum(f) / SR)


def env_exp(dur, decay, attack=0.004):
    t = tt(dur)
    return np.minimum(1, t / attack) * np.exp(-t / decay)


# ---------------- voice ----------------
voice = decode(os.path.join(src, "voice.mp3"))
vt = np.zeros(N + SR)
for s in tl["scenes"]:
    a, b = int(s["src0"] * SR), min(len(voice), int(s["src1"] * SR))
    place(vt, fades(voice[a:b], 0.01, 0.04), s["src0"] + s["offset"])
vt = vt[:N]

# ---------------- beds ----------------
t = np.arange(N) / SR
amb = (np.sin(2 * np.pi * 55 * t) + 0.6 * np.sin(2 * np.pi * 82.41 * t + 1) + 0.35 * np.sin(2 * np.pi * 110.3 * t + 2))
amb *= 0.65 + 0.35 * np.sin(2 * np.pi * 0.11 * t)
brown = np.cumsum(rng.standard_normal(N)); brown = band(brown - np.mean(brown), lo=30, hi=400); brown = norm(brown)
shimmer = (np.sin(2 * np.pi * 659.26 * t) + 0.7 * np.sin(2 * np.pi * 987.77 * t + 0.5)) * (0.5 + 0.5 * np.sin(2 * np.pi * 0.07 * t))
bed = 0.05 * norm(amb) + 0.045 * brown + 0.006 * shimmer
benv = np.ones(N)
benv *= np.clip(t / 0.4, 0, 1)
fl = EV["flash"]
s8, s9 = S["s8"]["start"], S["s9"]["start"]
benv[(t >= fl) & (t < s8)] = 0.0                           # sound cuts out at the blackout
m8 = (t >= s8) & (t < s9); benv[m8] = 0.55 * np.clip((t[m8] - s8) / 0.6, 0, 1)
m9 = t >= s9; benv[m9] = 0.9
bed *= benv
# archival s8: projector rattle
proj = np.zeros(N)
clicks = band(noise(0.012), lo=800, hi=5000) * np.hanning(int(0.012 * SR))
k = s8
while k < s9 - 0.05:
    place(proj, clicks, k, 0.03 * (0.7 + 0.6 * rng.random())); k += 1 / 18
bed += proj

# ---------------- heart: thumps + monitor beeps ----------------
heart = np.zeros(N + SR)
bpm_kf = tl["bpm"]
def bpm_at(x):
    return float(np.interp(x, [p[0] for p in bpm_kf], [p[1] for p in bpm_kf]))
lub = sweep(75, 38, 0.16) * env_exp(0.16, 0.045)
dub = sweep(90, 45, 0.12) * env_exp(0.12, 0.035)
beep = np.sin(2 * np.pi * 1046.5 * tt(0.075)) * np.minimum(1, tt(0.075) / 0.004) * np.minimum(1, (0.075 - tt(0.075)) / 0.03)
for b in tl["beats"]:
    if b >= s9 + 0.8: break
    bpm = bpm_at(b)
    tension = np.clip((bpm - 75) / 60, 0, 1)
    g = (0.22 + 0.35 * tension) * (0.55 if b >= s8 else 1.0)
    place(heart, lub, b, g); place(heart, dub, b + max(0.17, 0.3 * 60 / bpm), g * 0.6)
    place(heart, beep, b, 0.045 if b < s8 else 0.035)
heart = heart[:N]
# flatline tone + tinnitus after the blackout
fx = np.zeros(N + SR)
fl_dur = s8 - (fl + 0.55)
flat = np.sin(2 * np.pi * 1046.5 * tt(fl_dur)) * np.minimum(1, tt(fl_dur) / 0.25)
place(fx, fades(flat, 0.01, 0.015), fl + 0.55, 0.03)
tin_d = 3.0
place(fx, np.sin(2 * np.pi * 3800 * tt(tin_d)) * np.exp(-tt(tin_d) / 1.0), fl + 0.05, 0.012)

# ---------------- transitions / impacts ----------------
def whoosh(dur=0.5, peak=0.6):
    n = noise(dur); n = band(n, lo=250, hi=4500)
    e = np.interp(tt(dur), [0, dur * peak, dur], [0, 1, 0]) ** 2
    return norm(n * e) + 0.25 * sweep(300, 1500, dur) * e


def impact(big=1.0):
    d = 0.6 + 0.4 * big
    thump = sweep(120, 32, d) * env_exp(d, 0.12 + 0.12 * big, 0.002)
    click = band(noise(0.03), lo=1500) * env_exp(0.03, 0.006, 0.0005)
    sig = thump.copy(); sig[:len(click)] += 0.5 * click
    return sig


for s in tl["scenes"][1:]:
    if s["id"] == "s8":
        continue  # s8 starts out of silence; handled below
    place(fx, whoosh(0.45, 0.75), s["start"] - 0.34, 0.11)
place(fx, whoosh(0.6, 0.85), s8 - 0.45, 0.13)

# s1: tension hit on "ошибка"
place(fx, impact(0.4), word("s1", "ошибка"), 0.18)
# s2: decompression hiss, rupture, exhale
hiss = band(noise(1.6), lo=2500) * np.exp(-tt(1.6) / 0.5) * np.minimum(1, tt(1.6) / 0.02)
place(fx, hiss, S["s2"]["start"] + 0.02, 0.09)
tear = word("s2", "порвёт")
crk = np.zeros(int(0.45 * SR))
for _ in range(60):
    i = rng.integers(0, len(crk) - 300); crk[i:i + 300] += rng.standard_normal(300) * np.exp(-np.arange(300) / 40) * rng.random()
place(fx, band(crk, lo=600, hi=7000), tear, 0.35)
place(fx, impact(0.8), tear, 0.3)
out_t = word("s2", "выдохни")
exh = band(noise(0.9), lo=400, hi=3500) * np.interp(tt(0.9), [0, 0.15, 0.9], [0, 1, 0])
place(fx, exh, out_t, 0.06)
chime = np.concatenate([np.sin(2 * np.pi * 659.26 * tt(0.12)), np.sin(2 * np.pi * 987.77 * tt(0.35)) * np.exp(-tt(0.35) / 0.12)])
place(fx, fades(chime, 0.003, 0.02), out_t + 0.05, 0.05)
# s3: boom then the cross slams; hamster boing
place(fx, band(noise(1.0), hi=900) * env_exp(1.0, 0.25), S["s3"]["start"] + 0.05, 0.22)
place(fx, impact(0.7), word("s3", "взорвётся") + 0.15, 0.32)
ham = word("s3", "хомяка")
place(fx, sweep(180, 520, 0.35) * env_exp(0.35, 0.12), ham, 0.07)
# s4: boiling bubbles
for _ in range(110):
    s4 = S["s4"]
    x = s4["start"] + 0.25 + (s4["end"] - s4["start"] - 0.3) * rng.random() ** 0.7
    d = 0.02 + 0.03 * rng.random()
    place(fx, sweep(350 + 400 * rng.random(), 1200 + 1200 * rng.random(), d) * env_exp(d, d / 3, 0.001), x, 0.02 + 0.03 * rng.random())
place(fx, band(noise(S["s4"]["end"] - S["s4"]["start"]), lo=1500, hi=6000) * np.linspace(0.2, 1, int((S["s4"]["end"] - S["s4"]["start"]) * SR)), S["s4"]["start"], 0.012)
# s5: oxygen fizz and the 404 glitch
place(fx, band(noise(1.4), lo=3000) * np.interp(tt(1.4), [0, 0.3, 1.4], [0, 1, 0]), word("s5", "кислород") - 0.2, 0.025)
g404 = np.sign(np.sin(2 * np.pi * 220 * tt(0.18))) * (tt(0.18) % 0.045 < 0.03) * np.exp(-tt(0.18) / 0.1)
place(fx, band(g404, hi=3000), word("s5", "некоторых"), 0.05)
# s6: ice shimmer, cross slam
place(fx, sum(np.sin(2 * np.pi * f * tt(1.2)) for f in (2093, 2637, 3136)) * np.exp(-tt(1.2) / 0.4) / 3, S["s6"]["start"] + 0.05, 0.03)
place(fx, impact(0.7), word("s6", "получится"), 0.32)
# s7: riser into the white flash, then nothing
rd = 1.3
riser = (band(noise(rd), lo=500, hi=8000) * 0.6 + sweep(150, 1400, rd)) * (tt(rd) / rd) ** 2
place(fx, fades(riser, 0.01, 0.012), fl - rd, 0.12)
place(fx, band(noise(0.25), lo=200, hi=9000) * env_exp(0.25, 0.06, 0.004), fl, 0.4)
place(fx, impact(1.0), fl, 0.35)
# s8: suit tear hiss (lo-fi), stamp, revive chime
tr = word("s8", "порвался")
place(fx, band(noise(1.4), lo=1200, hi=4000) * np.exp(-tt(1.4) / 0.6) * np.minimum(1, tt(1.4) / 0.02), tr, 0.06)
place(fx, impact(0.6), EV["revive"], 0.3)
place(fx, fades(chime, 0.003, 0.02), EV["revive"] + 0.1, 0.05)
place(fx, impact(0.4), word("s8", "шанс"), 0.15)
# s9: dread drone, boom on "хуже"
d9 = DUR - s9
drone = (np.sin(2 * np.pi * 41.2 * tt(d9)) + 0.7 * np.sin(2 * np.pi * 61.7 * tt(d9)) + 0.3 * band(noise(d9), hi=200) * 3)
drone *= np.interp(tt(d9), [0, 2.5, d9 - 0.5, d9], [0, 1, 1, 0])
place(fx, drone, s9, 0.07)
worse = word("s9", "хуже")
place(fx, impact(1.0), worse, 0.45)
place(fx, band(noise(2.0), hi=600) * env_exp(2.0, 0.6), worse, 0.12)

fx = fx[:N]
fx = np.tanh(fx / 0.7) * 0.7  # soft-limit impact peaks

# ---------------- mix ----------------
# duck the bed and fx a little under the voice
venv = np.convolve(np.abs(vt), np.ones(int(0.05 * SR)) / int(0.05 * SR), mode="same")
duck = 1 - 0.35 * np.clip(venv / (np.percentile(venv, 95) + 1e-9), 0, 1)
mix = vt * 1.0 + (bed * 1.0 + heart * 0.9) * duck + fx * (0.6 + 0.4 * duck)
end_fade = int(0.35 * SR); mix[-end_fade:] *= np.linspace(1, 0, end_fade)
# ---------------- master: -14 LUFS, peaks under -2 dBFS ----------------
from numpy.lib.stride_tricks import sliding_window_view


def write_wav(path, x):
    pcm = (np.clip(x, -1, 1) * 32767).astype(np.int16)
    with wave.open(path, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())


def lufs(x):
    tmp = out_path + ".tmp.wav"; write_wav(tmp, x / max(1.0, np.max(np.abs(x))))
    scale_db = 20 * np.log10(max(1.0, np.max(np.abs(x))))
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", tmp, "-af", "ebur128", "-f", "null", "-"],
                       capture_output=True, text=True).stderr
    os.remove(tmp)
    summ = r[r.index("Summary"):]
    return float(summ.split("I:")[1].split("LUFS")[0]) + scale_db


def limiter(x, ceil, look=0.005, rel=0.08, blk=48):
    w = int(look * SR)
    peak = sliding_window_view(np.concatenate([np.abs(x), np.zeros(w)]), w + 1).max(axis=1)
    gt = np.minimum(1.0, ceil / np.maximum(peak, 1e-9))
    nb = len(gt) // blk + 1
    gb = np.minimum.reduceat(gt, np.arange(0, len(gt), blk))
    k = 1 - np.exp(-blk / (rel * SR)); g = np.empty_like(gb); cur = 1.0
    for i, v in enumerate(gb):
        cur = v if v < cur else cur + (1 - cur) * k
        g[i] = cur
    gs = np.interp(np.arange(len(x)), np.arange(len(gb)) * blk + blk / 2, g)
    return np.clip(x * np.minimum(gs, gt), -ceil, ceil)


CEIL = 10 ** (-2.0 / 20)
gain_db = -14.0 - lufs(mix)
y = limiter(mix * 10 ** (gain_db / 20), CEIL)
for _ in range(2):  # limiting shaves a little loudness; nudge and re-limit
    gain_db += -14.0 - lufs(y)
    y = limiter(mix * 10 ** (gain_db / 20), CEIL)
write_wav(out_path, y)
print("wrote %s %.2fs, %.2f LUFS, peak %.2f dBFS" % (out_path, len(y) / SR, lufs(y), 20 * np.log10(np.max(np.abs(y)))))
