// Render frames of scene.html with headless Chromium and pipe them into ffmpeg.
// Usage:
//   node render.js <timeline.json> video <out.mp4>            full video (no audio)
//   node render.js <timeline.json> stills <outDir> t1,t2,...  PNG stills for checking
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

(async () => {
  const [tlPath, mode, out, times] = process.argv.slice(2);
  const tl = JSON.parse(fs.readFileSync(tlPath, 'utf8'));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: tl.width, height: tl.height } });
  page.on('console', m => console.log('[page]', m.text()));
  page.on('pageerror', e => { console.error('[page error]', e.message); process.exit(1); });
  await page.goto('file://' + path.join(__dirname, 'scene.html'));
  console.log('init', JSON.stringify(await page.evaluate(t => window.init(t), tl)));

  if (mode === 'stills') {
    fs.mkdirSync(out, { recursive: true });
    for (const s of times.split(',')) {
      const url = await page.evaluate(t => window.renderFrame(t, 'image/png'), parseFloat(s));
      fs.writeFileSync(path.join(out, `f_${parseFloat(s).toFixed(2)}.png`), Buffer.from(url.split(',')[1], 'base64'));
    }
  } else {
    const n = Math.round(tl.duration * tl.fps);
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(tl.fps), '-c:v', 'mjpeg', '-i', '-',
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '19', '-pix_fmt', 'yuv420p', '-r', String(tl.fps), out], { stdio: ['pipe', 'inherit', 'inherit'] });
    const t0 = Date.now();
    for (let f = 0; f < n; f++) {
      const url = await page.evaluate(t => window.renderFrame(t), f / tl.fps);
      if (!ff.stdin.write(Buffer.from(url.split(',')[1], 'base64'))) await new Promise(r => ff.stdin.once('drain', r));
      if (f % 150 === 0) console.log(`frame ${f}/${n} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    }
    ff.stdin.end();
    await new Promise(r => ff.on('close', r));
    console.log('done', out);
  }
  await browser.close();
})();
