// Cinemáticas: escenas dibujadas en vivo en un canvas, con sonido de tráiler sintetizado.
// No usan video ni archivos con derechos: todo es código. Si hay arte de ChatGPT (assets/arte), lo usan.
import { getCtx, unlock } from './audio.js';
import { artImage } from './art.js';

const TAU = Math.PI * 2;
const FONT = '"Chakra", system-ui, sans-serif';
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const seg = (t, a, b) => clamp((t - a) / (b - a)); // avance de 0 a 1 entre los segundos a y b
const ease = {
  out: (p) => 1 - (1 - p) ** 3,
  in: (p) => p ** 3,
  inOut: (p) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2),
  back: (p) => 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2,
};
function rnd(seed) { let s = seed >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
function rgba(hex, a) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

// ================= Sonido de tráiler =================
class Sound {
  constructor() {
    const ctx = getCtx();
    this.ctx = ctx;
    if (!ctx) return;
    this.out = ctx.createGain();
    this.out.gain.value = 0.85;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.25;
    this.out.connect(comp).connect(ctx.destination);
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  get t() { return this.ctx.currentTime; }
  stop(fade = 0.4) {
    if (!this.ctx) return;
    const g = this.out.gain;
    g.cancelScheduledValues(this.t);
    g.setValueAtTime(g.value, this.t);
    g.linearRampToValueAtTime(0, this.t + fade);
    const out = this.out;
    setTimeout(() => { try { out.disconnect(); } catch { /* ya estaba */ } }, fade * 1000 + 100);
    this.ctx = null;
  }
  env(g, t, vol, a, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  osc(type, f, { at = 0, to = null, glide = 0.3, vol = 0.2, a = 0.005, d = 0.5, lp = null, dest = null } = {}) {
    if (!this.ctx) return;
    const t = this.t + at;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + glide);
    this.env(g, t, vol, a, d);
    let n = o;
    if (lp) { const fl = this.ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; n = o.connect(fl); }
    n.connect(g).connect(dest || this.out);
    o.start(t); o.stop(t + a + d + 0.05);
    return o;
  }
  noise({ at = 0, vol = 0.3, a = 0.005, d = 0.5, type = 'lowpass', f = 800, f2 = null, q = 0.8, glide = 0.5 } = {}) {
    if (!this.ctx) return;
    const t = this.t + at;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf; s.loop = true;
    const fl = this.ctx.createBiquadFilter();
    fl.type = type; fl.Q.value = q;
    fl.frequency.setValueAtTime(f, t);
    if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + glide);
    const g = this.ctx.createGain();
    this.env(g, t, vol, a, d);
    s.connect(fl).connect(g).connect(this.out);
    s.start(t); s.stop(t + a + d + 0.05);
  }
  // Golpe grave de tráiler
  boom(vol = 1, at = 0) {
    this.osc('sine', 120, { at, to: 30, glide: 1.1, vol: 0.9 * vol, d: 1.8 });
    this.osc('triangle', 70, { at, to: 28, glide: 0.8, vol: 0.4 * vol, d: 1.2 });
    this.noise({ at, vol: 0.55 * vol, f: 1400, f2: 90, glide: 0.7, d: 1.1 });
    this.osc('square', 1400, { at, to: 120, glide: 0.04, vol: 0.06 * vol, d: 0.06 });
  }
  // Impacto con eco metálico
  impact(vol = 1, at = 0) {
    this.boom(vol, at);
    [523, 1187, 1734, 2410, 3120].forEach((f, i) => this.osc('sine', f, { at, vol: 0.035 * vol / (i * 0.4 + 1), d: 2.2 }));
  }
  // Ruido que sube hasta el golpe
  riser(dur = 2, vol = 0.35, at = 0) {
    this.noise({ at, vol, a: dur * 0.95, d: 0.08, type: 'bandpass', f: 250, f2: 7000, glide: dur, q: 3 });
    this.osc('sawtooth', 70, { at, to: 700, glide: dur, vol: 0.06 * vol / 0.35, a: dur * 0.95, d: 0.08, lp: 1800 });
  }
  whoosh(vol = 0.4, at = 0, dur = 0.7) {
    this.noise({ at, vol, a: dur * 0.6, d: dur * 0.5, type: 'bandpass', f: 300, f2: 3500, glide: dur * 0.6, q: 1.5 });
  }
  heartbeat(at = 0, vol = 1) {
    this.osc('sine', 62, { at, to: 40, glide: 0.12, vol: 0.9 * vol, d: 0.22 });
    this.osc('sine', 58, { at: at + 0.26, to: 38, glide: 0.12, vol: 0.6 * vol, d: 0.25 });
  }
  // "BRAAAM": acorde de metales graves que se abre de golpe
  braam(at = 0, dur = 2.4, vol = 1, notes = [55, 82.4, 110, 130.8, 164.8]) {
    if (!this.ctx) return;
    const t = this.t + at;
    const fl = this.ctx.createBiquadFilter();
    fl.type = 'lowpass'; fl.Q.value = 2;
    fl.frequency.setValueAtTime(180, t);
    fl.frequency.exponentialRampToValueAtTime(2400, t + 0.09);
    fl.frequency.exponentialRampToValueAtTime(500, t + dur);
    const g = this.ctx.createGain();
    this.env(g, t, 0.22 * vol, 0.03, dur);
    fl.connect(g).connect(this.out);
    notes.forEach((f) => [-6, 6].forEach((det) => {
      const o = this.ctx.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
      o.connect(fl); o.start(t); o.stop(t + dur + 0.1);
    }));
  }
  // Colchón grave que crece
  drone(at = 0, dur = 8, f = 41.2, vol = 0.14) {
    if (!this.ctx) return;
    const t = this.t + at;
    const fl = this.ctx.createBiquadFilter();
    fl.type = 'lowpass'; fl.frequency.setValueAtTime(160, t); fl.frequency.linearRampToValueAtTime(420, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(2.5, dur * 0.4));
    g.gain.setValueAtTime(vol, t + dur - 1);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    fl.connect(g).connect(this.out);
    [f, f * 1.006, f * 2 * 0.996, f * 3.01].forEach((x, i) => {
      const o = this.ctx.createOscillator();
      o.type = i === 3 ? 'triangle' : 'sawtooth'; o.frequency.value = x;
      o.connect(fl); o.start(t); o.stop(t + dur + 0.1);
    });
  }
  // Coro sintético (voces en "aaah")
  choir(at = 0, dur = 6, notes = [220, 261.6, 329.6], vol = 0.05) {
    if (!this.ctx) return;
    const t = this.t + at;
    const fl = this.ctx.createBiquadFilter();
    fl.type = 'bandpass'; fl.frequency.value = 900; fl.Q.value = 0.7;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.45);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    fl.connect(g).connect(this.out);
    const lfo = this.ctx.createOscillator(); lfo.frequency.value = 5.2;
    const lg = this.ctx.createGain(); lg.gain.value = 4;
    lfo.connect(lg); lfo.start(t); lfo.stop(t + dur + 0.1);
    notes.forEach((f) => [-9, 0, 9].forEach((det) => {
      const o = this.ctx.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
      lg.connect(o.frequency);
      o.connect(fl); o.start(t); o.stop(t + dur + 0.1);
    }));
  }
  thunder(at = 0, vol = 0.5) {
    this.noise({ at, vol, a: 0.02, d: 2.4, f: 700, f2: 120, glide: 2 });
    for (let i = 0; i < 5; i++) this.noise({ at: at + Math.random() * 0.4, vol: vol * 0.5, d: 0.12, type: 'highpass', f: 1800 });
  }
  glitch(at = 0, n = 6) {
    for (let i = 0; i < n; i++) this.osc('square', 200 + Math.random() * 2200, { at: at + i * 0.045, vol: 0.05, d: 0.03 });
  }
  tick() { this.osc('square', 2300 + Math.random() * 300, { vol: 0.025, d: 0.015 }); }
  shimmer(at = 0) { [1318, 1568, 1976, 2637, 3136].forEach((f, i) => this.osc('triangle', f, { at: at + i * 0.07, vol: 0.06, d: 1.6 })); }
  subdrop(at = 0) { this.osc('sine', 90, { at, to: 24, glide: 1.6, vol: 0.8, a: 0.01, d: 2 }); }
  silence(at, dur) { // corta todo un instante (truco de tráiler antes del golpe)
    if (!this.ctx) return;
    const g = this.out.gain; const t = this.t + at;
    g.setValueAtTime(0.85, t); g.linearRampToValueAtTime(0.0001, t + 0.08);
    g.setValueAtTime(0.0001, t + dur); g.linearRampToValueAtTime(0.85, t + dur + 0.02);
  }
}

// ================= Reproductor =================
let grain = null;
function grainCanvas() {
  if (grain) return grain;
  grain = document.createElement('canvas');
  grain.width = grain.height = 192;
  const g = grain.getContext('2d');
  const im = g.createImageData(192, 192);
  for (let i = 0; i < im.data.length; i += 4) { const v = Math.random() * 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; }
  g.putImageData(im, 0, 0);
  return grain;
}

let active = null;
export function isPlaying() { return !!active; }

// shots: [{ d: segundos, draw(g, t) }]; cues: [{ at: segundos, fn(sound, g) }]
// mode: 'full' (pantalla completa, botón Saltar), 'tap' (pantalla completa, un toque la saltea), 'overlay' (encima de la pelea, no bloquea)
function play({ shots, cues = [], mode = 'tap', letterbox = true, gate = null, holdLast = false }) {
  if (active) active.finish(true);
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = `cine ${mode}`;
    el.innerHTML = `<canvas></canvas>${mode === 'overlay' ? '' : '<button class="cine-skip hidden" type="button">Saltar ⏭</button>'}`;
    document.body.appendChild(el);
    const canvas = el.querySelector('canvas');
    const c = canvas.getContext('2d');
    const skipBtn = el.querySelector('.cine-skip');
    const total = shots.reduce((a, s) => a + s.d, 0);
    const g = { c, W: 0, H: 0, u: 1, T: 0, dt: 0, shake: 0, flash: 0, flashColor: '#fff', mem: {}, sound: null, ended: false, waitingTap: false };
    g.kick = (n) => { g.shake = Math.max(g.shake, n); };
    g.flashOn = (a = 1, color = '#fff') => { g.flash = Math.max(g.flash, a); g.flashColor = color; };
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => {
      const w = window.innerWidth; const h = window.innerHeight;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
      g.W = w; g.H = h; g.u = Math.min(w, h * 0.62) / 100;
      g.mem = { ...g.mem, sky: null, city: null };
    };
    resize();
    window.addEventListener('resize', resize);

    let start = 0; let last = 0; let raf = 0; let cueIdx = 0;
    let started = !gate;
    let done = false;
    const player = {
      finish(skipped) {
        if (done) return;
        done = true;
        cancelAnimationFrame(raf);
        window.removeEventListener('resize', resize);
        window.removeEventListener('keydown', onKey);
        g.sound?.stop(skipped ? 0.25 : 0.6);
        el.classList.add('out');
        setTimeout(() => el.remove(), mode === 'overlay' ? 200 : 380);
        active = null;
        resolve(skipped ? 'skipped' : 'done');
      },
    };
    active = player;

    const begin = () => {
      started = true;
      unlock();
      g.sound = new Sound();
      start = performance.now();
      last = start;
      if (skipBtn) setTimeout(() => skipBtn.classList.remove('hidden'), mode === 'full' ? 900 : 300);
    };
    if (!gate) begin();

    const onTap = (e) => {
      if (e.target === skipBtn) return;
      if (!started) { begin(); return; }
      const onLast = holdLast && g.lastShot === shots[shots.length - 1];
      if (g.waitingTap || onLast || mode === 'tap') player.finish(!(g.waitingTap || onLast));
    };
    if (mode !== 'overlay') el.addEventListener('pointerdown', onTap);
    skipBtn?.addEventListener('click', (e) => { e.stopPropagation(); player.finish(true); });
    const onKey = (e) => {
      if (e.key === 'Escape') player.finish(true);
      else if (e.key === 'Enter' || e.key === ' ') onTap({ target: null });
    };
    if (mode !== 'overlay') window.addEventListener('keydown', onKey);

    const frame = (now) => {
      if (done) return;
      raf = requestAnimationFrame(frame);
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!started) { gate(g, now / 1000); return; }
      g.dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      g.T = (now - start) / 1000;
      while (cueIdx < cues.length && cues[cueIdx].at <= g.T) { const cu = cues[cueIdx++]; if (g.sound) cu.fn(g.sound, g); else cu.fn(null, g); }
      if (g.T >= total) {
        if (!holdLast) { player.finish(false); return; }
        g.waitingTap = true;
      }
      // escena actual (la última sigue animándose mientras espera el toque)
      let acc = 0; let shot = shots[shots.length - 1]; let t = g.T - (total - shot.d);
      for (const s of shots) { if (g.T < acc + s.d) { shot = s; t = g.T - acc; break; } acc += s.d; }
      if (shot !== g.lastShot) { g.lastShot = shot; g.mem.shot = {}; }
      c.save();
      if (mode === 'overlay') c.clearRect(0, 0, g.W, g.H);
      else { c.fillStyle = '#000'; c.fillRect(0, 0, g.W, g.H); }
      if (g.shake > 0.3) c.translate((Math.random() - 0.5) * g.shake, (Math.random() - 0.5) * g.shake);
      g.shake *= Math.pow(0.0015, g.dt);
      shot.draw(g, t);
      c.restore();
      post(g, mode, letterbox);
    };
    raf = requestAnimationFrame(frame);
  });
}

function post(g, mode, letterbox) {
  const { c, W, H } = g;
  if (mode !== 'overlay') {
    // viñeta
    const v = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.7)');
    c.fillStyle = v; c.fillRect(0, 0, W, H);
    // grano de película
    c.save();
    c.globalAlpha = 0.07;
    c.globalCompositeOperation = 'overlay';
    const p = c.createPattern(grainCanvas(), 'repeat');
    c.translate(Math.random() * 192, Math.random() * 192);
    c.fillStyle = p; c.fillRect(-192, -192, W + 384, H + 384);
    c.restore();
  }
  if (g.flash > 0.01) {
    c.fillStyle = g.flashColor; c.globalAlpha = Math.min(1, g.flash); c.fillRect(0, 0, W, H); c.globalAlpha = 1;
    g.flash *= Math.pow(0.004, g.dt);
  }
  if (letterbox) {
    const k = ease.out(clamp(g.T / 0.6));
    const bar = Math.min(H * 0.09, 70) * k;
    c.fillStyle = '#000';
    c.fillRect(0, 0, W, bar); c.fillRect(0, H - bar, W, bar);
  }
}

// ================= Dibujo =================
function txt(g, s, x, y, size, o = {}) {
  const { c, W } = g;
  const { color = '#fff', glow = null, blur = 18, weight = 700, align = 'center', alpha = 1, spacing = 0, italic = false, fit = 0.9, stroke = null } = o;
  if (alpha <= 0) return;
  c.save();
  c.globalAlpha *= alpha;
  let sz = size;
  const setFont = () => { c.font = `${italic ? 'italic ' : ''}${weight} ${sz}px ${FONT}`; };
  setFont();
  if ('letterSpacing' in c) c.letterSpacing = `${spacing * sz}px`;
  const w = c.measureText(s).width;
  if (fit && w > W * fit) { sz *= (W * fit) / w; setFont(); if ('letterSpacing' in c) c.letterSpacing = `${spacing * sz}px`; }
  c.textAlign = align; c.textBaseline = 'middle';
  if (glow) { c.shadowColor = glow; c.shadowBlur = blur; }
  if (stroke) { c.lineWidth = Math.max(1, sz * 0.05); c.strokeStyle = stroke; c.strokeText(s, x, y); }
  c.fillStyle = color;
  c.fillText(s, x, y);
  if (glow) { c.shadowBlur = blur * 0.4; c.fillText(s, x, y); }
  c.restore();
  return sz;
}
// Texto que se escribe letra por letra
const typed = (s, p) => s.slice(0, Math.floor(s.length * clamp(p)));

// Texto que entra, se queda y sale (subtítulo de tráiler)
function caption(g, s, t, a, b, y, size, o = {}) {
  if (t < a || t > b) return;
  const fin = Math.min(0.5, (b - a) * 0.25);
  const alpha = Math.min(seg(t, a, a + 0.45), 1 - seg(t, b - fin, b));
  const dy = (1 - ease.out(seg(t, a, a + 0.6))) * g.u * 3;
  txt(g, s, g.W / 2, y + dy, size, { alpha, spacing: 0.06, ...o });
}

function stars(g, n, alpha = 1, seed = 7) {
  const { c, W, H } = g; const r = rnd(seed);
  c.save();
  for (let i = 0; i < n; i++) {
    const x = r() * W; const y = r() * H * 0.75; const s = r() * 1.4 + 0.3; const tw = 0.5 + 0.5 * Math.sin(g.T * (1 + r() * 3) + i);
    c.globalAlpha = alpha * (0.3 + 0.7 * tw) * (1 - y / (H * 0.8));
    c.fillStyle = r() < 0.2 ? '#cbb8ff' : '#dfefff';
    c.fillRect(x, y, s, s);
  }
  c.restore();
}

// Ciudad en silueta con ventanas encendidas; lights = fracción de luces prendidas
function city(g, baseY, lights = 1, tint = '#ffd98a', fire = 0) {
  const { c, W, H } = g;
  if (!g.mem.city) {
    const r = rnd(31); const b = []; let x = -10;
    while (x < W + 10) {
      const w = (0.05 + r() * 0.09) * Math.max(W, 380);
      const h = (0.08 + r() ** 1.6 * 0.26) * H;
      const wins = [];
      for (let yy = 8; yy < h - 6; yy += 9) for (let xx = 5; xx < w - 5; xx += 8) if (r() < 0.55) wins.push([xx, yy, r()]);
      b.push({ x, w, h, wins, ant: r() < 0.25 });
      x += w + r() * 4;
    }
    g.mem.city = b;
  }
  c.save();
  if (fire > 0) {
    const fg = c.createLinearGradient(0, baseY - H * 0.25, 0, baseY);
    fg.addColorStop(0, 'rgba(255,80,30,0)'); fg.addColorStop(1, `rgba(255,90,30,${0.55 * fire})`);
    c.fillStyle = fg; c.fillRect(0, baseY - H * 0.25, W, H * 0.25);
  }
  for (const bl of g.mem.city) {
    c.fillStyle = '#05050b';
    c.fillRect(bl.x, baseY - bl.h, bl.w, bl.h + H);
    if (bl.ant) c.fillRect(bl.x + bl.w / 2 - 1, baseY - bl.h - 18, 2, 18);
    for (const [wx, wy, k] of bl.wins) {
      if (k > lights) continue;
      c.fillStyle = rgba(tint, 0.35 + 0.5 * k);
      c.fillRect(bl.x + wx, baseY - bl.h + wy, 3, 4);
    }
  }
  c.fillStyle = '#05050b'; c.fillRect(0, baseY, W, H);
  c.restore();
}

function skyGrad(g, top, mid, bottom) {
  const { c, W, H } = g;
  const s = c.createLinearGradient(0, 0, 0, H);
  s.addColorStop(0, top); s.addColorStop(0.6, mid); s.addColorStop(1, bottom);
  c.fillStyle = s; c.fillRect(-20, -20, W + 40, H + 40);
}

function lightning(g, x1, y1, x2, y2, seed, color = '#e6d6ff', width = 2) {
  const { c } = g; const r = rnd(seed);
  const pts = [[x1, y1]]; const n = 9;
  for (let i = 1; i < n; i++) {
    const p = i / n; const dx = x2 - x1; const dy = y2 - y1; const len = Math.hypot(dx, dy);
    const off = (r() - 0.5) * len * 0.22;
    pts.push([x1 + dx * p + (-dy / len) * off, y1 + dy * p + (dx / len) * off]);
  }
  pts.push([x2, y2]);
  c.save();
  c.strokeStyle = color; c.lineWidth = width; c.shadowColor = color; c.shadowBlur = 16; c.lineJoin = 'round';
  c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke();
  c.lineWidth = width * 0.4; c.strokeStyle = '#fff'; c.stroke();
  c.restore();
}

// Grieta con forma de ojo (portal en el cielo). open: 0 cerrado, 1 abierto
function rift(g, x, y, w, h, open, hue = 275, t = 0) {
  const { c } = g;
  const ww = Math.max(2, w * open);
  c.save();
  c.translate(x, y);
  const R = Math.max(ww, h) * 1.4;
  const glow = c.createRadialGradient(0, 0, 0, 0, 0, R);
  glow.addColorStop(0, `hsla(${hue},100%,72%,${0.25 + 0.4 * open})`);
  glow.addColorStop(0.4, `hsla(${hue},100%,55%,${0.12 + 0.15 * open})`);
  glow.addColorStop(1, 'hsla(0,0%,0%,0)');
  c.fillStyle = glow; c.fillRect(-R, -R, R * 2, R * 2);
  const eye = () => { c.beginPath(); c.moveTo(0, -h / 2); c.quadraticCurveTo(ww / 2, 0, 0, h / 2); c.quadraticCurveTo(-ww / 2, 0, 0, -h / 2); c.closePath(); };
  c.save();
  eye(); c.clip();
  const inner = c.createRadialGradient(0, 0, 0, 0, 0, h / 2);
  inner.addColorStop(0, '#000'); inner.addColorStop(0.5, `hsl(${hue},80%,12%)`); inner.addColorStop(1, `hsl(${hue},90%,45%)`);
  c.fillStyle = inner; c.fillRect(-ww, -h, ww * 2, h * 2);
  c.lineWidth = 2;
  for (let i = 0; i < 16; i++) {
    const rr = (h / 2) * (0.15 + (i / 16) * 0.95);
    const a0 = t * (1.6 - i * 0.06) + i * 1.3;
    c.strokeStyle = `hsla(${hue + i * 4},100%,${55 + i * 2}%,${0.18 + 0.03 * i})`;
    c.beginPath(); c.ellipse(0, 0, rr * 0.45, rr, 0, a0, a0 + 2.2); c.stroke();
  }
  c.restore();
  eye();
  c.strokeStyle = `hsla(${hue},100%,85%,${0.6 + 0.4 * open})`; c.lineWidth = 2.5; c.shadowColor = `hsl(${hue},100%,70%)`; c.shadowBlur = 25; c.stroke();
  c.restore();
}

// Portal redondo con remolino
function portalRing(g, x, y, r, t, color, alpha = 1) {
  const { c } = g;
  if (r <= 1) return;
  c.save();
  c.globalAlpha = alpha;
  c.translate(x, y);
  const og = c.createRadialGradient(0, 0, r * 0.8, 0, 0, r * 1.9);
  og.addColorStop(0, rgba(color, 0.45)); og.addColorStop(1, rgba(color, 0));
  c.fillStyle = og; c.beginPath(); c.arc(0, 0, r * 1.9, 0, TAU); c.fill();
  const ig = c.createRadialGradient(0, 0, 0, 0, 0, r);
  ig.addColorStop(0, '#000'); ig.addColorStop(0.55, rgba(color, 0.25)); ig.addColorStop(1, rgba(color, 0.85));
  c.fillStyle = ig; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
  c.lineCap = 'round';
  for (let k = 0; k < 5; k++) {
    c.beginPath();
    for (let i = 0; i <= 40; i++) {
      const p = i / 40; const a = t * 2.2 + k * (TAU / 5) + p * 4.2; const rr = r * (1 - p * 0.92);
      const px = Math.cos(a) * rr; const py = Math.sin(a) * rr;
      i ? c.lineTo(px, py) : c.moveTo(px, py);
    }
    c.strokeStyle = rgba('#ffffff', 0.18); c.lineWidth = r * 0.05; c.stroke();
  }
  c.rotate(-t * 0.8);
  c.setLineDash([r * 0.18, r * 0.09]);
  c.strokeStyle = rgba(color, 0.9); c.lineWidth = r * 0.035; c.shadowColor = color; c.shadowBlur = 24;
  c.beginPath(); c.arc(0, 0, r * 1.08, 0, TAU); c.stroke();
  c.setLineDash([]);
  c.strokeStyle = '#ffffff'; c.lineWidth = r * 0.02;
  c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke();
  c.restore();
}

// Cazador de espaldas, a puño limpio (sin guantes). x,y = pies; h = altura
function hunter(g, x, y, h, t, { aura = 0, eyes = 0 } = {}) {
  const { c } = g;
  const wind = Math.sin(t * 5) * 0.5 + Math.sin(t * 8.3) * 0.3;
  c.save();
  c.translate(x, y);
  if (aura > 0) {
    const ag = c.createRadialGradient(0, -h * 0.5, h * 0.1, 0, -h * 0.5, h * 0.8);
    ag.addColorStop(0, `rgba(80,190,255,${0.35 * aura})`); ag.addColorStop(1, 'rgba(80,190,255,0)');
    c.fillStyle = ag; c.fillRect(-h, -h * 1.4, h * 2, h * 1.6);
  }
  c.fillStyle = '#03040a';
  c.shadowColor = aura > 0 ? `rgba(110,210,255,${0.6 + 0.4 * aura})` : 'rgba(120,150,255,.55)';
  c.shadowBlur = h * 0.05 + aura * h * 0.08;
  const P = (pts) => { c.beginPath(); pts.forEach(([px, py], i) => (i ? c.lineTo(px * h, py * h) : c.moveTo(px * h, py * h))); c.closePath(); c.fill(); };
  // bufanda al viento
  c.beginPath();
  c.moveTo(-0.03 * h, -0.83 * h);
  for (let i = 0; i <= 10; i++) { const p = i / 10; c.lineTo((0.05 + p * 0.42) * h, (-0.83 + p * 0.05 + Math.sin(t * 7 - p * 5) * 0.03 * p) * h); }
  for (let i = 10; i >= 0; i--) { const p = i / 10; c.lineTo((0.05 + p * 0.42) * h, (-0.8 + p * 0.07 + Math.sin(t * 7 - p * 5) * 0.03 * p) * h); }
  c.closePath(); c.fill();
  // piernas
  P([[-0.1, -0.48], [-0.02, -0.48], [-0.06, -0.02], [-0.15, 0], [-0.14, -0.03]]);
  P([[0.02, -0.48], [0.1, -0.48], [0.15, -0.03], [0.16, 0], [0.07, -0.02]]);
  // campera con faldones al viento
  P([[-0.17, -0.8], [0.17, -0.8], [0.13, -0.5], [0.15 + wind * 0.03, -0.37], [0.03, -0.4], [-0.03, -0.4], [-0.15 + wind * 0.02, -0.36], [-0.13, -0.5]]);
  // brazos y puños desnudos
  P([[-0.17, -0.8], [-0.11, -0.78], [-0.17, -0.52], [-0.22, -0.53]]);
  P([[0.17, -0.8], [0.11, -0.78], [0.17, -0.52], [0.22, -0.53]]);
  c.beginPath(); c.arc(-0.2 * h, -0.5 * h, 0.034 * h, 0, TAU); c.arc(0.2 * h, -0.5 * h, 0.034 * h, 0, TAU); c.fill();
  // cuello, cabeza y pelo
  P([[-0.03, -0.84], [0.03, -0.84], [0.03, -0.79], [-0.03, -0.79]]);
  c.beginPath(); c.arc(0, -0.895 * h, 0.06 * h, 0, TAU); c.fill();
  P([[-0.065, -0.9], [-0.08, -0.97], [-0.035, -0.945], [-0.02, -1.0], [0.015, -0.955], [0.05, -0.99], [0.055, -0.94], [0.085, -0.95], [0.065, -0.88]]);
  c.restore();
  if (aura > 0) { // chispas azules en los puños
    c.save(); c.globalCompositeOperation = 'lighter';
    [-0.2, 0.2].forEach((fx) => {
      const pg = c.createRadialGradient(x + fx * h, y - 0.5 * h, 0, x + fx * h, y - 0.5 * h, h * 0.12);
      pg.addColorStop(0, `rgba(160,230,255,${0.8 * aura})`); pg.addColorStop(1, 'rgba(60,160,255,0)');
      c.fillStyle = pg; c.fillRect(x + fx * h - h * 0.12, y - 0.62 * h, h * 0.24, h * 0.24);
    });
    c.restore();
  }
}

// Cabeza de monstruo gigante saliendo del portal
function monster(g, x, y, s, eyes, t) {
  const { c } = g;
  c.save();
  c.translate(x, y);
  c.fillStyle = '#020104';
  c.shadowColor = 'rgba(255,40,80,.6)'; c.shadowBlur = s * 0.12;
  c.beginPath();
  c.moveTo(-0.48 * s, 0.35 * s);
  c.quadraticCurveTo(-0.95 * s, 0.05 * s, -1.05 * s, -0.75 * s); // cuerno izq
  c.quadraticCurveTo(-0.7 * s, -0.25 * s, -0.36 * s, -0.25 * s);
  c.quadraticCurveTo(0, -0.62 * s, 0.36 * s, -0.25 * s);
  c.quadraticCurveTo(0.7 * s, -0.25 * s, 1.05 * s, -0.75 * s); // cuerno der
  c.quadraticCurveTo(0.95 * s, 0.05 * s, 0.48 * s, 0.35 * s);
  c.quadraticCurveTo(0.42 * s, 0.75 * s, 0.16 * s, 0.95 * s);
  c.lineTo(0.08 * s, 1.05 * s); c.lineTo(0, 0.92 * s); c.lineTo(-0.08 * s, 1.05 * s); c.lineTo(-0.16 * s, 0.95 * s);
  c.quadraticCurveTo(-0.42 * s, 0.75 * s, -0.48 * s, 0.35 * s);
  c.closePath(); c.fill();
  // hombros que empujan desde atrás
  c.beginPath(); c.ellipse(0, 1.55 * s, 1.3 * s, 0.55 * s, 0, Math.PI, TAU); c.fill();
  if (eyes > 0) {
    c.globalCompositeOperation = 'lighter';
    [-1, 1].forEach((side) => {
      const ex = side * 0.2 * s; const ey = 0.02 * s;
      const eg = c.createRadialGradient(ex, ey, 0, ex, ey, s * 0.35);
      eg.addColorStop(0, `rgba(255,60,80,${0.9 * eyes})`); eg.addColorStop(1, 'rgba(255,0,40,0)');
      c.fillStyle = eg; c.fillRect(ex - s * 0.35, ey - s * 0.35, s * 0.7, s * 0.7);
      c.fillStyle = `rgba(255,220,220,${eyes})`;
      c.beginPath(); c.ellipse(ex, ey, s * 0.09, s * 0.025, side * -0.35, 0, TAU); c.fill();
    });
  }
  c.restore();
}

function particles(g, key, n, make, step) {
  const m = g.mem.shot;
  if (!m[key]) m[key] = Array.from({ length: n }, (_, i) => make(i, true));
  const { c } = g;
  c.save();
  m[key].forEach((p, i) => { if (!step(p, c)) m[key][i] = make(i, false); });
  c.restore();
}

function embers(g, n = 60, color = [255, 140, 60], alpha = 1) {
  const { W, H, dt } = g;
  particles(g, 'emb', n, (i, first) => ({ x: Math.random() * W, y: first ? Math.random() * H : H + 10, v: 20 + Math.random() * 60, s: 1 + Math.random() * 2.5, w: Math.random() * TAU }), (p, c) => {
    p.y -= p.v * dt; p.x += Math.sin(g.T * 1.3 + p.w) * 20 * dt;
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = `rgba(${color[0]},${color[1]},${color[2]},${alpha * (0.4 + 0.6 * Math.abs(Math.sin(g.T * 3 + p.w)))})`;
    c.fillRect(p.x, p.y, p.s, p.s);
    return p.y > -10;
  });
}

function shockwave(g, x, y, p, color = '#9fe3ff', maxR = null) {
  if (p <= 0 || p >= 1) return;
  const { c } = g; const R = (maxR || Math.max(g.W, g.H)) * ease.out(p);
  c.save();
  c.strokeStyle = rgba(color, 1 - p); c.lineWidth = 3 + 18 * (1 - p); c.shadowColor = color; c.shadowBlur = 30;
  c.beginPath(); c.arc(x, y, R, 0, TAU); c.stroke();
  c.restore();
}

function speedLines(g, x, y, k, color = '#ffffff', n = 70) {
  const { c, W, H } = g; const r = rnd(Math.floor(g.T * 30));
  c.save();
  c.strokeStyle = rgba(color, 0.25 + 0.5 * k); c.lineWidth = 1.5;
  for (let i = 0; i < n; i++) {
    const a = r() * TAU; const R0 = (0.25 + r() * 0.5) * Math.max(W, H) * (1 - k * 0.6); const len = (0.1 + r() * 0.4) * Math.max(W, H) * k;
    c.beginPath(); c.moveTo(x + Math.cos(a) * R0, y + Math.sin(a) * R0); c.lineTo(x + Math.cos(a) * (R0 + len), y + Math.sin(a) * (R0 + len)); c.stroke();
  }
  c.restore();
}

// Imagen a pantalla completa (recorte tipo "cover") con zoom lento
function cover(g, img, zoom = 1, ox = 0.5, oy = 0.5, alpha = 1) {
  const { c, W, H } = g;
  const s = Math.max(W / img.naturalWidth, H / img.naturalHeight) * zoom;
  const w = img.naturalWidth * s; const h = img.naturalHeight * s;
  c.save(); c.globalAlpha = alpha;
  c.drawImage(img, (W - w) * ox, (H - h) * oy, w, h);
  c.restore();
}

// Título con letras que caen de a una
function slamWord(g, word, x, y, size, t, { start = 0, gap = 0.11, color = null, glow = '#6fc8ff', shine = 0 } = {}) {
  const { c, W } = g;
  c.save();
  c.font = `900 ${size}px ${FONT}`;
  if ('letterSpacing' in c) c.letterSpacing = `${size * 0.08}px`;
  let total = c.measureText(word).width;
  let sz = size;
  if (total > W * 0.92) { sz = size * (W * 0.92) / total; c.font = `900 ${sz}px ${FONT}`; if ('letterSpacing' in c) c.letterSpacing = `${sz * 0.08}px`; total = c.measureText(word).width; }
  c.textAlign = 'left'; c.textBaseline = 'middle';
  let x0 = x - total / 2;
  const grad = c.createLinearGradient(0, y - sz / 2, 0, y + sz / 2);
  grad.addColorStop(0, '#ffffff'); grad.addColorStop(0.45, color || '#cfeaff'); grad.addColorStop(0.55, '#5a73b5'); grad.addColorStop(1, '#e8f6ff');
  for (let i = 0; i < word.length; i++) {
    const ch = word[i];
    const prefix = c.measureText(word.slice(0, i)).width;
    const p = seg(t, start + i * gap, start + i * gap + 0.22);
    if (p <= 0) continue;
    const k = 1 + (1 - ease.out(p)) * 2.2;
    const cw = c.measureText(ch).width;
    c.save();
    c.translate(x0 + prefix + cw / 2, y);
    c.scale(k, k);
    c.globalAlpha = p;
    c.shadowColor = glow; c.shadowBlur = 26;
    c.fillStyle = grad;
    c.fillText(ch, -cw / 2, 0);
    c.restore();
  }
  if (shine > 0 && shine < 1) { // brillo que cruza el título
    const sx = x0 - total * 0.3 + total * 1.6 * shine;
    const sg = c.createLinearGradient(sx - sz, 0, sx + sz, 0);
    sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.5, 'rgba(255,255,255,.85)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = sg; c.fillText(word, x0, y);
  }
  c.restore();
}

// Ventana del "Sistema"
function systemWindow(g, t, lines, { title = 'SISTEMA', w = 0.86, color = '#4fc3ff', startAt = 0.9, perLine = 0.75 } = {}) {
  const { c, W, H, u } = g;
  const pw = Math.min(W * w, 520); const ph = Math.min(H * 0.5, u * 70);
  const cx = W / 2; const cy = H * 0.47;
  const ox = ease.out(seg(t, 0, 0.35)); const oy = ease.out(seg(t, 0.3, 0.7));
  const ww = Math.max(4, pw * ox); const hh = Math.max(2, ph * oy);
  c.save();
  c.fillStyle = 'rgba(8,18,44,.82)'; c.strokeStyle = color; c.lineWidth = 1.5; c.shadowColor = color; c.shadowBlur = 22;
  c.fillRect(cx - ww / 2, cy - hh / 2, ww, hh);
  c.strokeRect(cx - ww / 2, cy - hh / 2, ww, hh);
  c.shadowBlur = 0;
  // esquinas marcadas
  const k = u * 3;
  c.lineWidth = 3;
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sy]) => {
    const x = cx + sx * ww / 2; const y = cy + sy * hh / 2;
    c.beginPath(); c.moveTo(x - sx * k, y); c.lineTo(x, y); c.lineTo(x, y - sy * k); c.stroke();
  });
  // líneas de escaneo
  c.globalAlpha = 0.12; c.fillStyle = color;
  for (let y = cy - hh / 2; y < cy + hh / 2; y += 4) c.fillRect(cx - ww / 2, y, ww, 1);
  c.restore();
  if (oy < 1) return 0;
  const glitch = Math.random() < 0.06 ? (Math.random() - 0.5) * 8 : 0;
  txt(g, `⟨ ${title} ⟩`, cx + glitch, cy - ph / 2 + u * 7, u * 5.2, { color: '#bfe9ff', glow: color, spacing: 0.3, alpha: seg(t, 0.7, 0.9) });
  c.save(); c.globalAlpha = 0.5; c.fillStyle = color; c.fillRect(cx - pw * 0.38, cy - ph / 2 + u * 12, pw * 0.76, 1); c.restore();
  let shown = 0;
  lines.forEach((ln, i) => {
    const a = startAt + i * perLine;
    const s = typed(ln.text, seg(t, a, a + Math.max(0.35, ln.text.length * 0.028)));
    shown += s.length;
    if (!s) return;
    txt(g, s + (s.length < ln.text.length ? '▌' : ''), cx, cy - ph / 2 + u * (20 + i * 10), u * (ln.size || 4.6), { color: ln.color || '#e8f6ff', glow: ln.glow || null, weight: ln.weight || 600, fit: 0.8 });
  });
  return shown;
}

function typeTicks(g, n) { // un clic por letra nueva
  const m = g.mem.shot;
  if (n > (m.ticks || 0)) { if (g.sound && Math.random() < 0.7) g.sound.tick(); m.ticks = n; }
}

// ================= Cinemática de apertura =================
const HERO = ['inicio', 'cazador'];
const INTRO_BOSSES = ['Caballero del Abismo', 'Titán de Hierro Rojo', 'Bestia de Escarcha'];
export function preloadArt() {
  artImage(...HERO);
  INTRO_BOSSES.forEach((b) => artImage('jefes', b));
}

function gateScreen(label) {
  return (g, now) => {
    const { c, W, H, u } = g;
    c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
    const pulse = 0.5 + 0.5 * Math.sin(now * 2.4);
    const rg = c.createRadialGradient(W / 2, H * 0.45, 0, W / 2, H * 0.45, Math.max(W, H) * 0.5);
    rg.addColorStop(0, `rgba(110,70,255,${0.12 + 0.08 * pulse})`); rg.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = rg; c.fillRect(0, 0, W, H);
    g.T = now;
    stars(g, 50, 0.6, 3);
    txt(g, label, W / 2, H * 0.5, u * 6.2, { color: '#e8f1ff', glow: '#7b5bff', spacing: 0.22, alpha: 0.55 + 0.45 * pulse });
    txt(g, '🔊 Subí el volumen', W / 2, H * 0.58, u * 3.6, { color: '#8f9bbf', weight: 600, alpha: 0.85 });
  };
}

export function opening({ name = 'Cazador', short = false } = {}) {
  preloadArt();
  const titleShot = {
    d: short ? 4.2 : 6,
    draw(g, t) {
      const { c, W, H, u } = g;
      skyGrad(g, '#05030d', '#0d0724', '#140a33');
      stars(g, 90, 0.8, 9);
      const pr = Math.min(W, H) * 0.42 * ease.back(seg(t, 0, 1.1));
      portalRing(g, W / 2, H * 0.44, pr, t * 0.6, '#7b5bff', 0.55);
      embers(g, 50, [140, 190, 255], 0.8);
      const ts = u * 15;
      slamWord(g, 'PORTALES', W / 2, H * 0.44, ts, t, { start: 0.25, gap: 0.1, shine: seg(t, 1.5, 2.6) });
      shockwave(g, W / 2, H * 0.44, seg(t, 1.05, 1.9), '#9fd8ff');
      caption(g, 'ENTRENÁ · PELEÁ · DESPERTÁ', t, 1.6, 99, H * 0.44 + ts * 0.85, u * 4, { color: '#a9c4ff', glow: '#4fc3ff', spacing: 0.3 });
      if (t > 2.6) txt(g, 'TOCÁ PARA EMPEZAR', W / 2, H * 0.8, u * 4.2, { color: '#fff', glow: '#7b5bff', spacing: 0.25, alpha: 0.45 + 0.55 * Math.abs(Math.sin(t * 2.5)) });
    },
  };
  const titleCues = (base) => [
    ...'PORTALES'.split('').map((_, i) => ({ at: base + 0.25 + i * 0.1, fn: (s, g) => { s?.osc('square', 140 - i * 6, { to: 50, glide: 0.08, vol: 0.12, d: 0.1 }); s?.noise({ vol: 0.12, d: 0.08, f: 3000 }); g.kick(4); } })),
    { at: base + 1.05, fn: (s, g) => { s?.braam(0, 3, 1.1); s?.impact(1); g.kick(22); g.flashOn(0.6, '#bfe0ff'); } },
    { at: base + 1.6, fn: (s) => s?.choir(0, 4.5, [220, 277.2, 329.6, 440], 0.035) },
  ];
  if (short) {
    return play({ shots: [titleShot], cues: titleCues(0), mode: 'tap', holdLast: true, gate: gateScreen('TOCÁ PARA ENTRAR') });
  }
  const hero = () => artImage(...HERO);
  const shots = [
    { // 1. Negro y latidos
      d: 5,
      draw(g, t) {
        const { H, u } = g;
        stars(g, 60, seg(t, 0, 3) * 0.7, 5);
        caption(g, 'Hace diez años…', t, 0.5, 4.6, H * 0.45, u * 6, { color: '#cfd8ff', weight: 600 });
        caption(g, 'el cielo se partió.', t, 2.1, 4.6, H * 0.53, u * 6, { color: '#ffffff', glow: '#7b5bff' });
      },
    },
    { // 2. La grieta se abre sobre la ciudad
      d: 6,
      draw(g, t) {
        const { c, W, H, u } = g;
        const z = 1 + 0.08 * ease.inOut(t / 6);
        c.save(); c.translate(W / 2, H * 0.3); c.scale(z, z); c.translate(-W / 2, -H * 0.3);
        skyGrad(g, '#03030a', '#0e0b2a', '#2a1650');
        stars(g, 120, 1, 11);
        const open = ease.out(seg(t, 1.8, 3.4));
        if (t > 0.5) {
          const grow = ease.out(seg(t, 0.5, 1.6));
          if (open < 0.05) lightning(g, W / 2, H * 0.3 - H * 0.12 * grow, W / 2, H * 0.3 + H * 0.12 * grow, 3, '#d8c8ff', 2.5);
          rift(g, W / 2, H * 0.3, W * 0.5, H * 0.26 * grow, open, 275, t);
        }
        if (open > 0.3 && Math.sin(t * 23) > 0.55) {
          lightning(g, W / 2, H * 0.3, W * (0.05 + (Math.floor(t * 5) % 3) * 0.1), H * 0.05, Math.floor(t * 9), '#e2d4ff', 2);
          lightning(g, W / 2, H * 0.32, W * 0.95, H * (0.12 + (Math.floor(t * 4) % 2) * 0.1), Math.floor(t * 7) + 50, '#e2d4ff', 2);
        }
        // luz del portal sobre los techos
        const lg = c.createRadialGradient(W / 2, H * 0.3, 0, W / 2, H * 0.3, H * 0.7);
        lg.addColorStop(0, `rgba(150,90,255,${0.35 * open})`); lg.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = lg; c.fillRect(0, 0, W, H);
        city(g, H * 0.86, 1);
        c.restore();
        caption(g, 'Se abrieron los Portales.', t, 3.4, 6, H * 0.72, u * 6.4, { glow: '#a67bff' });
      },
    },
    { // 3. Los monstruos salen y la ciudad cae
      d: 6,
      draw(g, t) {
        const { c, W, H, u } = g;
        const z = 1.08 + 0.06 * (t / 6);
        c.save(); c.translate(W / 2, H * 0.3); c.scale(z, z); c.translate(-W / 2, -H * 0.3);
        skyGrad(g, '#0a0206', '#2a0716', '#5a1020');
        stars(g, 60, 0.5, 11);
        // portales más chicos que se abren a los costados
        rift(g, W * 0.15, H * 0.16, W * 0.16, H * 0.1, ease.out(seg(t, 1.5, 2.3)), 330, t);
        rift(g, W * 0.86, H * 0.2, W * 0.16, H * 0.12, ease.out(seg(t, 2.1, 2.9)), 300, t);
        rift(g, W / 2, H * 0.3, W * 0.62, H * 0.3, 1, 280, t + 6);
        // el monstruo asoma
        const em = ease.out(seg(t, 0.4, 2.2));
        const bossImg = artImage('jefes', INTRO_BOSSES[0]);
        if (bossImg) {
          const bh = H * 0.3; const bw = bh * (bossImg.naturalWidth / bossImg.naturalHeight); const by = H * 0.44 - bh * (0.25 + 0.5 * em);
          c.save();
          c.globalAlpha = em;
          if ('filter' in c) c.filter = 'brightness(0.12) saturate(0)';
          c.shadowColor = 'rgba(255,40,80,.8)'; c.shadowBlur = 40;
          c.drawImage(bossImg, W / 2 - bw / 2, by, bw, bh);
          c.restore();
          eyesGlow(g, W / 2, by + bh * 0.2, bh * 0.07, seg(t, 1.4, 1.7));
        } else {
          // asoma desde adentro de la grieta
          const rh = H * 0.3; const rw = W * 0.62;
          c.save();
          c.beginPath(); c.moveTo(W / 2, H * 0.3 - rh / 2); c.quadraticCurveTo(W / 2 + rw / 2, H * 0.3, W / 2, H * 0.3 + rh / 2); c.quadraticCurveTo(W / 2 - rw / 2, H * 0.3, W / 2, H * 0.3 - rh / 2); c.clip();
          monster(g, W / 2, H * 0.42 - H * 0.14 * em, H * 0.095, seg(t, 1.4, 1.7), t);
          c.restore();
        }
        city(g, H * 0.86, 1 - ease.inOut(seg(t, 1.6, 4.5)), '#ffd98a', seg(t, 1.6, 3.5));
        c.restore();
        embers(g, 90, [255, 120, 50]);
        caption(g, 'Y de ellos salieron monstruos.', t, 2.2, 6, H * 0.68, u * 6, { glow: '#ff4d6d' });
        caption(g, 'Las ciudades cayeron en una noche.', t, 3.8, 6, H * 0.76, u * 4.4, { color: '#ffc2c2', weight: 600 });
      },
    },
    { // 4. El cazador entre las ruinas
      d: 6.5,
      draw(g, t) {
        const { c, W, H, u } = g;
        const awake = seg(t, 4.3, 4.6);
        const img = hero();
        if (img) {
          cover(g, img, 1.04 + 0.08 * (t / 6.5), 0.5, 0.35);
          c.fillStyle = `rgba(4,8,24,${0.35 - 0.2 * awake})`; c.fillRect(0, 0, W, H);
          const tg = c.createLinearGradient(0, 0, 0, H * 0.4); // sombra arriba para leer el texto
          tg.addColorStop(0, 'rgba(0,0,0,.85)'); tg.addColorStop(1, 'rgba(0,0,0,0)');
          c.fillStyle = tg; c.fillRect(0, 0, W, H * 0.4);
          if (awake > 0) {
            c.save(); c.globalCompositeOperation = 'lighter';
            const ag = c.createRadialGradient(W / 2, H * 0.62, 0, W / 2, H * 0.62, H * 0.4);
            ag.addColorStop(0, `rgba(90,190,255,${0.35 * awake})`); ag.addColorStop(1, 'rgba(0,0,0,0)');
            c.fillStyle = ag; c.fillRect(0, 0, W, H); c.restore();
          }
        } else {
          const z = 1 + 0.06 * (t / 6.5);
          c.save(); c.translate(W / 2, H * 0.8); c.scale(z, z); c.translate(-W / 2, -H * 0.8);
          skyGrad(g, '#070a16', '#141c36', '#2b3150');
          rift(g, W * 0.5, H * 0.33, W * 0.24, H * 0.16, 1, 270, t);
          city(g, H * 0.72, 0, '#000');
          // escombros
          c.fillStyle = '#04050a';
          c.beginPath(); c.moveTo(0, H * 0.86); c.lineTo(W * 0.2, H * 0.8); c.lineTo(W * 0.35, H * 0.83); c.lineTo(W * 0.5, H * 0.78); c.lineTo(W * 0.66, H * 0.82); c.lineTo(W * 0.85, H * 0.79); c.lineTo(W, H * 0.84); c.lineTo(W, H); c.lineTo(0, H); c.fill();
          hunter(g, W / 2, H * 0.8, H * 0.3, t, { aura: awake });
          c.restore();
        }
        // ceniza que cae con viento
        particles(g, 'ash', 110, (i, first) => ({ x: Math.random() * W * 1.3, y: first ? Math.random() * H : -10, v: 40 + Math.random() * 90, s: 1 + Math.random() * 2 }), (p, cc) => {
          p.y += p.v * g.dt; p.x -= p.v * 0.6 * g.dt;
          cc.fillStyle = 'rgba(200,210,235,.5)'; cc.fillRect(p.x, p.y, p.s, p.s);
          return p.y < H + 10;
        });
        caption(g, 'Las armas comunes no servían.', t, 0.5, 2.7, H * 0.2, u * 5.4, { color: '#d6deff', weight: 600 });
        caption(g, 'Pero algunos humanos…', t, 2.7, 4.3, H * 0.2, u * 5.4, { color: '#d6deff', weight: 600 });
        if (t > 4.3) {
          const k = ease.back(seg(t, 4.3, 4.7));
          txt(g, 'DESPERTARON', W / 2, H * 0.2, u * 10 * (0.6 + 0.4 * k), { glow: '#4fc3ff', blur: 30, spacing: 0.12, alpha: seg(t, 4.3, 4.45) });
        }
      },
    },
    { // 5. El Sistema te elige
      d: 6.8,
      draw(g, t) {
        const { c, W, H, u } = g;
        c.fillStyle = '#02050e'; c.fillRect(0, 0, W, H);
        c.save(); c.strokeStyle = 'rgba(79,195,255,.08)'; c.lineWidth = 1;
        const off = (t * 20) % 40;
        for (let x = -40 + off; x < W; x += 40) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
        for (let y = -40 + off; y < H; y += 40) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
        c.restore();
        const n = systemWindow(g, t, [
          { text: `Candidato detectado: ${name.toUpperCase()}` },
          { text: 'Arma: tu propio cuerpo.' },
          { text: 'Condición: entrenar cada día.' },
          { text: 'Recompensa: poder sin límite.', color: '#ffe066', glow: '#ffb13b' },
        ]);
        typeTicks(g, n);
        if (t > 4.4) {
          const fl = Math.random() < 0.15 ? 0.4 : 1;
          txt(g, '¿ACEPTÁS?', W / 2, H * 0.47 + u * 19, u * 7, { color: '#ff6b8a', glow: '#ff2d55', spacing: 0.2, alpha: seg(t, 4.4, 4.6) * fl });
        }
        if (t > 5.3) {
          const pressed = t > 5.9;
          const bw = u * 34; const bh = u * 9; const bx = W / 2 - bw / 2; const by = H * 0.8 - bh / 2;
          c.save();
          c.globalAlpha = seg(t, 5.3, 5.5);
          c.fillStyle = pressed ? '#4fc3ff' : 'rgba(79,195,255,.15)'; c.strokeStyle = '#4fc3ff'; c.lineWidth = 2; c.shadowColor = '#4fc3ff'; c.shadowBlur = pressed ? 40 : 14;
          c.fillRect(bx, by, bw, bh); c.strokeRect(bx, by, bw, bh);
          c.restore();
          txt(g, 'ACEPTO', W / 2, H * 0.8, u * 5, { color: pressed ? '#02101e' : '#e8f6ff', spacing: 0.3, alpha: seg(t, 5.3, 5.5) });
        }
      },
    },
    { // 6. Despertar y golpe
      d: 3.6,
      draw(g, t) {
        const { c, W, H, u } = g;
        // ojos que se abren
        if (t < 1.5) {
          const op = ease.out(seg(t, 0.15, 0.7)) * (1 - seg(t, 1.3, 1.5));
          [-1, 1].forEach((s) => {
            const ex = W / 2 + s * W * 0.16; const ey = H * 0.45;
            c.save(); c.globalCompositeOperation = 'lighter';
            const eg = c.createRadialGradient(ex, ey, 0, ex, ey, W * 0.25);
            eg.addColorStop(0, `rgba(120,210,255,${0.7 * op})`); eg.addColorStop(1, 'rgba(0,80,255,0)');
            c.fillStyle = eg; c.fillRect(ex - W * 0.25, ey - W * 0.25, W * 0.5, W * 0.5);
            c.fillStyle = `rgba(230,250,255,${op})`;
            c.beginPath(); c.ellipse(ex, ey, W * 0.09, Math.max(0.5, H * 0.012 * op), s * 0.12, 0, TAU); c.fill();
            c.restore();
          });
          // destello horizontal
          c.save(); c.globalCompositeOperation = 'lighter';
          const fg = c.createLinearGradient(0, 0, W, 0);
          fg.addColorStop(0, 'rgba(80,180,255,0)'); fg.addColorStop(0.5, `rgba(180,230,255,${0.5 * op})`); fg.addColorStop(1, 'rgba(80,180,255,0)');
          c.fillStyle = fg; c.fillRect(0, H * 0.45 - 1.5, W, 3); c.restore();
        }
        if (t > 1.2 && t < 1.75) speedLines(g, W / 2, H * 0.47, ease.in(seg(t, 1.2, 1.75)), '#bfe6ff');
        if (t >= 1.75) {
          // impacto: anillos, rayos y vidrios
          const p = seg(t, 1.75, 3.2);
          const bg = c.createRadialGradient(W / 2, H * 0.47, 0, W / 2, H * 0.47, Math.max(W, H));
          bg.addColorStop(0, `rgba(80,170,255,${0.5 * (1 - p)})`); bg.addColorStop(1, 'rgba(0,0,0,0)');
          c.fillStyle = bg; c.fillRect(0, 0, W, H);
          shockwave(g, W / 2, H * 0.47, p, '#9fe3ff');
          shockwave(g, W / 2, H * 0.47, seg(t, 1.9, 3.4), '#a67bff');
          const r = rnd(77);
          c.save();
          for (let i = 0; i < 26; i++) {
            const a = r() * TAU; const sp = (0.3 + r() * 0.9) * Math.max(W, H) * ease.out(p);
            const x = W / 2 + Math.cos(a) * sp; const y = H * 0.47 + Math.sin(a) * sp; const s = u * (1 + r() * 3);
            c.fillStyle = `rgba(200,235,255,${0.8 * (1 - p)})`;
            c.save(); c.translate(x, y); c.rotate(a + t * 4); c.beginPath(); c.moveTo(0, -s); c.lineTo(s * 0.6, s); c.lineTo(-s * 0.6, s * 0.4); c.fill(); c.restore();
          }
          c.strokeStyle = `rgba(220,240,255,${0.7 * (1 - p * 0.7)})`; c.lineWidth = 1.5;
          for (let i = 0; i < 9; i++) { // grietas en la "pantalla"
            const a = r() * TAU; let x = W / 2; let y = H * 0.47;
            c.beginPath(); c.moveTo(x, y);
            for (let k = 0; k < 6; k++) { x += Math.cos(a + (r() - 0.5) * 0.8) * u * 9; y += Math.sin(a + (r() - 0.5) * 0.8) * u * 9; c.lineTo(x, y); }
            c.stroke();
          }
          c.restore();
          const k = ease.back(seg(t, 1.9, 2.25));
          const ab = Math.max(0, 1 - seg(t, 1.9, 2.4)) * u * 1.2; // aberración de color
          if (ab > 0.2) {
            txt(g, 'TU CUERPO ES TU ARMA', W / 2 - ab, H * 0.47, u * 8 * (0.7 + 0.3 * k), { color: 'rgba(255,40,90,.7)', spacing: 0.08, alpha: seg(t, 1.9, 2.0) });
            txt(g, 'TU CUERPO ES TU ARMA', W / 2 + ab, H * 0.47, u * 8 * (0.7 + 0.3 * k), { color: 'rgba(40,200,255,.7)', spacing: 0.08, alpha: seg(t, 1.9, 2.0) });
          }
          txt(g, 'TU CUERPO ES TU ARMA', W / 2, H * 0.47, u * 8 * (0.7 + 0.3 * k), { glow: '#4fc3ff', blur: 30, spacing: 0.08, alpha: seg(t, 1.9, 2.0) });
        }
      },
    },
    titleShot,
  ];
  // Tiempos de cada escena para ubicar los sonidos
  const at = []; shots.reduce((a, s) => { at.push(a); return a + s.d; }, 0);
  const cues = [
    { at: 0, fn: (s) => { s?.drone(0, 23.5, 41.2, 0.13); s?.heartbeat(0.4); s?.heartbeat(1.7, 0.8); s?.heartbeat(3, 1); s?.heartbeat(4.2, 1.1); } },
    // grieta
    { at: at[1] + 0.5, fn: (s) => s?.thunder(0, 0.35) },
    { at: at[1] + 0.4, fn: (s) => s?.riser(1.4, 0.25) },
    { at: at[1] + 1.8, fn: (s, g) => { s?.boom(1); s?.braam(0, 2.6, 0.9, [41.2, 61.7, 82.4, 98]); g.kick(18); g.flashOn(0.8, '#d9c6ff'); } },
    { at: at[1] + 3.6, fn: (s) => s?.thunder(0, 0.3) },
    // monstruos
    { at: at[2] + 0.3, fn: (s) => s?.riser(1.1, 0.3) },
    { at: at[2] + 1.4, fn: (s, g) => { s?.impact(1.1); s?.braam(0, 3, 1.1, [36.7, 55, 73.4, 87.3]); g.kick(26); g.flashOn(0.35, '#ff3355'); } },
    { at: at[2] + 1.6, fn: (s) => s?.choir(0, 4.5, [146.8, 174.6, 220], 0.03) },
    { at: at[2] + 3.8, fn: (s, g) => { s?.boom(0.6); g.kick(8); } },
    // cazador
    { at: at[3] + 0.1, fn: (s) => { s?.whoosh(0.25, 0, 1.4); s?.choir(0, 6.4, [220, 261.6, 329.6, 392], 0.04); } },
    { at: at[3] + 3.1, fn: (s) => s?.riser(1.2, 0.3) },
    { at: at[3] + 4.3, fn: (s, g) => { s?.impact(1.2); s?.braam(0, 2.5, 1, [55, 82.4, 110, 138.6]); g.kick(20); g.flashOn(0.75, '#bfe6ff'); } },
    // sistema
    { at: at[4] + 0.05, fn: (s) => { s?.glitch(0, 8); s?.osc('sine', 880, { at: 0.3, vol: 0.08, d: 0.5 }); s?.osc('sine', 1320, { at: 0.42, vol: 0.06, d: 0.6 }); } },
    { at: at[4] + 0.2, fn: (s) => s?.drone(0, 6.4, 55, 0.08) },
    { at: at[4] + 4.4, fn: (s) => { s?.glitch(0, 5); s?.osc('sawtooth', 220, { to: 180, glide: 0.4, vol: 0.06, d: 0.5, lp: 900 }); } },
    { at: at[4] + 5.9, fn: (s, g) => { s?.boom(0.7); s?.shimmer(); g.flashOn(0.5, '#4fc3ff'); g.kick(10); } },
    // golpe
    { at: at[5] + 0.1, fn: (s) => s?.riser(1.55, 0.4) },
    { at: at[5] + 1.2, fn: (s) => s?.whoosh(0.5, 0, 0.5) },
    { at: at[5] + 1.75, fn: (s, g) => { s?.impact(1.4); s?.subdrop(); s?.braam(0, 3.2, 1.2); g.kick(38); g.flashOn(1, '#ffffff'); } },
    ...titleCues(at[6]),
  ];
  return play({ shots, cues, mode: 'full', holdLast: true, gate: gateScreen('TOCÁ PARA DESPERTAR') });
}

function eyesGlow(g, x, y, s, k) {
  if (k <= 0) return;
  const { c } = g;
  c.save(); c.globalCompositeOperation = 'lighter';
  [-1, 1].forEach((side) => {
    const ex = x + side * s * 1.4;
    const eg = c.createRadialGradient(ex, y, 0, ex, y, s * 2.5);
    eg.addColorStop(0, `rgba(255,60,80,${0.9 * k})`); eg.addColorStop(1, 'rgba(255,0,40,0)');
    c.fillStyle = eg; c.fillRect(ex - s * 2.5, y - s * 2.5, s * 5, s * 5);
  });
  c.restore();
}

// ================= Entrada al portal =================
export function portalEntry(portal, { name = 'Cazador' } = {}) {
  if (portal.kind === 'ring') return ringEntry(portal, name);
  const color = portal.tier?.color || '#7b5bff';
  const raid = portal.kind === 'raid';
  const tower = portal.kind === 'tower';
  const top = raid ? '⚠ ALERTA · DEFENSA DE LA BASE' : tower ? 'TORRE DEL ABISMO' : (/^portal/i.test(portal.tier?.label || '') ? portal.tier.label : `Portal · ${portal.tier?.label || ''}`).toUpperCase();
  const big = tower ? `PISO ${portal.floor.n}` : portal.boss.name.toUpperCase();
  const sub = tower ? `${portal.floor.guardian ? 'Guardián' : 'Jefe'}: ${portal.boss.name} · Nivel ${portal.level}`
    : raid ? 'Frená la oleada antes de que destruya tu base'
    : `Nivel ${portal.level}${portal.rank ? ` · Rango ${portal.rank.label}` : ''} · 10 monstruos y el jefe`;
  artImage('jefes', portal.boss.name);
  const shot = {
    d: 3.4,
    draw(g, t) {
      const { c, W, H, u } = g;
      skyGrad(g, '#020108', '#080418', raid ? '#2a0808' : '#0c0626');
      if (raid && Math.sin(t * 9) > 0) { c.fillStyle = 'rgba(255,40,40,.08)'; c.fillRect(0, 0, W, H); }
      const warp = ease.in(seg(t, 2.0, 3.1));
      const r = Math.min(W, H) * 0.3 * ease.back(seg(t, 0.05, 0.75)) * (1 + warp * 6);
      portalRing(g, W / 2, H * 0.46, r, t * (1 + warp * 4), color);
      // silueta del jefe adentro del portal
      const bi = artImage('jefes', portal.boss.name);
      if (bi && t > 0.4 && warp < 0.6) {
        const bh = r * 1.5; const bw = bh * (bi.naturalWidth / bi.naturalHeight);
        c.save(); c.globalAlpha = seg(t, 0.4, 1) * (1 - warp * 1.6) * 0.85;
        if ('filter' in c) c.filter = 'brightness(0.15)';
        c.drawImage(bi, W / 2 - bw / 2, H * 0.46 - bh * 0.5, bw, bh);
        c.restore();
      }
      if (warp > 0) speedLines(g, W / 2, H * 0.46, warp, color, 90);
      const a = 1 - seg(t, 2.0, 2.4);
      txt(g, top, W / 2, H * 0.16, u * 3.8, { color, glow: color, spacing: 0.3, alpha: seg(t, 0.2, 0.5) * a });
      const k = ease.back(seg(t, 0.55, 0.9));
      txt(g, big, W / 2, H * 0.24, u * 8.5 * (0.7 + 0.3 * k), { glow: color, blur: 26, spacing: 0.06, alpha: seg(t, 0.55, 0.65) * a });
      caption(g, sub, t, 0.9, 2.4, H * 0.8, u * 3.8, { color: '#d6deff', weight: 600 });
    },
  };
  const cues = [
    { at: 0, fn: (s) => { s?.whoosh(0.35, 0, 0.8); s?.drone(0, 3.4, 49, 0.1); if (raid) { s?.osc('sawtooth', 660, { vol: 0.06, d: 0.3 }); s?.osc('sawtooth', 660, { at: 0.45, vol: 0.06, d: 0.3 }); } } },
    { at: 0.55, fn: (s, g) => { s?.boom(0.8); s?.braam(0, 1.6, 0.8); g.kick(14); } },
    { at: 1.6, fn: (s) => s?.riser(1.45, 0.38) },
    { at: 3.05, fn: (s, g) => { s?.impact(1); g.flashOn(1, '#ffffff'); } },
  ];
  return play({ shots: [shot], cues, mode: 'tap' });
}

function ringEntry(portal, name) {
  const r = portal.rival || {};
  const shot = {
    d: 3.6,
    draw(g, t) {
      const { c, W, H, u } = g;
      const k = ease.out(seg(t, 0, 0.45));
      // mitades en diagonal que se cierran
      c.save();
      c.fillStyle = '#0a1a3a';
      c.beginPath(); c.moveTo(-W * (1 - k), 0); c.lineTo(W * 0.62 - W * (1 - k), 0); c.lineTo(W * 0.38 - W * (1 - k), H); c.lineTo(-W * (1 - k), H); c.fill();
      c.fillStyle = '#3a1a06';
      c.beginPath(); c.moveTo(W * 0.62 + W * (1 - k), 0); c.lineTo(W * 2, 0); c.lineTo(W * 2, H); c.lineTo(W * 0.38 + W * (1 - k), H); c.fill();
      c.strokeStyle = '#ffd23f'; c.lineWidth = 3; c.shadowColor = '#ffd23f'; c.shadowBlur = 20;
      c.beginPath(); c.moveTo(W * 0.62, 0); c.lineTo(W * 0.38, H); c.stroke();
      c.restore();
      // reflectores
      c.save(); c.globalCompositeOperation = 'lighter';
      [0.2, 0.8].forEach((x, i) => {
        const sw = Math.sin(t * 1.5 + i * 2) * W * 0.1;
        const lg = c.createLinearGradient(W * x, 0, W * x + sw, H);
        lg.addColorStop(0, 'rgba(255,240,200,.25)'); lg.addColorStop(1, 'rgba(255,240,200,0)');
        c.fillStyle = lg; c.beginPath(); c.moveTo(W * x - 10, 0); c.lineTo(W * x + 10, 0); c.lineTo(W * x + sw + W * 0.18, H); c.lineTo(W * x + sw - W * 0.18, H); c.fill();
      });
      c.restore();
      const a1 = seg(t, 0.35, 0.55); const a2 = seg(t, 0.75, 0.95);
      txt(g, 'VOS', W * 0.3 - (1 - a1) * W * 0.2, H * 0.3, u * 5, { color: '#7fd8ff', spacing: 0.3, alpha: a1 });
      txt(g, name.toUpperCase(), W * 0.3 - (1 - a1) * W * 0.2, H * 0.37, u * 7, { glow: '#4fc3ff', alpha: a1, fit: 0.45 });
      txt(g, `"${r.nick || ''}"`, W * 0.7 + (1 - a2) * W * 0.2, H * 0.6, u * 4.4, { color: '#ffd23f', weight: 600, alpha: a2, fit: 0.45 });
      txt(g, (r.first ? `${r.first} ${r.last || ''}` : portal.boss.name).toUpperCase(), W * 0.7 + (1 - a2) * W * 0.2, H * 0.67, u * 6.4, { glow: '#ff9d2f', alpha: a2, fit: 0.45 });
      txt(g, r.style || '', W * 0.7 + (1 - a2) * W * 0.2, H * 0.73, u * 3.4, { color: '#ffd9a8', weight: 600, alpha: a2, fit: 0.45 });
      const vk = ease.back(seg(t, 1.25, 1.55));
      if (t > 1.25) txt(g, 'VS', W / 2, H * 0.49, u * 20 * (0.5 + 0.5 * vk), { color: '#ffe066', glow: '#ff7a2f', blur: 34, italic: true, stroke: '#3a1a06', alpha: seg(t, 1.25, 1.35) });
      shockwave(g, W / 2, H * 0.49, seg(t, 1.3, 2.2), '#ffd23f');
      caption(g, portal.tier?.label || 'Ring de sombras', t, 1.8, 3.6, H * 0.86, u * 3.6, { color: '#ffe9b0', weight: 600 });
    },
  };
  const cues = [
    { at: 0, fn: (s) => s?.whoosh(0.4, 0, 0.5) },
    { at: 0.35, fn: (s, g) => { s?.boom(0.5); g.kick(6); } },
    { at: 0.75, fn: (s, g) => { s?.boom(0.5); g.kick(6); } },
    { at: 1.25, fn: (s, g) => { s?.impact(1.2); s?.braam(0, 2, 1, [65.4, 98, 130.8, 164.8]); g.kick(24); g.flashOn(0.5, '#ffe066'); } },
    { at: 1.6, fn: (s) => { s?.osc('sine', 1200, { vol: 0.25, d: 1.2 }); s?.osc('sine', 1800, { vol: 0.1, d: 0.9 }); } },
  ];
  return play({ shots: [shot], cues, mode: 'tap' });
}

// ================= Aparece el jefe (encima de la pelea) =================
export function bossIntro(name, { color = '#ff4d6d', label = '⚠ JEFE' } = {}) {
  const shot = {
    d: 2.6,
    draw(g, t) {
      const { c, W, H, u } = g;
      const out = seg(t, 2.1, 2.6);
      // bordes rojos que laten
      const pulse = 0.5 + 0.5 * Math.sin(t * 14);
      const eg = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.7);
      eg.addColorStop(0, 'rgba(0,0,0,0)'); eg.addColorStop(1, rgba(color, (0.25 + 0.2 * pulse) * (1 - out)));
      c.fillStyle = eg; c.fillRect(0, 0, W, H);
      // franja con el nombre
      const y = H * 0.6; const bh = u * 17;
      const k = ease.out(seg(t, 0.05, 0.35));
      c.save();
      c.globalAlpha = 1 - out;
      c.fillStyle = 'rgba(5,2,10,.78)';
      c.fillRect(0, y - bh / 2 * k, W, bh * k);
      c.fillStyle = color; c.shadowColor = color; c.shadowBlur = 16;
      c.fillRect(0, y - bh / 2 * k, W * ease.out(seg(t, 0.1, 0.5)), 2);
      c.fillRect(W * (1 - ease.out(seg(t, 0.1, 0.5))), y + bh / 2 * k - 2, W, 2);
      c.restore();
      const slide = (1 - ease.out(seg(t, 0.25, 0.6))) * W * 0.5;
      txt(g, label, W / 2 - slide, y - u * 4.5, u * 3.6, { color, glow: color, spacing: 0.35, alpha: seg(t, 0.25, 0.4) * (1 - out) });
      txt(g, name.toUpperCase(), W / 2 + slide, y + u * 2.5, u * 7.5, { glow: color, blur: 24, spacing: 0.05, alpha: seg(t, 0.3, 0.45) * (1 - out) });
    },
  };
  const cues = [
    { at: 0, fn: (s) => { s?.riser(0.35, 0.25); } },
    { at: 0.32, fn: (s) => { s?.boom(0.9); s?.braam(0, 1.8, 0.9, [36.7, 55, 73.4]); } },
  ];
  return play({ shots: [shot], cues, mode: 'overlay', letterbox: true });
}

// ================= Subida de rango =================
export function rankUp(rank) {
  const color = rank.color || '#ffe066';
  const shot = {
    d: 5,
    draw(g, t) {
      const { c, W, H, u } = g;
      skyGrad(g, '#020108', '#06061a', '#0b0a26');
      stars(g, 80, 0.7, 21);
      // columna de luz
      const bk = ease.out(seg(t, 0.1, 0.9));
      c.save(); c.globalCompositeOperation = 'lighter';
      const bw = W * 0.22 * bk * (1 + 0.1 * Math.sin(t * 20));
      const bg = c.createLinearGradient(W / 2 - bw, 0, W / 2 + bw, 0);
      bg.addColorStop(0, rgba(color, 0)); bg.addColorStop(0.5, rgba(color, 0.55)); bg.addColorStop(1, rgba(color, 0));
      c.fillStyle = bg; c.fillRect(W / 2 - bw, 0, bw * 2, H * 0.48 + H * 0.52 * bk);
      c.restore();
      // partículas que convergen
      if (t < 1.7) {
        const r = rnd(5);
        c.save(); c.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 70; i++) {
          const a = r() * TAU; const d0 = (0.4 + r() * 0.6) * Math.max(W, H) * 0.6; const p = ease.in(seg(t, 0.1 + r() * 0.4, 1.6));
          const d = d0 * (1 - p);
          c.fillStyle = rgba(color, 0.9);
          c.fillRect(W / 2 + Math.cos(a) * d, H * 0.48 + Math.sin(a) * d, 2.5, 2.5);
        }
        c.restore();
      }
      if (t > 1.6) {
        const k = ease.back(seg(t, 1.6, 1.95));
        const lbl = rank.short || rank.label;
        txt(g, lbl, W / 2, H * 0.48, u * (lbl.length > 2 ? 22 : 34) * (0.4 + 0.6 * k), { color: '#fff', glow: color, blur: 50, alpha: seg(t, 1.6, 1.7), fit: 0.8 });
        shockwave(g, W / 2, H * 0.48, seg(t, 1.65, 2.6), color);
        shockwave(g, W / 2, H * 0.48, seg(t, 1.85, 3), '#ffffff');
        embers(g, 60, [255, 230, 150], 0.9);
      }
      caption(g, 'RANGO ASCENDIDO', t, 2.0, 99, H * 0.22, u * 6, { color, glow: color, spacing: 0.25 });
      caption(g, `Ahora sos cazador rango ${rank.label}`, t, 2.5, 99, H * 0.72, u * 4.6, { color: '#e8f1ff', weight: 600 });
      caption(g, 'Los portales más fuertes ya te reconocen.', t, 3.1, 99, H * 0.78, u * 3.6, { color: '#a9b5d8', weight: 600 });
    },
  };
  const cues = [
    { at: 0, fn: (s) => { s?.riser(1.6, 0.35); s?.choir(0, 5, [261.6, 329.6, 392, 523.3], 0.045); } },
    { at: 1.6, fn: (s, g) => { s?.impact(1.3); s?.braam(0, 2.8, 1, [65.4, 98, 130.8, 164.8, 196]); s?.shimmer(0.15); g.kick(28); g.flashOn(0.9, '#ffffff'); } },
  ];
  return play({ shots: [shot], cues, mode: 'tap' });
}
