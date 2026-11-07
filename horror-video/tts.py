"""Generate the voiceover with ElevenLabs: one take + per-character timestamps.

'|' in narration.json marks a 0.4 s dramatic pause; it is sent to the TTS as an
ellipsis (so the voice naturally stops there) and timeline.py sets the exact gap.

Usage: ELEVENLABS_API_KEY=... python3 tts.py <out_dir>   (key is never stored in the repo)
"""
import base64, json, os, sys, urllib.request

VOICE_ID = "gJEfHTTiifXEDmO687lC"   # Prince Nur - Deep, Rich and Balanced (ru)
MODEL_ID = "eleven_multilingual_v2"   # accurate character timestamps for word-synced captions
here = os.path.dirname(os.path.abspath(__file__))
out = sys.argv[1]
os.makedirs(out, exist_ok=True)
segs = json.load(open(os.path.join(here, "narration.json"), encoding="utf-8"))
tts_text = " ".join(s["text"].replace(" | ", "… ") for s in segs)
body = json.dumps({
    "text": tts_text, "model_id": MODEL_ID, "language_code": "ru",
    "voice_settings": {"stability": 0.55, "similarity_boost": 0.8, "style": 0.2, "use_speaker_boost": True,
                       "speed": float(os.environ.get("TTS_SPEED", "1.0"))},
}).encode()
req = urllib.request.Request(
    f"https://api.elevenlabs.io/v1/text-to-speech/{VOICE_ID}/with-timestamps?output_format=mp3_44100_128",
    data=body, method="POST", headers={"xi-api-key": os.environ["ELEVENLABS_API_KEY"], "Content-Type": "application/json"})
try:
    resp = json.load(urllib.request.urlopen(req, timeout=300))
except urllib.error.HTTPError as e:
    sys.exit(f"HTTP {e.code}: {e.read().decode()[:2000]}")
open(os.path.join(out, "voice.mp3"), "wb").write(base64.b64decode(resp["audio_base64"]))
json.dump({"text": tts_text, "alignment": resp["alignment"]}, open(os.path.join(out, "alignment.json"), "w"), ensure_ascii=False)
print("chars:", len(tts_text), "end: %.2f s" % resp["alignment"]["character_end_times_seconds"][-1])
