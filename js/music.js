// Música generada en vivo con Web Audio: sin archivos y sin derechos de autor.
// Un secuenciador de 16 pasos toca baterías, bajos, acordes y ganchos, y la intensidad
// cambia con lo que pasa en el juego (menú, cuenta regresiva, ronda, ráfaga, descanso...).

// ---------- Estilos ----------
// Notas en semitonos sobre la tónica del estilo. "." es silencio.
const n = (s) => s.trim().split(/\s+/).map((t) => (t === '.' ? null : Number(t)));
const hits = (s) => [...s.replace(/\s+/g, '')].map((c) => (c === 'X' ? 1 : c === 'x' ? 0.7 : c === 'o' ? 0.4 : 0));

export const STYLES = {
  phonk: {
    name: 'Phonk',
    desc: 'Cencerro, 808 distorsionado y palmas duras',
    bpm: 130,
    swing: 0,
    root: 41, // Fa
    chords: [[0, 3, 7], [-4, 0, 3], [-2, 2, 5], [-5, -1, 2]], // Fam · Reb · Mib · Do
    kick: hits('X . . . . . x . . . X . . . . .'),
    kickFill: hits('X . . . . . x . . . X . . x . x'),
    clap: hits('. . . . X . . . . . . . X . . .'),
    hat: hits('x . x . x . x . x . x . x . x .'),
    hat16: hits('x o x o x o x o x x x o x o x x'),
    ohat: hits('. . . . . . . . . . . . . . . .'),
    perc: null,
    bass: { type: '808', steps: hits('X . . . . . X . . . X . . . . .'), len: [6, 4, 6], oct: -12 },
    hook: {
      type: 'cowbell',
      oct: 24,
      bars: [
        n('12 . 12 12 15 . 12 . 19 . 17 . 15 . 12 .'),
        n('8 . 8 8 12 . 8 . 15 . 13 . 12 . 8 .'),
        n('10 . 10 10 14 . 10 . 17 . 15 . 14 . 10 .'),
        n('7 . 7 7 11 . 7 . 14 . 12 . 11 . 7 .'),
      ],
    },
    pad: 'dark',
    lead: 'square',
  },
  funk: {
    name: 'Funk',
    desc: 'Tamborzão brasileño, bajos que rompen y voces cortadas',
    bpm: 130,
    swing: 0,
    root: 38, // Re
    chords: [[0, 3, 7], [0, 3, 7], [-4, 0, 3], [-2, 2, 5]],
    kick: hits('X . . x . . X . . . X . . x . .'),
    kickFill: hits('X . . x . . X . . x X . x x . x'),
    clap: hits('. . . . X . . . . . . . X . . x'),
    hat: hits('. . x . . . x . . . x . . . x .'),
    hat16: hits('x x x o x x x o x x x o x x x x'),
    ohat: hits('. . . . . . . . . . . . . . . .'),
    perc: hits('. . x . . x . . . x . . x . . .'),
    bass: { type: 'bruto', steps: hits('X . . x . . X . . . X . . x . .'), len: [2, 2, 3], oct: 0 },
    hook: {
      type: 'vox',
      oct: 12,
      bars: [
        n('12 . . 12 . . 15 . . . 12 . 19 . 17 .'),
        n('12 . . 12 . . 15 . 17 . 15 . 12 . 10 .'),
        n('8 . . 8 . . 12 . . . 8 . 15 . 12 .'),
        n('10 . . 10 . . 14 . 17 . 14 . 10 . 7 .'),
      ],
    },
    pad: null,
    lead: 'saw',
  },
  electro: {
    name: 'Electrónica',
    desc: 'Bombo en negras, bajo rodante y sintes que suben',
    bpm: 128,
    swing: 0,
    root: 45, // La
    chords: [[0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5]], // Lam · Fa · Do · Sol
    kick: hits('X . . . X . . . X . . . X . . .'),
    kickFill: hits('X . . . X . . . X . . . X . x x'),
    clap: hits('. . . . X . . . . . . . X . . .'),
    hat: hits('o . x . o . x . o . x . o . x .'),
    hat16: hits('x x X x x x X x x x X x x x X x'),
    ohat: hits('. . x . . . x . . . x . . . x .'),
    perc: null,
    bass: { type: 'saw', steps: hits('. . X x . . X x . . X x . . X x'), len: [1, 1, 1], oct: 0 },
    hook: {
      type: 'pluck',
      oct: 24,
      rel: true, // las notas siguen al acorde
      bars: [
        n('0 . 7 . 12 . 7 3 . 12 . 7 . 3 0 .'),
        n('0 . 7 . 12 . 7 3 . 12 . 7 . 3 0 .'),
        n('0 . 7 . 12 . 7 3 . 12 . 7 . 15 12 .'),
        n('0 . 7 . 12 . 7 3 . 12 . 14 . 12 7 .'),
      ],
    },
    pad: 'stab',
    lead: 'supersaw',
  },
};

export const STYLE_IDS = Object.keys(STYLES);

// Qué suena en cada momento del juego.
const MOODS = {
  menu: { kick: 0.6, clap: false, hat: true, bass: true, hook: false, pad: true, lead: false, dense: false, hat16: false, cut: 1500, gain: 0.55, tempo: 1 },
  build: { kick: 0, clap: false, hat: true, bass: false, hook: true, pad: true, lead: false, dense: false, hat16: false, cut: null, gain: 0.5, tempo: 1, roll: true },
  fight: { kick: 1, clap: true, hat: true, bass: true, hook: true, pad: true, lead: false, dense: false, hat16: false, cut: 20000, gain: 0.9, tempo: 1 },
  final: { kick: 1, clap: true, hat: true, bass: true, hook: true, pad: true, lead: true, dense: false, hat16: true, cut: 20000, gain: 1, tempo: 1.04 },
  burst: { kick: 1, clap: true, hat: true, bass: true, hook: true, pad: true, lead: true, dense: true, hat16: true, cut: 20000, gain: 1, tempo: 1.1 },
  rest: { kick: 0.5, clap: false, hat: false, bass: true, hook: false, pad: true, lead: false, dense: false, hat16: false, cut: 650, gain: 0.42, tempo: 1 },
  outro: { kick: 0, clap: false, hat: false, bass: false, hook: false, pad: true, lead: false, dense: false, hat16: false, cut: 500, gain: 0.4, tempo: 1 },
};

const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

// ---------- Motor ----------
let ctx = null;
let out = null; // ganancia final (volumen del usuario)
let moodGain = null; // ganancia según el momento
let voiceDuck = null; // baja la música cuando habla la voz
let filter = null; // filtro general (descanso/menú)
let duck = null; // "sidechain": el bombo hace respirar al resto
let drums = null; // bus de batería (no se agacha)
let noiseBuf = null;
let timer = null;

let enabled = true;
let volume = 0.7;
let styleId = 'phonk';
let mood = 'menu';
let moodSince = 0;
let step = 0;
let bar = 0;
let nextT = 0;
let pendingDrop = false;

export function configure(o = {}) {
  if (o.enabled !== undefined) enabled = !!o.enabled;
  if (o.volume !== undefined) volume = Math.max(0, Math.min(1, Number(o.volume)));
  if (o.style && STYLES[o.style]) styleId = o.style;
  if (out) out.gain.setTargetAtTime(enabled ? volume * 0.9 : 0, ctx.currentTime, 0.08);
  if (!enabled) stop();
}

export function currentStyle() { return { id: styleId, ...STYLES[styleId] }; }
export function isPlaying() { return !!timer; }

// Conecta el motor al AudioContext del juego (hay que llamarlo después de un toque del usuario).
export function attach(audioCtx) {
  if (ctx || !audioCtx) return;
  ctx = audioCtx;
  out = ctx.createGain();
  out.gain.value = enabled ? volume * 0.9 : 0;
  // Compresor + saturación suave para que pegue fuerte sin romper el parlante del celu.
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.knee.value = 8;
  comp.ratio.value = 6;
  comp.attack.value = 0.003;
  comp.release.value = 0.12;
  const clip = ctx.createWaveShaper();
  clip.curve = shapeCurve(1.6);
  clip.oversample = '2x';
  moodGain = ctx.createGain();
  voiceDuck = ctx.createGain();
  filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1500;
  filter.Q.value = 0.9;
  duck = ctx.createGain();
  drums = ctx.createGain();
  duck.connect(filter);
  drums.connect(filter);
  // El volumen según el momento va después del compresor, si no el compresor lo empareja.
  filter.connect(comp).connect(clip).connect(moodGain).connect(voiceDuck).connect(out).connect(ctx.destination);
  const len = ctx.sampleRate;
  noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  applyMood(mood, true);
}

export function start() {
  if (!ctx || !enabled || timer) return;
  step = 0;
  bar = 0;
  nextT = ctx.currentTime + 0.08;
  timer = setInterval(tick, 25);
}

export function stop() {
  if (timer) clearInterval(timer);
  timer = null;
}

export function setStyle(id) {
  if (!STYLES[id] || id === styleId) return;
  styleId = id;
  if (timer) { step = 0; bar = 0; }
}

// menu · build · fight · final · burst · rest · outro
export function setMood(m) {
  if (!MOODS[m] || m === mood) return;
  const prev = mood;
  mood = m;
  if (ctx) applyMood(m);
  // Al empezar la ronda: arranca el compás con platillo ("el drop").
  if ((m === 'fight' && (prev === 'build' || prev === 'rest')) || m === 'burst') pendingDrop = true;
}

// La voz de "¡Agachate!" o "¡Guardia!" tiene que oírse por encima de la música.
export function duckForVoice(sec = 1.1) {
  if (!ctx) return;
  const t = ctx.currentTime;
  voiceDuck.gain.cancelScheduledValues(t);
  voiceDuck.gain.setTargetAtTime(0.35, t, 0.03);
  voiceDuck.gain.setTargetAtTime(1, t + sec, 0.25);
}

function applyMood(m, instant = false) {
  const cfg = MOODS[m];
  const t = ctx.currentTime;
  moodSince = t;
  const tc = instant ? 0.001 : 0.35;
  holdAt(moodGain.gain, t);
  moodGain.gain.setTargetAtTime(cfg.gain, t, tc);
  holdAt(filter.frequency, t);
  if (m === 'build') {
    // La cuenta regresiva abre el filtro de a poco: tensión antes del drop.
    filter.frequency.setValueAtTime(900, t + 0.01);
    filter.frequency.exponentialRampToValueAtTime(9000, t + 3.6);
    moodGain.gain.cancelScheduledValues(t);
    moodGain.gain.setValueAtTime(0.45, t);
    moodGain.gain.linearRampToValueAtTime(0.9, t + 3.8);
  } else {
    filter.frequency.setTargetAtTime(cfg.cut, t, instant ? 0.001 : m === 'fight' || m === 'burst' || m === 'final' ? 0.05 : 0.5);
  }
}

// Corta lo que estaba programado sin saltos de volumen.
function holdAt(param, t) {
  if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(t);
  else { const v = param.value; param.cancelScheduledValues(t); param.setValueAtTime(v, t); }
}

function shapeCurve(k) {
  const c = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) {
    const x = (i / 1023) * 2 - 1;
    c[i] = Math.tanh(k * x) / Math.tanh(k);
  }
  return c;
}

function tick() {
  if (!ctx || ctx.state !== 'running') { if (ctx) nextT = ctx.currentTime + 0.05; return; }
  // Si la pestaña se trabó, no recuperar todo de golpe.
  if (nextT < ctx.currentTime - 0.2) nextT = ctx.currentTime + 0.05;
  scheduleUntil(ctx.currentTime + 0.14);
}

// Para pruebas: renderiza la música en un OfflineAudioContext, por tramos [[momento, hastaSeg], ...].
export function renderInto(offlineCtx, segments, style = styleId) {
  attach(offlineCtx);
  styleId = style;
  step = 0; bar = 0; nextT = 0.05;
  for (const [m, until] of segments) {
    if (m === 'burst' || (m === 'fight' && mood !== 'fight')) pendingDrop = true;
    mood = m;
    applyMoodAt(m, nextT);
    scheduleUntil(until);
  }
}

function applyMoodAt(m, t) {
  const cfg = MOODS[m];
  moodSince = t;
  moodGain.gain.setTargetAtTime(cfg.gain, t, 0.05);
  if (m === 'build') {
    filter.frequency.setValueAtTime(900, t);
    filter.frequency.exponentialRampToValueAtTime(9000, t + 3.6);
    moodGain.gain.cancelScheduledValues(t);
    moodGain.gain.setValueAtTime(0.45, t);
    moodGain.gain.linearRampToValueAtTime(0.9, t + 3.8);
  } else filter.frequency.setTargetAtTime(cfg.cut, t, 0.05);
}

function scheduleUntil(limit) {
  while (nextT < limit) {
    const st = STYLES[styleId];
    const cfg = MOODS[mood];
    const dur = 60 / (st.bpm * cfg.tempo) / 4;
    if (pendingDrop) { step = 0; pendingDrop = false; dropAt(nextT); }
    const swing = step % 2 ? st.swing * dur : 0;
    playStep(st, cfg, step, bar, nextT + swing, dur);
    nextT += dur;
    step += 1;
    if (step >= 16) { step = 0; bar += 1; }
  }
}

function dropAt(t) {
  crash(t, 0.55);
  kick(t, 1.15);
}

function playStep(st, cfg, s, b, t, dur) {
  const barInLoop = b % 4;
  const phrase = Math.floor(b / 4) % 4; // cada 4 compases cambia algo
  const fillBar = barInLoop === 3 && (phrase === 1 || phrase === 3);
  const chord = st.chords[barInLoop];

  // Batería
  if (cfg.kick) {
    const pat = fillBar ? st.kickFill : st.kick;
    if (pat[s]) {
      const v = pat[s] * cfg.kick;
      kick(t, v);
      if (v > 0.5) pump(t, dur);
    }
  }
  if (cfg.clap && st.clap[s]) clap(t, st.clap[s]);
  if (cfg.clap && fillBar && s >= 12) snare(t, 0.25 + (s - 12) * 0.12);
  if (cfg.roll) {
    // Redoble que se acelera durante la cuenta regresiva
    const el = t - moodSince;
    const every = el < 1.6 ? 4 : el < 2.8 ? 2 : 1;
    if (s % every === 0) snare(t, Math.min(0.9, 0.2 + el * 0.18));
    if (s === 0 && el < 0.2) riser(t, 3.8);
  }
  if (cfg.hat) {
    const pat = cfg.hat16 ? st.hat16 : st.hat;
    if (pat[s]) hat(t, pat[s] * (cfg.kick ? 1 : 0.6), false);
    if (st.ohat[s] && mood !== 'menu') hat(t, st.ohat[s], true);
  }
  if (st.perc && cfg.clap && st.perc[s]) tom(t, st.perc[s], st.root + 24 + (s % 3 === 0 ? 0 : 5));
  if (s === 0 && b % 8 === 0 && cfg.clap && b > 0) crash(t, 0.35);

  // Bajo
  if (cfg.bass && st.bass.steps[s]) {
    const note = st.root + chord[0] + st.bass.oct + (st.bass.type === 'bruto' && s === 13 ? 12 : 0);
    const len = st.bass.len[Math.floor(s / 4) % 3];
    const v = st.bass.steps[s] * (mood === 'rest' || mood === 'menu' ? 0.6 : 1);
    bass(st.bass.type, t, note, len * dur, v);
  }

  // Acordes
  if (cfg.pad && st.pad) {
    const notes = chord.map((c) => st.root + 12 + c);
    if (st.pad === 'dark' && s === 0) pad(t, notes, dur * 16, mood === 'fight' || mood === 'final' || mood === 'burst' ? 0.18 : 0.26);
    if (st.pad === 'stab') {
      if (mood === 'menu' || mood === 'rest' || mood === 'build' || mood === 'outro') { if (s === 0) pad(t, notes, dur * 16, 0.24); }
      else if (s % 4 === 2) stab(t, notes.map((x) => x + 12), dur * 1.6, 0.2);
    }
  }
  if (cfg.pad && !st.pad && (mood === 'menu' || mood === 'rest' || mood === 'outro') && s === 0) {
    pad(t, chord.map((c) => st.root + 12 + c), dur * 16, 0.22);
  }

  // Gancho (cencerro, voz, pluck)
  if (cfg.hook) {
    const line = st.hook.bars[barInLoop];
    let note = line[s];
    let vel = 1;
    if (note === null && (cfg.dense || (phrase % 2 === 1 && mood !== 'build'))) {
      // En la segunda mitad y en la ráfaga el gancho se vuelve más denso.
      for (let k = s - 1; k >= 0; k--) if (line[k] !== null) { note = line[k]; break; }
      vel = 0.55;
    }
    if (note !== null) {
      const m = st.root + st.hook.oct + note + (st.hook.rel ? chord[0] : 0);
      const v = vel * (mood === 'build' ? 0.6 : 1);
      if (st.hook.type === 'cowbell') cowbell(t, m, v);
      else if (st.hook.type === 'vox') vox(t, m, dur * 1.8, v);
      else pluck(t, m, dur * 1.5, v);
    }
    // Melodía principal encima (fase final y ráfaga)
    if (cfg.lead && line[s] !== null && s % 2 === 0) {
      const m = st.root + st.hook.oct + line[s] + (st.hook.rel ? chord[0] : 0) + (st.hook.type === 'cowbell' ? 0 : 12);
      lead(st.lead, t, m, dur * 2, 0.5);
    }
  }
}

// ---------- Instrumentos ----------
function env(g, t, a, peak, dec, sustain = 0.0001) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0001, sustain), t + a + dec);
}

function osc(type, freq, t, stopT, dest, detune = 0) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.detune.value = detune;
  o.connect(dest);
  o.start(t);
  o.stop(stopT);
  return o;
}

function noiseSrc(t, dur, dest) {
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  s.connect(dest);
  s.start(t, Math.random() * 0.5);
  s.stop(t + dur);
  return s;
}

function pump(t, dur) {
  // El resto de la mezcla "respira" con cada bombo.
  duck.gain.cancelScheduledValues(t);
  duck.gain.setValueAtTime(0.35, t);
  duck.gain.linearRampToValueAtTime(1, t + dur * 3);
}

function kick(t, v = 1) {
  const g = ctx.createGain();
  g.connect(drums);
  env(g, t, 0.002, 0.95 * v, 0.42);
  const o = osc('sine', 160, t, t + 0.5, g);
  o.frequency.exponentialRampToValueAtTime(48, t + 0.11);
  // Clic del ataque, para que se oiga en parlantes chicos
  const cg = ctx.createGain();
  cg.connect(drums);
  env(cg, t, 0.001, 0.35 * v, 0.025);
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 1800;
  hp.connect(cg);
  noiseSrc(t, 0.04, hp);
}

function clap(t, v = 1) {
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1300;
  bp.Q.value = 0.9;
  const g = ctx.createGain();
  bp.connect(g).connect(drums);
  g.gain.setValueAtTime(0.0001, t);
  [0, 0.011, 0.022].forEach((d) => { g.gain.setValueAtTime(0.8 * v, t + d); g.gain.exponentialRampToValueAtTime(0.15 * v, t + d + 0.009); });
  g.gain.setValueAtTime(0.75 * v, t + 0.033);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
  noiseSrc(t, 0.25, bp);
  // Cuerpo
  const bg = ctx.createGain();
  bg.connect(drums);
  env(bg, t + 0.03, 0.001, 0.22 * v, 0.08);
  osc('triangle', 190, t + 0.03, t + 0.14, bg);
}

function snare(t, v = 0.6) {
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 900;
  const g = ctx.createGain();
  hp.connect(g).connect(drums);
  env(g, t, 0.001, 0.55 * v, 0.12);
  noiseSrc(t, 0.15, hp);
  const tg = ctx.createGain();
  tg.connect(drums);
  env(tg, t, 0.001, 0.3 * v, 0.07);
  osc('triangle', 220, t, t + 0.1, tg);
}

function hat(t, v = 0.6, open = false) {
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = open ? 6000 : 7000;
  const g = ctx.createGain();
  hp.connect(g).connect(drums);
  env(g, t, 0.001, (open ? 0.5 : 0.55) * v, open ? 0.22 : 0.04);
  noiseSrc(t, open ? 0.3 : 0.06, hp);
}

function tom(t, v, m) {
  const g = ctx.createGain();
  g.connect(drums);
  env(g, t, 0.002, 0.45 * v, 0.16);
  const o = osc('sine', mtof(m) * 1.5, t, t + 0.2, g);
  o.frequency.exponentialRampToValueAtTime(mtof(m), t + 0.08);
}

function crash(t, v = 0.4) {
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 4500;
  const g = ctx.createGain();
  hp.connect(g).connect(drums);
  env(g, t, 0.002, v * 0.5, 1.6);
  noiseSrc(t, 1.7, hp);
}

function riser(t, dur) {
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 4;
  bp.frequency.setValueAtTime(400, t);
  bp.frequency.exponentialRampToValueAtTime(9000, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.35, t + dur);
  g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.05);
  bp.connect(g).connect(duck);
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  s.loop = true;
  s.connect(bp);
  s.start(t);
  s.stop(t + dur + 0.1);
}

let curves = null;
function bass(type, t, m, len, v = 1) {
  const f = mtof(m);
  const g = ctx.createGain();
  if (type === '808' || type === 'bruto') {
    // 808 con saturación: los armónicos hacen que se escuche aunque el celu no tenga graves.
    curves ||= { '808': shapeCurve(3.5), bruto: shapeCurve(7) };
    const ws = ctx.createWaveShaper();
    ws.curve = curves[type];
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = type === 'bruto' ? 2600 : 1600;
    const pre = ctx.createGain();
    pre.gain.value = type === 'bruto' ? 2.2 : 1.6;
    pre.connect(ws).connect(lp).connect(g).connect(duck);
    env(g, t, 0.004, 0.42 * v, Math.max(0.2, len), 0.0001);
    const o = osc('sine', f * 2.2, t, t + len + 0.1, pre);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.06);
    // octava arriba para el "golpe"
    const o2 = osc('triangle', f * 2, t, t + len + 0.1, pre);
    o2.frequency.setValueAtTime(f * 2, t);
    return;
  }
  // Bajo de sierra con filtro que se cierra (electrónica)
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 6;
  lp.frequency.setValueAtTime(2400, t);
  lp.frequency.exponentialRampToValueAtTime(220, t + len);
  lp.connect(g).connect(duck);
  env(g, t, 0.003, 0.32 * v, len + 0.05);
  osc('sawtooth', f, t, t + len + 0.1, lp);
  osc('sawtooth', f, t, t + len + 0.1, lp, 12);
  osc('square', f / 2, t, t + len + 0.1, lp);
}

function cowbell(t, m, v = 1) {
  // Cencerro afinado: dos cuadradas desafinadas por una quinta aumentada, filtradas.
  const f = mtof(m);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = f * 1.6;
  bp.Q.value = 1.6;
  const g = ctx.createGain();
  bp.connect(g).connect(duck);
  env(g, t, 0.001, 0.32 * v, 0.28);
  osc('square', f, t, t + 0.32, bp);
  osc('square', f * 1.5, t, t + 0.32, bp);
}

function vox(t, m, len, v = 1) {
  // "Voz" sintética: sierra por dos filtros de formante (suena a "ah" cortado).
  const g = ctx.createGain();
  g.connect(duck);
  env(g, t, 0.006, 0.28 * v, len);
  const mix = ctx.createGain();
  [[750, 7, 1], [1150, 9, 0.6], [2600, 10, 0.25]].forEach(([fq, q, a]) => {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = fq;
    bp.Q.value = q;
    const ga = ctx.createGain();
    ga.gain.value = a * 2.4;
    mix.connect(bp).connect(ga).connect(g);
  });
  const f = mtof(m);
  osc('sawtooth', f, t, t + len + 0.05, mix, -8);
  osc('sawtooth', f, t, t + len + 0.05, mix, 8);
}

function pluck(t, m, len, v = 1) {
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 3;
  lp.frequency.setValueAtTime(6000, t);
  lp.frequency.exponentialRampToValueAtTime(500, t + len);
  const g = ctx.createGain();
  lp.connect(g).connect(duck);
  env(g, t, 0.002, 0.22 * v, len);
  const f = mtof(m);
  osc('sawtooth', f, t, t + len + 0.05, lp, -7);
  osc('sawtooth', f, t, t + len + 0.05, lp, 7);
  osc('square', f * 2, t, t + len + 0.05, lp);
}

function pad(t, notes, len, v = 0.22) {
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 1100;
  lp.Q.value = 2;
  const g = ctx.createGain();
  lp.connect(g).connect(duck);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(v, t + len * 0.25);
  g.gain.linearRampToValueAtTime(v * 0.7, t + len * 0.85);
  g.gain.linearRampToValueAtTime(0.0001, t + len);
  notes.forEach((m) => {
    osc('sawtooth', mtof(m), t, t + len + 0.05, lp, -10);
    osc('sawtooth', mtof(m), t, t + len + 0.05, lp, 10);
  });
}

function stab(t, notes, len, v = 0.2) {
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 2;
  lp.frequency.setValueAtTime(5000, t);
  lp.frequency.exponentialRampToValueAtTime(700, t + len);
  const g = ctx.createGain();
  lp.connect(g).connect(duck);
  env(g, t, 0.003, v, len);
  notes.forEach((m) => {
    osc('sawtooth', mtof(m), t, t + len + 0.05, lp, -14);
    osc('sawtooth', mtof(m), t, t + len + 0.05, lp, 14);
  });
}

function lead(type, t, m, len, v = 0.5) {
  const g = ctx.createGain();
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 4200;
  lp.connect(g).connect(duck);
  env(g, t, 0.005, 0.16 * v, len, 0.0001);
  const f = mtof(m);
  // Vibrato
  const lfo = ctx.createOscillator();
  const lg = ctx.createGain();
  lfo.frequency.value = 6;
  lg.gain.value = 9;
  lfo.connect(lg);
  lfo.start(t);
  lfo.stop(t + len + 0.1);
  const voices = type === 'supersaw' ? [-18, -6, 6, 18] : [-5, 5];
  const wave = type === 'square' ? 'square' : 'sawtooth';
  voices.forEach((d) => { const o = osc(wave, f, t, t + len + 0.1, lp, d); lg.connect(o.detune); });
}
