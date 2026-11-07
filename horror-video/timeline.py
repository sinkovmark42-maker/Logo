"""Build timeline.json + subtitles.srt from the ElevenLabs take.

- Each '|' in narration.json becomes an exact 0.4 s pause (measured on the real
  silence in the audio, not on the approximate character timestamps).
- Scenes s1..s6 follow the voice; s7 is 1.5 s of black silence; s8 is the jumpscare + end card.
- Caption chunks (2-4 words) are computed here once and used by both the video and the SRT.

Usage: python3 timeline.py <work_dir>   (expects voice.mp3 + alignment.json there)
"""
import json, os, re, subprocess, sys
import numpy as np

here = os.path.dirname(os.path.abspath(__file__))
work = sys.argv[1]
segs = json.load(open(os.path.join(here, "narration.json"), encoding="utf-8"))
al = json.load(open(os.path.join(work, "alignment.json"), encoding="utf-8"))
text, A = al["text"], al["alignment"]
cs, ce = A["character_start_times_seconds"], A["character_end_times_seconds"]
assert "".join(A["characters"]) == text

FPS, PAUSE = 30, 0.40
LEAD = {"s1": 0.20}                      # silence before a scene's voice
TAIL = {"s5": 0.55, "s6": 0.80}          # silence after a scene's voice
DEF_LEAD, DEF_TAIL = 0.12, 0.32
BLACK, SCARE, ENDCARD = 1.5, 2.0, 1.9

# ---- energy envelope of the take (10 ms hops) to find real voice on/off points
raw = subprocess.run(["ffmpeg", "-v", "error", "-i", os.path.join(work, "voice.mp3"), "-ac", "1", "-ar", "48000",
                      "-f", "f32le", "-"], check=True, capture_output=True).stdout
x = np.frombuffer(raw, dtype=np.float32)
HOP = 480
env = 20 * np.log10(np.sqrt(np.convolve(x.astype(np.float64) ** 2, np.ones(HOP) / HOP, "same"))[::HOP] + 1e-9)
THR = -46.0
loud = env > THR
take_len = len(x) / 48000


def first_on(t0, t1):
    a, b = int(max(0, t0) * 100), int(min(take_len, t1) * 100)
    idx = np.nonzero(loud[a:b])[0]
    return (a + idx[0]) / 100 if len(idx) else None


def last_on(t0, t1):
    a, b = int(max(0, t0) * 100), int(min(take_len, t1) * 100)
    idx = np.nonzero(loud[a:b])[0]
    return (a + idx[-1] + 1) / 100 if len(idx) else None


# ---- locate segments and pause points in the TTS text
ranges, pos = [], 0
for s in segs:
    tts = s["text"].replace(" | ", "… ")
    i = text.index(tts, pos)
    ranges.append((i, i + len(tts)))
    pos = i + len(tts)

scenes, pieces, t = [], [], 0.0
for k, (s, (i, j)) in enumerate(zip(segs, ranges)):
    lo = (ce[ranges[k - 1][1] - 1] + cs[i]) / 2 if k else 0.0
    hi = (ce[j - 1] + cs[ranges[k + 1][0]]) / 2 if k + 1 < len(segs) else take_len
    v_on = first_on(lo, cs[i] + 0.3)
    v_off = last_on(ce[j - 1] - 0.3, hi)
    # split at pauses: the longest silent run between the word before '…' and the word after it
    cuts = []
    for m in re.finditer("…", text[i:j]):
        p = i + m.start()
        nxt = p + 1
        while text[nxt] == " ":
            nxt += 1
        a, b = int((ce[p - 1] - 0.12) * 100), int((cs[nxt] + 0.15) * 100)
        quiet = ~loud[a:b]
        best, run = (0, 0), None
        for n, q in enumerate(list(quiet) + [False]):
            if q and run is None:
                run = n
            if not q and run is not None:
                if n - run > best[1] - best[0]:
                    best = (run, n)
                run = None
        if best[1] - best[0] < 5:
            sys.exit(f"no silence found at pause near {text[max(i, p - 15):p]!r}")
        cuts.append(((a + best[0]) / 100, (a + best[1]) / 100))
    # build pieces: voice runs separated by exactly PAUSE seconds
    runs, start = [], v_on
    for off, on in cuts:
        runs.append((start, off)); start = on
    runs.append((start, v_off))
    lead = LEAD.get(s["id"], DEF_LEAD)
    dst = t + lead
    for r0, r1 in runs:
        pieces.append(dict(scene=s["id"], src0=r0, src1=r1, dst0=dst))
        dst += (r1 - r0) + PAUSE
    dst -= PAUSE
    end = dst + TAIL.get(s["id"], DEF_TAIL)
    scenes.append(dict(id=s["id"], title=s["title"], start=t, end=end, voiceStart=t + lead, voiceEnd=dst))
    t = end
scenes.append(dict(id="s7", title="", start=t, end=t + BLACK)); t += BLACK
scenes.append(dict(id="s8", title="", start=t, end=t + SCARE + ENDCARD, endcard=t + SCARE)); t += SCARE + ENDCARD
# snap scene boundaries to the frame grid
for s in scenes:
    s["start"], s["end"] = round(s["start"] * FPS) / FPS, round(s["end"] * FPS) / FPS
for a, b in zip(scenes, scenes[1:]):
    b["start"] = a["end"]
scenes[-1]["endcard"] = round(scenes[-1]["endcard"] * FPS) / FPS
total = scenes[-1]["end"]


def to_dst(src_t):
    best = min(pieces, key=lambda p: 0 if p["src0"] <= src_t <= p["src1"] else min(abs(src_t - p["src0"]), abs(src_t - p["src1"])))
    return best["dst0"] + (min(max(src_t, best["src0"]), best["src1"]) - best["src0"])


# ---- words: TTS tokens (with '…') mapped to the display text (without '|')
words = []
for k, (s, (i, j)) in enumerate(zip(segs, ranges)):
    disp = [w for w in s["text"].split() if w != "|"]
    toks = list(re.finditer(r"\S+", text[i:j]))
    assert len(toks) == len(disp), (s["id"], len(toks), len(disp))
    for m, dw in zip(toks, disp):
        a, b = i + m.start(), i + m.end()
        letters = [n for n in range(a, b) if text[n].isalnum()]
        words.append(dict(w=dw, s=round(to_dst(cs[letters[0]]), 3), e=round(to_dst(ce[letters[-1]]), 3), scene=s["id"]))

# ---- caption chunks: 2-4 words, break at sentence ends / commas, max ~16 chars
chunks, cur = [], []
for w in words:
    if cur:
        prev = cur[-1]["w"]
        chars = sum(len(c["w"]) + 1 for c in cur) + len(w["w"])
        if (w["scene"] != cur[-1]["scene"] or re.search(r"[.!?:]$", prev) or len(cur) >= 4
                or prev.endswith(",") or (len(cur) >= 2 and chars > 16)):
            chunks.append(cur); cur = []
    cur.append(w)
chunks.append(cur)
merged = []
for c in chunks:  # fold one-word chunks into a neighbour when that keeps the sentence together
    if len(c) == 1 and merged and merged[-1][-1]["scene"] == c[0]["scene"] \
            and not re.search(r"[.!?:]$", merged[-1][-1]["w"]) and len(merged[-1]) < 4:
        merged[-1] = merged[-1] + c
    else:
        merged.append(c)
chunks = []
for n, c in enumerate(merged):
    if len(c) == 1 and n + 1 < len(merged) and merged[n + 1][0]["scene"] == c[0]["scene"] and len(merged[n + 1]) < 4:
        merged[n + 1] = c + merged[n + 1]
    else:
        chunks.append(c)
caps = []
for n, c in enumerate(chunks):
    s0 = c[0]["s"] - 0.05
    nxt = chunks[n + 1][0]["s"] - 0.05 if n + 1 < len(chunks) else None
    e0 = c[-1]["e"] + 0.35
    if nxt is not None and nxt - c[-1]["e"] < 0.7:
        e0 = nxt
    scene_end = next(s["end"] for s in scenes if s["id"] == c[0]["scene"])
    caps.append(dict(s=round(s0, 3), e=round(min(e0, scene_end), 3), words=[w for w in c]))


def srt_time(v):
    ms = int(round(v * 1000)); h, ms = divmod(ms, 3600000); m, ms = divmod(ms, 60000); s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


with open(os.path.join(work, "subtitles.srt"), "w", encoding="utf-8") as f:
    for n, c in enumerate(caps, 1):
        f.write(f"{n}\n{srt_time(c['s'])} --> {srt_time(c['e'])}\n{' '.join(w['w'] for w in c['words'])}\n\n")

S = {s["id"]: s for s in scenes}
norm = lambda w: re.sub(r"[^\w-]", "", w.lower())


def wt(scene, word, n=0, which="s"):
    hits = [w for w in words if w["scene"] == scene and norm(w["w"]) == word]
    return hits[n][which]


E = dict(
    s1_mirror=wt("s1", "зеркало") - 0.25, s2_cut=wt("s2", "вдруг") - 0.05, s2_he=wt("s2", "он"), s2_arms=wt("s2", "руки"),
    s3_look=wt("s3", "посмотрел"), s3_mirror=wt("s3", "в") - 0.2, s3_face=wt("s3", "лицом"),
    s4_each=wt("s4", "каждый") - 0.05, s4_closer=wt("s4", "ближе") - 0.08,
    s5_press=wt("s5", "выжал"), s5_he=wt("s5", "он") - 0.05,
    s6_road=wt("s6", "дорога") - 0.05, s6_i=wt("s6", "я", 1) - 0.05, s6_exhale=wt("s6", "выдохнул"),
    scare=S["s8"]["start"], endcard=S["s8"]["endcard"],
)
# shot list (the renderer draws by shot type; audio uses it for breathing under mirror shots)
shots = [
    dict(type="pov", t0=0, t1=E["s1_mirror"], fig="ahead"),
    dict(type="mirror", t0=E["s1_mirror"], t1=S["s1"]["end"], stage="empty", zoomIn=True, flash=E["s1_mirror"] + 0.45),
    dict(type="profile", t0=S["s2"]["start"], t1=E["s2_cut"]),
    dict(type="side", t0=E["s2_cut"], t1=S["s2"]["end"]),
    dict(type="face", t0=S["s3"]["start"], t1=E["s3_mirror"], look=E["s3_look"], fear=0.25),
    dict(type="mirror", t0=E["s3_mirror"], t1=S["s3"]["end"], stage="300", zoomIn=True, turn=E["s3_face"]),
    dict(type="mirror", t0=S["s4"]["start"], t1=E["s4_each"], stage="150"),
    dict(type="face", t0=E["s4_each"], t1=E["s4_closer"], dart=True, fear=0.65),
    dict(type="mirror", t0=E["s4_closer"], t1=S["s4"]["end"], stage="closer"),
    dict(type="pov", t0=S["s5"]["start"], t1=E["s5_he"], fig=None, rush=True),
    dict(type="mirror", t0=E["s5_he"], t1=S["s5"]["end"], stage="run"),
    dict(type="mirror", t0=S["s6"]["start"], t1=E["s6_road"], stage="run", cover=S["s6"]["start"] + 0.3),
    dict(type="pov", t0=E["s6_road"], t1=E["s6_i"], fig=None, covered=True),
    dict(type="face", t0=E["s6_i"], t1=S["s6"]["end"], exhale=E["s6_exhale"], fear=0.3),
    dict(type="black", t0=S["s7"]["start"], t1=S["s7"]["end"]),
    dict(type="scare", t0=E["scare"], t1=E["endcard"]),
    dict(type="endcard", t0=E["endcard"], t1=total),
]
for a, b in zip(shots, shots[1:]):
    assert abs(a["t1"] - b["t0"]) < 1e-6 or b["t0"] in [s["start"] for s in scenes], (a, b)
# monster "appears" in the mirror: low boom + glitch
booms = [dict(t=E["s3_mirror"] + 0.15, a=0.6), dict(t=E["s3_face"], a=1.0), dict(t=S["s4"]["start"], a=0.8),
         dict(t=E["s4_closer"], a=1.0), dict(t=E["s5_he"], a=1.0)]
glitches = [dict(t=E["s1_mirror"] + 0.3, d=0.35, a=0.9), dict(t=E["s3_mirror"], d=0.25, a=0.5), dict(t=E["s3_face"], d=0.4, a=1.0),
            dict(t=S["s4"]["start"], d=0.3, a=0.8), dict(t=E["s4_each"], d=0.15, a=0.4), dict(t=E["s4_closer"], d=0.35, a=1.0),
            dict(t=E["s5_press"], d=0.2, a=0.5), dict(t=E["s5_he"], d=0.4, a=1.0), dict(t=S["s6"]["start"], d=0.2, a=0.4),
            dict(t=E["scare"], d=0.55, a=1.3), dict(t=E["endcard"], d=0.2, a=0.6)]
dist = [[0, None], [E["s3_mirror"] + 0.15, 300], [S["s4"]["start"], 150], [E["s5_he"], 60], [S["s6"]["start"] + 0.8, -1],
        [S["s7"]["start"], -1], [E["scare"], 0]]

# HUD keyframes
pulse = [[0, 74], [S["s2"]["start"], 78], [S["s3"]["start"], 80], [E["s3_face"], 96], [S["s4"]["start"], 110],
         [S["s5"]["start"], 124], [E["s5_press"] + 0.8, 150], [S["s6"]["start"], 150], [S["s6"]["end"] - 0.3, 92],
         [S["s7"]["start"], 92]]
speed = [[0, 90], [E["s5_press"], 90], [E["s5_press"] + 1.2, 120], [total, 120]]


def kf(arr, v):
    return float(np.interp(v, [p[0] for p in arr], [p[1] for p in arr]))


beats, tb = [], 0.35
while tb < S["s7"]["start"] - 0.05:   # the heartbeat stops with the black screen
    beats.append(round(tb, 4)); tb += 60.0 / kf(pulse, tb)

out = dict(fps=FPS, width=1080, height=1920, duration=total, scenes=scenes, pieces=pieces, words=words, captions=caps,
           events=E, shots=shots, booms=booms, glitches=glitches, dist=dist, pulse=pulse, speed=speed, beats=beats, pause=PAUSE)
json.dump(out, open(os.path.join(work, "timeline.json"), "w"), ensure_ascii=False, indent=1)

# script with real timings
with open(os.path.join(work, "script.md"), "w", encoding="utf-8") as f:
    f.write("# «Тот, что стоит спиной» — сценарий (итоговые тайминги)\n\n")
    f.write("Озвучка: ElevenLabs, голос Prince Nur (`gJEfHTTiifXEDmO687lC`), `eleven_multilingual_v2`, скорость 1.1. "
            "⏸ — пауза ровно 0,4 с.\n\n| Время | Заголовок | Озвучка |\n|---|---|---|\n")
    for sg in segs:
        sc = S[sg["id"]]
        f.write(f"| {sc['start']:.1f}–{sc['end']:.1f} с | {sg['title']} | {sg['text'].replace(' | ', ' ⏸ ')} |\n")
    f.write(f"| {S['s7']['start']:.1f}–{S['s7']['end']:.1f} с | — | Чёрный экран, полная тишина, сердце остановилось |\n")
    f.write(f"| {S['s8']['start']:.1f}–{E['endcard']:.1f} с | РАССТОЯНИЕ: 0 м | Джампскейр: монстр на заднем сиденье в зеркале |\n")
    f.write(f"| {E['endcard']:.1f}–{total:.1f} с | — | «Не смотри в зеркало» · «Часть 2: что было дальше» |\n")

print("total %.2f s (%d frames)" % (total, round(total * FPS)))
for s in scenes:
    print(" %s %6.2f-%6.2f (%.2f)" % (s["id"], s["start"], s["end"], s["end"] - s["start"]))
gaps = [b["dst0"] - (a["dst0"] + a["src1"] - a["src0"]) for a, b in zip(pieces, pieces[1:]) if a["scene"] == b["scene"]]
print("pauses:", ", ".join("%.2f" % g for g in gaps))
print("captions:", len(caps), "| words per chunk:", sorted(set(len(c["words"]) for c in caps)))
for sh in shots:
    print("  %-8s %6.2f-%6.2f %s" % (sh["type"], sh["t0"], sh["t1"], sh.get("stage", "")))
