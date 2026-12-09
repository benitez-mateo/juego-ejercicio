// Ejército de monstruos aliados (reemplaza a la base).
// Cada energía que gastás en un portal te deja un aliado: el jefe si lo derrotaste, si no uno de sus monstruos.
// Los repetidos suben de nivel. Los del escuadrón pelean a tu lado; los demás trabajan en el cuartel y producen.
import { BOSSES } from './content.js';
import { hash } from './state.js';

export const ROLES = {
  guerrero: { name: 'Guerrero', icon: '⚔️', desc: 'Ataca a tu lado en las peleas.' },
  guardian: { name: 'Guardián', icon: '🛡️', desc: 'Te cubre: recibís menos daño.' },
  explorador: { name: 'Explorador', icon: '🧭', desc: 'Más botín y más cristales por pelea.' },
  recolector: { name: 'Recolector', icon: '⛏️', desc: 'En el cuartel produce el triple.' },
};

const SHAPE_ICON = { beast: '🐺', knight: '💀', golem: '🗿' };

// Especies: los 8 monstruos comunes y los 10 jefes.
const MINION_SPECIES = [
  { key: 'goblin', name: 'Goblin de las ruinas', shape: 'beast', role: 'recolector', icon: '👺' },
  { key: 'esqueleto', name: 'Esqueleto guardián', shape: 'knight', role: 'guardian', icon: '💀' },
  { key: 'golem', name: 'Gólem de piedra', shape: 'golem', role: 'guardian', icon: '🗿' },
  { key: 'lobo', name: 'Lobo sombrío', shape: 'beast', role: 'guerrero', icon: '🐺' },
  { key: 'caballero', name: 'Caballero hueco', shape: 'knight', role: 'guerrero', icon: '🗡️' },
  { key: 'arana', name: 'Araña de cristal', shape: 'beast', role: 'explorador', icon: '🕷️' },
  { key: 'automata', name: 'Autómata oxidado', shape: 'golem', role: 'recolector', icon: '🤖' },
  { key: 'espectro', name: 'Espectro menor', shape: 'knight', role: 'guerrero', icon: '👻' },
];
const ROLE_IDS = Object.keys(ROLES);
const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
const BOSS_SPECIES = BOSSES.map((b, i) => ({ key: 'jefe-' + slug(b.name), name: b.name, shape: b.shape, role: ROLE_IDS[(i + 1) % ROLE_IDS.length], icon: SHAPE_ICON[b.shape] || '👑', boss: true, hue: b.hue }));
export const SPECIES = [...MINION_SPECIES, ...BOSS_SPECIES];
export const speciesOf = (key) => SPECIES.find((s) => s.key === key);

export function ensureArmy(st) {
  st.army ||= { allies: {}, squad: [], last: Date.now(), log: [] };
  st.army.allies ||= {};
  st.army.squad ||= [];
  st.army.last ||= Date.now();
  st.army.log ||= [];
  return st.army;
}

export const squadSlots = (st) => Math.min(6, 2 + (st.guild?.rank || 0));
const power = (a, sp) => a.lvl * (sp.boss ? 2 : 1);
export const xpNeeded = (lvl) => lvl; // repetidos que hacen falta para el próximo nivel
export const trainCost = (a) => Math.round(30 * 1.45 ** (a.lvl - 1)); // chatarra para sumar 1 de experiencia

// Recompensa de una energía. bossDefeated: capturás al jefe. Si no, uno de sus monstruos.
export function capture(st, { bossName, bossDefeated, seed, tierOffset = 0 }) {
  const army = ensureArmy(st);
  let sp;
  if (bossDefeated && bossName) sp = BOSS_SPECIES.find((b) => b.name === bossName);
  if (!sp) sp = MINION_SPECIES[hash(String(seed) + Date.now()) % MINION_SPECIES.length];
  const gain = sp.boss ? 2 : 1 + (tierOffset >= 4 ? 1 : 0);
  const a = army.allies[sp.key];
  let res;
  if (!a) {
    army.allies[sp.key] = { lvl: 1, xp: 0, n: 1, at: Date.now() };
    if (army.squad.length < squadSlots(st)) army.squad.push(sp.key);
    res = { sp, isNew: true, lvl: 1 };
  } else {
    a.n += 1;
    const before = a.lvl;
    addXp(a, gain);
    res = { sp, isNew: false, lvl: a.lvl, up: a.lvl > before };
  }
  army.log.unshift({ t: Date.now(), key: sp.key, isNew: res.isNew });
  army.log = army.log.slice(0, 20);
  return res;
}

function addXp(a, n) {
  a.xp += n;
  while (a.xp >= xpNeeded(a.lvl)) { a.xp -= xpNeeded(a.lvl); a.lvl += 1; }
}

export function train(st, key) {
  const army = ensureArmy(st);
  const a = army.allies[key];
  if (!a) return false;
  const cost = trainCost(a);
  if (st.base.res.chatarra < cost) return false;
  st.base.res.chatarra -= cost;
  const before = a.lvl;
  addXp(a, 1);
  return { up: a.lvl > before, lvl: a.lvl };
}

export function toggleSquad(st, key) {
  const army = ensureArmy(st);
  const i = army.squad.indexOf(key);
  if (i >= 0) { army.squad.splice(i, 1); return true; }
  if (army.squad.length >= squadSlots(st)) return false;
  army.squad.push(key);
  return true;
}

// Bonus del escuadrón para las peleas.
export function squadBonuses(st) {
  const army = ensureArmy(st);
  const out = { strikers: [], guard: 0, loot: 0, crystals: 0 };
  for (const key of army.squad) {
    const sp = speciesOf(key);
    const a = army.allies[key];
    if (!sp || !a) continue;
    const p = power(a, sp);
    if (sp.role === 'guerrero') out.strikers.push({ name: sp.name, icon: sp.icon, mult: 1.2 + 0.3 * p, every: Math.max(3500, 7000 - 150 * p) });
    if (sp.role === 'guardian') out.guard += 0.02 + 0.012 * p;
    if (sp.role === 'explorador') { out.loot += 0.05 + 0.03 * p; out.crystals += 0.05 * p; }
    if (sp.role === 'recolector') out.crystals += 0.03 * p;
  }
  out.guard = Math.min(0.4, out.guard);
  return out;
}

// Producción por hora del cuartel (los que no están en el escuadrón).
export function production(st) {
  const army = ensureArmy(st);
  const r = { cristales: 0, piezas: 0, aleacion: 0, chatarra: 0 };
  for (const [key, a] of Object.entries(army.allies)) {
    if (army.squad.includes(key)) continue;
    const sp = speciesOf(key);
    if (!sp) continue;
    const k = power(a, sp) * (sp.role === 'recolector' ? 3 : 1);
    r.chatarra += 6 * k;
    r.piezas += 1.2 * k;
    r.cristales += 0.4 * k;
    r.aleacion += 0.25 * k;
  }
  return r;
}

export const OFFLINE_CAP_H = 12;

// Suma lo producido desde la última vez (hasta 12 h). Devuelve lo que entró.
export function tick(st, now = Date.now()) {
  const army = ensureArmy(st);
  const h = Math.min(OFFLINE_CAP_H, Math.max(0, (now - army.last) / 3600000));
  army.last = now;
  if (h <= 0) return null;
  const p = production(st);
  army.frac ||= {};
  const got = {};
  for (const [k, v] of Object.entries(p)) {
    const total = v * h + (army.frac[k] || 0);
    const whole = Math.floor(total);
    army.frac[k] = total - whole;
    if (whole > 0) { st.base.res[k] = (st.base.res[k] || 0) + whole; got[k] = whole; }
  }
  return got;
}
