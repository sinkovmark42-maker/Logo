#!/usr/bin/env bash
# Full pipeline: voiceover -> timeline + SRT + script -> frames -> soundtrack -> final mp4.
# The committed voice/ folder is reused; set ELEVENLABS_API_KEY and delete voice/voice.mp3 to regenerate it.
set -euo pipefail
cd "$(dirname "$0")"
WORK=${WORK:-build}
OUT=${OUT:-tot_chto_stoit_spinoy.mp4}
mkdir -p "$WORK"
if [ ! -f voice/voice.mp3 ]; then
  : "${ELEVENLABS_API_KEY:?set ELEVENLABS_API_KEY to generate the voiceover}"
  TTS_SPEED=${TTS_SPEED:-1.1} python3 tts.py voice
fi
cp voice/voice.mp3 voice/alignment.json "$WORK/"
python3 timeline.py "$WORK"
cp "$WORK/subtitles.srt" subtitles.srt
cp "$WORK/script.md" script.md
node render.js "$WORK/timeline.json" video "$WORK/video_noaudio.mp4"
python3 audio.py "$WORK" "$WORK/mix.wav"
ffmpeg -y -v error -i "$WORK/video_noaudio.mp4" -i "$WORK/mix.wav" -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k -ar 48000 \
  -shortest -movflags +faststart "$OUT"
echo "done: $OUT"
