'use strict';
/* Frame renderer for the "space without a suit" short.
   Every frame is a pure function of time t (seconds), so rendering is deterministic.
   Driven by render.js through window.init(timeline) and window.renderFrame(t). */

const W = 1080, H = 1920;
const cv = document.getElementById('c');
const ctx = cv.getContext('2d');
const FH = '"Inter Display","Inter",sans-serif';
const FM = '"JetBrains Mono",monospace';
const C = { red: '#ff3a4c', amber: '#ffb12b', cyan: '#72e4ff', green: '#3ee38a', yellow: '#ffd43b', cream: '#efe2c4' };
const SKIN = '#e8b08a', SHIRT = '#34425e', PANTS = '#1e2638', SHOE = '#0d0f14', HAIR = '#2b1d16', RIM = '#a8ecff';

let TL, WORDS, CHUNKS, EV, SC = {}, A = {}, HEADFS = {}, SHAKES = [], T = {};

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
  for (let i = 1; i < arr.length; i++) {
    if (t <= arr[i][0]) { const [t0, v0] = arr[i - 1], [t1, v1] = arr[i]; return lerp(v0, v1, (t - t0) / ((t1 - t0) || 1)); }
  }
  return arr[arr.length - 1][1];
}
function rgba(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; }
function mix(h1, h2, t) {
  const a = parseInt(h1.slice(1), 16), b = parseInt(h2.slice(1), 16);
  const c = s => Math.round(lerp((a >> s) & 255, (b >> s) & 255, clamp(t)));
  return `rgb(${c(16)},${c(8)},${c(0)})`;
}
function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function wordT(scene, sub, which = 's') {
  for (const w of WORDS) if (w.scene === scene && w.w.toLowerCase().includes(sub)) return w[which];
  throw new Error('word not found: ' + scene + ' ' + sub);
}
function line(x1, y1, x2, y2) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
function seg(x1, y1, x2, y2, w, col) { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round'; line(x1, y1, x2, y2); }
function circle(x, y, r) { ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2); }
function dot(x, y, r) { circle(x, y, r); ctx.fill(); }
function ell(x, y, rx, ry, rot = 0) { ctx.beginPath(); ctx.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), rot, 0, Math.PI * 2); }
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function noShadow() { ctx.shadowBlur = 0; ctx.shadowColor = 'transparent'; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0; }
function shadow(col, blur, oy = 0) { ctx.shadowColor = col; ctx.shadowBlur = blur; ctx.shadowOffsetY = oy; }
const sceneAt = t => TL.scenes.find(s => t < s.end) || TL.scenes[TL.scenes.length - 1];

/* ---------------- assets ---------------- */
function makeStars(w, h, n, seed, big) {
  const c = mk(w, h), g = c.getContext('2d'), r = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, tint = r();
    const col = tint < 0.15 ? '255,214,170' : tint < 0.35 ? '170,205,255' : '255,255,255';
    if (big) {
      const s = 1.1 + r() * 1.7;
      const gr = g.createRadialGradient(x, y, 0, x, y, s * 6);
      gr.addColorStop(0, `rgba(${col},0.9)`); gr.addColorStop(0.2, `rgba(${col},0.3)`); gr.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = gr; g.fillRect(x - s * 6, y - s * 6, s * 12, s * 12);
      g.fillStyle = `rgba(${col},1)`; g.beginPath(); g.arc(x, y, s * 0.7, 0, 7); g.fill();
    } else {
      const s = 0.4 + Math.pow(r(), 3) * 1.4;
      g.fillStyle = `rgba(${col},${0.25 + r() * 0.7})`; g.beginPath(); g.arc(x, y, s, 0, 7); g.fill();
    }
  }
  return c;
}
function makeNebula() {
  const c = mk(W, H), g = c.getContext('2d');
  const blobs = [[160, 520, 780, '91,42,134', 0.42], [930, 1330, 820, '14,90,115', 0.36], [620, 900, 950, '25,40,110', 0.3],
    [880, 260, 540, '122,31,92', 0.24], [280, 1620, 620, '60,30,110', 0.26]];
  for (const [x, y, r, col, a] of blobs) {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(0.5, `rgba(${col},${a * 0.4})`); gr.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
  }
  const r = rng(7);
  for (let i = 0; i < 6000; i++) { g.fillStyle = `rgba(255,255,255,${r() * 0.05})`; g.fillRect(r() * W, r() * H, 1.5, 1.5); }
  return c;
}
function makeGrain(seed) {
  const c = mk(W / 2, H / 2), g = c.getContext('2d'), im = g.createImageData(c.width, c.height), r = rng(seed);
  for (let i = 0; i < im.data.length; i += 4) { const v = (r() * 255) | 0; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; }
  g.putImageData(im, 0, 0); return c;
}
function makeVignette() {
  const c = mk(W, H), g = c.getContext('2d');
  const gr = g.createRadialGradient(W / 2, H * 0.47, H * 0.22, W / 2, H * 0.47, H * 0.78);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.78)');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  const tg = g.createLinearGradient(0, 0, 0, 640); tg.addColorStop(0, 'rgba(0,0,0,0.6)'); tg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = tg; g.fillRect(0, 0, W, 640);
  const bg = g.createLinearGradient(0, 1240, 0, H); bg.addColorStop(0, 'rgba(0,0,0,0)'); bg.addColorStop(1, 'rgba(0,0,0,0.6)');
  g.fillStyle = bg; g.fillRect(0, 1240, W, H - 1240);
  return c;
}
function makeEarth() {
  const c = mk(W + 240, H), g = c.getContext('2d'), ex = 240, ey = 2720, R = 1400;
  const ag = g.createRadialGradient(ex, ey, R * 0.985, ex, ey, R * 1.08);
  ag.addColorStop(0, 'rgba(140,210,255,0.95)'); ag.addColorStop(0.2, 'rgba(80,160,255,0.45)'); ag.addColorStop(1, 'rgba(40,90,255,0)');
  g.fillStyle = ag; g.beginPath(); g.arc(ex, ey, R * 1.08, 0, 7); g.fill();
  g.save(); g.beginPath(); g.arc(ex, ey, R, 0, 7); g.clip();
  const og = g.createRadialGradient(ex + 420, ey - R + 60, 40, ex, ey, R);
  og.addColorStop(0, '#4b9be0'); og.addColorStop(0.3, '#1d5fa6'); og.addColorStop(1, '#061633');
  g.fillStyle = og; g.fillRect(0, 0, W + 240, H);
  const r = rng(11);
  g.filter = 'blur(14px)';
  for (let i = 0; i < 16; i++) {
    const x = r() * (W + 240), y = 1300 + r() * 650;
    g.fillStyle = `rgba(${(70 + r() * 30) | 0},${(95 + r() * 30) | 0},${(70 + r() * 20) | 0},0.35)`;
    g.beginPath(); g.ellipse(x, y, 60 + r() * 170, 22 + r() * 50, (r() - 0.5) * 0.5, 0, 7); g.fill();
  }
  g.filter = 'blur(5px)';
  for (let i = 0; i < 90; i++) {
    const x = r() * (W + 240), y = 1280 + r() * 700;
    g.fillStyle = `rgba(255,255,255,${0.1 + r() * 0.32})`;
    g.beginPath(); g.ellipse(x, y, 30 + r() * 160, 5 + r() * 18, (r() - 0.5) * 0.5, 0, 7); g.fill();
  }
  g.filter = 'none';
  const tg = g.createRadialGradient(ex, ey, R * 0.75, ex, ey, R);
  tg.addColorStop(0, 'rgba(0,0,12,0.55)'); tg.addColorStop(0.88, 'rgba(0,0,12,0)'); tg.addColorStop(1, 'rgba(170,220,255,0.45)');
  g.fillStyle = tg; g.fillRect(0, 0, W + 240, H);
  g.restore();
  return c;
}
function makeVenus() {
  const S = 1000, c = mk(S, S), g = c.getContext('2d'), R = 440, cx = S / 2, cy = S / 2, r = rng(23);
  const gg = g.createRadialGradient(cx, cy, R * 0.96, cx, cy, R * 1.12);
  gg.addColorStop(0, 'rgba(255,140,70,0.75)'); gg.addColorStop(1, 'rgba(255,80,30,0)');
  g.fillStyle = gg; g.fillRect(0, 0, S, S);
  g.save(); g.beginPath(); g.arc(cx, cy, R, 0, 7); g.clip();
  const bg = g.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R * 1.05);
  bg.addColorStop(0, '#ffbf78'); bg.addColorStop(0.45, '#e2672e'); bg.addColorStop(0.8, '#a22e15'); bg.addColorStop(1, '#4d0f07');
  g.fillStyle = bg; g.fillRect(0, 0, S, S);
  g.filter = 'blur(9px)';
  for (let i = 0; i < 90; i++) {
    const y0 = cy - R + r() * 2 * R, amp = 6 + r() * 26, fr = 0.006 + r() * 0.02, ph = r() * 7, bow = (y0 - cy) * 0.18;
    g.beginPath();
    for (let x = cx - R; x <= cx + R; x += 8) {
      const u = (x - cx) / R, y = y0 + Math.sin(x * fr + ph) * amp + (1 - Math.sqrt(Math.max(0, 1 - u * u))) * bow;
      x === cx - R ? g.moveTo(x, y) : g.lineTo(x, y);
    }
    g.strokeStyle = r() < 0.55 ? `rgba(255,225,170,${0.05 + r() * 0.1})` : `rgba(110,25,10,${0.06 + r() * 0.12})`;
    g.lineWidth = 8 + r() * 34; g.stroke();
  }
  g.filter = 'none';
  const sg = g.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.15, cx, cy, R * 1.12);
  sg.addColorStop(0, 'rgba(0,0,0,0)'); sg.addColorStop(0.6, 'rgba(0,0,0,0.12)'); sg.addColorStop(1, 'rgba(0,0,0,0.85)');
  g.fillStyle = sg; g.fillRect(0, 0, S, S);
  g.restore();
  g.strokeStyle = 'rgba(255,200,140,0.5)'; g.lineWidth = 5; g.beginPath(); g.arc(cx, cy, R - 2, Math.PI * 0.95, Math.PI * 1.65); g.stroke();
  return c;
}
function makeLungAssets() {
  const r = rng(5), alv = [];
  for (let i = 0; i < 170; i++) alv.push({ x: 300 + r() * 235, y: 770 + r() * 400, r: 7 + r() * 13 });
  const tree = [];
  (function br(x, y, a, len, w, d) {
    const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len; tree.push([x, y, x2, y2, w]);
    if (!d) return; const s = 0.33 + r() * 0.25;
    br(x2, y2, a - s, len * 0.74, w * 0.68, d - 1); br(x2, y2, a + s, len * 0.74, w * 0.68, d - 1);
  })(505, 845, Math.PI * 0.64, 72, 13, 5);
  const cracks = [];
  for (const [sx, sy, ang] of [[332, 905, 0.15], [318, 1060, -0.2], [420, 1150, -1.3], [455, 800, 1.9]]) {
    const pts = [[sx, sy]]; let x = sx, y = sy;
    for (let k = 0; k < 7; k++) { const a = ang + (r() - 0.5) * 1.3; x += Math.cos(a) * (14 + r() * 16); y += Math.sin(a) * (14 + r() * 16); pts.push([x, y]); }
    cracks.push(pts);
  }
  const air = [];
  for (let i = 0; i < 90; i++) air.push({ x: 330 + r() * 180, y: 820 + r() * 320, side: i % 2, d: r() * 0.5, ph: r() * 7 });
  return { alv, tree, cracks, air };
}
function makeBrain() {
  const p = new Path2D();
  p.moveTo(-140, 30);
  p.bezierCurveTo(-172, -20, -140, -95, -80, -110);
  p.bezierCurveTo(-40, -142, 30, -142, 72, -115);
  p.bezierCurveTo(132, -110, 172, -60, 160, 0);
  p.bezierCurveTo(170, 45, 140, 85, 95, 85);
  p.bezierCurveTo(85, 115, 40, 120, 20, 95);
  p.bezierCurveTo(-20, 105, -60, 95, -90, 80);
  p.bezierCurveTo(-130, 75, -150, 55, -140, 30);
  p.closePath();
  const r = rng(31), neurons = [], probe = mk(10, 10).getContext('2d');
  while (neurons.length < 34) {
    const x = -150 + r() * 310, y = -135 + r() * 245;
    if (probe.isPointInPath(p, x, y) && probe.isPointInPath(p, x + 14, y) && probe.isPointInPath(p, x - 14, y)) neurons.push({ x, y, k: r() });
  }
  const links = [];
  neurons.forEach((a, i) => neurons.forEach((b, j) => { if (j > i && Math.hypot(a.x - b.x, a.y - b.y) < 70) links.push([i, j]); }));
  const gyri = [];
  for (let i = 0; i < 9; i++) {
    const pts = [], y0 = -120 + i * 26, ph = r() * 6;
    for (let x = -170; x <= 170; x += 6) pts.push([x, y0 + Math.sin(x * 0.07 + ph) * 9 + Math.sin(x * 0.023 + i) * 14]);
    gyri.push(pts);
  }
  return { path: p, neurons, links, gyri };
}

/* ---------------- shared drawing ---------------- */
function drawSpace(t, o = {}) {
  const z = o.zoom || 1, dx = o.dx || 0, dy = o.dy || 0;
  ctx.fillStyle = '#03050c'; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.globalAlpha = o.nebula ?? 1;
  ctx.translate(W / 2, H / 2); ctx.scale(Math.max(1.04, z * 1.04), Math.max(1.04, z * 1.04));
  ctx.drawImage(A.nebula, -W / 2 + dx * 0.15 + Math.sin(t * 0.07) * 18, -H / 2 + dy * 0.15);
  ctx.restore();
  for (const [img, par, al] of [[A.starsFar, 0.35, 1], [A.starsNear, 0.8, 0.9 + 0.1 * Math.sin(t * 2.3)]]) {
    ctx.save(); ctx.globalAlpha = al; ctx.translate(W / 2, H / 2); ctx.scale(z, z);
    ctx.drawImage(img, -img.width / 2 + dx * par, -img.height / 2 + dy * par); ctx.restore();
  }
}
function drawEarth(dx = 0, dy = 0, alpha = 1) {
  ctx.save(); ctx.globalAlpha = alpha; ctx.drawImage(A.earth, dx - 120, dy); ctx.restore();
}
function drawHuman(x, y, s, rot, P = {}) {
  const t = P.t || 0, puff = P.puff || 0, limp = P.limp || 0, th = 1 + puff * 0.45;
  const sw = Math.sin(t * 1.3), sw2 = Math.sin(t * 1.05 + 1);
  const armUp = lerp(1.3 + 0.12 * sw, 0.62 + 0.06 * sw, limp), elb = lerp(0.42 + 0.12 * sw2, 0.22, limp);
  const legOut = lerp(0.2 + 0.05 * sw2, 0.1, limp), knee = lerp(0.35 + 0.1 * sw, 0.55, limp);
  const headTilt = lerp(0.06 * sw, 0.5, limp);
  const limb = (jx, jy, side, a1, a2, l1, l2) => {
    const ex = jx + side * Math.sin(a1) * l1, ey = jy + Math.cos(a1) * l1, a = a1 + a2;
    return [jx, jy, ex, ey, ex + side * Math.sin(a) * l2, ey + Math.cos(a) * l2];
  };
  const arms = [limb(-50, -158, -1, armUp, elb, 88, 80), limb(50, -158, 1, armUp * 0.9 + 0.08, elb * 1.15, 88, 80)];
  const legs = [limb(-26, 8, -1, legOut, -knee * 0.55, 112, 106), limb(26, 8, 1, legOut * 0.75, knee * 0.35, 112, 106)];
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
  const draw = rim => {
    const o = rim ? 8 : 0, col = c => (rim ? (P.rimCol || RIM) : c);
    for (const [jx, jy, ex, ey, hx, hy] of legs) {
      seg(jx, jy, ex, ey, 44 * th + o, col(PANTS)); seg(ex, ey, hx, hy, 36 * th + o, col(PANTS));
      seg(hx, hy, hx + (hx > 0 ? 12 : -12), hy + 8, 24 + o, col(SHOE));
    }
    const tw = 1 + puff * 0.32;
    ctx.fillStyle = col(SHIRT); ctx.strokeStyle = col(SHIRT); ctx.lineWidth = 30 + o; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(-48 * tw, -164); ctx.lineTo(48 * tw, -164); ctx.lineTo(38 * tw, 14); ctx.lineTo(-38 * tw, 14); ctx.closePath();
    ctx.fill(); ctx.stroke();
    if (!rim) { ctx.fillStyle = PANTS; rr(-50 * tw, -2, 100 * tw, 26, 10); ctx.fill(); }
    seg(0, -172, 0, -200, 26 * th + o, col(SKIN));
    for (const [jx, jy, ex, ey, hx, hy] of arms) {
      seg(jx, jy, ex, ey, 32 * th + o, col(SKIN)); seg(ex, ey, hx, hy, 27 * th + o, col(SKIN));
      if (!rim) seg(jx, jy, lerp(jx, ex, 0.5), lerp(jy, ey, 0.5), 38 * th, SHIRT);
      ctx.fillStyle = col(SKIN); dot(hx, hy, 16 * th + o / 2);
    }
    ctx.save(); ctx.translate(0, -200); ctx.rotate(headTilt);
    const hr = 41 * (1 + puff * 0.2);
    ctx.fillStyle = col(SKIN); dot(0, -hr * 0.95, hr + o / 2);
    if (!rim) {
      ctx.fillStyle = HAIR; ctx.beginPath(); ctx.arc(0, -hr * 0.95, hr * 1.02, Math.PI * 1.05, Math.PI * 1.95);
      ctx.quadraticCurveTo(hr * 0.3, -hr * 1.35, -hr * 1.0, -hr * 1.0); ctx.fill();
      const ey = -hr * 0.88;
      if (P.eyesClosed) { seg(-19, ey, -7, ey + 2, 4, '#1a1010'); seg(7, ey + 2, 19, ey, 4, '#1a1010'); }
      else { ctx.fillStyle = '#1a1010'; dot(-13, ey, 4.5); dot(13, ey, 4.5); }
      if (puff > 0.05 || P.cheeks) { ctx.fillStyle = `rgba(255,110,110,${0.25 + puff * 0.4})`; dot(-24, -hr * 0.58, 9 + puff * 9); dot(24, -hr * 0.58, 9 + puff * 9); }
      ctx.strokeStyle = '#7a3b2e'; ctx.lineWidth = 3.5;
      if (P.mouthO) { ctx.fillStyle = '#4a1418'; ell(0, -hr * 0.45, 7, 9); ctx.fill(); }
      else line(-8, -hr * 0.45, 8, -hr * 0.45);
    }
    ctx.restore();
  };
  ctx.save(); ctx.translate(5, -5); if (!P.noGlow) shadow(rgba(P.rimCol || RIM, 0.8), 22); draw(true); noShadow(); ctx.restore();
  draw(false);
  ctx.restore();
}
function chip(x, y, text, bg, fg = '#fff', s = 1, fs = 34, align = 'center') {
  if (s <= 0.001) return;
  ctx.save(); ctx.font = `800 ${fs}px ${FH}`; ctx.letterSpacing = '1px';
  const tw = ctx.measureText(text).width, w = tw + fs * 1.1, h = fs * 1.75;
  const ox = align === 'left' ? w / 2 : align === 'right' ? -w / 2 : 0;
  ctx.translate(x + ox, y); ctx.scale(s, s);
  shadow('rgba(0,0,0,0.45)', 18, 4); ctx.fillStyle = bg; rr(-w / 2, -h / 2, w, h, h * 0.28); ctx.fill(); noShadow();
  ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 0, fs * 0.06);
  ctx.restore();
}
function label(x, y, text, fs, col, align = 'center', weight = 800, font = FH) {
  ctx.font = `${weight} ${fs}px ${font}`; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillStyle = col; ctx.fillText(text, x, y);
}
function redX(x, y, s, p) {
  if (p <= 0) return;
  const k = lerp(1.9, 1, eOut(clamp(p))) * s;
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k); ctx.globalAlpha *= clamp(p * 4);
  ctx.lineCap = 'round'; shadow('rgba(0,0,0,0.6)', 24, 6);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 52; line(-100, -100, 100, 100); line(100, -100, -100, 100);
  noShadow(); ctx.strokeStyle = C.red; ctx.lineWidth = 36; line(-100, -100, 100, 100); line(100, -100, -100, 100);
  ctx.restore();
}
function check(x, y, s, col = C.green) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.strokeStyle = col; ctx.lineWidth = 12; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(-18, 0); ctx.lineTo(-5, 14); ctx.lineTo(20, -14); ctx.stroke(); ctx.restore();
}
function dial(x, y, r, frac, col, top, bottom) {
  const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
  ctx.save(); ctx.lineCap = 'round';
  ctx.fillStyle = 'rgba(8,12,24,0.7)'; dot(x, y, r + 16); ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.lineWidth = 2; circle(x, y, r + 16); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 12; ctx.beginPath(); ctx.arc(x, y, r, a0, a1); ctx.stroke();
  ctx.strokeStyle = col; ctx.beginPath(); ctx.arc(x, y, r, a0, lerp(a0, a1, clamp(frac))); ctx.stroke();
  const a = lerp(a0, a1, clamp(frac));
  seg(x, y, x + Math.cos(a) * r * 0.78, y + Math.sin(a) * r * 0.78, 6, '#fff'); ctx.fillStyle = '#fff'; dot(x, y, 8);
  label(x, y + r * 0.55, top, 30, '#fff', 'center', 800, FM);
  label(x, y + r + 44, bottom, 22, 'rgba(255,255,255,0.65)', 'center', 700);
  ctx.restore();
}

/* ---------------- HUD / headline / ECG / captions ---------------- */
const HEAD = {
  s1: { kicker: 'СЕЙЧАС', lines: ['ОТКРЫТЫЙ КОСМОС', 'БЕЗ СКАФАНДРА'] },
  s2: { lines: ['ГЛАВНАЯ ОШИБКА'], color: C.red },
  s3: { lines: ['ТЕЛО НЕ ВЗРЫВАЕТСЯ'] },
  s4: { lines: ['+2 СЕКУНДЫ'], color: C.amber },
  s5: { lines: ['+5 СЕКУНД'], color: C.amber },
  s6: { kicker: 'МИФ', lines: ['ТЫ МГНОВЕННО', 'ЗАМЁРЗНЕШЬ'] },
  s7: { lines: ['+10–15 СЕКУНД'], color: C.red },
  s8: { lines: ['НО ЕСТЬ ШАНС'], color: C.green },
  s9: { kicker: 'ЧТО ДЕЛАТЬ', kickerColor: '#1fa85a', lines: ['ВЫДОХНИ.', 'НЕ ЗАДЕРЖИВАЙ ДЫХАНИЕ'], colors: [C.green, '#fff'] },
};
function drawHeadline(t, sc) {
  const h = HEAD[sc.id], lt = t - sc.start;
  let y = 318;
  if (h.kicker) {
    const a = eBack(clamp(lt / 0.3));
    ctx.save(); ctx.font = `900 38px ${FH}`; ctx.letterSpacing = '4px';
    const w = ctx.measureText(h.kicker).width + 48, hh = 60;
    ctx.translate(W / 2, y + hh / 2); ctx.scale(a, a);
    shadow('rgba(0,0,0,0.5)', 20, 4); ctx.fillStyle = h.kickerColor || C.red; rr(-w / 2, -hh / 2, w, hh, 12); ctx.fill(); noShadow();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(h.kicker, 2, 3);
    ctx.restore(); y += 60 + 18;
  }
  const fs = HEADFS[sc.id];
  ctx.save(); ctx.font = `900 ${fs}px ${FH}`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.letterSpacing = '-1px';
  h.lines.forEach((ln, i) => {
    const p = eOut(clamp((lt - 0.04 - i * 0.08) / 0.32));
    const yy = y + fs * 0.86 + i * fs * 1.02 + (1 - p) * 46;
    ctx.globalAlpha = p; shadow('rgba(0,0,0,0.65)', 24, 5);
    ctx.fillStyle = (h.colors && h.colors[i]) || h.color || '#fff'; ctx.fillText(ln, W / 2, yy);
    noShadow();
    if (sc.id === 's6' && t > T.s6x) {
      const sp = eOut(clamp((t - T.s6x - i * 0.08) / 0.28)), lw = ctx.measureText(ln).width;
      ctx.strokeStyle = C.red; ctx.lineWidth = 12; ctx.lineCap = 'round';
      line(W / 2 - lw / 2 - 10, yy - fs * 0.34, W / 2 - lw / 2 - 10 + (lw + 20) * sp, yy - fs * 0.34);
    }
  });
  ctx.restore();
}
function lastBeat(t) {
  const b = TL.beats; let lo = 0, hi = b.length - 1, k = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (b[m] <= t) { k = m; lo = m + 1; } else hi = m - 1; }
  return k;
}
const gss = (x, w) => Math.exp(-(x * x) / (2 * w * w));
function ecg(t) {
  const k = lastBeat(t + 0.3); let v = 0;
  for (let i = Math.max(0, k - 3); i <= k; i++) {
    const d = t - TL.beats[i];
    if (d < -0.3 || d > 0.6) continue;
    v += 0.13 * gss(d + 0.17, 0.022) - 0.13 * gss(d + 0.035, 0.009) + 1.0 * gss(d, 0.011) - 0.3 * gss(d - 0.03, 0.011) + 0.28 * gss(d - 0.24, 0.045);
  }
  return v + 0.015 * Math.sin(t * 53) + 0.01 * Math.sin(t * 97);
}
const flatAt = t => t >= EV.flash && t < EV.revive;
function drawHeart(x, y, s, col) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.fillStyle = col; ctx.beginPath();
  ctx.moveTo(0, 12); ctx.bezierCurveTo(-26, -6, -14, -26, 0, -12); ctx.bezierCurveTo(14, -26, 26, -6, 0, 12); ctx.fill(); ctx.restore();
}
function drawHUD(t, alpha) {
  if (alpha <= 0.01) return;
  ctx.save(); ctx.globalAlpha = alpha;
  const x0 = 60, y0 = 196, w = 960, h = 88, cw = w / 3, cy = y0 + h / 2;
  ctx.fillStyle = 'rgba(6,10,22,0.62)'; rr(x0, y0, w, h, 22); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.10)'; line(x0 + cw, y0 + 18, x0 + cw, y0 + h - 18); line(x0 + 2 * cw, y0 + 18, x0 + 2 * cw, y0 + h - 18);
  // timer
  const red = t >= SC.s8.start, blink = red && Math.floor(t * 2.5) % 2 === 0;
  const clk = kf(TL.clock, t);
  label(x0 + 34, cy, 'T+', 30, red ? C.red : 'rgba(255,255,255,0.55)', 'left', 800);
  label(x0 + 84, cy + 2, clk.toFixed(1).replace('.', ',') + ' с', 44, red ? (blink ? '#ff8090' : C.red) : '#fff', 'left', 700, FM);
  // pulse
  const flat = flatAt(t), kb = lastBeat(t), since = kb >= 0 ? t - TL.beats[kb] : 9;
  const bpm = flat ? 0 : Math.round(kf(TL.bpm, t));
  drawHeart(x0 + cw + 52, cy, 1.25 * (1 + (flat ? 0 : 0.28 * Math.exp(-since * 9))), flat ? '#666' : C.red);
  label(x0 + cw + 92, cy + 2, flat ? '—' : String(bpm), 44, flat ? C.red : '#fff', 'left', 700, FM);
  label(x0 + cw + 92 + (flat ? 40 : bpm >= 100 ? 84 : 58), cy + 4, 'уд/мин', 22, 'rgba(255,255,255,0.5)', 'left', 700);
  // spo2
  const sp = Math.round(kf(TL.spo2, t)), spc = sp > 90 ? '#fff' : sp > 75 ? C.amber : C.red;
  label(x0 + 2 * cw + 32, cy, 'SpO₂', 28, 'rgba(255,255,255,0.55)', 'left', 800);
  label(x0 + 2 * cw + 118, cy + 2, sp + '%', 44, spc, 'left', 700, FM);
  ctx.restore();
}
function drawECG(t, alpha) {
  if (alpha <= 0.01) return;
  const x0 = 60, x1 = 1020, yc = 1484, amp = 38, span = 2.6, flat = flatAt(t), col = flat ? C.red : C.green;
  ctx.save(); ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(4,8,16,0.45)'; rr(x0 - 10, yc - 62, x1 - x0 + 20, 112, 18); ctx.fill();
  ctx.strokeStyle = rgba(col, 0.07); ctx.lineWidth = 1;
  for (let x = x0; x <= x1; x += 32) line(x, yc - 56, x, yc + 44);
  for (let y = yc - 48; y <= yc + 44; y += 32) line(x0, y, x1, y);
  const N = 300; ctx.beginPath();
  for (let i = 0; i <= N; i++) { const tt = t - span + span * i / N, x = x0 + (x1 - x0) * i / N, y = yc - ecg(tt) * amp; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
  const gr = ctx.createLinearGradient(x0, 0, x1, 0); gr.addColorStop(0, rgba(col, 0)); gr.addColorStop(0.35, rgba(col, 0.8)); gr.addColorStop(1, rgba(col, 1));
  ctx.strokeStyle = gr; ctx.lineJoin = 'round'; ctx.globalAlpha = alpha * 0.28; ctx.lineWidth = 12; ctx.stroke();
  ctx.globalAlpha = alpha; ctx.lineWidth = 4; ctx.stroke();
  const hy = yc - ecg(t) * amp; ctx.fillStyle = '#fff'; shadow(col, 24); dot(x1, hy, 7); noShadow();
  ctx.restore();
}
function buildChunks() {
  CHUNKS = []; let cur = null;
  WORDS.forEach(w => {
    const prev = cur && cur.words[cur.words.length - 1];
    if (!cur || cur.scene !== w.scene || cur.words.length >= 4 || cur.len + w.w.length > 24 || /[.,!?…]$/.test(prev.w)) {
      cur = { words: [], len: 0, scene: w.scene }; CHUNKS.push(cur);
    }
    cur.words.push(w); cur.len += w.w.length + 1;
  });
  CHUNKS.forEach(c => { c.s = c.words[0].s; });
  CHUNKS.forEach((c, i) => { const nx = CHUNKS[i + 1]; c.e = Math.min(nx ? nx.s : 1e9, c.words[c.words.length - 1].e + 0.45); });
}
function drawCaptions(t) {
  const c = CHUNKS.find(c => t >= c.s - 0.04 && t < c.e);
  if (!c) return;
  const fs = 62, gap = 18, y = 1352;
  ctx.save(); ctx.font = `900 ${fs}px ${FH}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  const ws = c.words.map(w => ({ w, width: ctx.measureText(w.w).width }));
  const rows = [[]]; let rw = 0;
  for (const it of ws) { if (rw + it.width > 900 && rows[rows.length - 1].length) { rows.push([]); rw = 0; } rows[rows.length - 1].push(it); rw += it.width + gap; }
  const pop = eBack(clamp((t - c.s + 0.04) / 0.16));
  ctx.translate(W / 2, y); ctx.scale(lerp(0.86, 1, pop), lerp(0.86, 1, pop)); ctx.translate(-W / 2, -y);
  rows.forEach((row, ri) => {
    const total = row.reduce((a, it) => a + it.width, 0) + gap * (row.length - 1);
    let x = W / 2 - total / 2; const yy = y + (ri - (rows.length - 1) / 2) * fs * 1.12;
    for (const it of row) {
      const active = t >= it.w.s - 0.03 && t < it.w.e + 0.08;
      ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,0.9)'; ctx.lineWidth = 13; shadow('rgba(0,0,0,0.5)', 16, 4);
      ctx.strokeText(it.w.w, x, yy); noShadow();
      ctx.fillStyle = active ? C.yellow : '#fff'; ctx.fillText(it.w.w, x, yy);
      x += it.width + gap;
    }
  });
  ctx.restore();
}

/* ---------------- scenes ---------------- */
function scene1(t, sc, lt, d) {
  const push = 1 + 0.07 * eInOut(clamp(lt / d));
  drawSpace(t, { zoom: push, dx: -lt * 8, dy: lt * 3 });
  drawEarth(-lt * 4, lt * 3);
  const hx = 540 + Math.sin(t * 0.6) * 16, hy = 950 + Math.sin(t * 0.8) * 12;
  drawHuman(hx, hy, 0.98 * push, -0.16 + Math.sin(t * 0.45) * 0.06, { t, cheeks: t > T.s1err });
  const p1 = eBack(clamp((t - T.s1suit) / 0.3)), p2 = eBack(clamp((t - T.s1suit - 0.25) / 0.3));
  if (p1 > 0) chip(70, 760, 'ДАВЛЕНИЕ: 0', 'rgba(10,16,34,0.85)', C.cyan, p1, 30, 'left');
  if (p2 > 0) chip(1010, 760, 'ВОЗДУХ: НЕТ', 'rgba(10,16,34,0.85)', C.cyan, p2, 30, 'right');
  const p3 = eBack(clamp((t - T.s1sec) / 0.3));
  if (p3 > 0) chip(540, 1250, '≈15 СЕКУНД СОЗНАНИЯ', C.amber, '#1a1000', p3, 36);
  if (t > T.s1err) {
    const k = (t - T.s1err) % 0.9 / 0.9, cx = hx + 4, cy = hy - 110;
    ctx.strokeStyle = rgba(C.red, 1 - k); ctx.lineWidth = 6; circle(cx, cy, 30 + k * 110); ctx.stroke();
    chip(cx, cy, '!', C.red, '#fff', eBack(clamp((t - T.s1err) / 0.25)), 44);
  }
}
function drawLung(mirror, inflate, t, crackP) {
  const L = A.lung, cx = 420, cy = 975, sx = 1 + 0.3 * inflate, sy = 1 + 0.18 * inflate, inf = clamp(inflate);
  ctx.save();
  if (mirror) { ctx.translate(W, 0); ctx.scale(-1, 1); }
  ctx.translate(cx, cy); ctx.scale(sx, sy); ctx.translate(-cx, -cy);
  const path = A.lungPath;
  const gr = ctx.createRadialGradient(cx - 30, cy - 60, 20, cx, cy, 240);
  gr.addColorStop(0, mix('#ffa6b5', '#ff5a6a', inf)); gr.addColorStop(1, mix('#b5465c', '#8a0f22', inf));
  ctx.fillStyle = gr; shadow(rgba(C.red, 0.2 + 0.55 * inf), 50); ctx.fill(path); noShadow();
  ctx.save(); ctx.clip(path);
  ctx.strokeStyle = 'rgba(255,255,255,0.10)'; ctx.lineWidth = 2;
  for (const a of L.alv) { circle(a.x, a.y, a.r); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(255,235,240,0.5)'; ctx.lineCap = 'round';
  for (const [x1, y1, x2, y2, w] of L.tree) { ctx.lineWidth = w; line(x1, y1, x2, y2); }
  if (crackP > 0) {
    for (const pts of L.cracks) {
      const n = Math.max(2, Math.ceil(pts.length * clamp(crackP * 1.6)));
      ctx.beginPath(); pts.slice(0, n).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.strokeStyle = rgba('#ffffff', 0.9 * clamp(crackP)); ctx.lineWidth = 5; shadow('rgba(255,40,60,1)', 18); ctx.stroke(); noShadow();
    }
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,220,225,0.65)'; ctx.lineWidth = 3 / sx; ctx.stroke(path);
  ctx.restore();
}
function scene2(t, sc, lt, d) {
  drawSpace(t, { zoom: 1.12, dx: -40 - lt * 6, nebula: 0.7 });
  const { s2hold: tH, s2no: tN, s2exp: tE, s2tear: tT, s2out: tO } = T;
  let inflate = lerp(0, 0.35, eOut(inv(sc.start, tN, t)));
  inflate = lerp(inflate, 1.0, eInOut(inv(tE, tT + 0.1, t)));
  if (t > tT) inflate = 1 + 0.03 * Math.sin(t * 40) * (1 - inv(tT, tT + 0.5, t));
  inflate = lerp(inflate, -0.12, eInOut(inv(tO, tO + 0.7, t)));
  const crack = t > tT ? clamp((t - tT) / 0.25) * (1 - inv(tO + 0.2, tO + 0.9, t)) : 0;
  // trachea
  ctx.fillStyle = '#f0c3cc'; rr(522, 625, 36, 230, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(150,60,80,0.45)'; ctx.lineWidth = 4;
  for (let y = 640; y < 840; y += 18) line(524, y, 556, y);
  seg(540, 845, 500, 872, 24, '#f0c3cc'); seg(540, 845, 580, 872, 24, '#f0c3cc');
  drawLung(false, inflate, t, crack); drawLung(true, inflate, t, crack);
  // air particles
  const L = A.lung;
  for (const p of L.air) {
    const lx = p.side ? W - p.x : p.x, cxx = p.side ? W - 420 : 420;
    const sxx = 1 + 0.3 * inflate, syy = 1 + 0.18 * inflate;
    let x = cxx + (lx - cxx) * sxx + Math.sin(t * 3 + p.ph) * 6, y = 975 + (p.y - 975) * syy + Math.cos(t * 2.6 + p.ph) * 6, a = 0.75;
    const u = clamp((t - tO - p.d * 0.6) / 0.9);
    if (u > 0) {
      if (u < 0.4) { const k = eInOut(u / 0.4); x = lerp(x, 540, k); y = lerp(y, 850, k); }
      else if (u < 0.7) { x = 540 + Math.sin(p.ph) * 8; y = lerp(850, 625, (u - 0.4) / 0.3); }
      else { const k = (u - 0.7) / 0.3; x = 540 + Math.sin(p.ph * 3) * 260 * k; y = 625 - 160 * k - Math.cos(p.ph) * 60 * k; a = 0.75 * (1 - k); }
    }
    ctx.fillStyle = rgba('#d8f6ff', a); dot(x, y, 4.5);
  }
  // pressure arrows
  if (inflate > 0.45 && t < tO + 0.3) {
    const k = clamp((inflate - 0.45) / 0.55) * (1 - inv(tO, tO + 0.3, t));
    ctx.strokeStyle = rgba(C.red, k); ctx.fillStyle = rgba(C.red, k); ctx.lineWidth = 9; ctx.lineCap = 'round';
    for (const side of [-1, 1]) for (const a of [-0.9, -0.3, 0.3, 0.9, 1.5]) {
      const cx = 540 + side * 125, cy = 975, ang = side > 0 ? a : Math.PI - a, r0 = 230 * (1 + 0.25 * inflate) + 10 * Math.sin(t * 12);
      const x1 = cx + Math.cos(ang) * r0, y1 = cy + Math.sin(ang) * r0 * 0.85, x2 = cx + Math.cos(ang) * (r0 + 50), y2 = cy + Math.sin(ang) * (r0 + 50) * 0.85;
      line(x1, y1, x2, y2);
      ctx.save(); ctx.translate(x2, y2); ctx.rotate(Math.atan2(y2 - y1, x2 - x1)); ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(-8, -12); ctx.lineTo(-8, 12); ctx.fill(); ctx.restore();
    }
  }
  const kpa = lerp(101, 0, eOut(inv(sc.start + 0.1, tN, t)));
  dial(165, 712, 66, kpa / 101, kpa > 50 ? C.cyan : C.red, Math.round(kpa) + '', 'СНАРУЖИ, кПа');
  const hold = eBack(clamp((t - tH) / 0.3)) * (1 - inv(tO - 0.1, tO, t));
  chip(770, 705, 'ЗАДЕРЖАЛ ВДОХ', C.red, '#fff', hold, 32);
  if (t > tN && t < tO) chip(770, 775, '✕  НЕ НАДО', '#fff', C.red, eBack(clamp((t - tN) / 0.3)), 30);
  if (t > tT) chip(540, 1215, 'РАЗРЫВ ЛЁГКИХ', '#2a0008', C.red, eBack(clamp((t - tT) / 0.3)) * (1 - inv(tO, tO + 0.2, t)), 34);
  const okp = eBack(clamp((t - tO) / 0.3));
  if (okp > 0) { chip(770, 705, 'ВЫДОХНИ!', C.green, '#03210f', okp, 40); }
}
function starburst(x, y, r, t) {
  ctx.save(); ctx.translate(x, y);
  ctx.beginPath();
  for (let i = 0; i < 28; i++) {
    const a = i * Math.PI / 14 + t * 0.4, rr2 = i % 2 ? r * 0.55 : r * (0.88 + 0.14 * Math.sin(i * 7.3 + t * 9));
    i ? ctx.lineTo(Math.cos(a) * rr2, Math.sin(a) * rr2) : ctx.moveTo(Math.cos(a) * rr2, Math.sin(a) * rr2);
  }
  ctx.closePath();
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, '#fff6c2'); g.addColorStop(0.35, '#ffcc33'); g.addColorStop(0.75, '#ff6a1a'); g.addColorStop(1, '#c4200c');
  ctx.fillStyle = g; shadow('rgba(255,120,30,0.8)', 50); ctx.fill(); noShadow();
  ctx.lineWidth = 8; ctx.strokeStyle = '#3a0d05'; ctx.stroke();
  ctx.font = `900 ${r * 0.42}px ${FH}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 12; ctx.strokeStyle = '#3a0d05'; ctx.strokeText('БУМ!', 0, 4); ctx.fillStyle = '#fff'; ctx.fillText('БУМ!', 0, 4);
  ctx.restore();
}
function hamster(x, y, s, cheek) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = '#d4904f'; dot(-55, -62, 24); dot(55, -62, 24); ctx.fillStyle = '#f3a6a6'; dot(-55, -62, 13); dot(55, -62, 13);
  ctx.fillStyle = '#d99a5b'; ell(0, 20, 96, 84); ctx.fill();
  ctx.fillStyle = '#f6dcb6'; ell(0, 52, 60, 44); ctx.fill();
  ctx.fillStyle = '#d99a5b'; ell(0, -18, 80, 62); ctx.fill();
  const cr = 24 + cheek * 34;
  ctx.fillStyle = '#ecb47c'; dot(-52 - cheek * 16, 2, cr); dot(52 + cheek * 16, 2, cr);
  ctx.fillStyle = '#f6dcb6'; ell(0, 0, 28, 22); ctx.fill();
  ctx.fillStyle = '#1a1010'; dot(-26, -28, 9); dot(26, -28, 9); ctx.fillStyle = '#fff'; dot(-23, -31, 3); dot(29, -31, 3);
  ctx.fillStyle = '#e07a8a'; ell(0, -9, 9, 6); ctx.fill();
  ctx.strokeStyle = '#7a4a2a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-8, 4); ctx.quadraticCurveTo(0, 10, 8, 4); ctx.stroke();
  ctx.fillStyle = '#f3c2a2'; ell(-30, 84, 16, 11); ctx.fill(); ell(30, 84, 16, 11); ctx.fill();
  ctx.restore();
}
function shawarma(x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(-0.5); ctx.scale(s, s);
  ctx.fillStyle = '#7ec850'; dot(74, -16, 12); ctx.fillStyle = '#e84a3a'; dot(80, 6, 10); ctx.fillStyle = '#fff3d6'; dot(70, 14, 9);
  ctx.fillStyle = '#e8c58a'; rr(-80, -30, 160, 60, 28); ctx.fill();
  ctx.strokeStyle = '#b98b4e'; ctx.lineWidth = 4;
  for (let i = -50; i <= 50; i += 25) { ctx.beginPath(); ctx.moveTo(i - 8, -28); ctx.quadraticCurveTo(i + 6, 0, i - 8, 28); ctx.stroke(); }
  ctx.restore();
}
function scene3(t, sc, lt, d) {
  drawSpace(t, { zoom: 1.05, dx: 60 - lt * 6, nebula: 0.85 });
  const { s3x: tX, s3skin: tS, s3puff: tP, s3ham: tHm } = T;
  const mv = eInOut(inv(tS - 0.1, tS + 0.35, t));
  const ex = lerp(540, 170, mv), ey = lerp(930, 735, mv), es = lerp(1, 0.42, mv);
  if (mv < 1 || true) {
    const app = eBack(clamp(lt / 0.3));
    starburst(ex, ey, 230 * es * app, t);
    if (mv < 0.2) chip(540, 1215, 'КАК В КИНО', 'rgba(10,16,34,0.85)', '#fff', app * (1 - mv * 5), 32);
    redX(ex, ey, 1.25 * es, (t - tX) / 0.22);
  }
  if (t > tS - 0.1) {
    const puff = lerp(0, 0.35, eOut(inv(tS, tP, t))) + lerp(0, 0.4, eOut(inv(tP, tHm + 0.6, t)));
    const ap = eOut(inv(tS - 0.1, tS + 0.3, t));
    ctx.save(); ctx.globalAlpha = ap;
    drawHuman(600, 1000 + (1 - ap) * 60, 0.95, 0.08 + Math.sin(t * 0.7) * 0.04, { t, puff, rimCol: '#7dffb0' });
    ctx.restore();
    const lp = eBack(clamp((t - tS - 0.15) / 0.3));
    if (lp > 0) {
      chip(770, 700, 'КОЖА ДЕРЖИТ', C.green, '#03210f', lp, 34);
      ctx.strokeStyle = rgba(C.green, lp); ctx.lineWidth = 4; ctx.setLineDash([10, 10]);
      line(770, 735, 690, 830); ctx.setLineDash([]);
    }
  }
  if (t > tHm - 0.05) {
    const hp = eBack(clamp((t - tHm + 0.05) / 0.35));
    const cheek = 0.3 + 0.7 * eOut(inv(tHm, tHm + 0.8, t)) + 0.05 * Math.sin(t * 14);
    shawarma(300, 1185, 0.75 * hp);
    hamster(215, 1080, 0.95 * hp, cheek);
  }
}
function quadPt(p0, p1, p2, u) { const a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, c = u * u; return [a * p0[0] + b * p1[0] + c * p2[0], a * p0[1] + b * p1[1] + c * p2[1]]; }
function bubbles(t, n, seed, posFn, rmax, intensity, rate = 1.2) {
  for (let i = 0; i < n; i++) {
    if (i / n > intensity) continue;
    const sp = rate * (0.7 + hash(i, seed) * 0.8), ph = t * sp + hash(i, seed + 1), cyc = Math.floor(ph), f = ph - cyc;
    const [x, y] = posFn(hash(i * 31 + cyc, seed + 2), hash(i * 17 + cyc, seed + 3));
    const r = rmax * (0.45 + 0.55 * hash(i, seed + 4));
    if (f < 0.85) {
      const rr2 = r * eOut(f / 0.85), yy = y - f * r * 0.8;
      ctx.fillStyle = 'rgba(255,255,255,0.18)'; dot(x, yy, rr2);
      ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2; circle(x, yy, rr2); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.9)'; dot(x - rr2 * 0.35, yy - rr2 * 0.35, rr2 * 0.22);
    } else {
      const k = (f - 0.85) / 0.15;
      ctx.strokeStyle = rgba('#ffffff', 0.8 * (1 - k)); ctx.lineWidth = 2; circle(x, y - r * 0.7, r * (1 + k * 0.8)); ctx.stroke();
    }
  }
}
function scene4(t, sc, lt, d) {
  drawSpace(t, { zoom: 1.1, dx: -20 - lt * 5, nebula: 0.6 });
  const iEye = eOut(inv(sc.start + 0.1, sc.start + 1.4, t)), iMouth = lerp(0.25, 0.6, inv(sc.start + 0.3, T.s4boil, t)) + 0.4 * eOut(inv(T.s4boil, T.s4boil + 0.6, t));
  // eye
  const ex = 540, ey = 800, ew = 300, eh = 150;
  const panel = (y0, h, lbl, lt0) => {
    const ap = eOut(clamp((t - lt0) / 0.35));
    ctx.save(); ctx.globalAlpha = ap;
    const sg2 = ctx.createLinearGradient(0, y0, 0, y0 + h); sg2.addColorStop(0, '#e2a582'); sg2.addColorStop(1, '#c98466');
    shadow('rgba(0,0,0,0.5)', 30, 8); ctx.fillStyle = sg2; rr(130, y0, 820, h, 28); ctx.fill(); noShadow();
    ctx.restore();
    return ap;
  };
  const frame = (y0, h, lbl, ap) => {
    ctx.save(); ctx.globalAlpha = ap; ctx.strokeStyle = C.cyan; ctx.lineWidth = 5; rr(130, y0, 820, h, 28); ctx.stroke();
    ctx.lineWidth = 9; ctx.lineCap = 'round';
    for (const [x, y, dx, dy] of [[130, y0, 1, 1], [950, y0, -1, 1], [130, y0 + h, 1, -1], [950, y0 + h, -1, -1]]) { line(x + dx * 6, y + dy * 46, x + dx * 6, y + dy * 6); line(x + dx * 6, y + dy * 6, x + dx * 46, y + dy * 6); }
    ctx.restore();
    chip(160, y0 + 2, lbl, '#0a1022', C.cyan, ap, 28, 'left');
  };
  const apE = panel(655, 285, 'СЛЁЗЫ', sc.start);
  ctx.save(); rr(130, 655, 820, 285, 28); ctx.clip();
  const P0 = [ex - ew, ey], P1u = [ex, ey - eh * 1.25], P2 = [ex + ew, ey], P1d = [ex, ey + eh * 1.05];
  ctx.beginPath(); ctx.moveTo(...P0); ctx.quadraticCurveTo(...P1u, ...P2); ctx.quadraticCurveTo(...P1d, ...P0); ctx.closePath();
  const sg = ctx.createRadialGradient(ex, ey, 20, ex, ey, ew); sg.addColorStop(0, '#fbf8f2'); sg.addColorStop(0.75, '#f0d9d4'); sg.addColorStop(1, '#d98e8e');
  ctx.fillStyle = sg; ctx.fill();
  ctx.save(); ctx.clip();
  ctx.strokeStyle = rgba('#d0303f', 0.25 + 0.4 * iEye); ctx.lineWidth = 2.5;
  for (let i = 0; i < 9; i++) { const sd = i % 2 ? 1 : -1, y0 = ey - 50 + i * 12; ctx.beginPath(); ctx.moveTo(ex + sd * ew, y0); ctx.quadraticCurveTo(ex + sd * (ew - 70), y0 + 18 * Math.sin(i), ex + sd * (ew - 120 - i * 6), y0 - 10); ctx.stroke(); }
  const ix = ex + Math.sin(t * 1.7) * 18, ir = 92;
  const ig = ctx.createRadialGradient(ix, ey, 10, ix, ey, ir); ig.addColorStop(0, '#2d6f7f'); ig.addColorStop(0.6, '#3fa3b4'); ig.addColorStop(1, '#16343d');
  ctx.fillStyle = ig; dot(ix, ey, ir); ctx.strokeStyle = '#0b1c22'; ctx.lineWidth = 5; circle(ix, ey, ir); ctx.stroke();
  ctx.fillStyle = '#05080a'; dot(ix, ey, 36 + 18 * iEye);
  ctx.fillStyle = 'rgba(255,255,255,0.9)'; ell(ix - 30, ey - 34, 18, 12, -0.5); ctx.fill();
  ctx.restore();
  ctx.lineWidth = 9; ctx.strokeStyle = '#6b3a2a'; ctx.beginPath(); ctx.moveTo(...P0); ctx.quadraticCurveTo(...P1u, ...P2); ctx.stroke();
  ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(...P0); ctx.quadraticCurveTo(...P1d, ...P2); ctx.stroke();
  ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(107,58,42,0.6)'; ctx.beginPath(); ctx.moveTo(ex - ew * 0.8, ey - eh * 0.85); ctx.quadraticCurveTo(ex, ey - eh * 1.55, ex + ew * 0.8, ey - eh * 0.85); ctx.stroke();
  bubbles(t, 34, 3, (a, b) => { const [x, y] = quadPt(P0, P1d, P2, 0.12 + a * 0.76); return [x, y - 4 - b * 10]; }, 13, iEye, 1.3);
  bubbles(t, 10, 9, (a, b) => [ex - ew * 0.85 + a * 30, ey - 6 + b * 14], 10, iEye, 1.6);
  ctx.restore();
  frame(655, 285, 'СЛЁЗЫ', apE);
  // mouth
  const mx = 540, my = 1112;
  const apM = panel(968, 290, 'СЛЮНА', sc.start + 0.25);
  ctx.save(); rr(130, 968, 820, 290, 28); ctx.clip();
  ctx.fillStyle = '#b84c56'; ell(mx, my, 250, 128); ctx.fill();
  ctx.fillStyle = '#3a0a12'; ell(mx, my + 4, 222, 104); ctx.fill();
  ctx.save(); ell(mx, my + 4, 222, 104); ctx.clip();
  ctx.fillStyle = '#f7f3ea'; for (let i = -5; i <= 5; i++) { rr(mx + i * 38 - 17, my - 108, 34, 42, 8); ctx.fill(); }
  const tg = ctx.createRadialGradient(mx, my + 10, 20, mx, my + 40, 230); tg.addColorStop(0, '#f39aa2'); tg.addColorStop(1, '#c4515f');
  ctx.fillStyle = tg; ell(mx, my + 62, 175, 92); ctx.fill();
  ctx.strokeStyle = 'rgba(140,40,55,0.6)'; ctx.lineWidth = 5; line(mx, my - 10, mx, my + 80);
  bubbles(t, 60, 5, (a, b) => { const ang = a * Math.PI * 2, rr2 = Math.sqrt(b); return [mx + Math.cos(ang) * 150 * rr2, my + 55 + Math.sin(ang) * 60 * rr2]; }, 15, iMouth, 1.5);
  ctx.restore();
  if (iMouth > 0.6) {
    const k = clamp((iMouth - 0.6) / 0.4);
    ctx.strokeStyle = `rgba(230,240,255,${0.22 * k})`; ctx.lineWidth = 16; ctx.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      const ph = (t * 0.7 + i * 0.25) % 1, x0 = mx - 120 + i * 80;
      ctx.globalAlpha = 1 - ph; ctx.beginPath();
      for (let j = 0; j <= 10; j++) { const yy = my - 30 - ph * 110 - j * 9, xx = x0 + Math.sin(j * 0.7 + t * 3 + i) * 14; j ? ctx.lineTo(xx, yy) : ctx.moveTo(xx, yy); }
      ctx.stroke(); ctx.globalAlpha = 1;
    }
  }
  ctx.restore();
  frame(968, 290, 'СЛЮНА', apM);
  chip(930, 954, 'КИПИТ ПРИ 37 °C', C.amber, '#1a1000', eBack(clamp((t - T.s4boil) / 0.3)), 30, 'right');
}
function scene5(t, sc, lt, d) {
  drawSpace(t, { zoom: 1.08, dx: 30 - lt * 5, nebula: 0.6 });
  const sp = kf(TL.spo2, t), deo = clamp((97 - sp) / 37);
  // vessel
  const vy = 1105;
  ctx.fillStyle = '#5a1420'; rr(-20, vy - 82, W + 40, 164, 70); ctx.fill();
  const vg = ctx.createLinearGradient(0, vy - 70, 0, vy + 70); vg.addColorStop(0, '#2a060c'); vg.addColorStop(0.5, '#4a0f18'); vg.addColorStop(1, '#2a060c');
  ctx.fillStyle = vg; rr(-20, vy - 66, W + 40, 132, 60); ctx.fill();
  ctx.save(); rr(-20, vy - 66, W + 40, 132, 60); ctx.clip();
  const cellCol = mix('#ff2b3f', '#5c1240', deo), inner = mix('#c3121f', '#3a0a2a', deo);
  for (let i = 0; i < 26; i++) {
    const spd = 150 + hash(i, 1) * 60, x = ((hash(i, 2) * 1300 + lt * spd) % 1300) - 110, y = vy + (hash(i, 3) - 0.5) * 90, rot = hash(i, 4) * 3 + lt * (hash(i, 5) - 0.5);
    ctx.fillStyle = cellCol; ell(x, y, 34, 24, rot); ctx.fill(); ctx.fillStyle = inner; ell(x, y, 15, 9, rot); ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,140,150,0.35)'; ctx.lineWidth = 3; rr(-20, vy - 82, W + 40, 164, 70); ctx.stroke();
  // O2 escaping
  for (let i = 0; i < 14; i++) {
    const t0 = T.s5o2 - 0.6 + hash(i, 7) * 2.4, k = (t - t0) / 1.4;
    if (k < 0 || k > 1) continue;
    const x = 80 + hash(i, 8) * 920 + Math.sin(k * 6 + i) * 12, y = vy - 40 - k * 190;
    ctx.globalAlpha = Math.sin(k * Math.PI); ctx.strokeStyle = C.cyan; ctx.lineWidth = 3; circle(x, y, 26); ctx.stroke();
    label(x, y + 1, 'O₂', 22, C.cyan, 'center', 800); ctx.globalAlpha = 1;
  }
  label(70, vy + 120, 'КРОВЬ', 26, 'rgba(255,255,255,0.6)', 'left', 800);
  // spo2 ring
  const rx = 285, ry = 800, R = 132, col = sp > 90 ? C.green : sp > 75 ? C.amber : C.red;
  ctx.fillStyle = 'rgba(8,12,24,0.75)'; dot(rx, ry, R + 26);
  ctx.lineCap = 'round'; ctx.lineWidth = 24; ctx.strokeStyle = 'rgba(255,255,255,0.1)'; circle(rx, ry, R); ctx.stroke();
  ctx.strokeStyle = col; shadow(rgba(col, 0.7), 20); ctx.beginPath(); ctx.arc(rx, ry, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * sp / 100); ctx.stroke(); noShadow();
  label(rx, ry - 6, Math.round(sp) + '%', 74, col, 'center', 800, FM);
  label(rx, ry + 56, 'КИСЛОРОД', 24, 'rgba(255,255,255,0.65)', 'center', 800);
  // brain
  const B = A.brain, bx = 790, by = 810, empty = eOut(inv(T.s5empty, T.s5empty + 1.0, t));
  ctx.save(); ctx.translate(bx, by); ctx.scale(1.12, 1.12);
  ctx.fillStyle = mix('#f0a7b6', '#4a4f5c', empty); shadow(rgba(C.cyan, 0.35 * (1 - empty)), 40); ctx.fill(B.path); noShadow();
  ctx.save(); ctx.clip(B.path);
  ctx.strokeStyle = rgba('#7a2a40', 0.45 * (1 - empty) + 0.15); ctx.lineWidth = 5;
  for (const g of B.gyri) { ctx.beginPath(); g.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); }
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 3; ctx.stroke(B.path);
  for (const [i, j] of B.links) {
    const a = B.neurons[i], b = B.neurons[j], on = clamp(1 - empty * 1.4 + a.k * 0.4 - 0.2);
    ctx.strokeStyle = rgba(C.cyan, 0.5 * on); ctx.lineWidth = 2; line(a.x, a.y, b.x, b.y);
  }
  for (const n of B.neurons) {
    const on = clamp(1 - empty * 1.4 + n.k * 0.4 - 0.2), fl = 0.6 + 0.4 * Math.sin(t * 8 + n.k * 20);
    ctx.fillStyle = rgba('#d8fbff', on * fl); shadow(rgba(C.cyan, on), 14); dot(n.x, n.y, 5); noShadow();
  }
  if (t > T.s5joke) {
    const k = eBack(clamp((t - T.s5joke) / 0.3)), gl = Math.sin(t * 60) > 0.6 ? 6 : 0;
    ctx.save(); ctx.scale(k, k); ctx.font = `900 92px ${FH}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = C.red; ctx.fillText('404', gl - 3, -10); ctx.fillStyle = C.cyan; ctx.fillText('404', -gl + 3, -10); ctx.fillStyle = '#fff'; ctx.fillText('404', 0, -10);
    ctx.restore();
  }
  ctx.restore();
  chip(bx, 620, empty > 0.5 ? 'МОЗГ: ПУСТО' : 'МОЗГ', empty > 0.5 ? C.red : 'rgba(10,16,34,0.85)', '#fff', eBack(clamp((t - T.s5brain) / 0.3)), 30);
}
function snowflake(x, y, r, rot) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.strokeStyle = '#d4f7ff'; ctx.lineCap = 'round';
  shadow('rgba(120,220,255,0.95)', 34);
  for (let i = 0; i < 6; i++) {
    ctx.save(); ctx.rotate(i * Math.PI / 3); ctx.lineWidth = r * 0.075; line(0, 0, 0, -r);
    for (const f of [0.34, 0.58, 0.8]) { const l = r * (0.36 - f * 0.22); ctx.lineWidth = r * 0.05; line(0, -r * f, -l, -r * f - l * 0.85); line(0, -r * f, l, -r * f - l * 0.85); }
    ctx.restore();
  }
  ctx.lineWidth = r * 0.05; ctx.beginPath(); for (let i = 0; i <= 6; i++) { const a = i * Math.PI / 3 + Math.PI / 6; ctx.lineTo(Math.cos(a) * r * 0.2, Math.sin(a) * r * 0.2); } ctx.stroke();
  noShadow(); ctx.restore();
}
function thermometer(x, y, h, val) {
  const lvl = clamp((val - 30) / 10);
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.12)'; rr(x - 24, y - h, 48, h + 10, 24); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 3; rr(x - 24, y - h, 48, h + 10, 24); ctx.stroke();
  ctx.fillStyle = C.red; shadow(rgba(C.red, 0.7), 20); dot(x, y + 40, 46); rr(x - 12, y - h * lvl, 24, h * lvl + 20, 12); ctx.fill(); noShadow();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 3;
  for (let i = 0; i <= 10; i++) line(x + 30, y - h * i / 10, x + (i % 5 ? 42 : 54), y - h * i / 10);
  ctx.restore();
  label(x, y - h - 46, val.toFixed(1).replace('.', ',') + ' °C', 44, '#fff', 'center', 700, FM);
}
function snail(x, y, s, t) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = '#c9bc8f'; ctx.beginPath(); ctx.moveTo(-70, 0); ctx.quadraticCurveTo(-20, -18, 40, -14); ctx.quadraticCurveTo(70, -20, 72, -42); ctx.lineTo(84, -42); ctx.quadraticCurveTo(88, -6, 60, 0); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#c9bc8f'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  line(76, -40, 70 + Math.sin(t * 3) * 3, -70); line(82, -40, 92, -68 + Math.cos(t * 3) * 3);
  ctx.fillStyle = '#222'; dot(70 + Math.sin(t * 3) * 3, -72, 5); dot(92, -70 + Math.cos(t * 3) * 3, 5);
  ctx.fillStyle = '#b06a35'; dot(-8, -46, 40); ctx.strokeStyle = '#6e3c19'; ctx.lineWidth = 5;
  ctx.beginPath(); for (let a = 0; a < Math.PI * 5; a += 0.15) { const r = 36 - a * 2.2; ctx.lineTo(-8 + Math.cos(a) * r, -46 + Math.sin(a) * r); } ctx.stroke();
  ctx.restore();
}
function scene6(t, sc, lt, d) {
  drawSpace(t, { zoom: 1.05, dx: -50 - lt * 5, nebula: 0.75 });
  const mv = eInOut(inv(T.s6heat - 0.15, T.s6heat + 0.3, t));
  const fx = lerp(540, 165, mv), fy = lerp(900, 735, mv), fs = lerp(1, 0.4, mv);
  snowflake(fx, fy, 230 * fs * eBack(clamp(lt / 0.35)), t * 0.25);
  redX(fx, fy, 1.3 * fs, (t - T.s6x) / 0.22);
  if (mv < 0.3) chip(540, 1215, 'В КОСМОСЕ −270 °C?', 'rgba(10,16,34,0.85)', C.cyan, eBack(clamp(lt / 0.35)) * (1 - mv / 0.3), 32);
  if (t > T.s6heat - 0.15) {
    const ap = eOut(inv(T.s6heat - 0.1, T.s6heat + 0.35, t));
    ctx.save(); ctx.globalAlpha = ap;
    for (let i = 0; i < 4; i++) {
      const k = ((t * 0.25 + i / 4) % 1);
      ctx.strokeStyle = rgba('#ff9a3c', 0.5 * (1 - k)); ctx.lineWidth = 5; ctx.beginPath();
      for (let a = -1.2; a <= 1.2; a += 0.05) { const r = 140 + k * 200 + Math.sin(a * 14 + t * 4) * 6; ctx.lineTo(430 + Math.sin(a) * r, 930 - Math.cos(a) * r * 1.2); }
      ctx.stroke();
    }
    drawHuman(430, 1000, 0.6, 0.05, { t, rimCol: '#ffb36b' });
    thermometer(840, 1090, 330, lerp(36.6, 36.4, inv(T.s6heat, sc.end, t)));
    ctx.restore();
    chip(430, 660, 'ВАКУУМ = ТЕРМОС', 'rgba(10,16,34,0.85)', C.amber, eBack(clamp((t - T.s6air) / 0.3)), 32);
  }
  if (t > T.s6slow - 0.2) {
    const bp = eOut(clamp((t - T.s6slow + 0.2) / 0.35)), prog = 0.04 + 0.02 * inv(T.s6slow, sc.end, t);
    const bx = 120, bw = 840, by = 1236;
    ctx.save(); ctx.globalAlpha = bp;
    label(bx + 150, by - 40, 'ОСТЫВАНИЕ', 26, 'rgba(255,255,255,0.7)', 'left', 800);
    label(bx + bw, by - 40, 'ЧАСЫ, А НЕ СЕКУНДЫ', 26, C.amber, 'right', 800);
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; rr(bx, by - 13, bw, 26, 13); ctx.fill();
    ctx.fillStyle = C.cyan; rr(bx, by - 13, bw * prog, 26, 13); ctx.fill();
    snail(bx + bw * prog + 40, by - 14, 0.55, t);
    ctx.restore();
  }
}
function scene7(t, sc, lt, d) {
  const after = t >= EV.flash, k = inv(EV.flash, sc.end, t);
  drawSpace(t, { zoom: 1.02 - 0.04 * k, dx: lt * 6 });
  drawEarth(0, 40);
  const limp = after ? 1 : 0.35 * inv(sc.start, EV.flash, t);
  const hx = 540 + (after ? k * 60 : Math.sin(t * 0.6) * 12), hy = 960 + (after ? -k * 40 : 0);
  drawHuman(hx, hy, 1.0 - 0.18 * eOut(k), -0.1 + (after ? k * 0.5 : Math.sin(t * 0.5) * 0.05), { t: after ? 0 : t, limp, eyesClosed: after, noGlow: after });
  if (!after) {
    const kb = lastBeat(t), since = kb >= 0 ? t - TL.beats[kb] : 9, beat = Math.exp(-since * 6);
    const rin = lerp(900, 240, eIn(inv(sc.start, EV.flash, t))) - beat * 30;
    const g = ctx.createRadialGradient(540, 960, Math.max(10, rin), 540, 960, rin + 420);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.97)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = `rgba(120,0,10,${0.15 * beat * inv(sc.start, EV.flash, t)})`; ctx.fillRect(0, 0, W, H);
  }
}
function drawSuitFigure(x, y, s, slump, leak, t) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(slump * 0.35); ctx.scale(s, s);
  const ink = '#2b2318', suit = leak > 0 && Math.floor(t * 8) % 2 === 0 && leak < 1 ? '#ffd0c4' : '#efe6d2';
  ctx.lineWidth = 5; ctx.strokeStyle = ink; ctx.fillStyle = suit;
  rr(-46, -10, 92, 110, 30); ctx.fill(); ctx.stroke();
  for (const sd of [-1, 1]) { ctx.save(); ctx.translate(sd * 46, 10); ctx.rotate(sd * (0.25 + slump * 0.5)); rr(-16, 0, 32, 86, 16); ctx.fill(); ctx.stroke(); ctx.restore(); }
  for (const sd of [-1, 1]) { rr(sd * 24 - 18, 92, 36, 70, 16); ctx.fill(); ctx.stroke(); }
  ctx.save(); ctx.translate(0, -50); ctx.rotate(slump * 0.45);
  ctx.fillStyle = suit; dot(0, 0, 50); ctx.stroke();
  ctx.fillStyle = 'rgba(80,110,130,0.6)'; ell(0, 4, 32, 26); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.6)'; ell(-12, -6, 9, 6, -0.6); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#9a8f78'; rr(-30, 20, 60, 30, 6); ctx.fill(); ctx.stroke();
  if (leak > 0 && leak < 1) {
    for (let i = 0; i < 26; i++) {
      const f = (t * 2.2 + hash(i, 40)) % 1, a = -0.9 + (hash(i, 41) - 0.5) * 0.8;
      ctx.fillStyle = `rgba(255,255,255,${(1 - f) * 0.9})`; dot(46 + Math.cos(a) * f * 140, 30 + Math.sin(a) * f * 140, 3 + f * 5);
    }
  }
  ctx.restore();
}
function scene8(t, sc, lt, d) {
  ctx.fillStyle = '#0e0a06'; ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(540, 930, 100, 540, 930, 1100); g.addColorStop(0, 'rgba(120,85,45,0.35)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const fin = eInOut(inv(T.s8chance - 0.1, T.s8chance + 0.5, t));
  // card
  const ca = eOut(clamp(lt / 0.4));
  ctx.save(); ctx.globalAlpha = ca * lerp(1, 0.28, fin);
  ctx.translate(540, 1000 + (1 - ca) * 60 + fin * 70); ctx.rotate(-0.02); ctx.scale(lerp(1, 0.86, fin), lerp(1, 0.86, fin)); ctx.translate(-540, -1000);
  ctx.fillStyle = '#1b150d'; shadow('rgba(0,0,0,0.7)', 40, 10); rr(100, 770, 880, 470, 18); ctx.fill(); noShadow();
  ctx.strokeStyle = rgba(C.cream, 0.5); ctx.lineWidth = 3; rr(112, 782, 856, 446, 12); ctx.stroke();
  const yp = clamp((t - T.s8year) / 0.8), yt = '1966'.slice(0, Math.ceil(yp * 4));
  label(140, 830, yt, 56, C.cream, 'left', 800, FM);
  if (t > T.s8nasa) label(940, 830, 'NASA · ВАКУУМНАЯ КАМЕРА', 24, rgba(C.cream, 0.8), 'right', 800);
  ctx.strokeStyle = rgba(C.cream, 0.35); ctx.lineWidth = 2; line(140, 870, 940, 870);
  // chamber
  const chx = 430, chy = 1012;
  ctx.strokeStyle = C.cream; ctx.lineWidth = 4; ctx.fillStyle = '#231b11';
  rr(chx - 190, chy - 126, 380, 252, 40); ctx.fill(); ctx.stroke();
  for (let i = 1; i < 4; i++) { ctx.strokeStyle = rgba(C.cream, 0.25); line(chx - 190, chy - 126 + i * 63, chx - 120, chy - 126 + i * 63); line(chx + 120, chy - 126 + i * 63, chx + 190, chy - 126 + i * 63); }
  ctx.fillStyle = '#0d0b08'; dot(chx, chy, 100); ctx.strokeStyle = C.cream; ctx.lineWidth = 8; circle(chx, chy, 100); ctx.stroke();
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; ctx.fillStyle = C.cream; dot(chx + Math.cos(a) * 112, chy + Math.sin(a) * 112, 5); }
  ctx.save(); circle(chx, chy, 95); ctx.clip();
  const slump = eOut(inv(T.s8out, T.s8out + 0.8, t)) * (1 - 0.6 * eOut(inv(EV.revive, EV.revive + 1, t)));
  const leak = t < T.s8tear ? 0 : t < T.s8press ? 0.5 : 1;
  drawSuitFigure(chx, chy + 5, 0.62, slump, leak, t);
  if (t > T.s8press && t < T.s8press + 1.6) {
    const k = (t - T.s8press) / 1.6;
    ctx.strokeStyle = rgba(C.cream, 0.7 * (1 - k)); ctx.lineWidth = 4;
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r1 = 110 - k * 40; line(chx + Math.cos(a) * r1, chy + Math.sin(a) * r1, chx + Math.cos(a) * (r1 - 30), chy + Math.sin(a) * (r1 - 30)); }
  }
  ctx.restore();
  // gauge
  const pv = t < T.s8tear ? 0.26 : t < T.s8press ? lerp(0.26, 0.005, eOut(clamp((t - T.s8tear) / 0.6))) : lerp(0.005, 1, eOut(clamp((t - T.s8press) / 1.4)));
  ctx.save(); ctx.globalAlpha *= 1;
  const gx = 790, gy = 1010, gr = 74, a0 = Math.PI * 0.75, a1 = Math.PI * 2.25, a = lerp(a0, a1, pv);
  ctx.fillStyle = '#231b11'; dot(gx, gy, gr + 10); ctx.strokeStyle = C.cream; ctx.lineWidth = 4; circle(gx, gy, gr + 10); ctx.stroke();
  for (let i = 0; i <= 10; i++) { const aa = lerp(a0, a1, i / 10); ctx.lineWidth = 3; line(gx + Math.cos(aa) * (gr - 4), gy + Math.sin(aa) * (gr - 4), gx + Math.cos(aa) * (gr - (i % 5 ? 14 : 24)), gy + Math.sin(aa) * (gr - (i % 5 ? 14 : 24))); }
  seg(gx, gy, gx + Math.cos(a) * gr * 0.75, gy + Math.sin(a) * gr * 0.75, 5, pv < 0.1 ? C.red : C.cream); ctx.fillStyle = C.cream; dot(gx, gy, 7);
  label(gx, gy + gr + 40, 'ДАВЛЕНИЕ', 22, rgba(C.cream, 0.8), 'center', 800);
  ctx.restore();
  if (t > T.s8tear) chip(gx, 895, 'СКАФАНДР ПОРВАЛСЯ', '#3a0d0d', '#ff8a7a', eBack(clamp((t - T.s8tear) / 0.3)) * (1 - inv(T.s8press - 0.1, T.s8press + 0.1, t)), 22);
  if (t > T.s8press) chip(gx, 895, 'ДАВЛЕНИЕ ВЕРНУЛИ', '#0d2a17', C.green, eBack(clamp((t - T.s8press) / 0.3)), 22);
  if (t > T.s8out) {
    const k = eBack(clamp((t - T.s8out) / 0.3));
    ctx.save(); ctx.translate(chx + 120, chy - 105); ctx.scale(k, k);
    ctx.fillStyle = C.red; dot(0, 0, 52); label(0, 2, '14 с', 32, '#fff', 'center', 800, FM); ctx.restore();
  }
  label(140, 1196, 'ДЖИМ ЛЕБЛАН', 36, C.cream, 'left', 800, FM);
  label(940, 1195, 'СОТРУДНИК NASA', 22, rgba(C.cream, 0.7), 'right', 800);
  if (t > EV.revive) {
    const k = clamp((t - EV.revive) / 0.22), s = lerp(2.4, 1, eOut(k));
    ctx.save(); ctx.translate(700, 1110); ctx.rotate(-0.2); ctx.scale(s, s); ctx.globalAlpha *= clamp(k * 3);
    ctx.strokeStyle = C.green; ctx.lineWidth = 9; rr(-170, -56, 340, 112, 14); ctx.stroke();
    label(0, 4, 'ВЫЖИЛ', 76, C.green, 'center', 900);
    ctx.restore();
  }
  ctx.restore();
  // red timer
  const tp = eBack(clamp((lt - 0.1) / 0.35));
  const tx = 540, ty = lerp(668, 930, fin), ts = tp * lerp(0.8, 1.5, fin) * (1 + 0.03 * Math.sin(t * 9) * fin);
  ctx.save(); ctx.translate(tx, ty); ctx.scale(ts, ts);
  ctx.fillStyle = '#1a0306'; shadow(rgba(C.red, 0.6), 40); rr(-250, -62, 500, 124, 20); ctx.fill(); noShadow();
  ctx.strokeStyle = C.red; ctx.lineWidth = 4; rr(-250, -62, 500, 124, 20); ctx.stroke();
  ctx.font = `800 70px ${FM}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = C.red; shadow(rgba(C.red, 0.9), 22); ctx.fillText('1–2 МИНУТЫ', 0, 4); noShadow();
  ctx.restore();
  if (fin > 0.01) label(540, ty + 140 * ts / 1.5, 'ЧТОБЫ ВЕРНУТЬ ДАВЛЕНИЕ', 34, rgba('#ffffff', fin), 'center', 800);
  // film artifacts
  const r = rng(Math.floor(t * 24) + 99);
  ctx.fillStyle = `rgba(255,230,190,${0.03 + r() * 0.04})`; ctx.fillRect(0, 0, W, H);
  if (r() < 0.5) { ctx.strokeStyle = 'rgba(255,240,210,0.18)'; ctx.lineWidth = 2; const x = r() * W; line(x, 0, x + r() * 20, H); }
  for (let i = 0; i < 6; i++) { ctx.fillStyle = 'rgba(255,240,210,0.25)'; dot(r() * W, r() * H, r() * 3); }
}
function scene9(t, sc, lt, d) {
  const u = eInOut(inv(sc.start + 0.05, sc.start + 3.4, t));
  drawSpace(t, { zoom: lerp(1.15, 0.85, u), dx: lt * 4 });
  const R = Math.exp(lerp(Math.log(2500), Math.log(330), u)), f = (2500 - R) / (2500 - 330);
  const cy = lerp(1520 + 2500, 960, f);
  const worse = t > T.s9worse ? Math.exp(-(t - T.s9worse) * 2.5) : 0;
  ctx.save(); const S = R / 440; ctx.translate(540, cy); ctx.scale(S, S);
  ctx.drawImage(A.venus, -500, -500);
  if (worse > 0.01) { ctx.fillStyle = rgba(C.red, 0.35 * worse); dot(0, 0, 450); }
  ctx.restore();
  const hs = 0.9 / (1 + 30 * u);
  if (hs > 0.03) drawHuman(540 + u * 40, lerp(930, cy - R - 120 * (1 - u) - 40, u), hs, 0.4 + lt * 0.15, { t: 0, limp: 1, eyesClosed: true, noGlow: true });
  else { ctx.fillStyle = '#fff'; dot(580, cy - R - 40, 3); }
  if (t > T.s9venus) {
    const k = eBack(clamp((t - T.s9venus) / 0.35));
    chip(860, 640, 'ВЕНЕРА', '#c4421c', '#fff', k, 38, 'right');
    chip(860, 724, '+464 °C · 92 АТМ', 'rgba(10,16,34,0.85)', C.amber, eBack(clamp((t - T.s9venus - 0.2) / 0.35)), 28, 'right');
  }
}
const SCENES = { s1: scene1, s2: scene2, s3: scene3, s4: scene4, s5: scene5, s6: scene6, s7: scene7, s8: scene8, s9: scene9 };

/* ---------------- frame ---------------- */
function shakeAt(t) {
  let sx = 0, sy = 0;
  for (const s of SHAKES) {
    const k = (t - s.t) / s.d;
    if (k < 0 || k > 1) continue;
    const a = s.a * (1 - k) * (1 - k);
    sx += a * Math.sin(t * 91 + s.t); sy += a * Math.cos(t * 77 + s.t * 3);
  }
  return [sx, sy];
}
function draw(t) {
  const sc = sceneAt(t), lt = t - sc.start, d = sc.end - sc.start;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; noShadow(); ctx.setLineDash([]);
  const z = sc.id === 's1' ? 1 : 1 + 0.06 * (1 - eOut(clamp(lt / 0.35)));
  const [sx, sy] = shakeAt(t);
  ctx.save(); ctx.translate(W / 2 + sx, H / 2 + sy); ctx.scale(z, z); ctx.translate(-W / 2, -H / 2);
  SCENES[sc.id](t, sc, lt, d);
  ctx.restore();
  noShadow(); ctx.globalAlpha = 1;
  if (sc.id === 's7' && t >= EV.flash) {
    ctx.globalCompositeOperation = 'saturation'; ctx.fillStyle = 'hsl(0,0%,50%)'; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = 'rgba(0,0,8,0.4)'; ctx.fillRect(0, 0, W, H);
  }
  ctx.drawImage(A.vig, 0, 0);
  ctx.save(); ctx.globalCompositeOperation = 'overlay'; ctx.globalAlpha = sc.id === 's8' ? 0.22 : 0.08;
  ctx.drawImage(A.grain[Math.floor(t * 30) % A.grain.length], 0, 0, W, H); ctx.restore();
  // UI
  const [ux, uy] = [sx * 0.3, sy * 0.3];
  ctx.save(); ctx.translate(ux, uy);
  const uiA = sc.id === 's9' ? 1 - clamp(lt / 0.5) : 1;
  drawHUD(t, uiA);
  drawECG(t, uiA);
  drawHeadline(t, sc);
  drawCaptions(t);
  ctx.restore();
  // transitions & flashes
  if (sc.id !== 's1' && lt < 0.2) { ctx.fillStyle = `rgba(255,255,255,${0.42 * (1 - lt / 0.2)})`; ctx.fillRect(0, 0, W, H); }
  if (sc.id === 's7') {
    let a = 0;
    if (t < EV.flash) a = eIn(inv(EV.flash - 0.14, EV.flash, t));
    else a = 1 - eOut(inv(EV.flash + 0.08, EV.flash + 1.0, t));
    if (a > 0) { ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.fillRect(0, 0, W, H); }
  }
  if (t < 0.2) { ctx.fillStyle = `rgba(0,0,0,${1 - t / 0.2})`; ctx.fillRect(0, 0, W, H); }
}

window.init = async (tl) => {
  TL = tl; WORDS = tl.words; EV = tl.events;
  for (const s of tl.scenes) SC[s.id] = s;
  for (const f of [`900 80px ${FH}`, `800 40px ${FH}`, `700 40px ${FM}`, `800 40px ${FM}`]) { try { await document.fonts.load(f, 'АБВ'); } catch (e) {} }
  T = {
    s1suit: wordT('s1', 'скафандра'), s1sec: wordT('s1', 'пятнадцать'), s1err: wordT('s1', 'ошибка'),
    s2hold: wordT('s2', 'задержишь'), s2no: wordT('s2', 'надо'), s2exp: wordT('s2', 'расширится'), s2tear: wordT('s2', 'порвёт'), s2out: wordT('s2', 'выдохни'),
    s3x: wordT('s3', 'взорвётся') + 0.15, s3skin: wordT('s3', 'кожа'), s3puff: wordT('s3', 'раздует'), s3ham: wordT('s3', 'хомяка'),
    s4mouth: wordT('s4', 'рту'), s4boil: wordT('s4', 'закипает'),
    s5o2: wordT('s5', 'кислород'), s5brain: wordT('s5', 'мозг'), s5empty: wordT('s5', 'пустота'), s5joke: wordT('s5', 'некоторых'),
    s6x: wordT('s6', 'получится'), s6heat: wordT('s6', 'тепло'), s6air: wordT('s6', 'воздуха'), s6slow: wordT('s6', 'пизда'),
    s8year: wordT('s8', 'тысяча'), s8nasa: wordT('s8', 'наса'), s8tear: wordT('s8', 'порвался'), s8out: wordT('s8', 'отрубился'),
    s8press: wordT('s8', 'вернули'), s8chance: wordT('s8', 'шанс'),
    s9venus: wordT('s9', 'венере'), s9worse: wordT('s9', 'хуже'),
  };
  SHAKES = [
    { t: T.s1err, a: 6, d: 0.3 }, { t: T.s2tear, a: 18, d: 0.55 }, { t: T.s3x, a: 12, d: 0.35 }, { t: T.s6x, a: 12, d: 0.35 },
    { t: EV.flash, a: 22, d: 0.45 }, { t: EV.revive, a: 12, d: 0.3 }, { t: T.s9worse, a: 16, d: 0.7 },
  ];
  for (const s of tl.scenes) if (s.id !== 's1') SHAKES.push({ t: s.start, a: 7, d: 0.2 });
  A.starsFar = makeStars(1700, 2700, 1500, 1, false);
  A.starsNear = makeStars(1700, 2700, 140, 2, true);
  A.nebula = makeNebula(); A.vig = makeVignette(); A.earth = makeEarth(); A.venus = makeVenus();
  A.grain = [makeGrain(3), makeGrain(4), makeGrain(5)];
  A.lung = makeLungAssets();
  const lp = new Path2D();
  lp.moveTo(505, 800); lp.bezierCurveTo(470, 765, 405, 770, 375, 830); lp.bezierCurveTo(330, 915, 305, 1030, 315, 1110);
  lp.bezierCurveTo(325, 1160, 390, 1170, 455, 1140); lp.bezierCurveTo(505, 1118, 522, 1085, 518, 1035); lp.bezierCurveTo(512, 965, 525, 880, 505, 800); lp.closePath();
  A.lungPath = lp;
  A.brain = makeBrain();
  for (const id in HEAD) {
    ctx.font = `900 100px ${FH}`; ctx.letterSpacing = '-1px';
    const w = Math.max(...HEAD[id].lines.map(l => ctx.measureText(l).width));
    HEADFS[id] = Math.min(104, Math.floor(100 * 960 / w));
  }
  ctx.letterSpacing = '0px';
  buildChunks();
  return { headfs: HEADFS, chunks: CHUNKS.length };
};
window.renderFrame = (t, type = 'image/jpeg', q = 0.94) => { draw(t); return cv.toDataURL(type, q); };
