// Música del juego: temas de phonk que hizo Mateo con Suno (assets/musica).
// Cada momento de la pelea tiene su tema y se pasa de uno a otro con un fundido corto.
// Se usan elementos <audio> conectados al AudioContext: se reproducen de a poco desde el
// archivo (sin decodificar todo en memoria) y casi no gastan procesador.

const BASE = new URL('../assets/musica/', import.meta.url).href;

// drop: segundo donde el tema explota. Al terminar, vuelve a ese punto (loop sin la intro).
const TRACKS = {
  menu: { file: 'menu.mp3', drop: 21, vol: 0.8 },
  pelea: { file: 'pelea.mp3', drop: 28, vol: 1 },
  rafaga: { file: 'rafaga.mp3', drop: 29, vol: 1 },
  jefe: { file: 'jefe.mp3', drop: 27, vol: 1 },
  descanso: { file: 'descanso.mp3', drop: 16, vol: 0.85 },
};

// Momento del juego → tema, volumen y filtro.
const MOODS = {
  menu: { track: 'menu', gain: 0.55, cut: 20000 },
  build: { track: 'pelea', gain: 0.9, cut: 20000 },
  fight: { track: 'pelea', gain: 1, cut: 20000 },
  final: { track: 'jefe', gain: 1, cut: 20000 },
  burst: { track: 'rafaga', gain: 1, cut: 20000 },
  rest: { track: 'descanso', gain: 0.6, cut: 20000 },
  outro: { track: null, gain: 0.4, cut: 600 },
};

let ctx = null;
let out = null;
let voiceDuck = null;
let filter = null;
const players = {}; // id → { id, el, gain, started }
let current = null; // id del tema que suena
let wantPlay = false;
let enabled = true;
let volume = 0.7;
let mood = 'menu';

const level = () => (enabled ? volume * MOODS[mood].gain : 0);

export function configure(o = {}) {
  if (o.enabled !== undefined) enabled = !!o.enabled;
  if (o.volume !== undefined) volume = Math.max(0, Math.min(1, Number(o.volume)));
  if (out) out.gain.setTargetAtTime(level(), ctx.currentTime, 0.08);
  if (!enabled) stop();
}

export function isPlaying() { return wantPlay; }
export function nowPlaying() { return current; }

export function attach(audioCtx) {
  if (ctx || !audioCtx) return;
  ctx = audioCtx;
  out = ctx.createGain();
  out.gain.value = level();
  voiceDuck = ctx.createGain();
  filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 20000;
  filter.connect(voiceDuck).connect(out).connect(ctx.destination);
}

function player(id) {
  if (players[id]) return players[id];
  const tr = TRACKS[id];
  const el = new Audio();
  el.preload = 'auto';
  el.src = BASE + tr.file;
  const p = { id, el, gain: null, started: false };
  el.addEventListener('ended', () => {
    el.currentTime = tr.drop;
    if (current === id && wantPlay) el.play().catch(() => {});
  });
  try {
    const src = ctx.createMediaElementSource(el);
    p.gain = ctx.createGain();
    p.gain.gain.value = 0;
    src.connect(p.gain).connect(filter);
  } catch { el.volume = 0; /* sin Web Audio: se usa el volumen del elemento */ }
  players[id] = p;
  return p;
}

function setVol(p, v, tc = 0.25) {
  if (p.gain) p.gain.gain.setTargetAtTime(v, ctx.currentTime, tc);
  else p.el.volume = Math.max(0, Math.min(1, v * level()));
}

// Precarga los temas de la pelea (por ejemplo, mientras se prepara la cámara).
export function prepare() {
  if (!ctx) return;
  ['pelea', 'rafaga', 'jefe', 'descanso'].forEach((id) => player(id));
}

// iPhone: cada <audio> tiene que recibir un play() dentro de un toque del usuario.
let primed = false;
export function prime() {
  if (primed || !ctx) return;
  primed = true;
  Object.keys(TRACKS).forEach((id) => {
    const p = player(id);
    if (id === current) return;
    p.el.play().then(() => { if (current !== id) p.el.pause(); }).catch(() => {});
  });
}

export function start() {
  if (!ctx || !enabled) return;
  wantPlay = true;
  switchTo(MOODS[mood].track);
}

export function stop() {
  wantPlay = false;
  Object.values(players).forEach((p) => { p.el.pause(); if (p.gain) p.gain.gain.value = 0; });
  current = null;
}

function switchTo(id, { at = null, tc = 0.25 } = {}) {
  if (!wantPlay) return;
  if (id === current && at === null) return;
  // Fundido de salida del que sonaba
  if (current && current !== id) {
    const old = players[current];
    setVol(old, 0, tc);
    setTimeout(() => { if (current !== old.id) old.el.pause(); }, tc * 5000 + 50);
  }
  current = id;
  if (!id) return;
  const p = player(id);
  const tr = TRACKS[id];
  // La primera vez arranca desde el drop (o donde pida la cuenta regresiva);
  // después sigue desde donde quedó, así no se repite siempre el mismo pedazo.
  if (at !== null) p.el.currentTime = Math.max(0, at);
  else if (!p.started && id !== 'menu' && id !== 'descanso') p.el.currentTime = tr.drop;
  p.started = true;
  p.el.play().catch(() => {});
  setVol(p, tr.vol, tc);
}

// menu · build · fight · final · burst · rest · outro
export function setMood(m) {
  if (!MOODS[m] || m === mood) return;
  const prev = mood;
  mood = m;
  if (!ctx) return;
  const cfg = MOODS[m];
  const t = ctx.currentTime;
  hold(out.gain, t);
  out.gain.setTargetAtTime(level(), t, 0.3);
  hold(filter.frequency, t);
  filter.frequency.setTargetAtTime(cfg.cut, t, cfg.cut < 5000 ? 0.5 : 0.05);
  if (!wantPlay) return;
  if (m === 'build') {
    // Cuenta regresiva de 4 s: el tema de pelea arranca 4 s antes de su drop,
    // así explota justo cuando empieza la ronda.
    switchTo('pelea', { at: TRACKS.pelea.drop - 4, tc: 0.1 });
  } else if (m === 'outro') {
    // Se queda el tema que sonaba, apagándose con el filtro.
  } else {
    const fast = m === 'burst' || prev === 'burst' || m === 'fight' || m === 'final';
    switchTo(cfg.track, { tc: fast ? 0.08 : 0.4 });
  }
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

// Para pruebas: estado de cada tema.
export function _debug() {
  return Object.fromEntries(Object.entries(players).map(([id, p]) => [id, { paused: p.el.paused, t: Math.round(p.el.currentTime * 10) / 10, vol: p.gain ? Math.round(p.gain.gain.value * 100) / 100 : null, ready: p.el.readyState, err: p.el.error?.code ?? null }]));
}
