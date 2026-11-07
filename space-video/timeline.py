"""Build timeline.json: scene timing, word timings, HUD keyframes, heart beats.

Usage: python3 timeline.py <tts_out_dir>   (expects alignment.json from tts.py)
"""
import json, os, re, sys

here = os.path.dirname(os.path.abspath(__file__))
src = sys.argv[1]
segs = json.load(open(os.path.join(here, "narration.json"), encoding="utf-8"))
al = json.load(open(os.path.join(src, "alignment.json"), encoding="utf-8"))
text = al["text"]
A = al["alignment"]
cs, ce = A["character_start_times_seconds"], A["character_end_times_seconds"]
assert "".join(A["characters"]) == text, "alignment/text mismatch"

FPS = 30
LEAD, FIRST_LEAD = 0.10, 0.20       # silence before each segment's voice
DEF_GAP = 0.24                       # silence after each segment's voice
GAP = {"s7": 0.75, "s9": 1.9}        # longer beats: after the flatline and at the end

ranges, pos = [], 0
for s in segs:
    i = text.index(s["text"], pos)
    ranges.append((i, i + len(s["text"])))
    pos = i + len(s["text"])

scenes, t = [], 0.0
for k, (s, (i, j)) in enumerate(zip(segs, ranges)):
    o0, o1 = cs[i], ce[j - 1]
    v0 = t + (FIRST_LEAD if k == 0 else LEAD)
    v1 = v0 + (o1 - o0)
    end = v1 + GAP.get(s["id"], DEF_GAP)
    prev_end = ce[ranges[k - 1][1] - 1] if k else 0.0
    nxt = cs[ranges[k + 1][0]] if k + 1 < len(segs) else None
    src0 = max(o0 - 0.08, (prev_end + o0) / 2) if k else max(0.0, o0 - 0.05)
    src1 = min(o1 + 0.18, (o1 + nxt) / 2) if nxt is not None else o1 + 0.35
    scenes.append(dict(id=s["id"], start=round(t, 4), end=round(end, 4), voiceStart=v0, voiceEnd=v1,
                       offset=v0 - o0, src0=src0, src1=src1))
    t = end
total = t
# snap scene boundaries to frame grid
for s in scenes:
    s["start"] = round(s["start"] * FPS) / FPS
    s["end"] = round(s["end"] * FPS) / FPS
for a, b in zip(scenes, scenes[1:]):
    b["start"] = a["end"]
total = scenes[-1]["end"]

words = []
for m in re.finditer(r"\S+", text):
    i, j = m.start(), m.end()
    k = next(n for n, (a, b) in enumerate(ranges) if a <= i < b)
    off = scenes[k]["offset"]
    words.append(dict(w=m.group(), s=round(cs[i] + off, 3), e=round(ce[j - 1] + off, 3), scene=segs[k]["id"]))

S = {s["id"]: s for s in scenes}
def word(scene, sub, which="s"):
    for w in words:
        if w["scene"] == scene and sub in w["w"].lower():
            return w[which]
    raise KeyError((scene, sub))

flash = word("s7", "отключаешься", "e") + 0.05
revive = word("s8", "выжил")

bpm = [[0, 84], [S["s1"]["end"], 92], [S["s2"]["end"], 128], [S["s3"]["end"], 134], [S["s4"]["end"], 140],
       [(S["s5"]["start"] + S["s5"]["end"]) / 2, 128], [S["s5"]["end"], 112], [S["s6"]["end"], 84], [flash, 44],
       [revive, 64], [revive + 3, 72], [total, 72]]
def bpm_at(x):
    for (t0, v0), (t1, v1) in zip(bpm, bpm[1:]):
        if x <= t1:
            return v0 + (v1 - v0) * (x - t0) / ((t1 - t0) or 1)
    return bpm[-1][1]
beats, tb = [], 0.30
while tb < total:
    if flash - 0.25 <= tb < revive:
        tb = revive + 0.12
        continue
    beats.append(round(tb, 4))
    tb += 60.0 / bpm_at(tb)

clock = [[0, 0], [S["s1"]["end"], 0], [S["s2"]["end"], 1], [S["s3"]["end"], 2], [S["s4"]["end"], 5],
         [S["s5"]["end"], 9], [S["s6"]["end"], 10], [flash, 14], [S["s7"]["end"], 15],
         [S["s8"]["end"], 15 + 3 * (S["s8"]["end"] - S["s8"]["start"])]]
spo2 = [[0, 98], [S["s5"]["start"], 97], [S["s5"]["end"], 62], [flash, 48], [revive, 48], [revive + 3.5, 94], [total, 96]]

out = dict(fps=FPS, width=1080, height=1920, duration=total, scenes=scenes, words=words,
           events=dict(flash=flash, revive=revive), bpm=bpm, beats=beats, clock=clock, spo2=spo2)
json.dump(out, open(os.path.join(src, "timeline.json"), "w"), ensure_ascii=False, indent=1)
print("total %.2f s, %d frames" % (total, round(total * FPS)))
for s in scenes:
    print(s["id"], "%.2f-%.2f (%.2f)" % (s["start"], s["end"], s["end"] - s["start"]))
print("flash %.2f revive %.2f beats %d" % (flash, revive, len(beats)))
