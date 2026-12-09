// Progresión del cazador: rangos, nivel de monstruos, poder de combate, equipo y habilidades.
// Todo crece sin tope: los stats suben para siempre y los monstruos también.
import { statLevel, rng, pick, dayKey } from './state.js';

// ---------- Rangos ----------
// El rango depende del nivel promedio de tus tres stats. Los monstruos usan la misma escala.
export const RANK_TABLE = [
  { id: 'E', from: 1, color: '#9aa3b5' },
  { id: 'D', from: 5, color: '#5fd38a' },
  { id: 'C', from: 10, color: '#4fb3ff' },
  { id: 'B', from: 16, color: '#a67bff' },
  { id: 'A', from: 23, color: '#ff9a3c' },
  { id: 'S', from: 31, color: '#ff4d6d' },
  { id: 'SS', from: 41, color: '#ff3fa4' },
  { id: 'SSS', from: 53, color: '#ffd23f' },
  { id: 'Nacional', from: 67, color: '#7df9ff' },
  { id: 'Monarca', from: 83, color: '#ffffff' },
];

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
const roman = (n) => (n <= 10 ? ROMAN[n] : String(n));

// Devuelve el rango para un nivel. Cada rango tiene 3 divisiones; después de Monarca sigue para siempre.
export function rankFor(level) {
  let i = 0;
  for (let k = 0; k < RANK_TABLE.length; k++) if (level >= RANK_TABLE[k].from) i = k;
  const r = RANK_TABLE[i];
  if (r.id === 'Monarca') {
    const n = Math.floor((level - r.from) / 20) + 1;
    const start = r.from + (n - 1) * 20;
    return { ...r, label: `Monarca ${roman(n)}`, short: n > 1 ? `M${n}` : 'M', index: i, division: null, from: start, to: start + 20 };
  }
  const to = RANK_TABLE[i + 1].from;
  const span = (to - r.from) / 3;
  const division = Math.min(3, Math.floor((level - r.from) / span) + 1);
  return { ...r, label: `${r.id} ${roman(division)}`, short: r.id, index: i, division, from: r.from, to };
}

export function statLevels(st) {
  return { fuerza: statLevel(st.stats.fuerza), resistencia: statLevel(st.stats.resistencia), velocidad: statLevel(st.stats.velocidad) };
}

// Nivel de cazador: promedio de los tres stats (con decimales para la barra).
export function hunterLevel(st) {
  const l = statLevels(st);
  return (l.fuerza + l.resistencia + l.velocidad) / 3;
}

// Rango que te dan tus stats (sin contar la Evaluación del Gremio).
export function potentialRank(st) { return rankFor(Math.floor(hunterLevel(st))); }

// Rango oficial: para pasar a la letra siguiente hay que aprobar la Evaluación del Gremio.
// Mientras tanto te quedás en la última división de tu rango, "listo para ascender".
// Las divisiones dentro de una letra (I, II, III) y los Monarca II, III… se suben solas.
export function hunterRank(st) {
  const pot = potentialRank(st);
  const official = st.guild ? st.guild.rank : pot.index;
  if (pot.index <= official) return pot;
  const capped = rankFor(RANK_TABLE[official + 1].from - 1);
  return { ...capped, ready: true, potential: pot, target: official + 1 };
}

// Partidas viejas: conservan el rango que ya tenían.
export function ensureGuild(st) {
  if (!st.guild) st.guild = { rank: potentialRank(st).index, history: [], lastDay: '' };
  st.guild.history ||= [];
}

// ---------- Evaluación del Gremio ----------
// Tres pruebas con la cámara. Se aprueba con 2 de 3. Los mínimos suben con el rango al que aspirás.
export const EVAL_TESTS = [
  { id: 'golpes', name: 'Golpes en 30 segundos', icon: '👊', unit: 'golpes', min: (t) => 35 + 8 * t },
  { id: 'flex', name: 'Flexiones en 60 segundos', icon: '💪', unit: 'flexiones', min: (t) => 10 + 4 * t },
  { id: 'pared', name: 'Sentadilla en la pared', icon: '🧱', unit: 'segundos', min: (t) => 30 + 10 * t },
];
export const evalReward = (t) => 40 * t;
export function evalAvailable(st) {
  const r = hunterRank(st);
  return { ready: !!r.ready, triedToday: st.guild?.lastDay === dayKey(), target: r.target };
}

// Puntos de habilidad: uno por cada nivel que subiste en cualquier stat.
export function skillPoints(st) {
  const l = statLevels(st);
  const earned = l.fuerza + l.resistencia + l.velocidad - 3;
  const spent = Object.values(st.skills || {}).reduce((a, lv) => a + (lv * (lv + 1)) / 2, 0);
  return { earned, spent, free: earned - spent };
}

// ---------- Monstruos ----------
export const monsterHp = (lvl) => Math.round(60 * 1.06 ** (lvl - 1));
export const BOSS_MULT = 15;

const MINIONS = [
  { name: 'Goblin de las ruinas', shape: 'beast', hue: 110 },
  { name: 'Esqueleto guardián', shape: 'knight', hue: 40 },
  { name: 'Gólem de piedra', shape: 'golem', hue: 30 },
  { name: 'Lobo sombrío', shape: 'beast', hue: 260 },
  { name: 'Caballero hueco', shape: 'knight', hue: 220 },
  { name: 'Araña de cristal', shape: 'beast', hue: 190 },
  { name: 'Autómata oxidado', shape: 'golem', hue: 15 },
  { name: 'Espectro menor', shape: 'knight', hue: 285 },
];

export function minionFor(seed, lvl) {
  const r = rng(seed);
  const m = pick(r, MINIONS);
  return { ...m, eye: '#ff5e7a', scale: 0.62, level: lvl, name: m.name };
}

// Cuánto te pega un monstruo, en % de tu vida. Depende de su nivel contra tu resistencia y tu armadura.
export function damageTakenFactor(monsterLevel, combat) {
  const diff = monsterLevel - combat.levels.resistencia;
  const lvlFactor = Math.min(4, Math.max(0.25, 1.07 ** diff));
  return lvlFactor * (1 - combat.armor) * (1 - combat.ironSkin);
}

// ---------- Poder de combate ----------
export function combatStats(st, baseDmgBonus = 1) {
  const levels = statLevels(st);
  const g = gearBonuses(st);
  const sk = st.skills || {};
  const guildBonus = 1 + 0.05 * (st.guild?.rank || 0); // +5 % de daño por cada rango oficial
  const atk = (8 * 1.06 ** (levels.fuerza - 1) + g.flatAtk) * baseDmgBonus * guildBonus;
  return {
    levels,
    atk,
    critChance: Math.min(0.6, 0.05 + 0.004 * levels.velocidad + g.crit),
    critMult: 2 + g.critDmg,
    comboCap: 1 + 0.2 * (sk.sed || 0),
    weapon: g.weapon,
    armor: Math.min(0.6, g.armor),
    ironSkin: Math.min(0.4, 0.04 * (sk.piel || 0)),
    counterMs: 3000 + 500 * (sk.instinto || 0) + g.counterMs,
    counterMult: 1.5 + 0.1 * (sk.instinto || 0) + g.counterMult,
    secondWind: sk.aliento ? 0.2 + 0.1 * (sk.aliento - 1) : 0,
    charge: sk.cargado ? { mult: 4 + sk.cargado + g.chargeBonus, cd: Math.max(8000, 25000 - 1500 * sk.cargado) } : null,
    fury: sk.furia ? { mult: 1.4 + 0.05 * sk.furia, ms: 8000 + 1000 * sk.furia, cd: Math.max(20000, 50000 - 3000 * sk.furia) } : null,
    guildBonus,
    loot: g.loot,
    cooldown: g.cooldown,
  };
}

// ---------- Habilidades ----------
export const SKILLS = {
  cargado: { name: 'Golpe cargado', icon: '💥', type: 'Activa', gesture: 'Mantené la guardia 1,5 s cuando no te atacan', desc: (l) => `El próximo golpe hace x${4 + l} de daño. Se recarga en ${Math.round(Math.max(8000, 25000 - 1500 * l) / 1000)} s.` },
  furia: { name: 'Furia', icon: '🔥', type: 'Activa', gesture: 'Hacé 2 sentadillas seguidas cuando no te atacan', desc: (l) => `Daño x${(1.4 + 0.05 * l).toFixed(2)} durante ${8 + l} s. Se recarga en ${Math.round(Math.max(20000, 50000 - 3000 * l) / 1000)} s.` },
  instinto: { name: 'Instinto', icon: '👁️', type: 'Pasiva', desc: (l) => `Después de esquivar o bloquear, contraataque de x${(1.5 + 0.1 * l).toFixed(1)} durante ${(3 + 0.5 * l).toFixed(1)} s.` },
  piel: { name: 'Piel de hierro', icon: '🛡️', type: 'Pasiva', desc: (l) => `Recibís ${Math.min(40, 4 * l)}% menos daño.` },
  sed: { name: 'Sed de combate', icon: '⚔️', type: 'Pasiva', desc: (l) => `El combo puede multiplicar tu daño hasta x${(2 + 0.2 * l).toFixed(1)}.` },
  aliento: { name: 'Segundo aliento', icon: '❤️‍🔥', type: 'Pasiva', desc: (l) => `Una vez por pelea, si caés volvés con ${20 + 10 * (l - 1)}% de vida.` },
};
export const SKILL_MAX = 10;
export const skillCost = (current) => current + 1; // subir de nivel l a l+1 cuesta l+1 puntos

// ---------- Equipo ----------
export const RARITIES = [
  { id: 0, name: 'Común', color: '#b8c1d6' },
  { id: 1, name: 'Raro', color: '#4fb3ff' },
  { id: 2, name: 'Épico', color: '#a67bff' },
  { id: 3, name: 'Legendario', color: '#ffb13b' },
  { id: 4, name: 'Mítico', color: '#ff4d6d' },
];

export const SLOTS = {
  arma: { name: 'Arma', icon: '⚔️', names: ['Arma', 'Arma', 'Arma', 'Arma', 'Arma'] },
  brazaletes: { name: 'Brazaletes', icon: '🔗', names: ['Brazalete de cuero', 'Brazaletes de cazador', 'Brazales de rayo', 'Brazales del eclipse', 'Grilletes del vacío'] },
  armadura: { name: 'Armadura', icon: '🦺', names: ['Chaleco acolchado', 'Cota de malla', 'Coraza de escamas', 'Armadura del titán', 'Manto de sombras'] },
  amuleto: { name: 'Amuleto', icon: '📿', names: ['Colgante de hueso', 'Amuleto de cristal', 'Ojo del portal', 'Corazón de dragón', 'Sello del monarca'] },
};

// Armas: cada tipo cambia tu forma de pelear (y el efecto de tus golpes en pantalla).
export const WEAPONS = {
  dagas: { name: 'Dagas', icon: '🗡️', style: 'Rápidas: más críticos', names: ['Dagas oxidadas', 'Dagas gemelas', 'Colmillos de rayo', 'Dagas del eclipse', 'Fauces del vacío'] },
  espada: { name: 'Espada', icon: '⚔️', style: 'Equilibrada: más daño en cada golpe', names: ['Espada corta', 'Espada de cazador', 'Hoja de obsidiana', 'Espada del abismo', 'Espada del monarca'] },
  hacha: { name: 'Hacha', icon: '🪓', style: 'Pesada: golpe cargado y críticos brutales', names: ['Hacha de leñador', 'Hacha de guerra', 'Hacha de magma', 'Rompemundos', 'Hacha del titán'] },
  lanza: { name: 'Lanza', icon: '🔱', style: 'Contraataque: castigá después de esquivar', names: ['Lanza de madera', 'Lanza de cazador', 'Tridente de escarcha', 'Lanza del eclipse', 'Lanza del trono'] },
};
const WEAPON_IDS = Object.keys(WEAPONS);

export function itemIcon(it) { return it.slot === 'arma' ? WEAPONS[it.weapon]?.icon || '⚔️' : SLOTS[it.slot].icon; }

export function itemStats(it) {
  const p = 1 + 0.08 * (it.plus || 0);
  const r = it.rarity;
  switch (it.slot) {
    case 'arma': {
      const flat = 3 * (1 + 0.6 * r) * 1.06 ** (it.level - 1) * p;
      if (it.weapon === 'dagas') return { flatAtk: flat * 0.8, crit: (0.06 + 0.01 * r) * p };
      if (it.weapon === 'hacha') return { flatAtk: flat, chargeBonus: (2 + 0.5 * r) * p, critDmg: (0.25 + 0.05 * r) * p };
      if (it.weapon === 'lanza') return { flatAtk: flat * 0.95, counterMult: (0.4 + 0.1 * r) * p, counterMs: 1000 };
      return { flatAtk: flat * 1.25 };
    }
    case 'brazaletes': return { crit: (0.02 + 0.015 * r) * p, critDmg: (0.1 + 0.1 * r) * p };
    case 'armadura': return { armor: Math.min(0.45, (0.05 + 0.04 * r) * p + 0.002 * it.level) };
    case 'amuleto': return { loot: (0.05 + 0.05 * r) * p, cooldown: Math.min(0.3, 0.03 * r * p) };
    default: return {};
  }
}

export function itemDesc(it) {
  const s = itemStats(it);
  const out = [];
  if (it.slot === 'arma') out.push(WEAPONS[it.weapon]?.style || '');
  if (s.flatAtk) out.push(`+${s.flatAtk.toFixed(1)} de daño por golpe`);
  if (s.chargeBonus) out.push(`golpe cargado +x${s.chargeBonus.toFixed(1)}`);
  if (s.counterMult) out.push(`contraataque +x${s.counterMult.toFixed(1)} y +1 s`);
  if (s.crit) out.push(`+${(s.crit * 100).toFixed(1)}% de crítico`);
  if (s.critDmg) out.push(`+${Math.round(s.critDmg * 100)}% de daño crítico`);
  if (s.armor) out.push(`−${Math.round(s.armor * 100)}% de daño recibido`);
  if (s.loot) out.push(`+${Math.round(s.loot * 100)}% de botín`);
  if (s.cooldown) out.push(`−${Math.round(s.cooldown * 100)}% de recarga de habilidades`);
  return out.join(' · ');
}

export function gearBonuses(st) {
  const g = { flatAtk: 0, crit: 0, critDmg: 0, armor: 0, loot: 0, cooldown: 0, chargeBonus: 0, counterMult: 0, counterMs: 0, weapon: null };
  const inv = st.gear?.items || [];
  for (const id of Object.values(st.gear?.equipped || {})) {
    const it = inv.find((x) => x.id === id);
    if (!it) continue;
    const s = itemStats(it);
    for (const k of Object.keys(s)) g[k] += s[k];
    if (it.slot === 'arma') g.weapon = it.weapon || 'espada';
  }
  return g;
}

export function itemName(it) { return it.slot === 'arma' ? (WEAPONS[it.weapon] || WEAPONS.espada).names[it.rarity] : SLOTS[it.slot].names[it.rarity]; }

// Partidas viejas: los guantes pasan a ser espadas y las muñequeras, brazaletes.
export function migrateGear(gear) {
  for (const it of gear.items) {
    if (it.slot === 'guantes') { it.slot = 'arma'; it.weapon ||= 'espada'; }
    if (it.slot === 'munequeras') it.slot = 'brazaletes';
  }
  const eq = gear.equipped;
  if (eq.guantes) { eq.arma = eq.guantes; delete eq.guantes; }
  if (eq.munequeras) { eq.brazaletes = eq.munequeras; delete eq.munequeras; }
}

let idSeq = Date.now() % 100000;
export function makeItem(level, rarityBoost = 0, slot = null) {
  const slots = Object.keys(SLOTS);
  const w = [60, 26, 10, 3.5, 0.5].map((v, i) => v * (1 + rarityBoost) ** i);
  let x = Math.random() * w.reduce((a, b) => a + b, 0);
  let rarity = 0;
  for (let i = 0; i < w.length; i++) { x -= w[i]; if (x <= 0) { rarity = i; break; } }
  const it = { id: `it${++idSeq}${Math.floor(Math.random() * 1000)}`, slot: slot || slots[Math.floor(Math.random() * slots.length)], rarity, level: Math.max(1, Math.round(level)), plus: 0 };
  if (it.slot === 'arma') it.weapon = WEAPON_IDS[Math.floor(Math.random() * WEAPON_IDS.length)];
  return it;
}

// Mejorar un objeto: cada +1 cuesta más. La forja pone el tope.
export function upgradeCost(it) {
  const k = 1 + it.rarity;
  return { piezas: Math.ceil(6 * k * 1.35 ** it.plus), aleacion: it.plus >= 5 ? Math.ceil(4 * k * 1.3 ** (it.plus - 5)) : 0 };
}
export const maxPlus = (forjaLvl) => 5 * Math.max(1, forjaLvl);
export const salvageValue = (it) => Math.ceil(4 * (1 + it.rarity) ** 2 + it.plus * 3);

export function craftCost(level) {
  return { piezas: Math.ceil(20 * 1.08 ** level), cristales: 10 };
}

// ---------- Portales del día ----------
export const PORTAL_TIERS = [
  { id: 'normal', label: 'Portal azul', offset: -2, reward: 1, color: '#4fb3ff' },
  { id: 'duro', label: 'Portal violeta', offset: 1, reward: 1.4, color: '#a67bff' },
  { id: 'elite', label: 'Portal rojo', offset: 4, reward: 1.9, color: '#ff4d6d' },
];

export function portalLevels(st) {
  const base = Math.max(1, Math.round(hunterLevel(st)));
  return PORTAL_TIERS.map((t) => ({ ...t, level: Math.max(1, base + t.offset) }));
}

// ---------- Torre del Abismo (campaña) ----------
const ARCS = [
  { name: 'Las Ruinas Olvidadas', story: 'La torre apareció sobre la ciudad una noche sin luna. Los primeros pisos están llenos de ruinas y de los que no lograron salir.' },
  { name: 'El Bosque de Ceniza', story: 'Árboles quemados que respiran. Algo grande camina entre ellos y deja huellas que humean.' },
  { name: 'Las Minas de Cristal', story: 'Cada cristal guarda el eco de un cazador caído. Escuchás sus golpes en la oscuridad.' },
  { name: 'La Fortaleza Helada', story: 'Un ejército congelado custodia la escalera. Algunos todavía se mueven.' },
  { name: 'El Mar de Sombras', story: 'El piso es agua negra. Tus golpes rompen la superficie y algo responde desde abajo.' },
  { name: 'La Forja de los Titanes', story: 'Acá se construyeron las armas de los primeros monarcas. Las máquinas siguen trabajando solas.' },
  { name: 'El Trono Vacío', story: 'Un salón inmenso con un trono sin dueño. Cada guardián que cae te acerca un poco más a sentarte.' },
];
const GUARDIANS = ['Rey Goblin Ukkar', 'Bestia de Ceniza Varn', 'Golem de Cristal Teth', 'General Escarcha', 'Leviatán Menor', 'Titán Forjador', 'Heraldo del Trono'];

export function towerFloor(n) {
  const arcIdx = Math.floor((n - 1) / 10);
  const arc = ARCS[arcIdx % ARCS.length];
  const cycle = Math.floor(arcIdx / ARCS.length);
  const guardian = n % 10 === 0;
  const level = Math.round(1 + (n - 1) * 1.2);
  const r = rng('torre-' + n);
  const look = guardian
    ? { name: `${GUARDIANS[arcIdx % GUARDIANS.length]}${cycle ? ` ${roman(cycle + 1)}` : ''}`, shape: pick(r, ['knight', 'golem', 'beast']), hue: Math.floor(r() * 360), eye: '#ffe066' }
    : { name: `${pick(r, ['Señor', 'Guardián', 'Capitán', 'Bestia', 'Sombra'])} del piso ${n}`, shape: pick(r, ['knight', 'golem', 'beast']), hue: Math.floor(r() * 360), eye: '#ff3355' };
  return {
    n, level, guardian,
    arc: arc.name + (cycle ? ` (ciclo ${cycle + 1})` : ''),
    story: n % 10 === 1 ? arc.story : null,
    boss: look,
    minions: guardian ? 8 : 5,
    reward: { cristales: 10 + n + (guardian ? 30 : 0) },
  };
}

export const TOWER_TRIES_PER_DAY = 2;
export function towerTriesLeft(st) {
  const t = st.tower || {};
  return TOWER_TRIES_PER_DAY - (t.day === dayKey() ? t.tries : 0);
}
