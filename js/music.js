// Música épica de phonk oscuro, compuesta por código: sin archivos y sin derechos de autor.
//
// Para no gastar procesador durante la pelea, cada estilo se "graba" una sola vez en un
// OfflineAudioContext (en su propio hilo) en 4 pistas en loop: base (batería + 808), gancho
// (cencerros y campanas), coro y extra (melodía principal y redobles). Durante la pelea solo
// se suben y bajan esas pistas, y se cambia la velocidad: en el descanso suena "slowed".

// ---------- Composición ----------
// Notas en semitonos sobre la tónica. "." es silencio. Cada compás tiene 16 pasos.
const n = (s) => s.trim().split(/\s+/).map((t) => (t === '.' ? null : Number(t)));
const hits = (s) => [...s.replace(/\s+/g, '')].map((c) => (c === 'X' ? 1 : c === 'x' ? 0.7 : c === 'o' ? 0.4 : 0));

export const STYLES = {
  aliento: {
    name: 'Último aliento',
    desc: 'Épico y lento: coro oscuro, campanas con eco y 808 que se arrastra',
    bpm: 140,
    root: 37, // Do#
    // Un acorde cada dos compases: i · VI · II frigio · V
    chords: [0, 0, -4, -4, 1, 1, -5, -5],
    triads: { 0: [0, 3, 7], '-4': [-4, 0, 3], 1: [1, 5, 8], '-5': [-5, -1, 2] },
    kick: hits('X . . . . . . . . . X . . . . .'),
    kickB: hits('X . . . . . . . . . X . . x . .'),
    snare: hits('. . . . . . . . X . . . . . . .'),
    hat: hits('x . o . x . o . x . o . x . o .'),
    roll: hits('x x x o x x x o x x x x x x X X'),
    bass808: [[0, 10, 0], [10, 6, 0]], // [paso, duración, salto]
    slideLast: true,
    hookType: 'bell',
    hook: [
      n('12 . . 15 . . 19 . 20 . 19 . 15 . 17 .'),
      n('15 . . 12 . . 10 . 12 . . . . . . .'),
      n('8 . . 12 . . 15 . 17 . 15 . 12 . 13 .'),
      n('12 . . . . . . . 8 . 10 . 12 . . .'),
      n('13 . . 17 . . 20 . 17 . 13 . 12 . 13 .'),
      n('17 . . 13 . . 12 . 8 . . . . . . .'),
      n('11 . . 14 . . 19 . 23 . 19 . 14 . 11 .'),
      n('12 . . . . . . . . . . . 11 . 7 .'),
    ],
    hookOct: 24,
    cowbell: true,
    hit: false,
  },
  ruina: {
    name: 'Ruina',
    desc: 'Agresivo y rápido: cencerros en ráfaga, 808 saturado y golpes de orquesta',
    bpm: 150,
    root: 41, // Fa
    chords: [0, 0, 1, 1, 0, 0, -2, -5],
    triads: { 0: [0, 3, 7], 1: [1, 5, 8], '-2': [-2, 2, 5], '-5': [-5, -1, 2] },
    kick: hits('X . . x . . X . . . X . . x . .'),
    kickB: hits('X . . x . . X . . x X . x x . x'),
    snare: hits('. . . . X . . . . . . . X . . .'),
    hat: hits('x . x . x . x . x . x . x . x .'),
    roll: hits('x x x x x x x x x x x x X X X X'),
    bass808: [[0, 3, 0], [3, 3, 0], [6, 4, 12], [10, 3, 0], [13, 3, 0]],
    slideLast: false,
    hookType: 'cowbell',
    rel: true, // el riff sigue al acorde
    hook: [
      n('12 . 12 12 15 . 12 . 13 . 12 . 15 . 19 .'),
      n('12 . 12 12 15 . 12 . 13 . 12 . 10 . 7 .'),
      n('12 . 12 12 15 . 12 . 13 . 12 . 15 . 19 .'),
      n('12 . 12 12 15 . 12 . 15 . 17 . 19 . 22 .'),
      n('12 . 12 12 15 . 12 . 13 . 12 . 15 . 19 .'),
      n('12 . 12 12 15 . 12 . 13 . 12 . 10 . 7 .'),
      n('12 . 12 12 14 . 12 . 17 . 14 . 12 . 10 .'),
      n('12 . 12 12 11 . 12 . 14 . 17 . 19 . 23 .'),
    ],
    hookOct: 24,
    cowbell: false,
    hit: true,
  },
  espectro: {
    name: 'Espectro',
    desc: 'Tenebroso: caja de música embrujada, coro y cencerros',
    bpm: 128,
    root: 38, // Re
    chords: [0, 0, 1, 1, -4, -4, -5, -5],
    triads: { 0: [0, 3, 7], 1: [1, 5, 8], '-4': [-4, 0, 3], '-5': [-5, -1, 2] },
    kick: hits('X . . . . . X . . . X . . . . .'),
    kickB: hits('X . . . . . X . . . X . . x . x'),
    snare: hits('. . . . X . . . . . . . X . . .'),
    hat: hits('x . x . x . x . x . x . x . x .'),
    roll: hits('x o x x x o x x x o x x X x X X'),
    bass808: [[0, 6, 0], [6, 4, 0], [10, 6, 0]],
    slideLast: true,
    hookType: 'musicbox',
    hook: [
      n('24 . 27 . 31 . 30 . 27 . 24 . 23 . 24 .'),
      n('27 . 24 . 19 . 20 . 19 . . . . . . .'),
      n('25 . 29 . 32 . 31 . 29 . 25 . 24 . 25 .'),
      n('29 . 25 . 20 . 19 . 20 . . . . . . .'),
      n('20 . 24 . 27 . 26 . 24 . 20 . 19 . 20 .'),
      n('24 . 20 . 15 . 17 . 19 . . . . . . .'),
      n('19 . 23 . 26 . 30 . 31 . 30 . 26 . 23 .'),
      n('24 . . . . . . . 23 . . . 19 . 18 .'),
    ],
    hookOct: 12,
    cowbell: true,
    hit: false,
  },
};

export const STYLE_IDS = Object.keys(STYLES);

// Qué pistas suenan en cada momento (base, gancho, coro, extra), velocidad y filtro.
const MOODS = {
  menu: { g: [0, 0.55, 1, 0], rate: 0.86, cut: 2600, gain: 0.5 },
  build: { g: [0, 0.6, 1, 0.7], rate: 1, cut: null, gain: 0.6 },
  fight: { g: [1, 1, 0.75, 0], rate: 1, cut: 20000, gain: 0.9 },
  final: { g: [1, 1, 0.9, 1], rate: 1, cut: 20000, gain: 1 },
  burst: { g: [1, 1, 0.9, 1], rate: 1.06, cut: 20000, gain: 1 },
  rest: { g: [0.4, 0.6, 1, 0], rate: 0.8, cut: 1400, gain: 0.45 },
  outro: { g: [0, 0.3, 1, 0], rate: 0.75, cut: 700, gain: 0.4 },
};

const BARS = 16; // 8 compases A + 8 compases B (con más energía)
const SR = 24000; // suficiente para el parlante del celu, ocupa menos memoria y se graba más rápido
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

// ---------- Instrumentos (se tocan dentro del contexto offline) ----------
let R = null; // contexto donde se está grabando
let noiseBuf = null;

function env(g, t, a, peak, dec, sustain = 0.0001) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0001, sustain), t + a + dec);
}

function osc(type, freq, t, stopT, dest, detune = 0) {
  const o = R.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.detune.value = detune;
  o.connect(dest);
  o.start(t);
  o.stop(stopT);
  return o;
}

function noise(t, dur, dest) {
  const s = R.createBufferSource();
  s.buffer = noiseBuf;
  s.loop = true;
  s.connect(dest);
  s.start(t, Math.random() * 0.5);
  s.stop(t + dur);
  return s;
}

function filt(type, f, q = 1) {
  const b = R.createBiquadFilter();
  b.type = type;
  b.frequency.value = f;
  b.Q.value = q;
  return b;
}

function gainTo(dest) { const g = R.createGain(); g.connect(dest); return g; }

function shapeCurve(k) {
  const c = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) {
    const x = (i / 1023) * 2 - 1;
    c[i] = Math.tanh(k * x) / Math.tanh(k);
  }
  return c;
}

function reverb(sec = 3.5, decay = 2.6) {
  const len = Math.floor(R.sampleRate * sec);
  const b = R.createBuffer(1, len, R.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** decay;
  const c = R.createConvolver();
  c.buffer = b;
  return c;
}

function kick(t, v, dest) {
  const g = gainTo(dest);
  env(g, t, 0.002, 1.0 * v, 0.38);
  const o = osc('sine', 170, t, t + 0.45, g);
  o.frequency.exponentialRampToValueAtTime(46, t + 0.1);
  const cg = gainTo(dest);
  env(cg, t, 0.001, 0.4 * v, 0.02);
  const hp = filt('highpass', 2000);
  hp.connect(cg);
  noise(t, 0.03, hp);
}

function snare(t, v, dest, verb) {
  // Palma/caja pesada con eco: el golpe del "2 y 4" del phonk.
  const bp = filt('bandpass', 1500, 0.8);
  const g = R.createGain();
  bp.connect(g);
  g.connect(dest);
  if (verb) { const s = gainTo(verb); s.gain.value = 0.5; g.connect(s); }
  g.gain.setValueAtTime(0.0001, t);
  [0, 0.012, 0.024].forEach((d) => { g.gain.setValueAtTime(0.9 * v, t + d); g.gain.exponentialRampToValueAtTime(0.2 * v, t + d + 0.01); });
  g.gain.setValueAtTime(0.85 * v, t + 0.036);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
  noise(t, 0.32, bp);
  const bg = gainTo(dest);
  env(bg, t, 0.001, 0.4 * v, 0.1);
  const o = osc('triangle', 210, t, t + 0.15, bg);
  o.frequency.exponentialRampToValueAtTime(140, t + 0.1);
}

function hat(t, v, dest) {
  const hp = filt('highpass', 7500);
  const g = R.createGain();
  hp.connect(g).connect(dest);
  env(g, t, 0.001, 0.6 * v, 0.035);
  noise(t, 0.05, hp);
}

let curves = null;
function bass808(t, m, len, v, dest, glideTo = null) {
  // 808 saturado: los armónicos hacen que se escuche aunque el celu no tenga graves.
  curves ||= { heavy: shapeCurve(5) };
  const f = mtof(m);
  const pre = R.createGain();
  pre.gain.value = 2.2;
  const ws = R.createWaveShaper();
  ws.curve = curves.heavy;
  const lp = filt('lowpass', 1800);
  const g = R.createGain();
  pre.connect(ws).connect(lp).connect(g).connect(dest);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.5 * v, t + 0.005);
  g.gain.setTargetAtTime(0.32 * v, t + 0.05, 0.3);
  g.gain.setTargetAtTime(0.0001, t + len - 0.04, 0.03);
  const end = t + len + 0.2;
  [['sine', 2], ['triangle', 1]].forEach(([type, start]) => {
    const o = osc(type, f * start, t, end, pre);
    if (start !== 1) o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
    if (glideTo !== null) {
      // Desliz al final de la nota (el "slide" del 808)
      o.frequency.setValueAtTime(f, t + len * 0.6);
      o.frequency.exponentialRampToValueAtTime(mtof(glideTo), t + len);
    }
  });
}

function cowbell(t, m, v, dest, verb) {
  const f = mtof(m);
  const bp = filt('bandpass', f * 1.6, 1.6);
  const g = R.createGain();
  bp.connect(g).connect(dest);
  if (verb) { const s = gainTo(verb); s.gain.value = 0.35; g.connect(s); }
  env(g, t, 0.001, 0.36 * v, 0.3);
  osc('square', f, t, t + 0.34, bp);
  osc('square', f * 1.5, t, t + 0.34, bp);
}

function bell(t, m, v, dest, verb) {
  // Campana épica: sinusoides inarmónicas con cola larga y mucho eco.
  const f = mtof(m);
  const g = R.createGain();
  g.connect(dest);
  if (verb) { const s = gainTo(verb); s.gain.value = 0.9; g.connect(s); }
  env(g, t, 0.002, 0.24 * v, 1.1);
  [[1, 1, 1.2], [2.01, 0.5, 0.8], [4.2, 0.15, 0.4]].forEach(([r, a, d]) => {
    const ga = gainTo(g);
    ga.gain.value = a;
    osc('sine', f * r, t, t + d, ga);
  });
}

function musicbox(t, m, v, dest, verb) {
  // Caja de música embrujada: tono agudo, un poco desafinado.
  const f = mtof(m);
  const g = R.createGain();
  g.connect(dest);
  if (verb) { const s = gainTo(verb); s.gain.value = 0.8; g.connect(s); }
  env(g, t, 0.002, 0.24 * v, 0.7);
  osc('triangle', f, t, t + 0.75, g, -12);
  const g2 = gainTo(g);
  g2.gain.value = 0.35;
  osc('sine', f * 2, t, t + 0.4, g2, 9);
}

function choir(t, notes, len, v, dest, verb) {
  // Coro "ahh": sierras por filtros de formante, con entrada lenta y mucho eco.
  const g = R.createGain();
  g.connect(dest);
  if (verb) { const s = gainTo(verb); s.gain.value = 0.7; g.connect(s); }
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(v, t + Math.min(0.6, len * 0.3));
  g.gain.setValueAtTime(v, t + len * 0.8);
  g.gain.linearRampToValueAtTime(0.0001, t + len);
  const mix = R.createGain();
  [[700, 6, 1], [1150, 8, 0.55], [2700, 10, 0.2]].forEach(([fq, q, a]) => {
    const bp = filt('bandpass', fq, q);
    const ga = gainTo(g);
    ga.gain.value = a * 1.6;
    mix.connect(bp).connect(ga);
  });
  notes.forEach((m) => {
    [-10, 10].forEach((d) => osc('sawtooth', mtof(m), t, t + len + 0.05, mix, d));
  });
}

function orchHit(t, notes, v, dest, verb) {
  // Golpe de orquesta: metales cortos + timbal.
  const lp = filt('lowpass', 3500, 1);
  lp.frequency.setValueAtTime(5000, t);
  lp.frequency.exponentialRampToValueAtTime(600, t + 0.5);
  const g = R.createGain();
  lp.connect(g).connect(dest);
  if (verb) { const s = gainTo(verb); s.gain.value = 0.6; g.connect(s); }
  env(g, t, 0.004, 0.32 * v, 0.55);
  notes.forEach((m) => { osc('sawtooth', mtof(m), t, t + 0.6, lp, -10); osc('sawtooth', mtof(m), t, t + 0.6, lp, 10); });
  const tg = gainTo(dest);
  env(tg, t, 0.002, 0.7 * v, 0.6);
  const o = osc('sine', 110, t, t + 0.7, tg);
  o.frequency.exponentialRampToValueAtTime(55, t + 0.3);
}

function lead(t, m, len, v, dest, verb) {
  // Melodía principal: sierras con vibrato, para la ronda final y la ráfaga.
  const lp = filt('lowpass', 3800, 1.2);
  const g = R.createGain();
  lp.connect(g).connect(dest);
  if (verb) { const s = gainTo(verb); s.gain.value = 0.45; g.connect(s); }
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.13 * v, t + 0.02);
  g.gain.setValueAtTime(0.11 * v, t + len * 0.8);
  g.gain.linearRampToValueAtTime(0.0001, t + len);
  const lfo = R.createOscillator();
  const lg = R.createGain();
  lfo.frequency.value = 5.5;
  lg.gain.value = 14;
  lfo.connect(lg);
  lfo.start(t + 0.12);
  lfo.stop(t + len + 0.05);
  [-12, 12].forEach((d) => { const o = osc('sawtooth', mtof(m), t, t + len + 0.05, lp, d); lg.connect(o.detune); });
}

function riser(t, dur, dest) {
  const bp = filt('bandpass', 400, 4);
  bp.frequency.setValueAtTime(300, t);
  bp.frequency.exponentialRampToValueAtTime(8000, t + dur);
  const g = R.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.4, t + dur);
  g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.05);
  bp.connect(g).connect(dest);
  noise(t, dur + 0.1, bp);
}

function impact(t, dest, verb) {
  // El "drop": boom grave, platillo y eco largo.
  const g = gainTo(dest);
  env(g, t, 0.002, 1, 1.6);
  const o = osc('sine', 120, t, t + 1.8, g);
  o.frequency.exponentialRampToValueAtTime(32, t + 0.8);
  const hp = filt('highpass', 4000);
  const cg = R.createGain();
  hp.connect(cg).connect(dest);
  if (verb) { const s = gainTo(verb); s.gain.value = 0.6; cg.connect(s); }
  env(cg, t, 0.002, 0.35, 1.8);
  noise(t, 2, hp);
}

// ---------- Grabación de un estilo ----------
// Cada grabación tiene su contexto; se activa antes de agregar notas.
function setup(oc) {
  const len = oc.sampleRate;
  const nb = oc.createBuffer(1, len, oc.sampleRate);
  const d = nb.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const env = { oc, noiseBuf: nb, curves: null };
  use(env);
  return env;
}
function use(env) { R = env.oc; noiseBuf = env.noiseBuf; curves = env.curves; }
function keep(env) { env.curves = curves; }

function composeBar(st, { base, hook, pad, extra, verb, duck }, sd, b) {
  {
    const bi = b % 8;
    const B = b >= 8; // segunda mitad: más energía
    const fill = bi === 7;
    const c = st.chords[bi];
    const tri = st.triads[c];
    const t0 = b * 16 * sd;
    const kp = fill || (B && bi % 2 === 1) ? st.kickB : st.kick;
    for (let s = 0; s < 16; s++) {
      const t = t0 + s * sd;
      if (kp[s]) {
        kick(t, kp[s], base);
        // "Sidechain": el coro y el gancho respiran con cada bombo
        duck.gain.setValueAtTime(0.35, t);
        duck.gain.linearRampToValueAtTime(1, t + sd * 3);
      }
      if (st.snare[s]) snare(t, st.snare[s], base, verb);
      if (st.hat[s]) hat(t, st.hat[s], base);
      // Redoble del último compás y hi-hats dobles (pista extra)
      if (fill && st.roll[s]) hat(t, st.roll[s], extra);
      if (B && s % 2 === 1) hat(t, 0.45, extra);
      if (fill && s >= 8 && s % (s >= 12 ? 1 : 2) === 0) snare(t, 0.3 + (s - 8) * 0.07, extra, null);
    }
    // 808
    st.bass808.forEach(([s, l, up], i) => {
      const last = i === st.bass808.length - 1;
      const nextC = st.chords[(bi + 1) % 8];
      const glide = st.slideLast && last && nextC !== c ? st.root + nextC : null;
      bass808(t0 + s * sd, st.root + c + up, l * sd, 1, base, glide);
    });
    if (st.hit && bi % 4 === 0) orchHit(t0, tri.map((x) => st.root + 24 + x), 1, base, verb);
    // Coro: un acorde cada dos compases
    if (bi % 2 === 0) choir(t0, tri.map((x) => st.root + 24 + x), 32 * sd, B ? 0.2 : 0.17, duck, verb);
    // Gancho
    const line = st.hook[bi];
    let last = null;
    line.forEach((note, s) => {
      const t = t0 + s * sd;
      if (note === null) {
        // En la segunda mitad el cencerro rellena huecos (pista extra)
        if (st.hookType === 'cowbell' && B && last !== null && s % 2 === 1) cowbell(t, st.root + st.hookOct + last + (st.rel ? c : 0), 0.45, extra, null);
        return;
      }
      last = note;
      const m = st.root + st.hookOct + note + (st.rel ? c : 0);
      if (st.hookType === 'bell') bell(t, m, 1, hook, verb);
      else if (st.hookType === 'musicbox') musicbox(t, m, 1, hook, verb);
      else cowbell(t, m, 1, hook, verb);
      if (st.cowbell && B) cowbell(t, m - 12, 0.6, hook, verb);
      // Melodía principal en negras (extra)
      if (s % 4 === 0) lead(t, m - (st.hookOct >= 24 ? 12 : 0), sd * 4, 1, extra, verb);
    });
  }
}

const OAC = () => window.OfflineAudioContext || window.webkitOfflineAudioContext;

function newBuffer(length, sampleRate) {
  return new AudioBuffer({ length: Math.max(1, length), sampleRate, numberOfChannels: 1 });
}

function renderStyle(id, sampleRate = SR) {
  const st = STYLES[id];
  const sd = 60 / st.bpm / 4;
  const dur = BARS * 16 * sd;
  const tail = 3;
  const Ctx = OAC();
  const oc = new Ctx(4, Math.ceil((dur + tail) * sampleRate), sampleRate);
  oc.destination.channelCount = 4;
  oc.destination.channelCountMode = 'explicit';
  oc.destination.channelInterpretation = 'discrete';
  const env = setup(oc);
  const merger = oc.createChannelMerger(4);
  merger.connect(oc.destination);
  const outs = [0, 1, 2, 3].map((i) => {
    const g = oc.createGain();
    g.channelCount = 1;
    g.channelCountMode = 'explicit';
    g.connect(merger, 0, i);
    return g;
  });
  const [base, hook, pad, extra] = outs;
  const verb = reverb(3.2, 2.4);
  const verbOut = oc.createGain();
  verbOut.gain.value = 0.5;
  verb.connect(verbOut).connect(pad); // el eco va con el coro, que siempre suena
  const duck = oc.createGain();
  duck.connect(pad);
  // Las notas se agregan de a un compás mientras se graba: si se crean todas de entrada,
  // el navegador las procesa a todas en cada instante y tarda muchísimo más.
  const stems = { base, hook, pad, extra, verb, duck };
  const barDur = 16 * sd;
  const canSuspend = typeof oc.suspend === 'function';
  const upto = canSuspend ? 2 : BARS;
  for (let b = 0; b < upto; b++) composeBar(st, stems, sd, b);
  keep(env);
  if (canSuspend) {
    for (let b = 2; b < BARS; b++) {
      oc.suspend((b - 1) * barDur).then(() => {
        use(env);
        composeBar(st, stems, sd, b);
        keep(env);
        oc.resume();
      });
    }
  }
  return oc.startRendering().then((buf) => {
    // Loop sin cortes: la cola que sobra se suma al principio.
    const len = Math.round(dur * sampleRate);
    const stems = [0, 1, 2, 3].map((ch) => {
      const src = buf.getChannelData(ch);
      const o = newBuffer(len, sampleRate);
      const d = o.getChannelData(0);
      d.set(src.subarray(0, len));
      for (let i = len; i < src.length; i++) d[i - len] += src[i];
      return o;
    });
    return renderOneShots(st, sampleRate).then((shots) => ({ stems, dur, ...shots }));
  });
}

function renderOneShots(st, sampleRate) {
  const sd = 60 / st.bpm / 4;
  const Ctx = OAC();
  const oc = new Ctx(1, Math.ceil(9 * sampleRate), sampleRate);
  const env = setup(oc);
  const verb = reverb(3.2, 2.4);
  const vo = oc.createGain();
  vo.gain.value = 0.5;
  verb.connect(vo).connect(oc.destination);
  // 0–4 s: cuenta regresiva (subida + redoble que se acelera)
  riser(0, 3.8, oc.destination);
  for (let t = 0; t < 3.8;) {
    const every = t < 1.6 ? 4 : t < 2.8 ? 2 : 1;
    snare(t, Math.min(0.9, 0.2 + t * 0.18), oc.destination, null);
    t += every * sd;
  }
  // 4.5 s: impacto del drop
  impact(4.5, oc.destination, verb);
  keep(env);
  return oc.startRendering().then((buf) => {
    const cut = (a, b) => {
      const o = newBuffer(Math.round((b - a) * sampleRate), sampleRate);
      o.getChannelData(0).set(buf.getChannelData(0).subarray(Math.round(a * sampleRate), Math.round(b * sampleRate)));
      return o;
    };
    return { build: cut(0, 4.2), drop: cut(4.5, 9) };
  });
}

// ---------- Guardado en el celu (IndexedDB) ----------
// Grabar un estilo tarda unos segundos, así que se guarda y solo se graba una vez por aparato.
const VERSION = 1; // subir si cambia la composición
const DB = 'portales-musica';
function idb() {
  return new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error('sin indexedDB'));
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('estilos');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function loadSaved(id) {
  const db = await idb();
  const rec = await new Promise((res, rej) => {
    const q = db.transaction('estilos').objectStore('estilos').get(`${id}@${VERSION}`);
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
  db.close();
  if (!rec) return null;
  const toBuf = (arr) => { const b = newBuffer(arr.length, rec.sr); b.getChannelData(0).set(arr); return b; };
  return { stems: rec.stems.map(toBuf), dur: rec.dur, build: toBuf(rec.build), drop: toBuf(rec.drop) };
}
async function save(id, data) {
  try {
    const db = await idb();
    const ch = (b) => b.getChannelData(0).slice();
    const rec = { sr: data.stems[0].sampleRate, dur: data.dur, stems: data.stems.map(ch), build: ch(data.build), drop: ch(data.drop) };
    const tx = db.transaction('estilos', 'readwrite');
    tx.objectStore('estilos').put(rec, `${id}@${VERSION}`);
    tx.oncomplete = () => db.close();
  } catch { /* sin espacio o sin permiso: se vuelve a grabar la próxima vez */ }
}

const cache = new Map(); // id → Promise<{ stems, dur, build, drop }>
function getStyle(id) {
  if (!cache.has(id)) {
    const p = loadSaved(id)
      .catch(() => null)
      .then((saved) => saved || renderStyle(id).then((data) => { save(id, data); return data; }))
      .catch((e) => { cache.delete(id); throw e; });
    cache.set(id, p);
    // Como mucho 2 estilos en memoria
    while (cache.size > 2) cache.delete(cache.keys().next().value);
  }
  return cache.get(id);
}

// ---------- Reproducción ----------
let ctx = null;
let out = null;
let moodGain = null;
let voiceDuck = null;
let filter = null;
let stemGains = [];
let sources = [];
let playing = null; // { id, data }
let wantPlay = false;

let enabled = true;
let volume = 0.7;
let styleId = 'aliento';
let mood = 'menu';

export function configure(o = {}) {
  if (o.enabled !== undefined) enabled = !!o.enabled;
  if (o.volume !== undefined) volume = Math.max(0, Math.min(1, Number(o.volume)));
  if (o.style && STYLES[o.style]) styleId = o.style;
  if (out) out.gain.setTargetAtTime(enabled ? volume * 0.85 : 0, ctx.currentTime, 0.08);
  if (!enabled) stop();
}

export function currentStyle() { return { id: styleId, ...STYLES[styleId] }; }
export function isPlaying() { return wantPlay; }

export function attach(audioCtx) {
  if (ctx || !audioCtx) return;
  ctx = audioCtx;
  out = ctx.createGain();
  out.gain.value = enabled ? volume * 0.85 : 0;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -12;
  comp.knee.value = 8;
  comp.ratio.value = 5;
  comp.attack.value = 0.003;
  comp.release.value = 0.15;
  filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = MOODS[mood].cut || 12000;
  filter.Q.value = 0.8;
  // Corta lo que está por debajo de lo que un parlante chico puede reproducir.
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 32;
  moodGain = ctx.createGain();
  moodGain.gain.value = MOODS[mood].gain;
  voiceDuck = ctx.createGain();
  stemGains = [0, 1, 2, 3].map((i) => { const g = ctx.createGain(); g.gain.value = MOODS[mood].g[i]; g.connect(filter); return g; });
  filter.connect(hp).connect(comp).connect(moodGain).connect(voiceDuck).connect(out).connect(ctx.destination);
}

// Graba un estilo por adelantado (por ejemplo, mientras se prepara la cámara).
export function prepare(id) {
  if (!ctx || !STYLES[id]) return;
  getStyle(id).catch(() => {});
}

// En los menús, graba de a uno los estilos que todavía no están guardados.
let warming = false;
export async function warmUp() {
  if (warming || !ctx) return;
  warming = true;
  try {
    for (const id of STYLE_IDS) {
      if (cache.has(id)) { await cache.get(id).catch(() => {}); continue; }
      const saved = await loadSaved(id).catch(() => null);
      if (saved) continue;
      if (busy()) break; // nunca durante una pelea
      await renderStyle(id).then((d) => save(id, d)).catch(() => {});
    }
  } finally { warming = false; }
}
let busy = () => false;
export function setBusyCheck(fn) { busy = fn; }

export function start() {
  if (!ctx || !enabled) return;
  wantPlay = true;
  if (playing?.id === styleId && sources.length) return;
  play(styleId);
}

export function stop() {
  wantPlay = false;
  stopSources();
}

function stopSources(at) {
  const t = at ?? (ctx ? ctx.currentTime : 0);
  sources.forEach((s) => { try { s.stop(t); } catch { /* ya parado */ } });
  sources = [];
  playing = null;
}

let playToken = 0;
function play(id, { drop = false } = {}) {
  const token = ++playToken;
  getStyle(id).then((data) => {
    if (!wantPlay || styleId !== id || token !== playToken) return;
    const t = ctx.currentTime + 0.06;
    if (sources.length) stopSources(t);
    const rate = MOODS[mood].rate;
    sources = data.stems.map((buf, i) => {
      const s = ctx.createBufferSource();
      s.buffer = buf;
      s.loop = true;
      s.playbackRate.value = rate;
      s.connect(stemGains[i]);
      s.start(t);
      return s;
    });
    playing = { id, data };
    if (drop) oneShot(data.drop, t, 1);
    else if (mood === 'build') oneShot(data.build, t, 0.9);
  }).catch(() => {});
}

function oneShot(buf, t, v) {
  const s = ctx.createBufferSource();
  s.buffer = buf;
  const g = ctx.createGain();
  g.gain.value = v;
  s.connect(g).connect(filter);
  s.start(t);
}

export function setStyle(id) {
  if (!STYLES[id] || id === styleId) return;
  styleId = id;
  if (wantPlay) play(id);
}

// menu · build · fight · final · burst · rest · outro
export function setMood(m) {
  if (!MOODS[m] || m === mood) return;
  const prev = mood;
  mood = m;
  if (!ctx) return;
  const cfg = MOODS[m];
  const t = ctx.currentTime;
  const fast = m === 'fight' || m === 'burst' || m === 'final';
  stemGains.forEach((g, i) => { hold(g.gain, t); g.gain.setTargetAtTime(cfg.g[i], t, fast ? 0.02 : 0.25); });
  hold(moodGain.gain, t);
  hold(filter.frequency, t);
  if (m === 'build') {
    filter.frequency.setValueAtTime(800, t);
    filter.frequency.exponentialRampToValueAtTime(12000, t + 3.8);
    moodGain.gain.setValueAtTime(0.5, t);
    moodGain.gain.linearRampToValueAtTime(0.95, t + 3.8);
    if (playing?.id === styleId) oneShot(playing.data.build, t + 0.02, 0.9);
  } else {
    moodGain.gain.setTargetAtTime(cfg.gain, t, 0.2);
    filter.frequency.setTargetAtTime(cfg.cut, t, cfg.cut > 10000 ? 0.03 : 0.4);
  }
  // Velocidad: un poco más rápido en la ráfaga, "slowed" en el descanso.
  sources.forEach((s) => { hold(s.playbackRate, t); s.playbackRate.setTargetAtTime(cfg.rate, t, m === 'rest' || m === 'outro' ? 0.6 : 0.15); });
  // Al empezar la ronda: el loop arranca desde el principio con el impacto ("el drop").
  if (m === 'fight' && prev !== 'final' && prev !== 'burst' && wantPlay) play(styleId, { drop: true });
}

function hold(param, t) {
  if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(t);
  else { const v = param.value; param.cancelScheduledValues(t); param.setValueAtTime(v, t); }
}

// La voz de "¡Agachate!" o "¡Guardia!" tiene que oírse por encima de la música.
export function duckForVoice(sec = 1.1) {
  if (!ctx) return;
  const t = ctx.currentTime;
  voiceDuck.gain.cancelScheduledValues(t);
  voiceDuck.gain.setTargetAtTime(0.3, t, 0.03);
  voiceDuck.gain.setTargetAtTime(1, t + sec, 0.25);
}

// Para pruebas: graba las pistas de un estilo.
export function renderForTest(id, sampleRate = 44100) { return renderStyle(id, sampleRate); }
export const MOOD_TABLE = MOODS;
