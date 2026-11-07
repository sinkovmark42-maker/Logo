'use strict';
/* «Тот, что стоит спиной» — frame renderer. Every frame is a pure function of t.
   Driven by render.js via window.init(timeline) / window.renderFrame(t). */

const W = 1080, H = 1920;
const cv = document.getElementById('c');
const ctx = cv.getContext('2d');
const FH = '"Inter Display","Inter",sans-serif', FM = '"JetBrains Mono",monospace';
const C = { red: '#ff2638', yellow: '#ffe39a', green: '#39e07a', amber: '#ffd23f', dash: '#5fd4ff' };
let TL, E, SC = {}, A = {}, ROAD = [];

/* ---------------- utils ---------------- */
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const inv = (a, b, x) => clamp((x - a) / (b - a));
const eOut = t => 1 - Math.pow(1 - t, 3);
const eIn = t => t * t * t;
const eInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const eBack = t => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
function rng(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (i, j = 0) => { const r = rng(i * 7919 + j * 104729 + 13); r(); return r(); };
function kf(arr, t) {
  if (t <= arr[0][0]) return arr[0][1];
  for (let i = 1; i < arr.length; i++) if (t <= arr[i][0]) { const [t0, v0] = arr[i - 1], [t1, v1] = arr[i]; return lerp(v0, v1, (t - t0) / ((t1 - t0) || 1)); }
  return arr[arr.length - 1][1];
}
function step(arr, t) { let v = arr[0][1]; for (const [k, val] of arr) if (t >= k) v = val; return v; }
const hx = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const mixA = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * clamp(t)));
const css = (a, al = 1) => `rgba(${a[0]},${a[1]},${a[2]},${al})`;
const rgba = (h, a) => css(hx(h), a);
function shade(hex, lit, red = 0) { let c = mixA(hx('#0b0c11'), hx(hex), lit); c = mixA(c, [255, 36, 44], red * 0.4); return css(c); }
function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function line(x1, y1, x2, y2) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
function circle(x, y, r) { ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2); }
function dot(x, y, r) { circle(x, y, r); ctx.fill(); }
function ell(x, y, rx, ry, rot = 0) { ctx.beginPath(); ctx.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), rot, 0, Math.PI * 2); }
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function poly(pts) { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); }
function stroke(pts, w, col) { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; poly(pts); ctx.stroke(); }
function noShadow() { ctx.shadowBlur = 0; ctx.shadowColor = 'transparent'; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0; }
function shadow(col, blur, oy = 0) { ctx.shadowColor = col; ctx.shadowBlur = blur; ctx.shadowOffsetY = oy; }
function label(x, y, text, fs, col, align = 'center', weight = 800, font = FH) {
  ctx.font = `${weight} ${fs}px ${font}`; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillStyle = col; ctx.fillText(text, x, y);
}
/* stepwise "missing frames" time for the monster */
function jerk(t, fps = 7, seed = 1) {
  const k = Math.floor(t * fps), h = hash(k, seed);
  return (h < 0.25 ? k - 1 : h > 0.88 ? k + 1 : k) / fps;
}
const travel = t => ROAD[Math.min(ROAD.length - 1, Math.max(0, Math.round(t * 240)))];
const sceneAt = t => TL.scenes.find(s => t < s.end) || TL.scenes[TL.scenes.length - 1];
const shotAt = t => TL.shots.find(s => t >= s.t0 - 1e-6 && t < s.t1) || TL.shots[TL.shots.length - 1];

/* ---------------- assets ---------------- */
function makeStars() {
  const c = mk(W, 800), g = c.getContext('2d'), r = rng(3);
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(200,215,255,${0.08 + r() * 0.35})`; g.beginPath(); g.arc(r() * W, r() * 720, 0.5 + r() * 1.1, 0, 7); g.fill(); }
  return c;
}
function makeTrees() {
  const c = mk(W, 150), g = c.getContext('2d'), r = rng(9);
  g.fillStyle = '#020308'; g.beginPath(); g.moveTo(0, 150);
  let x = 0;
  while (x <= W + 20) { const h = 40 + r() * 70 + (r() < 0.2 ? 30 : 0); g.lineTo(x, 150 - h * 0.55); g.lineTo(x + 6, 150 - h); g.lineTo(x + 12, 150 - h * 0.55); x += 10 + r() * 14; }
  g.lineTo(W, 150); g.closePath(); g.fill();
  return c;
}
function makeGrain(seed) {
  const c = mk(W / 2, H / 2), g = c.getContext('2d'), im = g.createImageData(c.width, c.height), r = rng(seed);
  for (let i = 0; i < im.data.length; i += 4) { const v = (r() * 255) | 0; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; }
  g.putImageData(im, 0, 0); return c;
}
function makeVignette() {
  const c = mk(W, H), g = c.getContext('2d');
  const gr = g.createRadialGradient(W / 2, H * 0.47, H * 0.2, W / 2, H * 0.47, H * 0.72);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.85)');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  return c;
}

/* ---------------- monster ---------------- */
const HEAD = (() => {
  const p = new Path2D();
  p.moveTo(0, -100); p.bezierCurveTo(40, -100, 60, -75, 60, -40); p.bezierCurveTo(62, 0, 58, 30, 44, 62);
  p.bezierCurveTo(30, 92, 14, 104, 0, 104); p.bezierCurveTo(-14, 104, -30, 92, -44, 62);
  p.bezierCurveTo(-58, 30, -62, 0, -60, -40); p.bezierCurveTo(-60, -75, -40, -100, 0, -100); p.closePath();
  return p;
})();
const qpt = (x0, y0, cx, cy, x1, y1, u) => [(1 - u) * (1 - u) * x0 + 2 * (1 - u) * u * cx + u * u * x1, (1 - u) * (1 - u) * y0 + 2 * (1 - u) * u * cy + u * u * y1];
const qtan = (x0, y0, cx, cy, x1, y1, u) => Math.atan2(2 * (1 - u) * (cy - y0) + 2 * u * (y1 - cy), 2 * (1 - u) * (cx - x0) + 2 * u * (x1 - cx));
function drawMonsterHead(cx, cy, s, rot, o = {}) {
  const lit = o.lit ?? 1, red = o.red ?? 0;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot); ctx.scale(s * 0.86, s * 1.04);
  ctx.fillStyle = shade('#9d9a91', lit, red); ell(-60, -6, 7, 15); ctx.fill(); ell(60, -6, 7, 15); ctx.fill();
  const g = ctx.createRadialGradient(-18, -34, 8, 0, 0, 125);
  g.addColorStop(0, shade('#dcdad3', lit, red * 0.6)); g.addColorStop(0.62, shade('#adaca6', lit, red * 0.6)); g.addColorStop(1, shade('#676763', lit, red * 0.6));
  ctx.fillStyle = g; ctx.fill(HEAD);
  if (o.face) {
    ctx.save(); ctx.clip(HEAD);
    const bg = ctx.createLinearGradient(0, -48, 0, 4); bg.addColorStop(0, 'rgba(0,0,0,0)'); bg.addColorStop(0.55, 'rgba(18,16,20,0.38)'); bg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = bg; ctx.fillRect(-70, -48, 140, 52);
    ctx.fillStyle = 'rgba(28,26,30,0.10)'; ell(-40, 24, 9, 22, 0.2); ctx.fill(); ell(40, 24, 9, 22, -0.2); ctx.fill();
    ctx.restore();
    for (const sd of [-1, 1]) { const so = ctx.createRadialGradient(sd * 23, -13, 2, sd * 23, -13, 15); so.addColorStop(0, 'rgba(30,26,30,0.55)'); so.addColorStop(1, 'rgba(30,26,30,0)'); ctx.fillStyle = so; ell(sd * 23, -13, 15, 11); ctx.fill(); }
    ctx.fillStyle = '#000'; ell(-23, -13, 5.2, 4.6); ctx.fill(); ell(23, -13, 5.2, 4.6); ctx.fill();
    ctx.fillStyle = 'rgba(20,15,18,0.8)'; ell(-5, 20, 2.2, 4.5, 0.3); ctx.fill(); ell(5, 20, 2.2, 4.5, -0.3); ctx.fill();
    const L = -64, R = 64, y0 = 30, up = 50, lo = 84;
    ctx.fillStyle = '#130a0b'; ctx.beginPath(); ctx.moveTo(L, y0); ctx.quadraticCurveTo(0, up, R, y0); ctx.quadraticCurveTo(0, lo, L, y0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = shade('#ece7d8', lit, red * 0.5);
    for (const [cyc, dir, n0, n1] of [[up, 1, 3, 26], [lo, -1, 6, 23]]) {
      for (let i = n0; i < n1; i++) {
        const u = i / 29, [px, py] = qpt(L, y0, 0, cyc, R, y0, u), a = qtan(L, y0, 0, cyc, R, y0, u);
        ctx.save(); ctx.translate(px, py); ctx.rotate(a); ctx.fillRect(-1.75, dir > 0 ? 0.2 : -5.2, 3.1, dir > 0 ? 6.4 : 5.0); ctx.restore();
      }
    }
    ctx.strokeStyle = 'rgba(40,34,38,0.55)'; ctx.lineWidth = 1.6; line(L, y0, L + 5, y0 - 11); line(R, y0, R - 5, y0 - 11);
    ctx.strokeStyle = 'rgba(40,34,38,0.25)'; line(L + 8, y0 + 8, L + 16, y0 + 20); line(R - 8, y0 + 8, R - 16, y0 + 20);
  } else {
    ctx.strokeStyle = 'rgba(18,18,22,0.75)'; ctx.lineWidth = 1.8;
    for (let i = 0; i < 10; i++) { const x = -34 + i * 7.5; ctx.beginPath(); ctx.moveTo(x, -97 + Math.abs(i - 4.5) * 2); ctx.quadraticCurveTo(x + (i - 4.5) * 2, -40, x - 3 + (i % 3) * 3, 10 + (i % 4) * 12); ctx.stroke(); }
    const ng = ctx.createLinearGradient(0, 40, 0, 104); ng.addColorStop(0, 'rgba(0,0,0,0)'); ng.addColorStop(1, 'rgba(0,0,0,0.35)');
    ctx.fillStyle = ng; ctx.fill(HEAD);
  }
  ctx.restore();
}
function fingers(hx0, hy0, dir, len, col, seed, tw = 0) {
  for (let f = 0; f < 5; f++) {
    let a = dir + (f - 2) * 0.17 + (f === 0 ? -0.5 : 0), x = hx0, y = hy0;
    const pts = [[x, y]], L = len * (f === 0 ? 0.55 : f === 2 ? 1.05 : 0.92);
    for (let k = 0; k < 4; k++) {
      a += (k % 2 ? 0.34 : -0.26) * (1 + 0.35 * Math.sin(seed * 3 + f * 1.7 + tw));
      x += Math.cos(a) * L / 4; y += Math.sin(a) * L / 4; pts.push([x, y]);
    }
    stroke(pts, 2.6, col);
    ctx.fillStyle = col; for (const [px, py] of pts.slice(1, -1)) dot(px, py, 1.9);
  }
}
const HEM = (() => { const r = rng(17), p = []; for (let i = 0; i <= 12; i++) p.push([18 - i * 3, -128 + (r() - 0.3) * 22]); return p; })();
/* body drawn in 300-unit space: feet at (0,0), head top at -300 */
function drawMonster(x, y, h, o = {}) {
  const s = h / 300, lit = o.lit ?? 1, red = o.red ?? 0, ph = o.ph ?? 0;
  const wax = shade('#c9c6bb', lit, red), waxD = shade('#9a978e', lit, red), rag = shade('#26262e', lit * 0.8, red * 0.5), ragD = shade('#15151b', lit, red * 0.4);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  if (o.mode === 'run') {
    const a = ph % 2 === 0 ? 1 : -1, bob = (ph % 2) * 6;
    for (const sd of [-1, 1]) {   // legs behind, knees high
      const up = sd === a ? 1 : 0;
      stroke([[sd * 16, -96], [sd * (66 + up * 8), -152 - up * 14 + bob], [sd * 52, -6 - up * 18]], 9, ragD);
      stroke([[sd * (66 + up * 8), -152 - up * 14 + bob], [sd * 52, -6 - up * 18]], 6, waxD);
    }
    ctx.fillStyle = rag; ell(0, -112 + bob, 30, 40); ctx.fill();
    ctx.fillStyle = ragD; poly([[-28, -96 + bob], [-18, -70 + bob], [-6, -84 + bob], [6, -66 + bob], [18, -86 + bob], [28, -96 + bob]]); ctx.fill();
    for (const sd of [-1, 1]) {   // long arms reaching to the ground
      const up = sd === -a ? 1 : 0, ex = sd * (92 - up * 10), ey = -176 - up * 16 + bob, hx0 = sd * (122 - up * 18), hy0 = -10 - up * 44;
      stroke([[sd * 24, -122 + bob], [ex, ey]], 8, rag);
      stroke([[ex, ey], [hx0, hy0]], 6, wax);
      ctx.fillStyle = wax; dot(ex, ey, 5);
      fingers(hx0, hy0, Math.PI / 2 + sd * 0.5, 40, wax, ph + sd, ph);
    }
    stroke([[0, -132 + bob], [0, -150 + bob]], 8, wax);
    drawMonsterHead(0, -160 + bob, 0.27, (o.tilt ?? 0.15) + (ph % 2) * 0.05, { face: true, lit, red });
  } else {
    const wk = o.mode === 'walk' ? (ph % 2 ? 1 : -1) : 0;
    for (const sd of [-1, 1]) {
      const kx = sd * 14 + wk * sd * 3, ky = -80 - (wk * sd > 0 ? 6 : 0);
      stroke([[sd * 11, -150], [kx, ky + 6]], 12, ragD);
      stroke([[kx, ky], [sd * 12, -8]], 7, waxD);
      ctx.fillStyle = waxD; ell(sd * 12, -4, 6, 4); ctx.fill();
    }
    ctx.fillStyle = rag;
    poly([[-25, -247], [25, -247], [20, -190], [17, -150], ...HEM, [-17, -150], [-20, -190]]); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = ragD; ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) line(-14 + i * 9, -230, -16 + i * 10, -140);
    if (!o.face) { ctx.strokeStyle = shade('#3a3a44', lit, red); ctx.lineWidth = 1.5; line(0, -244, 0, -170); }
    for (const sd of [-1, 1]) {
      const sw = Math.sin(ph * 2.1 + sd) * 2;
      const sx = sd * 24, sy = -240, ex = sd * 32 + sw, ey = -170, wx = sd * 34 + sw * 1.5, wy = -92;
      stroke([[sx, sy], [ex, ey]], 10, rag);
      stroke([[ex, ey], [wx, wy]], 6, wax);
      ctx.fillStyle = wax; dot(ex, ey, 4); ell(wx, wy + 8, 5, 10); ctx.fill();
      fingers(wx, wy + 14, Math.PI / 2 + sd * 0.06, 46, wax, sd * 2 + (o.tw || 0), o.tw || 0);
    }
    stroke([[0, -246], [0, -266]], 8, wax);
    if (o.face) { ctx.strokeStyle = shade('#6d6a63', lit, red); ctx.lineWidth = 1.4; line(-4, -262, 4, -256); line(-4, -255, 4, -249); }
    drawMonsterHead(0, -286, 0.19, o.tilt ?? 0, { face: !!o.face, lit, red });
  }
  ctx.restore();
}

/* ---------------- hero ---------------- */
const SKIN = '#b98a72', JACKET = '#5d636c', HAIR = '#1b1512';
function drawHeroProfile(x, y, s, t, o = {}) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  // torso + jacket
  ctx.fillStyle = '#3f444c'; poly([[-30, 60], [60, 70], [110, 420], [-120, 420], [-90, 150]]); ctx.closePath(); ctx.fill();
  ctx.fillStyle = JACKET; poly([[-20, 62], [52, 66], [70, 200], [-60, 230], [-75, 140]]); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 3; line(-30, 120, -55, 240); line(20, 110, 10, 260);
  // arm to the wheel
  stroke([[10, 110], [-80, 210], [-200, 170]], 48, JACKET);
  stroke([[-80, 210], [-200, 170]], 40, '#555b63');
  ctx.fillStyle = shade('#b98a72', 0.75); ell(-212, 166, 22, 18, -0.3); ctx.fill();
  // collar + neck
  ctx.fillStyle = shade('#a07a66', 0.8); rr(-24, 6, 40, 70, 12); ctx.fill();
  ctx.fillStyle = '#4c5159'; poly([[-36, 52], [-6, 40], [30, 46], [44, 80], [-30, 84]]); ctx.closePath(); ctx.fill();
  // head
  const head = new Path2D();
  head.moveTo(30, -70); head.bezierCurveTo(10, -104, -40, -106, -62, -76); head.bezierCurveTo(-70, -64, -72, -50, -70, -40);
  head.lineTo(-74, -32); head.bezierCurveTo(-76, -26, -80, -12, -90, 2); head.lineTo(-77, 8);
  head.bezierCurveTo(-79, 12, -79, 16, -76, 19); head.lineTo(-72, 23); head.bezierCurveTo(-76, 27, -75, 31, -71, 34);
  head.bezierCurveTo(-73, 44, -67, 53, -54, 55); head.bezierCurveTo(-30, 57, -8, 47, 6, 31);
  head.bezierCurveTo(26, 22, 44, 0, 44, -28); head.bezierCurveTo(44, -50, 40, -62, 30, -70); head.closePath();
  ctx.fillStyle = shade(SKIN, 0.78); ctx.fill(head);
  ctx.save(); ctx.clip(head);
  const lg = ctx.createLinearGradient(-95, 0, 40, 0); lg.addColorStop(0, 'rgba(95,212,255,0.42)'); lg.addColorStop(0.55, 'rgba(95,212,255,0.08)'); lg.addColorStop(1, 'rgba(0,0,0,0.35)');
  ctx.fillStyle = lg; ctx.fillRect(-100, -110, 150, 170);
  ctx.fillStyle = 'rgba(30,22,22,0.12)'; ell(-36, 40, 30, 16, -0.3); ctx.fill();
  ctx.restore();
  ctx.fillStyle = HAIR; ctx.beginPath(); ctx.moveTo(44, -28); ctx.bezierCurveTo(46, -64, 20, -104, -30, -102); ctx.bezierCurveTo(-52, -100, -66, -86, -64, -74);
  ctx.bezierCurveTo(-50, -80, -30, -78, -10, -72); ctx.bezierCurveTo(10, -66, 22, -50, 26, -30); ctx.closePath(); ctx.fill();
  ctx.fillStyle = shade('#a07a66', 0.7); ell(14, -14, 9, 15); ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 2; ell(14, -14, 5, 10); ctx.stroke();
  const blink = o.blink || 0;
  ctx.fillStyle = '#e8e6e0'; ctx.beginPath(); ctx.moveTo(-70, -31); ctx.quadraticCurveTo(-60, -38 + blink * 6, -50, -31); ctx.quadraticCurveTo(-60, -25, -70, -31); ctx.fill();
  if (blink < 0.8) { ctx.fillStyle = '#20262c'; dot(-65, -31, 4.6); }
  ctx.strokeStyle = '#2a1d18'; ctx.lineWidth = 3.4; ctx.beginPath(); ctx.moveTo(-72, -32); ctx.quadraticCurveTo(-60, -40 + blink * 6, -48, -32); ctx.stroke();
  ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(60,35,30,0.6)'; ctx.beginPath(); ctx.moveTo(-68, -22); ctx.quadraticCurveTo(-60, -18, -52, -23); ctx.stroke();
  ctx.lineWidth = 5; ctx.strokeStyle = HAIR; line(-74, -45, -52, -47);
  ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(70,40,35,0.7)'; line(-74, 23, -66, 24);
  ctx.restore();
}
function drawHeroFace(cx, cy, s, t, o = {}) {
  const fear = o.fear || 0, gx = o.gx || 0, gy = o.gy || 0, blink = o.blink || 0;
  ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s);
  ctx.fillStyle = shade('#a07a66', 0.62); rr(-64, 140, 128, 160, 30); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; rr(-64, 190, 128, 60, 20); ctx.fill();
  ctx.fillStyle = '#16181d'; poly([[-70, 270], [0, 400], [70, 270]]); ctx.closePath(); ctx.fill();
  ctx.fillStyle = JACKET; poly([[-360, 600], [-320, 330], [-130, 262], [-62, 268], [0, 400], [-40, 600]]); ctx.closePath(); ctx.fill();
  poly([[360, 600], [320, 330], [130, 262], [62, 268], [0, 400], [40, 600]]); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#6b727c'; poly([[-130, 262], [-62, 268], [-10, 380], [-80, 330]]); ctx.closePath(); ctx.fill();
  poly([[130, 262], [62, 268], [10, 380], [80, 330]]); ctx.closePath(); ctx.fill();
  const jg = ctx.createLinearGradient(0, 600, 0, 260); jg.addColorStop(0, 'rgba(95,212,255,0.18)'); jg.addColorStop(1, 'rgba(0,0,0,0.3)');
  ctx.fillStyle = jg; poly([[-360, 600], [-320, 330], [-130, 262], [130, 262], [320, 330], [360, 600]]); ctx.closePath(); ctx.fill();
  ctx.fillStyle = shade('#a07a66', 0.75); ell(-150, 0, 26, 46); ctx.fill(); ell(150, 0, 26, 46); ctx.fill();
  const face = new Path2D(); face.ellipse(0, 0, 150, 196, 0, 0, Math.PI * 2);
  ctx.fillStyle = shade('#c69a82', 0.78); ctx.fill(face);
  ctx.save(); ctx.clip(face);
  const lg = ctx.createRadialGradient(0, 260, 20, 0, 230, 360); lg.addColorStop(0, 'rgba(95,212,255,0.55)'); lg.addColorStop(0.55, 'rgba(95,212,255,0.12)'); lg.addColorStop(1, 'rgba(95,212,255,0)');
  ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = lg; ctx.fillRect(-160, -200, 320, 400); ctx.globalCompositeOperation = 'source-over';
  const dg = ctx.createLinearGradient(0, -200, 0, 40); dg.addColorStop(0, 'rgba(0,0,0,0.55)'); dg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = dg; ctx.fillRect(-160, -200, 320, 240);
  if (o.redRim) { const rg = ctx.createRadialGradient(170, -40, 20, 170, -40, 220); rg.addColorStop(0, rgba(C.red, 0.35 * o.redRim)); rg.addColorStop(1, rgba(C.red, 0)); ctx.fillStyle = rg; ctx.fillRect(-160, -200, 320, 400); }
  ctx.fillStyle = 'rgba(25,18,18,0.10)'; ell(0, 132, 112, 62); ctx.fill();
  ctx.restore();
  ctx.fillStyle = HAIR; ctx.beginPath(); ctx.moveTo(-152, -10); ctx.bezierCurveTo(-170, -150, -80, -215, 0, -212); ctx.bezierCurveTo(90, -215, 170, -150, 152, -10);
  ctx.bezierCurveTo(140, -90, 100, -128, 40, -118); ctx.bezierCurveTo(0, -110, -60, -130, -110, -100); ctx.bezierCurveTo(-136, -80, -146, -50, -152, -10); ctx.fill();
  for (const sd of [-1, 1]) {
    const ex = sd * 58, ey = -22;
    ctx.strokeStyle = HAIR; ctx.lineWidth = 12; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(ex - sd * 40, ey - 52 - fear * 6); ctx.quadraticCurveTo(ex, ey - 64 - fear * 14, ex + sd * 38, ey - 50 + fear * 4 - (sd > 0 ? 0 : 0)); ctx.stroke();
    const ry = 21 + fear * 8;
    const eye = new Path2D(); eye.moveTo(ex - 42, ey); eye.quadraticCurveTo(ex, ey - ry * 2, ex + 42, ey); eye.quadraticCurveTo(ex, ey + ry * 1.6, ex - 42, ey); eye.closePath();
    ctx.fillStyle = '#e9e6e0'; ctx.fill(eye);
    ctx.save(); ctx.clip(eye);
    const ix = ex + gx * 16, iy = ey + gy * 9;
    ctx.fillStyle = '#3b2d24'; dot(ix, iy, 17); ctx.fillStyle = '#0b0807'; dot(ix, iy, 8 + fear * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; dot(ix - 6, iy - 7, 4); ctx.fillStyle = 'rgba(95,212,255,0.6)'; dot(ix + 5, iy + 6, 2.4);
    const lid = (1 - fear) * 0.38 + blink;
    ctx.fillStyle = shade(SKIN, 0.7); ctx.fillRect(ex - 50, ey - ry * 2 - 4, 100, (ry * 2.6 + 8) * clamp(lid));
    ctx.restore();
    ctx.strokeStyle = '#24170f'; ctx.lineWidth = 4.5; ctx.beginPath(); ctx.moveTo(ex - 44, ey);
    const ly = ey - ry * 2 + (ry * 2.6) * clamp((1 - fear) * 0.38 + blink);
    ctx.quadraticCurveTo(ex, Math.min(ly, ey + ry * 1.6) - 2, ex + 44, ey); ctx.stroke();
    ctx.strokeStyle = 'rgba(55,30,30,0.5)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(ex - 34, ey + 30); ctx.quadraticCurveTo(ex, ey + 44, ex + 34, ey + 28); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(60,35,30,0.55)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-6, 0); ctx.quadraticCurveTo(-18, 52, -4, 62); ctx.stroke();
  ctx.fillStyle = 'rgba(40,22,20,0.6)'; ell(-14, 66, 7, 4); ctx.fill(); ell(14, 66, 7, 4); ctx.fill();
  const mo = o.mouth ?? fear * 0.6;
  if (mo > 0.1) { ctx.fillStyle = '#2a1110'; ell(0, 112, 30, 6 + mo * 16); ctx.fill(); }
  else { ctx.strokeStyle = '#5a2d26'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-34, 112); ctx.quadraticCurveTo(0, 106, 34, 112); ctx.stroke(); }
  if (fear > 0.45) { ctx.fillStyle = 'rgba(210,240,255,0.55)'; ell(-128, -60, 6, 11); ctx.fill(); ell(118, -88, 5, 9); ctx.fill(); }
  ctx.restore();
}
function drawHand(x, y, s, rot) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
  ctx.fillStyle = '#4c5159'; rr(-74, 66, 148, 170, 22); ctx.fill();
  ctx.fillStyle = '#5d636c'; rr(-78, 58, 156, 30, 12); ctx.fill();
  const hand = new Path2D();
  [[78, -50], [92, -18], [88, 14], [70, 44]].forEach(([L, fx]) => hand.roundRect(fx - 13, -36 - L, 26, L + 46, 13));
  hand.roundRect(-64, -50, 128, 122, 32);
  const th = new Path2D(); th.roundRect(-13, -72, 26, 84, 13);
  hand.addPath(th, new DOMMatrix().translate(-60, 22).rotate(-40));
  ctx.fillStyle = shade(SKIN, 0.78); ctx.fill(hand);
  ctx.save(); ctx.clip(hand);
  const g = ctx.createLinearGradient(0, 80, 0, -140); g.addColorStop(0, 'rgba(95,212,255,0.25)'); g.addColorStop(1, 'rgba(0,0,0,0.32)');
  ctx.fillStyle = g; ctx.fillRect(-120, -150, 240, 240);
  ctx.strokeStyle = 'rgba(30,18,16,0.4)'; ctx.lineWidth = 3;
  [[78, -50], [92, -18], [88, 14], [70, 44]].forEach(([L, fx]) => { line(fx - 7, -40, fx + 7, -40); line(fx - 5, -40 - L * 0.5, fx + 5, -40 - L * 0.5); });
  ctx.restore();
  ctx.restore();
}
/* ---------------- POV: road + cabin + mirror ---------------- */
const HY = 760, FOC = 1475, MX = 690, MY = 452, MW = 430, MH = 180, MROT = -0.03, GI = 10;
const GW = MW - 2 * GI, GH = MH - 2 * GI, BK = GW / 1000, BH = 1000 * GH / GW;
const P3 = (X, z) => [540 + FOC * X / z, HY + FOC * 1.2 / z];
function quadZ(P, X0, X1, z0, z1) { const a = P(X0, z0), b = P(X1, z0), c = P(X1, z1), d = P(X0, z1); poly([a, b, c, d]); ctx.closePath(); }
const litZ = z => clamp(1.25 - z / 50);
function drawRoad(t, o) {
  const tr = travel(t);
  let g = ctx.createLinearGradient(0, 0, 0, HY); g.addColorStop(0, '#010207'); g.addColorStop(0.7, '#060b1d'); g.addColorStop(1, '#101c40');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, HY + 2);
  ctx.drawImage(A.stars, 0, 0); ctx.drawImage(A.trees, 0, HY - 148);
  ctx.fillStyle = '#020308'; ctx.fillRect(0, HY, W, H - HY);
  ctx.fillStyle = '#06080f'; quadZ(P3, -9, 7, 1.3, 900); ctx.fill();
  ctx.fillStyle = '#0b0e19'; quadZ(P3, -5.3, 3.3, 1.3, 900); ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.rect(0, HY, W, H - HY); ctx.clip(); ctx.globalCompositeOperation = 'screen';
  ctx.save(); ctx.translate(560, 1330); ctx.scale(1.0, 0.62);
  const hg = ctx.createRadialGradient(0, 0, 20, 0, 0, 760); hg.addColorStop(0, 'rgba(255,226,150,0.42)'); hg.addColorStop(0.4, 'rgba(255,214,128,0.14)'); hg.addColorStop(1, 'rgba(255,210,120,0)');
  ctx.fillStyle = hg; ctx.fillRect(-900, -1500, 1800, 3000); ctx.restore();
  const bg = ctx.createLinearGradient(0, HY, 0, 1150); bg.addColorStop(0, 'rgba(255,220,140,0)'); bg.addColorStop(1, 'rgba(255,220,140,0.12)');
  ctx.fillStyle = bg; ctx.fillRect(0, HY, W, H - HY); ctx.restore();
  const off = tr % 12;
  for (let k = 0; k < 40; k++) {
    let z0 = k * 12 - off + 1.3; const z1 = z0 + 3; if (z1 < 1.3) continue; z0 = Math.max(z0, 1.3); if (z0 > 320) break;
    ctx.fillStyle = `rgba(236,232,214,${0.85 * litZ(z0)})`; quadZ(P3, -1.82, -1.68, z0, z1); ctx.fill();
  }
  for (let z = 1.3; z < 250; z *= 1.2) { ctx.fillStyle = `rgba(236,232,214,${0.8 * litZ(z)})`; quadZ(P3, 1.82, 1.96, z, z * 1.2); ctx.fill(); quadZ(P3, -5.25, -5.12, z, z * 1.2); ctx.fill(); }
  const objs = [];
  for (let k = 0; k < 14; k++) {
    const z = k * 40 - (tr % 40) + 3; if (z > 1.6 && z < 500) objs.push({ z, X: 4.1 });
    const z2 = k * 40 - ((tr + 20) % 40) + 3; if (z2 > 1.6 && z2 < 500) objs.push({ z: z2, X: -6.6 });
  }
  if (o.figZ != null) objs.push({ z: o.figZ, X: 4.8, fig: true });
  objs.sort((a, b) => b.z - a.z);
  for (const ob of objs) {
    const [x, y] = P3(ob.X, ob.z), ppm = FOC / ob.z, L = litZ(ob.z);
    if (ob.fig) { drawMonster(x, y, 3 * ppm, { lit: 0.5 + 0.4 * clamp(1.3 - ob.z / 50), tw: jerk(t, 5) * 3, ph: Math.floor(jerk(t, 4)) }); continue; }
    const h = 1.0 * ppm, w = Math.max(1.5, 0.12 * ppm);
    ctx.fillStyle = css(mixA([28, 30, 36], [228, 226, 212], L)); ctx.fillRect(x - w / 2, y - h, w, h);
    ctx.fillStyle = ob.X > 0 ? `rgba(255,40,50,${0.25 + 0.75 * L})` : `rgba(255,236,190,${0.25 + 0.75 * L})`; ctx.fillRect(x - w / 2, y - h * 0.9, w, h * 0.13);
  }
}
function drawCabinFrame() {
  ctx.fillStyle = '#030409'; ctx.beginPath(); ctx.moveTo(0, 1300); ctx.quadraticCurveTo(540, 1232, 1080, 1300); ctx.lineTo(1080, H); ctx.lineTo(0, H); ctx.fill();
  ctx.strokeStyle = 'rgba(255,226,150,0.10)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(60, 1292); ctx.quadraticCurveTo(540, 1238, 1020, 1292); ctx.stroke();
  ctx.fillStyle = '#010205'; ctx.beginPath(); ctx.moveTo(0, 1350); ctx.bezierCurveTo(300, 1330, 780, 1330, 1080, 1350); ctx.lineTo(1080, H); ctx.lineTo(0, H); ctx.fill();
  ctx.strokeStyle = 'rgba(95,212,255,0.28)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, 1352); ctx.bezierCurveTo(300, 1332, 780, 1332, 1080, 1352); ctx.stroke();
  const cg = ctx.createRadialGradient(400, 1430, 10, 400, 1430, 280); cg.addColorStop(0, 'rgba(95,212,255,0.22)'); cg.addColorStop(1, 'rgba(95,212,255,0)');
  ctx.fillStyle = cg; ctx.fillRect(80, 1300, 640, 420);
  ctx.strokeStyle = '#05060b'; ctx.lineWidth = 56; circle(400, 1770, 360); ctx.stroke();
  ctx.strokeStyle = 'rgba(95,212,255,0.10)'; ctx.lineWidth = 3; circle(400, 1770, 386); ctx.stroke();
  ctx.fillStyle = '#010206';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(1080, 0); ctx.lineTo(1080, 330); ctx.quadraticCurveTo(540, 372, 0, 330); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(0, 320); ctx.lineTo(130, 345); ctx.lineTo(22, 1360); ctx.lineTo(0, 1360); ctx.fill();
  ctx.beginPath(); ctx.moveTo(1080, 320); ctx.lineTo(950, 345); ctx.lineTo(1058, 1360); ctx.lineTo(1080, 1360); ctx.fill();
  ctx.fillStyle = '#07080d'; rr(MX - 14, 336, 28, 40, 6); ctx.fill();
}
/* mirror content lives in a 1000 x BH box */
const FR = 118, PR = (X, z) => [500 + FR * X / z, 150 + FR * 1.2 / z];
const WIN = (() => {
  const p = new Path2D();
  p.moveTo(200, 30); p.lineTo(800, 30); p.quadraticCurveTo(842, 30, 852, 66); p.lineTo(890, 262); p.quadraticCurveTo(894, 288, 868, 288);
  p.lineTo(132, 288); p.quadraticCurveTo(106, 288, 110, 262); p.lineTo(148, 66); p.quadraticCurveTo(158, 30, 200, 30); p.closePath();
  return p;
})();
function figureInMirror(t, sh) {
  const lt = t - sh.t0, jt = jerk(lt, 6, 3), d = sh.t1 - sh.t0;
  if (sh.stage === '300') {
    const turned = t >= sh.turn;
    return { z: turned ? 4.6 - 0.15 * jerk(t - sh.turn, 5, 4) : 5.2 - 0.25 * jt / d, X: 4.4, face: turned, mode: 'stand', tilt: turned ? 0.12 : 0 };
  }
  if (sh.stage === '150') return { z: 3.1 - 0.35 * jt / d, X: 0.7, face: true, mode: 'walk', tilt: 0.1 };
  if (sh.stage === 'closer') return { z: 1.95 - 0.12 * jt / d, X: 0.3, face: true, mode: 'walk', tilt: 0.16 };
  if (sh.stage === 'run') {
    const k = sh.cover ? 1 : jt / d;
    return { z: sh.cover ? 1.42 : 1.75 - 0.3 * k, X: 0.1, face: true, mode: 'run', tilt: 0.2 };
  }
  return null;
}
function drawRear(t, o) {
  const tr = travel(t);
  ctx.fillStyle = '#020309'; ctx.fillRect(0, 0, 1000, BH);
  ctx.save(); ctx.clip(WIN);
  const g = ctx.createLinearGradient(0, 30, 0, 150); g.addColorStop(0, '#010207'); g.addColorStop(1, '#0d1838');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1000, 152);
  ctx.drawImage(A.trees, 0, 150 - 52, 1000, 54);
  ctx.fillStyle = '#03040a'; ctx.fillRect(0, 150, 1000, 160);
  ctx.fillStyle = '#0a0c15'; quadZ(PR, -5.3, 3.3, 0.9, 900); ctx.fill();
  const off = tr % 12;
  for (let k = 0; k < 40; k++) { const z0 = k * 12 + off - 10, z1 = z0 + 3; if (z1 < 0.9) continue; ctx.fillStyle = `rgba(230,220,210,${0.6 * clamp(1.4 - z0 / 18)})`; quadZ(PR, -1.82, -1.68, Math.max(0.9, z0), z1); ctx.fill(); }
  const objs = [];
  for (let k = 0; k < 14; k++) { const z = k * 40 + (tr % 40) - 37; if (z > 0.9) objs.push({ z, X: 4.1 }); const z2 = k * 40 + ((tr + 20) % 40) - 37; if (z2 > 0.9) objs.push({ z: z2, X: -6.6 }); }
  const fig = o.fig;
  if (fig) objs.push({ ...fig, isFig: true });
  objs.sort((a, b) => b.z - a.z);
  for (const ob of objs) {
    const [x, y] = PR(ob.X, ob.z), ppm = FR / ob.z;
    if (ob.isFig) {
      const red = clamp((4.8 - ob.z) / 3.4), lit = 0.42 + 0.58 * clamp((5.6 - ob.z) / 4);
      const h = (ob.mode === 'run' ? 3.4 : 3) * ppm;
      drawMonster(x, y, h, { mode: ob.mode, face: ob.face, lit, red, tilt: ob.tilt, ph: Math.floor(jerk(t, ob.mode === 'run' ? 7 : 4, 5) * (ob.mode === 'run' ? 7 : 4)), tw: jerk(t, 5) * 4 });
    } else {
      const h = ppm, w = Math.max(1, 0.12 * ppm), L = clamp(1.2 - ob.z / 14);
      ctx.fillStyle = css(mixA([20, 20, 26], [150, 120, 120], L)); ctx.fillRect(x - w / 2, y - h, w, h);
      ctx.fillStyle = `rgba(255,40,50,${0.2 + 0.6 * L})`; ctx.fillRect(x - w / 2, y - h * 0.9, w, h * 0.13);
    }
  }
  ctx.globalCompositeOperation = 'screen';
  const rg = ctx.createRadialGradient(500, 300, 10, 500, 300, 430); rg.addColorStop(0, 'rgba(255,30,40,0.4)'); rg.addColorStop(1, 'rgba(255,30,40,0)');
  ctx.fillStyle = rg; ctx.fillRect(0, 0, 1000, BH); ctx.globalCompositeOperation = 'source-over';
  if (o.flashFig) drawMonster(560, 250, 230, { mode: 'stand', face: true, lit: 0.9, red: 0.6, tilt: 0.2 });
  ctx.restore();
  ctx.strokeStyle = 'rgba(120,130,160,0.16)'; ctx.lineWidth = 3; ctx.stroke(WIN);
  ctx.fillStyle = '#05060b'; rr(250, 252, 150, 130, 26); ctx.fill(); rr(600, 252, 150, 130, 26); ctx.fill();
  ctx.fillStyle = '#04050a'; ctx.fillRect(0, 322, 1000, BH - 322);
  ctx.strokeStyle = 'rgba(255,60,70,0.12)'; ctx.lineWidth = 2; rr(250, 252, 150, 130, 26); ctx.stroke(); rr(600, 252, 150, 130, 26); ctx.stroke();
}
function drawRearScare(t, o) {
  ctx.fillStyle = '#020207'; ctx.fillRect(0, 0, 1000, BH);
  ctx.save(); ctx.clip(WIN);
  ctx.fillStyle = '#060a18'; ctx.fillRect(0, 0, 1000, BH);
  const rg = ctx.createRadialGradient(500, 300, 10, 500, 300, 460); rg.addColorStop(0, 'rgba(255,30,40,0.45)'); rg.addColorStop(1, 'rgba(255,30,40,0)');
  ctx.fillStyle = rg; ctx.fillRect(0, 0, 1000, BH);
  ctx.restore();
  const tw = jerk(t, 6, 9), twist = (hash(Math.floor(tw * 6), 2) - 0.5) * 0.08;
  const wax = shade('#c4c3bc', 0.95, 0.2), rag = shade('#1d1d25', 0.9, 0.15);
  ctx.fillStyle = rag; ctx.beginPath(); ctx.moveTo(470, 318); ctx.quadraticCurveTo(400, 322, 360, 352); ctx.lineTo(320, BH); ctx.lineTo(720, BH);
  ctx.lineTo(680, 352); ctx.quadraticCurveTo(640, 322, 570, 318); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = shade('#0f0f14', 1); ctx.lineWidth = 3; for (let i = 0; i < 7; i++) line(370 + i * 48, 345, 360 + i * 52, BH);
  ctx.fillStyle = wax; poly([[478, 318], [520, 352], [562, 318]]); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = shade('#77766f', 1); ctx.lineWidth = 3; line(470, 326, 512, 340); line(570, 326, 528, 340);
  stroke([[513, 322], [522, 240]], 30, wax);
  ctx.strokeStyle = shade('#77766f', 1); ctx.lineWidth = 2; line(508, 300, 526, 290); line(508, 280, 526, 270);
  drawMonsterHead(520, 172, 0.98, 0.34 + twist, { face: true, lit: 0.95, red: 0.2 });
  ctx.save(); ctx.globalCompositeOperation = 'screen';
  const side = ctx.createLinearGradient(700, 0, 380, 0); side.addColorStop(0, 'rgba(255,40,50,0.35)'); side.addColorStop(1, 'rgba(255,40,50,0)');
  ctx.fillStyle = side; ctx.fillRect(380, 40, 360, 300); ctx.restore();
  ctx.fillStyle = '#06070c'; rr(110, 300, 260, 160, 40); ctx.fill(); rr(630, 300, 260, 160, 40); ctx.fill();
  ctx.save(); ctx.translate(0, 0);
  for (const [hx0, sd] of [[300, -1], [700, 1]]) {
    stroke([[hx0 + sd * 90, 262], [hx0 + sd * 30, 296]], 12, wax);
    ctx.save(); ctx.translate(hx0, 300); ctx.scale(2.0, 2.0); fingers(0, 0, Math.PI / 2 - sd * 0.25, 46, wax, sd * 3, tw * 4); ctx.restore();
  }
  ctx.restore();
}
function drawMirror(t, o) {
  ctx.save(); ctx.translate(MX, MY); ctx.rotate(MROT);
  ctx.fillStyle = '#07080c'; shadow('rgba(0,0,0,0.6)', 20, 6); rr(-MW / 2, -MH / 2, MW, MH, 36); ctx.fill(); noShadow();
  ctx.strokeStyle = '#1d2029'; ctx.lineWidth = 3; ctx.stroke();
  ctx.save(); rr(-GW / 2, -GH / 2, GW, GH, 28); ctx.clip();
  ctx.translate(-GW / 2, -GH / 2); ctx.scale(BK, BK);
  (o.scare ? drawRearScare : drawRear)(t, o);
  ctx.restore();
  ctx.save(); rr(-GW / 2, -GH / 2, GW, GH, 28); ctx.clip();
  const sg = ctx.createLinearGradient(-GW / 2, -GH / 2, GW / 2, GH / 2);
  sg.addColorStop(0, 'rgba(255,255,255,0.08)'); sg.addColorStop(0.4, 'rgba(255,255,255,0)'); sg.addColorStop(0.55, 'rgba(255,255,255,0.03)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sg; ctx.fillRect(-GW / 2, -GH / 2, GW, GH); ctx.restore();
  if (o.cover > 0) drawHand(lerp(-30, 6, eOut(o.cover)), lerp(330, 34, eOut(o.cover)), 0.95, lerp(0.35, -0.08, eOut(o.cover)));
  ctx.restore();
}
/* camera that zooms from the POV into the mirror (u: 0 -> 1) */
function mirrorCam(u, z = 1) {
  const Z = lerp(1, 2.62 * z, u);
  ctx.translate(lerp(MX, 540, u), lerp(MY, 905, u)); ctx.scale(Z, Z); ctx.rotate(-MROT * u); ctx.translate(-MX, -MY);
}
function boxToScreen(bx, by, z = 1) { const Z = 2.62 * z; return [540 + Z * (-GW / 2 + bx * BK), 905 + Z * (-GH / 2 + by * BK)]; }

/* ---------------- shots ---------------- */
function shotPOV(t, sh) {
  const lt = t - sh.t0;
  const rush = sh.rush ? clamp(lt / 1.2) : 0;
  const sx = rush * 5 * Math.sin(t * 71), sy = rush * 4 * Math.cos(t * 59) + Math.sin(t * 1.3) * 3;
  ctx.save(); ctx.translate(sx, sy);
  drawRoad(t, { figZ: sh.fig === 'ahead' ? 66 - 4.2 * t : null });
  drawCabinFrame();
  drawMirror(t, { fig: null, cover: sh.covered ? 1 : 0 });
  ctx.restore();
  if (rush > 0) {   // speed streaks
    ctx.save(); ctx.globalAlpha = 0.25 * rush; ctx.strokeStyle = '#ffe39a'; ctx.lineWidth = 2;
    for (let i = 0; i < 18; i++) { const a = (0.08 + hash(i, 4) * 0.84) * Math.PI, r0 = 200 + ((t * 900 + hash(i, 5) * 900) % 700); line(540 + Math.cos(a) * r0, 760 + Math.sin(a) * r0 * 0.6, 540 + Math.cos(a) * (r0 + 90), 760 + Math.sin(a) * (r0 + 90) * 0.6); }
    ctx.restore();
  }
}
function shotMirror(t, sh) {
  const lt = t - sh.t0, d = sh.t1 - sh.t0;
  const u = sh.zoomIn ? eInOut(clamp(lt / 0.3)) : 1;
  const push = 1 + 0.06 * lt / Math.max(d, 1);
  const fig = figureInMirror(t, sh);
  let punch = 1, pc = null;
  if (sh.turn && t >= sh.turn) { punch = lerp(1, 3.6, eOut(clamp((t - sh.turn) / 0.22))); }
  if (sh.stage === '150' || sh.stage === 'closer') punch = 1 + 0.12 * eOut(clamp(lt / 0.25));
  if (fig && punch > 1) { const [bx, by] = PR(fig.X, fig.z); pc = boxToScreen(bx, by - FR * 3 / fig.z * (sh.turn && t >= sh.turn ? 0.9 : 0.7), push); }
  ctx.save();
  if (pc) { ctx.translate(pc[0], pc[1]); ctx.scale(punch, punch); ctx.translate(-pc[0], -pc[1]); }
  mirrorCam(u, push);
  drawRoad(t, { figZ: null }); drawCabinFrame();
  ctx.restore();
  ctx.fillStyle = `rgba(0,0,0,${0.55 * u})`; ctx.fillRect(0, 0, W, H);
  ctx.save();
  if (pc) { ctx.translate(pc[0], pc[1]); ctx.scale(punch, punch); ctx.translate(-pc[0], -pc[1]); }
  mirrorCam(u, push);
  const cover = sh.cover ? clamp((t - sh.cover) / 0.55) : 0;
  const flash = sh.flash && t >= sh.flash && t < sh.flash + 0.1;
  drawMirror(t, { fig, cover, flashFig: flash });
  ctx.restore();
}
function shotProfile(t, sh) {
  const lt = t - sh.t0, tr = travel(t);
  ctx.fillStyle = '#020309'; ctx.fillRect(0, 0, W, H);
  ctx.save(); poly([[60, 470], [1080, 440], [1080, 1030], [40, 1060]]); ctx.closePath(); ctx.clip();
  const g = ctx.createLinearGradient(0, 440, 0, 1060); g.addColorStop(0, '#02040c'); g.addColorStop(0.55, '#0c1736'); g.addColorStop(1, '#03050c');
  ctx.fillStyle = g; ctx.fillRect(0, 400, W, 700);
  ctx.drawImage(A.trees, -((tr * 6) % W), 760, W, 120); ctx.drawImage(A.trees, W - ((tr * 6) % W), 760, W, 120);
  for (let k = 0; k < 8; k++) { const x = ((k * 330 + tr * 38) % 2400) - 300; ctx.fillStyle = 'rgba(200,196,186,0.55)'; ctx.fillRect(x, 860, 12, 120); ctx.fillStyle = 'rgba(255,40,50,0.7)'; ctx.fillRect(x, 870, 12, 16); }
  ctx.restore();
  ctx.fillStyle = '#05060c'; poly([[0, 1060], [1080, 1030], [1080, H], [0, H]]); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(95,212,255,0.12)'; ctx.lineWidth = 3; line(0, 1062, 1080, 1032);
  ctx.fillStyle = '#030409'; poly([[0, 0], [1080, 0], [1080, 440], [60, 470], [0, 470]]); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#04050a'; rr(820, 380, 300, 1100, 60); ctx.fill();
  const z = 1 + 0.05 * eOut(clamp(lt / 3));
  ctx.save(); ctx.translate(560, 900); ctx.scale(z, z); ctx.translate(-560, -900);
  drawHeroProfile(600, 820, 2.25, t, { blink: (lt % 3.1) > 2.95 ? 1 : 0 });
  ctx.strokeStyle = '#0a0c12'; ctx.lineWidth = 34; ell(130, 1210, 50, 270, 0.18); ctx.stroke();
  ctx.restore();
  const dg = ctx.createRadialGradient(100, 1250, 20, 100, 1250, 500); dg.addColorStop(0, 'rgba(95,212,255,0.25)'); dg.addColorStop(1, 'rgba(95,212,255,0)');
  ctx.fillStyle = dg; ctx.fillRect(0, 800, 700, 900);
}
function shotSide(t, sh) {
  const lt = t - sh.t0, d = sh.t1 - sh.t0;
  const armsP = eInOut(inv(E.s2_arms - 0.2, E.s2_arms + 0.9, t));
  const Z = lerp(1, 1.55, armsP), fx = 640, fy = 1080;
  ctx.save(); ctx.translate(fx, lerp(fy - 120, 1000, armsP)); ctx.scale(Z, Z); ctx.translate(-fx, -(fy - 120));
  let g = ctx.createLinearGradient(0, 0, 0, 1000); g.addColorStop(0, '#010207'); g.addColorStop(1, '#0e1a3c');
  ctx.fillStyle = g; ctx.fillRect(-200, -200, W + 400, 1210);
  ctx.drawImage(A.stars, -200, 0, W + 400, 800);
  ctx.drawImage(A.trees, -200, 860, W + 400, 160);
  ctx.fillStyle = '#04050b'; ctx.fillRect(-200, 1008, W + 400, 80);
  ctx.fillStyle = '#0a0d17'; ctx.fillRect(-200, 1088, W + 400, 150);
  ctx.fillStyle = '#05060c'; ctx.fillRect(-200, 1238, W + 400, 700);
  ctx.fillStyle = 'rgba(236,232,214,0.25)'; for (let x = -200; x < W + 200; x += 140) ctx.fillRect(x, 1160, 70, 5);
  const carX = lerp(1500, -900, inv(sh.t0 + 0.15, sh.t0 + 1.25, t));
  const beam = clamp(1 - Math.abs(carX - 260 - fx) / 520), tail = clamp(1 - Math.abs(carX + 330 - fx) / 700) * (carX < fx ? 1 : 0);
  for (let i = 0; i < 9; i++) {
    const x = -140 + i * 170, L = clamp(1 - Math.abs(carX - 200 - x) / 400);
    ctx.fillStyle = css(mixA([40, 42, 50], [235, 232, 220], L)); ctx.fillRect(x, 950, 16, 70);
    ctx.fillStyle = `rgba(255,40,50,${0.3 + 0.7 * L})`; ctx.fillRect(x, 958, 16, 10);
  }
  ctx.fillStyle = css(mixA([40, 42, 50], [210, 208, 200], beam)); ctx.fillRect(820, 880, 10, 140); rr(785, 840, 80, 60, 6); ctx.fill();
  const lit = 0.42 + 0.58 * Math.max(beam, tail * 0.5), red = tail * 0.7;
  drawMonster(fx, 1018, 300, { lit, red, tw: jerk(t, 5, 2) * 3, ph: Math.floor(jerk(t, 3) * 3) });
  ctx.save(); ctx.translate(carX, 1150);
  ctx.globalCompositeOperation = 'screen';
  const bgr = ctx.createLinearGradient(-260, 0, -900, 0); bgr.addColorStop(0, 'rgba(255,226,150,0.55)'); bgr.addColorStop(1, 'rgba(255,226,150,0)');
  ctx.fillStyle = bgr; poly([[-250, -30], [-1000, -170], [-1000, 90], [-250, 20]]); ctx.closePath(); ctx.fill();
  const tl = ctx.createRadialGradient(330, -10, 5, 330, -10, 260); tl.addColorStop(0, 'rgba(255,30,40,0.6)'); tl.addColorStop(1, 'rgba(255,30,40,0)');
  ctx.fillStyle = tl; ctx.fillRect(80, -260, 520, 520);
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#07080e'; poly([[-260, 40], [-250, -40], [-120, -60], [-60, -140], [190, -145], [270, -60], [330, -50], [335, 40]]); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#10131d'; poly([[-40, -128], [180, -132], [240, -66], [-90, -62]]); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#020204'; dot(-160, 40, 46); dot(220, 40, 46);
  ctx.fillStyle = '#ffe9b0'; rr(-262, -36, 20, 22, 6); ctx.fill(); ctx.fillStyle = '#ff2a3a'; rr(322, -40, 14, 22, 4); ctx.fill();
  ctx.restore();
  ctx.restore();
}
function shotFace(t, sh) {
  const lt = t - sh.t0;
  ctx.fillStyle = '#020309'; ctx.fillRect(0, 0, W, H);
  const wg = ctx.createLinearGradient(0, 300, 0, 1300); wg.addColorStop(0, '#03050d'); wg.addColorStop(1, '#0a1430');
  ctx.fillStyle = wg; poly([[0, 330], [260, 300], [200, 1300], [0, 1320]]); ctx.closePath(); ctx.fill();
  for (let k = 0; k < 3; k++) { const y = ((t * 1400 + k * 500) % 1100) + 300; ctx.fillStyle = 'rgba(200,196,186,0.18)'; ctx.fillRect(40, y, 120, 6); }
  ctx.fillStyle = '#05060b'; rr(700, 160, 520, 1400, 80); ctx.fill();
  const push = 1 + 0.2 * eOut(clamp(lt / 0.35)) + 0.03 * lt;
  let gx = 0, gy = 0, fear = sh.fear || 0, blink = 0, mouth;
  if (sh.look && t >= sh.look) { const k = eOut(clamp((t - sh.look) / 0.18)); gx = 0.8 * k; gy = -0.7 * k; }
  if (sh.dart) { const k = Math.floor(lt / 0.33); const m = hash(k, 7) > 0.45; gx = m ? 0.8 : -0.1; gy = m ? -0.7 : 0.05; fear = 0.65 + 0.1 * Math.sin(t * 9); }
  if (sh.exhale) { const k = inv(sh.exhale, sh.exhale + 0.35, t); blink = 0.62 * eOut(k); mouth = 0.35 * Math.sin(Math.PI * inv(sh.exhale, sh.exhale + 0.9, t)); fear = lerp(0.35, 0.05, k); }
  else if ((lt % 2.4) > 2.25) blink = 1;
  if (sh.exhale) {
    const hint = clamp((t - (sh.t1 - 1.1)) / 0.6) * 0.2;
    if (hint > 0) {
      ctx.save(); ctx.globalAlpha = hint; ctx.fillStyle = '#000'; ell(905, 640, 9, 8); ctx.fill(); ell(955, 646, 9, 8); ctx.fill();
      ctx.strokeStyle = '#c9c6bb'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(870, 700); ctx.quadraticCurveTo(930, 740, 992, 704); ctx.stroke(); ctx.restore();
    }
  }
  ctx.save(); ctx.translate(540, 900); ctx.scale(push, push); ctx.translate(-540, -900);
  drawHeroFace(540, 860, 1.42, t, { fear, gx, gy, blink, mouth, redRim: sh.dart ? 0.6 : 0 });
  ctx.restore();
}
function shotScare(t, sh) {
  const lt = t - sh.t0;
  const u = eOut(clamp(lt / 0.1));
  const sk = Math.exp(-lt * 3) * 26;
  ctx.save(); ctx.translate(Math.sin(t * 93) * sk, Math.cos(t * 81) * sk);
  ctx.save(); mirrorCam(u, lerp(1, 1.5, u)); drawRoad(t, { figZ: null }); drawCabinFrame(); ctx.restore();
  ctx.fillStyle = `rgba(0,0,0,${0.6 * u})`; ctx.fillRect(0, 0, W, H);
  const fc = boxToScreen(520, 168, 1.5), punch = 1 + 0.25 * eOut(clamp(lt / 0.5)) + 0.04 * lt;
  ctx.save(); ctx.translate(fc[0], fc[1]); ctx.scale(punch, punch); ctx.translate(-fc[0], -fc[1]);
  mirrorCam(u, lerp(1, 1.5, u));
  drawMirror(t, { scare: true });
  ctx.restore(); ctx.restore();
  if (lt < 0.07) { ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillRect(0, 0, W, H); }
  else if (Math.floor(lt * 15) % 4 === 1 && lt < 0.8) { ctx.fillStyle = 'rgba(255,20,30,0.25)'; ctx.fillRect(0, 0, W, H); }
}
function shotEndcard(t, sh) {
  const lt = t - sh.t0;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  const a = clamp(lt / 0.25);
  ctx.save(); ctx.globalAlpha = a;
  ctx.font = `900 84px ${FH}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.letterSpacing = '1px';
  shadow('rgba(255,38,56,0.55)', 30); ctx.fillStyle = '#f4f4f4'; ctx.fillText('Не смотри', 540, 860); ctx.fillText('в зеркало', 540, 956); noShadow();
  ctx.fillStyle = C.red; ctx.fillRect(540 - 180 * eOut(clamp((lt - 0.2) / 0.4)), 1024, 360 * eOut(clamp((lt - 0.2) / 0.4)), 6);
  ctx.globalAlpha = a * clamp((lt - 0.45) / 0.3);
  label(540, 1090, 'Часть 2: что было дальше', 36, 'rgba(255,255,255,0.7)', 'center', 700);
  ctx.restore();
}
const SHOTS = { pov: shotPOV, mirror: shotMirror, profile: shotProfile, side: shotSide, face: shotFace, scare: shotScare, endcard: shotEndcard, black: () => { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); } };

/* ---------------- UI ---------------- */
const lastBeat = t => { const b = TL.beats; let lo = 0, hi = b.length - 1, k = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (b[m] <= t) { k = m; lo = m + 1; } else hi = m - 1; } return k; };
const gss = (x, w) => Math.exp(-(x * x) / (2 * w * w));
function ecg(t) {
  if (t >= E.scare) return Math.sin(t * 40) * 0.5 * Math.sin(t * 7.3) + (hash(Math.floor(t * 30), 3) - 0.5) * 0.9;
  const k = lastBeat(t + 0.3); let v = 0;
  for (let i = Math.max(0, k - 3); i <= k; i++) {
    const d = t - TL.beats[i]; if (d < -0.3 || d > 0.6) continue;
    v += 0.13 * gss(d + 0.17, 0.022) - 0.13 * gss(d + 0.035, 0.009) + gss(d, 0.011) - 0.3 * gss(d - 0.03, 0.011) + 0.28 * gss(d - 0.24, 0.045);
  }
  return v + 0.015 * Math.sin(t * 53);
}
const pulseCol = p => (p < 96 ? C.green : p < 130 ? C.amber : C.red);
function drawHeart(x, y, s, col) { ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, 12); ctx.bezierCurveTo(-26, -6, -14, -26, 0, -12); ctx.bezierCurveTo(14, -26, 26, -6, 0, 12); ctx.fill(); ctx.restore(); }
function drawHUD(t) {
  const scare = t >= E.scare, pulse = scare ? 190 : Math.round(kf(TL.pulse, t)), pc = scare ? C.red : pulseCol(pulse);
  const spd = Math.round(kf(TL.speed, t)), dist = step(TL.dist, t);
  const x0 = 50, y0 = 1416, w = 980, h = 200;
  ctx.save();
  ctx.fillStyle = 'rgba(3,5,12,0.74)'; rr(x0, y0, w, h, 26); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 2; ctx.stroke();
  const r1 = y0 + 50;
  ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 3; circle(x0 + 46, r1, 15); ctx.stroke(); line(x0 + 46, r1, x0 + 46, r1 - 9); line(x0 + 46, r1, x0 + 53, r1 + 3);
  const colon = Math.floor(t * 2) % 2 === 0 ? ':' : ' ';
  label(x0 + 74, r1 + 2, '02' + colon + '47', 42, '#fff', 'left', 700, FM);
  label(x0 + 350, r1 + 2, String(spd), 42, spd > 100 ? C.amber : '#fff', 'right', 700, FM);
  label(x0 + 360, r1 + 6, 'км/ч', 24, 'rgba(255,255,255,0.55)', 'left', 700);
  const kb = lastBeat(t), since = kb >= 0 ? t - TL.beats[kb] : 9;
  drawHeart(x0 + 600, r1, 1.3 * (1 + 0.3 * Math.exp(-since * 9)), pc);
  label(x0 + 640, r1 + 2, String(pulse), 42, pc, 'left', 700, FM);
  label(x0 + 640 + (pulse >= 100 ? 82 : 56), r1 + 6, 'уд/мин', 24, 'rgba(255,255,255,0.55)', 'left', 700);
  // ECG
  const ex0 = x0 + 30, ex1 = x0 + 560, yc = y0 + 140, span = 2.4;
  ctx.beginPath();
  for (let i = 0; i <= 220; i++) { const tt = t - span + span * i / 220, x = ex0 + (ex1 - ex0) * i / 220, y = yc - ecg(tt) * 34; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
  const gr = ctx.createLinearGradient(ex0, 0, ex1, 0); gr.addColorStop(0, rgba(pc, 0)); gr.addColorStop(0.3, rgba(pc, 0.85)); gr.addColorStop(1, rgba(pc, 1));
  ctx.strokeStyle = gr; ctx.lineJoin = 'round'; ctx.globalAlpha = 0.3; ctx.lineWidth = 11; ctx.stroke(); ctx.globalAlpha = 1; ctx.lineWidth = 4; ctx.stroke();
  ctx.fillStyle = '#fff'; shadow(pc, 20); dot(ex1, yc - ecg(t) * 34, 6); noShadow();
  // distance
  const bx = x0 + 590, by = y0 + 98, bw = 360, bh = 86;
  const changed = TL.dist.reduce((a, [k]) => (t >= k ? k : a), 0), flash = clamp(1 - (t - changed) / 0.5);
  ctx.fillStyle = rgba(C.red, 0.1 + 0.25 * flash); rr(bx, by, bw, bh, 14); ctx.fill();
  ctx.strokeStyle = rgba(C.red, dist === null ? 0.35 : 0.9); ctx.lineWidth = 3; ctx.stroke();
  label(bx + 18, by + 22, 'РАССТОЯНИЕ', 21, rgba(C.red, 0.9), 'left', 800);
  let txt = dist === null ? '— м' : dist === -1 ? (Math.floor(t * 12) % 3 ? '?? м' : '6? м') : dist + ' м';
  ctx.save(); ctx.translate(bx + bw - 22, by + 56); const ps = 1 + 0.25 * eOut(flash) * (dist !== null ? 1 : 0); ctx.scale(ps, ps);
  shadow(rgba(C.red, 0.8), 18); label(0, 0, txt, 46, dist === null ? rgba(C.red, 0.45) : C.red, 'right', 800, FM); noShadow(); ctx.restore();
  ctx.restore();
}
function drawTitle(t, sc) {
  if (!sc.title) return;
  const lt = t - sc.start;
  ctx.save();
  const p = clamp(t / TL.scenes.find(s => s.id === 's7').start);
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; rr(90, 300, 900, 8, 4); ctx.fill();
  ctx.fillStyle = '#fff'; rr(90, 300, Math.max(8, 900 * p), 8, 4); ctx.fill();
  ctx.fillStyle = C.red; dot(90 + 900 * p, 304, 8);
  ctx.font = `900 58px ${FH}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.letterSpacing = '2px';
  const g = lt < 0.18 ? (hash(Math.floor(t * 30), 1) - 0.5) * 30 : 0;
  shadow('rgba(0,0,0,0.8)', 18, 3);
  if (g) { ctx.fillStyle = rgba(C.red, 0.8); ctx.fillText(sc.title, 540 + g, 250); ctx.fillStyle = rgba(C.dash, 0.7); ctx.fillText(sc.title, 540 - g, 252); }
  ctx.fillStyle = '#fff'; ctx.fillText(sc.title, 540, 250); noShadow();
  ctx.restore();
}
function drawCaptions(t) {
  const c = TL.captions.find(c => t >= c.s && t < c.e);
  if (!c) return;
  const fs = 68, gap = 20, y = 1318;
  ctx.save(); ctx.font = `900 ${fs}px ${FH}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.letterSpacing = '0px';
  const ws = c.words.map(w => ({ w, width: ctx.measureText(w.w).width }));
  const total = ws.reduce((a, it) => a + it.width, 0) + gap * (ws.length - 1);
  const sc = total > 960 ? 960 / total : 1, pop = eBack(clamp((t - c.s) / 0.14));
  ctx.translate(540, y); ctx.scale(sc * lerp(0.88, 1, pop), sc * lerp(0.88, 1, pop)); ctx.translate(-540, -y);
  let x = 540 - total / 2;
  const cur = c.words.filter(w => t >= w.s - 0.03).pop();
  for (const it of ws) {
    ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,0.92)'; ctx.lineWidth = 14; shadow('rgba(0,0,0,0.6)', 18, 4);
    ctx.strokeText(it.w.w, x, y); noShadow();
    ctx.fillStyle = it.w === cur ? C.red : '#fff'; ctx.fillText(it.w.w, x, y);
    x += it.width + gap;
  }
  ctx.restore();
}

/* ---------------- post effects ---------------- */
function glitch(t, amt) {
  const g = A.snap.getContext('2d'); g.clearRect(0, 0, W, H); g.drawImage(cv, 0, 0);
  const r = rng(Math.floor(t * 30) * 31 + 7), n = 6 + Math.floor(amt * 10);
  for (let i = 0; i < n; i++) {
    const y = r() * H, h = 8 + r() * 90 * amt, dx = (r() - 0.5) * 160 * amt;
    ctx.drawImage(A.snap, 0, y, W, h, dx, y, W, h);
  }
  ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = 0.45 * clamp(amt);
  const off = 8 + 16 * amt;
  ctx.drawImage(A.snap, off, 0); ctx.restore();
  ctx.save(); ctx.globalAlpha = 0.25 * clamp(amt); ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = rgba(C.red, 0.5); for (let i = 0; i < 3; i++) ctx.fillRect(0, r() * H, W, 3 + r() * 10);
  ctx.fillStyle = rgba(C.dash, 0.4); for (let i = 0; i < 3; i++) ctx.fillRect(0, r() * H, W, 2 + r() * 8);
  ctx.restore();
}
function draw(t) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; noShadow(); ctx.letterSpacing = '0px';
  const sc = sceneAt(t), sh = shotAt(t);
  SHOTS[sh.type](t, sh);
  if (sh.type === 'black' || sh.type === 'endcard') return;
  ctx.drawImage(A.vig, 0, 0);
  ctx.save(); ctx.globalCompositeOperation = 'overlay'; ctx.globalAlpha = 0.1; ctx.drawImage(A.grain[Math.floor(t * 30) % 3], 0, 0, W, H); ctx.restore();
  if (sh.type !== 'scare') { drawTitle(t, sc); drawCaptions(t); }
  drawHUD(t);
  let amt = 0;
  for (const g of TL.glitches) if (t >= g.t && t < g.t + g.d) amt = Math.max(amt, g.a * (1 - (t - g.t) / g.d * 0.6) * (0.6 + 0.8 * hash(Math.floor(t * 30), 11)));
  if (amt > 0.05) glitch(t, amt);
}

window.init = async (tl) => {
  TL = tl; E = tl.events;
  for (const s of tl.scenes) SC[s.id] = s;
  for (const f of [`900 80px ${FH}`, `800 40px ${FH}`, `700 40px ${FM}`]) { try { await document.fonts.load(f, 'АБВ'); } catch (e) {} }
  const dt = 1 / 240; let d = 0; ROAD = [0];
  for (let t = dt; t <= tl.duration + 1; t += dt) { d += kf(tl.speed, t) / 3.6 * dt; ROAD.push(d); }
  A.stars = makeStars(); A.trees = makeTrees(); A.vig = makeVignette(); A.snap = mk(W, H);
  A.grain = [makeGrain(3), makeGrain(4), makeGrain(5)];
  return { shots: tl.shots.length, captions: tl.captions.length };
};
window.renderFrame = (t, type = 'image/jpeg', q = 0.94) => { draw(t); return cv.toDataURL(type, q); };
