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
};

export function newBase() {
  return {
    res: { chatarra: 10, energia: 0, piezas: 0, cristales: 0 },
    lv: { recolector: 1, generador: 0, fundicion: 0, drones: 0, almacen: 0, nucleo: 0 },
    last: Date.now(),
    boostUntil: 0,
    lifetime: { chatarra: 0, piezas: 0 },
  };
}

export function offlineCapHours(b) { return Math.min(24, 4 + 2 * b.lv.almacen); }
export function damageBonus(b) { return 1 + 0.06 * b.lv.nucleo; }
const growth = (l) => (l <= 0 ? 0 : l * 1.1 ** (l - 1));

// Producción por segundo.
export function rates(b, now = Date.now()) {
  const mult = (1 + 0.12 * b.lv.drones) * (now < b.boostUntil ? 2 : 1);
  const chat = 0.05 * growth(b.lv.recolector) * mult;
  const ener = 0.04 * growth(b.lv.generador) * mult;
  const fund = 0.01 * growth(b.lv.fundicion) * mult; // piezas por segundo como máximo
  return { chatarra: chat, energia: ener, piezas: fund };
}

// Avanza la base hasta "now". Devuelve lo producido.
export function tick(b, now = Date.now()) {
  let dt = (now - b.last) / 1000;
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
