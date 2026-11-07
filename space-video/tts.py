"""Generate the voiceover with ElevenLabs (single take + per-character timestamps).

Usage: ELEVENLABS_API_KEY=... python3 tts.py <out_dir>
The API key is read from the environment and never stored in the repo.
"""
import base64, json, os, sys, urllib.request

VOICE_ID = "RLRdvNFwJJct2XZOgfzy"  # Mishka Yaponcik - Odessa Rogue Charm
MODEL_ID = "eleven_multilingual_v2"
here = os.path.dirname(os.path.abspath(__file__))
out = sys.argv[1]
os.makedirs(out, exist_ok=True)
segs = json.load(open(os.path.join(here, "narration.json"), encoding="utf-8"))
text = " ".join(s["text"] for s in segs)

body = json.dumps({
    "text": text,
    "model_id": MODEL_ID,
    "language_code": "ru",
    "voice_settings": {"stability": 0.42, "similarity_boost": 0.8, "style": 0.35,
                        "use_speaker_boost": True, "speed": float(os.environ.get("TTS_SPEED", "1.15"))},
}).encode()
req = urllib.request.Request(
    f"https://api.elevenlabs.io/v1/text-to-speech/{VOICE_ID}/with-timestamps?output_format=mp3_44100_128",
    data=body, method="POST",
    headers={"xi-api-key": os.environ["ELEVENLABS_API_KEY"], "Content-Type": "application/json"})
try:
    resp = json.load(urllib.request.urlopen(req, timeout=300))
except urllib.error.HTTPError as e:
    sys.exit(f"HTTP {e.code}: {e.read().decode()[:2000]}")
open(os.path.join(out, "voice.mp3"), "wb").write(base64.b64decode(resp["audio_base64"]))
json.dump({"text": text, "alignment": resp["alignment"]}, open(os.path.join(out, "alignment.json"), "w"), ensure_ascii=False)
print("chars:", len(text), "end:", resp["alignment"]["character_end_times_seconds"][-1])
