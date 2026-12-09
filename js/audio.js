// Sonidos sintetizados (sin archivos) y voz para avisos.
import * as music from './music.js';
let ctx = null;
const opts = { sound: true, voice: true };

export function configure(o) { Object.assign(opts, o); }

export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) ctx = new AC();
    if (ctx) music.attach(ctx);
  }
  ctx?.resume?.();
}

// Para las cinemáticas: el contexto de audio, o null si el sonido está apagado.
export function getCtx() { return opts.sound ? ctx : null; }

function tone({ freq = 200, to = null, dur = 0.12, type = 'sine', vol = 0.3, delay = 0 }) {
  if (!opts.sound || !ctx) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t); o.stop(t + dur + 0.02);
}

function noise(dur = 0.08, vol = 0.25) {
  if (!opts.sound || !ctx) return;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const s = ctx.createBufferSource();
  const g = ctx.createGain();
  g.gain.value = vol;
  s.buffer = buf;
  s.connect(g).connect(ctx.destination);
  s.start();
}

export const sfx = {
  hit(big = false) { noise(big ? 0.14 : 0.07, big ? 0.4 : 0.25); tone({ freq: big ? 140 : 190, to: 60, dur: 0.12, type: 'square', vol: 0.15 }); },
  warn() { tone({ freq: 880, dur: 0.1, type: 'sawtooth', vol: 0.12 }); tone({ freq: 880, dur: 0.1, type: 'sawtooth', vol: 0.12, delay: 0.15 }); },
  hurt() { tone({ freq: 220, to: 80, dur: 0.3, type: 'sawtooth', vol: 0.25 }); noise(0.2, 0.3); },
  dodge() { tone({ freq: 400, to: 900, dur: 0.15, type: 'triangle', vol: 0.2 }); },
  block() { tone({ freq: 600, dur: 0.05, type: 'square', vol: 0.15 }); noise(0.05, 0.2); },
  bell() { tone({ freq: 1200, dur: 0.6, type: 'sine', vol: 0.25 }); tone({ freq: 1800, dur: 0.4, type: 'sine', vol: 0.1 }); },
  win() { [523, 659, 784, 1047].forEach((f, i) => tone({ freq: f, dur: 0.25, type: 'triangle', vol: 0.2, delay: i * 0.12 })); },
  lose() { [392, 330, 262].forEach((f, i) => tone({ freq: f, dur: 0.35, type: 'triangle', vol: 0.2, delay: i * 0.18 })); },
  click() { tone({ freq: 700, dur: 0.04, type: 'square', vol: 0.06 }); },
  coin() { tone({ freq: 988, dur: 0.08, type: 'square', vol: 0.08 }); tone({ freq: 1319, dur: 0.15, type: 'square', vol: 0.08, delay: 0.08 }); },
};

let voice = null;
function pickVoice() {
  const vs = window.speechSynthesis?.getVoices() || [];
  voice = vs.find((v) => /es[-_](AR|419|MX|US)/i.test(v.lang)) || vs.find((v) => /^es/i.test(v.lang)) || null;
}
if (window.speechSynthesis) {
  pickVoice();
  window.speechSynthesis.onvoiceschanged = pickVoice;
}

export function say(text) {
  if (!opts.voice || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  music.duckForVoice(0.4 + text.length * 0.06);
  const u = new SpeechSynthesisUtterance(text);
  u.lang = voice?.lang || 'es-ES';
  if (voice) u.voice = voice;
  u.rate = 1.15;
  window.speechSynthesis.speak(u);
}

export function vibrate(p) { try { navigator.vibrate?.(p); } catch { /* nada */ } }
