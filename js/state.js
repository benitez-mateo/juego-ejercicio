// Estado del juego, guardado en localStorage, fechas y utilidades.

const KEY = 'portales-save-v1';

export const RANKS = [
  { id: 'E', xp: 0, color: '#9aa3b5' },
  { id: 'D', xp: 1500, color: '#5fd38a' },
  { id: 'C', xp: 5000, color: '#4fb3ff' },
  { id: 'B', xp: 12000, color: '#a67bff' },
  { id: 'A', xp: 25000, color: '#ff9a3c' },
  { id: 'S', xp: 50000, color: '#ff4d6d' },
];

export function defaultState() {
  return {
    version: 1,
    name: 'Cazador',
    createdAt: Date.now(),
    xp: 0,
    stats: { fuerza: 0, resistencia: 0, velocidad: 0 }, // XP de cada stat
    records: { bestPps: 0, maxPunches: 0, maxCombo: 0, totalPunches: 0, totalSquats: 0, bossesDefeated: 0, bestDamage: 0 },
    recentDamage: [], // daño de las últimas peleas, para ajustar la dificultad
    energy: { day: '', used: 0 },
    daily: { day: '', progress: 0, claimed: false },
    strength: { day: '', done: [], claimed: false },
    streak: { last: '', count: 0, best: 0 },
    today: { day: '', punches: 0, squats: 0, wins: 0, damage: 0, maxCombo: 0, bestPps: 0 },
    week: { id: '', damage: 0, lastWeekDamage: 0, rewardClaimedFor: '' },
    base: null, // lo crea base.js
    skills: {}, // nivel de cada habilidad
    gear: { items: [], equipped: {} },
    tower: { floor: 1, best: 0, day: '', tries: 0 },
    days: {}, // resumen por día para el gráfico de progreso
    settings: { roundSec: 60, rounds: 3, restSec: 20, sensitivity: 1, voice: true, sound: true, testMode: false, music: true, musicVol: 0.7, musicStyle: 'auto', menuMusic: true },
    history: [],
  };
}

let state = null;

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    const saved = raw ? JSON.parse(raw) : null;
    state = deepMerge(defaultState(), saved || {});
  } catch {
    state = defaultState();
  }
  rollDay();
  return state;
}

export function get() { return state || load(); }

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* sin espacio */ }
}

// Carga una partida desde una copia (Ajustes → Datos → Recuperar copia).
export function importState(saved) {
  localStorage.setItem(KEY, JSON.stringify(saved));
  state = null;
  return load();
}

export function reset() {
  localStorage.removeItem(KEY);
  state = null;
  return load();
}

function deepMerge(base, extra) {
  if (Array.isArray(base) || typeof base !== 'object' || base === null) return extra === undefined ? base : extra;
  const out = { ...base };
  for (const k of Object.keys(extra || {})) {
    out[k] = (k in base && base[k] !== null && typeof base[k] === 'object' && !Array.isArray(base[k]))
      ? deepMerge(base[k], extra[k]) : extra[k];
  }
  return out;
}

// ---------- Fechas ----------
export function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function weekKey(d = new Date()) {
  const monday = weekStart(d);
  return dayKey(monday);
}

export function weekStart(d = new Date()) {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dow = (m.getDay() + 6) % 7; // lunes = 0
  m.setDate(m.getDate() - dow);
  return m;
}

export function msToMidnight(d = new Date()) {
  const n = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  return n - d;
}

export function daysBetween(a, b) {
  const [ya, ma, da] = a.split('-').map(Number);
  const [yb, mb, db] = b.split('-').map(Number);
  return Math.round((new Date(yb, mb - 1, db) - new Date(ya, ma - 1, da)) / 86400000);
}

// Cambia de día y de semana si hace falta.
export function rollDay() {
  const s = state;
  const today = dayKey();
  if (s.energy.day !== today) s.energy = { day: today, used: 0 };
  if (s.daily.day !== today) s.daily = { day: today, progress: 0, claimed: false };
  if (s.strength.day !== today) s.strength = { day: today, done: [], claimed: false };
  if (s.today.day !== today) s.today = { day: today, punches: 0, squats: 0, wins: 0, damage: 0, maxCombo: 0, bestPps: 0 };
  const wk = weekKey();
  if (s.week.id !== wk) {
    // Si saltaste semanas enteras, la semana pasada cuenta como 0 de daño (no se compara una semana vieja con la última).
    const prev = weekKey(new Date(weekStart().getTime() - 86400000));
    const contig = s.week.id === prev;
    s.week = { id: wk, damage: 0, lastWeekDamage: contig ? s.week.damage : 0, lastWeekId: s.week.id ? prev : '', lastWeekRef: contig ? s.week.ref || 0 : 0, ref: 0, rewardClaimedFor: s.week.rewardClaimedFor || '' };
  }
  // La racha se corta si pasaron más de 2 días sin entrenar (se puede descansar 1 día).
  if (s.streak.last && daysBetween(s.streak.last, today) > 2) s.streak.count = 0;
}

export function markTrained() {
  const s = state;
  const today = dayKey();
  if (s.streak.last === today) return;
  if (s.streak.last && daysBetween(s.streak.last, today) <= 2) s.streak.count += 1;
  else s.streak.count = 1;
  s.streak.last = today;
  s.streak.best = Math.max(s.streak.best, s.streak.count);
}

// ---------- Progreso ----------
export const MAX_ENERGY = 3;
export function energyLeft() { return Math.max(0, MAX_ENERGY - state.energy.used); }

export function rankOf(xp) {
  let r = RANKS[0];
  for (const k of RANKS) if (xp >= k.xp) r = k;
  return r;
}

export function nextRank(xp) {
  return RANKS.find((k) => k.xp > xp) || null;
}

export function statLevel(xp) { return Math.floor(Math.sqrt(xp / 40)) + 1; }
export function statProgress(xp) {
  const l = statLevel(xp);
  const a = 40 * (l - 1) ** 2;
  const b = 40 * l ** 2;
  return (xp - a) / (b - a);
}

// ---------- Azar con semilla ----------
export function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function rng(seed) {
  let a = typeof seed === 'string' ? hash(seed) : seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick(r, arr) { return arr[Math.floor(r() * arr.length)]; }

export function fmt(n) { return Math.round(n).toLocaleString('es-AR'); }

export function fmtDuration(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h} h ${String(m).padStart(2, '0')} min`;
  const sec = s % 60;
  return `${m}:${String(sec).padStart(2, '0')}`;
}
