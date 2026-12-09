// Base de supervivencia: un minijuego de automatización que nunca termina.
// Produce recursos aunque no estés jugando (hasta lo que aguante el almacén).

export const BUILDINGS = {
  recolector: {
    name: 'Recolector de chatarra', icon: '⚙️',
    desc: 'Junta chatarra de las ruinas.',
    cost: (l) => ({ chatarra: 15 * 1.55 ** l }),
  },
  generador: {
    name: 'Generador', icon: '⚡',
    desc: 'Produce energía para la base.',
    cost: (l) => ({ chatarra: 25 * 1.6 ** l }),
    req: { recolector: 1 },
  },
  fundicion: {
    name: 'Fundición', icon: '🔥',
    desc: 'Convierte chatarra y energía en piezas.',
    cost: (l) => ({ chatarra: 120 * 1.7 ** l, energia: 60 * 1.7 ** l }),
    req: { recolector: 3, generador: 2 },
  },
  drones: {
    name: 'Drones', icon: '🛸',
    desc: '+12% a toda la producción por nivel.',
    cost: (l) => ({ piezas: 12 * 1.85 ** l, cristales: 6 * 1.5 ** l }),
    req: { fundicion: 1 },
  },
  almacen: {
    name: 'Almacén', icon: '📦',
    desc: 'La base produce más horas mientras no estás.',
    cost: (l) => ({ piezas: 15 * 1.8 ** l, chatarra: 80 * 1.6 ** l }),
    req: { fundicion: 1 },
  },
  torreta: {
    name: 'Torretas', icon: '🗼',
    desc: 'Debilitan cada oleada antes de que llegue: −6% de vida por nivel.',
    cost: (l) => ({ chatarra: 60 * 1.6 ** l, energia: 30 * 1.6 ** l }),
    req: { generador: 1 },
  },
  muralla: {
    name: 'Muralla', icon: '🧱',
    desc: 'Perdés menos si te saquean y tenés 2 h más para defender.',
    cost: (l) => ({ chatarra: 90 * 1.65 ** l, piezas: 5 * 1.7 ** l }),
    req: { fundicion: 1 },
  },
  forja: {
    name: 'Forja', icon: '⚒️',
    desc: 'Fabrica y mejora equipo. Cada nivel sube el tope de mejora (+5) y la chance de rarezas altas.',
    cost: (l) => ({ chatarra: 150 * 1.7 ** l, piezas: 10 * 1.75 ** l }),
    req: { fundicion: 1 },
  },
  refineria: {
    name: 'Refinería', icon: '🧪',
    desc: 'Convierte energía y piezas en aleación, para mejorar equipo por encima de +5.',
    cost: (l) => ({ piezas: 30 * 1.75 ** l, energia: 150 * 1.6 ** l }),
    req: { forja: 1 },
  },
  laboratorio: {
    name: 'Laboratorio', icon: '🔬',
    desc: '+3% de experiencia de stats por nivel en todo lo que entrenes.',
    cost: (l) => ({ piezas: 40 * 1.8 ** l, cristales: 15 * 1.5 ** l }),
    req: { forja: 1 },
  },
  nucleo: {
    name: 'Núcleo del portal', icon: '💠',
    desc: '+6% de daño en las peleas por nivel.',
    cost: (l) => ({ cristales: 30 * 1.65 ** l, piezas: 25 * 1.7 ** l }),
    req: { fundicion: 2 },
  },
};

export const RES = {
  chatarra: { name: 'Chatarra', icon: '🔩' },
  energia: { name: 'Energía', icon: '⚡' },
  piezas: { name: 'Piezas', icon: '🧩' },
  cristales: { name: 'Cristales', icon: '💎' },
  aleacion: { name: 'Aleación', icon: '🔷' },
};

export function newBase() {
  return {
    res: { chatarra: 10, energia: 0, piezas: 0, cristales: 0, aleacion: 0 },
    lv: { recolector: 1, generador: 0, fundicion: 0, drones: 0, almacen: 0, torreta: 0, muralla: 0, forja: 0, refineria: 0, laboratorio: 0, nucleo: 0 },
    raid: null,
    raids: { won: 0, lost: 0 },
    last: Date.now(),
    boostUntil: 0,
    lifetime: { chatarra: 0, piezas: 0 },
  };
}

export function offlineCapHours(b) { return Math.min(24, 4 + 2 * b.lv.almacen); }
export function damageBonus(b) { return 1 + 0.06 * b.lv.nucleo; }
export function xpBonus(b) { return 1 + 0.03 * (b.lv.laboratorio || 0); }

// Completa campos que no existían en partidas guardadas con versiones anteriores.
export function migrate(b) {
  for (const k of Object.keys(RES)) b.res[k] ??= 0;
  for (const k of Object.keys(BUILDINGS)) b.lv[k] ??= 0;
  b.raids ||= { won: 0, lost: 0 };
}
const growth = (l) => (l <= 0 ? 0 : l * 1.1 ** (l - 1));

// Producción por segundo.
export function rates(b, now = Date.now()) {
  const mult = (1 + 0.12 * b.lv.drones) * (now < b.boostUntil ? 2 : 1);
  const chat = 0.05 * growth(b.lv.recolector) * mult;
  const ener = 0.04 * growth(b.lv.generador) * mult;
  const fund = 0.01 * growth(b.lv.fundicion) * mult; // piezas por segundo como máximo
  const ref = 0.003 * growth(b.lv.refineria || 0) * mult; // aleación por segundo como máximo
  return { chatarra: chat, energia: ener, piezas: fund, aleacion: ref };
}

// Avanza la base hasta "now". Devuelve lo producido.
export function tick(b, now = Date.now()) {
  migrate(b);
  updateRaid(b, now);
  // Durante un ataque la base no produce.
  const stopAt = b.raid && b.raid.state !== 'done' && b.raid.arriveAt < now ? Math.max(b.last, b.raid.arriveAt) : now;
  let dt = (stopAt - b.last) / 1000;
  b.last = now;
  if (dt <= 0) return null;
  dt = Math.min(dt, offlineCapHours(b) * 3600);
  const r = rates(b, now);
  const got = { chatarra: r.chatarra * dt, energia: r.energia * dt, piezas: 0 };
  b.res.chatarra += got.chatarra;
  b.res.energia += got.energia;
  // La fundición consume 3 chatarra + 2 energía por pieza.
  if (r.piezas > 0) {
    const can = Math.min(r.piezas * dt, b.res.chatarra / 3, b.res.energia / 2);
    if (can > 0) {
      b.res.chatarra -= can * 3;
      b.res.energia -= can * 2;
      b.res.piezas += can;
      got.piezas = can;
      got.chatarra -= can * 3;
      got.energia -= can * 2;
    }
  }
  // La refinería consume 5 energía + 1 pieza por cada aleación.
  if (r.aleacion > 0) {
    const can = Math.min(r.aleacion * dt, b.res.energia / 5, b.res.piezas);
    if (can > 0) {
      b.res.energia -= can * 5;
      b.res.piezas -= can;
      b.res.aleacion += can;
      got.aleacion = can;
    }
  }
  b.lifetime.chatarra += Math.max(0, got.chatarra);
  b.lifetime.piezas += got.piezas;
  return { got, seconds: dt };
}

export function costOf(b, id) {
  const c = BUILDINGS[id].cost(b.lv[id]);
  const out = {};
  for (const k of Object.keys(c)) out[k] = Math.ceil(c[k]);
  return out;
}

export function unlocked(b, id) {
  const req = BUILDINGS[id].req || {};
  return Object.entries(req).every(([k, v]) => b.lv[k] >= v);
}

export function reqText(id) {
  const req = BUILDINGS[id].req || {};
  return Object.entries(req).map(([k, v]) => `${BUILDINGS[k].name} nivel ${v}`).join(' y ');
}

export function canAfford(b, cost) {
  return Object.entries(cost).every(([k, v]) => b.res[k] >= v);
}

export function upgrade(b, id) {
  const cost = costOf(b, id);
  if (!unlocked(b, id) || !canAfford(b, cost)) return false;
  for (const [k, v] of Object.entries(cost)) b.res[k] -= v;
  b.lv[id] += 1;
  return true;
}

// Buscar chatarra a mano (para cuando estás esperando).
export function scavenge(b) {
  const n = 1 + Math.floor(b.lv.recolector / 2);
  b.res.chatarra += n;
  return n;
}

// Después de entrenar, la base produce el doble por 2 horas.
export function boost(b, hours = 2) {
  const now = Date.now();
  b.boostUntil = Math.max(b.boostUntil, now) + hours * 3600 * 1000;
  b.boostUntil = Math.min(b.boostUntil, now + 6 * 3600 * 1000);
}

// ---------- Oleadas (eventos de defensa) ----------
export const RAID_TYPES = [
  { name: 'Carroñeros del páramo', icon: '🦂', hue: 30, eye: '#ffd23f' },
  { name: 'Drones renegados', icon: '🤖', hue: 180, eye: '#4dffb8' },
  { name: 'Bestias del portal', icon: '👹', hue: 290, eye: '#ff5ec4' },
  { name: 'Saqueadores de chatarra', icon: '🏴', hue: 10, eye: '#ff7a2f' },
  { name: 'Enjambre de escarcha', icon: '❄️', hue: 200, eye: '#9ff3ff' },
];

export function raidWindowHours(b) { return 10 + 2 * b.lv.muralla; }
export function raidLossPct(b) { return Math.max(0.08, 0.3 - 0.03 * b.lv.muralla); }
const totalLevels = (b) => Object.values(b.lv).reduce((a, x) => a + x, 0);

export function raidHp(b) {
  const raw = (1400 + 90 * totalLevels(b) + 200 * b.raids.won) * (b.powerScale || 1);
  const towers = 1 - Math.min(0.6, 0.06 * b.lv.torreta);
  return Math.round((raw * towers) / 50) * 50;
}

export function markRaidSeen(b) { if (b.raid?.state === 'done') b.raid.seen = true; }

function schedule(b, from, first = false) {
  const hours = first ? 3 + Math.random() * 4 : 20 + Math.random() * 28;
  const type = RAID_TYPES[Math.floor(Math.random() * RAID_TYPES.length)];
  b.raid = { state: 'incoming', arriveAt: Math.round(from + hours * 3600e3), type, hp: 0, maxHp: 0 };
}

// Avanza el estado de la oleada: aparece, ataca y, si nadie la frena, saquea.
export function updateRaid(b, now = Date.now()) {
  b.raids ||= { won: 0, lost: 0 };
  b.lv.torreta ??= 0;
  b.lv.muralla ??= 0;
  if (!b.raid) {
    if (b.lv.generador >= 1) schedule(b, now, b.raids.won + b.raids.lost === 0);
    return null;
  }
  const r = b.raid;
  if (r.state === 'done') {
    // La próxima oleada se anuncia 24 h antes (y solo después de que viste el resultado de la anterior).
    if (r.seen && now >= r.nextAt - 24 * 3600e3) {
      const type = RAID_TYPES[Math.floor(Math.random() * RAID_TYPES.length)];
      b.raid = { state: 'incoming', arriveAt: Math.max(r.nextAt, now + 3600e3), type, hp: 0, maxHp: 0 };
    }
    return null;
  }
  if (r.state === 'incoming' && now >= r.arriveAt) {
    r.state = 'active';
    r.maxHp = raidHp(b);
    r.hp = r.maxHp;
  }
  if (r.state === 'active' && now >= r.arriveAt + raidWindowHours(b) * 3600e3) {
    // Nadie defendió: saqueo.
    const pct = raidLossPct(b);
    const lost = {};
    for (const k of ['chatarra', 'energia', 'piezas']) { lost[k] = Math.floor(b.res[k] * pct); b.res[k] -= lost[k]; }
    b.raids.lost += 1;
    const end = r.arriveAt + raidWindowHours(b) * 3600e3;
    b.raid = { ...r, state: 'done', result: 'lost', lost, endedAt: end, nextAt: end + (14 + Math.random() * 14) * 3600e3, seen: false };
    if (b.last < end) b.last = end; // no se produce mientras te saquean
    return b.raid;
  }
  return null;
}

export function raidInfo(b, now = Date.now()) {
  const r = b.raid;
  if (!r) return null;
  if (r.state === 'incoming') return { state: 'incoming', type: r.type, in: r.arriveAt - now, hp: raidHp(b) };
  if (r.state === 'active') return { state: 'active', type: r.type, left: r.arriveAt + raidWindowHours(b) * 3600e3 - now, hp: r.hp, maxHp: r.maxHp };
  return { state: 'done', type: r.type, result: r.result, lost: r.lost, loot: r.loot, seen: r.seen };
}

// Daño hecho a la oleada (desde una pelea o la misión de fuerza). Devuelve el botín si la frenaste.
export function damageRaid(b, dmg, now = Date.now()) {
  const r = b.raid;
  if (!r || r.state !== 'active') return null;
  r.hp = Math.max(0, r.hp - dmg);
  if (r.hp > 0) return null;
  const n = b.raids.won;
  const loot = {
    chatarra: Math.round(150 + 40 * n + 20 * totalLevels(b)),
    piezas: Math.round(8 + 3 * n),
    cristales: 20 + 2 * Math.min(n, 20),
  };
  for (const [k, v] of Object.entries(loot)) b.res[k] += v;
  b.raids.won += 1;
  b.raid = { ...r, state: 'done', result: 'won', loot, endedAt: now, nextAt: now + (20 + Math.random() * 28) * 3600e3, seen: false };
  b.last = now; // la producción vuelve desde ahora
  return loot;
}
