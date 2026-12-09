// Contenido del juego: jefes, portales del día, misiones y ejercicios de fuerza.
import { rng, pick, dayKey } from './state.js';
import { portalLevels, rankFor, monsterHp, BOSS_MULT, minionFor } from './progression.js';

export const BOSSES = [
  { name: 'Caballero del Abismo', hue: 275, eye: '#ff3355', shape: 'knight' },
  { name: 'Señor de las Ruinas', hue: 260, eye: '#c86bff', shape: 'golem' },
  { name: 'Coloso de Obsidiana', hue: 220, eye: '#ff7a2f', shape: 'golem' },
  { name: 'Verdugo Sin Rostro', hue: 300, eye: '#ff2d6f', shape: 'knight' },
  { name: 'Bestia de Escarcha', hue: 195, eye: '#9ff3ff', shape: 'beast' },
  { name: 'Rey Lobo de Ceniza', hue: 15, eye: '#ffd23f', shape: 'beast' },
  { name: 'Centinela Mecánico', hue: 180, eye: '#4dffb8', shape: 'golem' },
  { name: 'Espectro del Portal', hue: 250, eye: '#7df9ff', shape: 'knight' },
  { name: 'Titán de Hierro Rojo', hue: 355, eye: '#ffe066', shape: 'golem' },
  { name: 'Acechador Nocturno', hue: 285, eye: '#ff5ec4', shape: 'beast' },
];

// Tres portales distintos cada día, con monstruos de nivel parecido al tuyo (uno más fácil, uno parejo y uno más difícil).
export function todaysPortals(state) {
  const r = rng('portales-' + dayKey());
  const pool = [...BOSSES];
  return portalLevels(state).map((t) => {
    const boss = pool.splice(Math.floor(r() * pool.length), 1)[0];
    const seed = 'p' + dayKey() + boss.name;
    return {
      boss,
      tier: { ...t, mult: 1 },
      level: t.level,
      rank: rankFor(t.level),
      hp: monsterHp(t.level) * BOSS_MULT,
      horde: {
        level: t.level,
        minions: 10,
        bossMult: BOSS_MULT,
        endless: true,
        monsterHp,
        minion: (i, lvl) => minionFor(seed + i, lvl),
      },
    };
  });
}

// La vida del jefe se ajusta a tu rendimiento reciente, así siempre es un desafío parejo.
export function bossHp(state, mult) {
  const rec = state.recentDamage.slice(-5);
  const avg = rec.length ? rec.reduce((a, b) => a + b, 0) / rec.length : 0;
  const roundsFactor = (state.settings.rounds * state.settings.roundSec) / 180;
  const base = Math.max(2600 * roundsFactor, avg * 1.05);
  return Math.round((base * mult) / 50) * 50;
}

// Misión diaria (cambia cada día).
const MISSIONS = [
  (r) => { const n = pick(r, [150, 200, 250, 300]); return { id: 'punches', text: `Conectá ${n} golpes hoy`, goal: n, reward: 30 }; },
  (r) => { const n = pick(r, [15, 20, 25, 30]); return { id: 'combo', text: `Llegá a un combo x${n}`, goal: n, reward: 30 }; },
  (r) => { const n = pick(r, [10, 15, 20]); return { id: 'squats', text: `Hacé ${n} sentadillas en las peleas`, goal: n, reward: 30 }; },
  () => ({ id: 'wins', text: 'Derrotá 2 jefes', goal: 2, reward: 40 }),
  (r) => { const n = pick(r, [3, 3.5, 4]); return { id: 'pps', text: `Hacé ${n} golpes por segundo en una ráfaga`, goal: n, reward: 35 }; },
];

export function todaysMission() {
  const r = rng('mision-' + dayKey());
  return pick(r, MISSIONS)(r);
}

export function missionProgress(m, today) {
  switch (m.id) {
    case 'punches': return today.punches;
    case 'combo': return today.maxCombo;
    case 'squats': return today.squats;
    case 'wins': return today.wins;
    case 'pps': return today.bestPps;
    default: return 0;
  }
}

// Ejercicios de fuerza silenciosos (sin saltos). unit: 'reps' o 'seg'.
export const EXERCISES = [
  { id: 'flex', name: 'Flexiones', unit: 'reps', base: 12, group: 'empuje', tip: 'Bajá en 2 segundos, pecho casi al piso, cuerpo recto.' },
  { id: 'flexdiam', name: 'Flexiones diamante', unit: 'reps', base: 8, group: 'empuje', tip: 'Manos juntas formando un rombo. Codos pegados.' },
  { id: 'flexdecl', name: 'Flexiones con pies en la silla', unit: 'reps', base: 8, group: 'empuje', tip: 'Pies sobre la silla. Trabaja más el hombro y la parte alta del pecho.' },
  { id: 'pike', name: 'Flexiones pike', unit: 'reps', base: 8, group: 'empuje', tip: 'Cadera bien arriba, como una V invertida. Bajá la cabeza hacia el piso.' },
  { id: 'fondos', name: 'Fondos en la silla', unit: 'reps', base: 12, group: 'empuje', tip: 'Manos en el borde de la silla, bajá hasta 90° de codo.' },
  { id: 'remo', name: 'Remo a un brazo con mancuerna (por brazo)', unit: 'reps', base: 12, max: 20, group: 'tiron', tip: 'Mano y rodilla en la silla, espalda recta. Subí rápido, 1 s arriba apretando la espalda, bajá en 3 s.' },
  { id: 'vuelos', name: 'Vuelos posteriores inclinado', unit: 'reps', base: 12, max: 20, group: 'tiron', tip: 'Inclinado hacia adelante, una mancuerna en cada mano. Abrí los brazos hacia los costados, lento, apretando atrás de los hombros.' },
  { id: 'ytw', name: 'Y-T-W boca abajo', unit: 'seg', base: 30, max: 60, group: 'tiron', tip: 'Boca abajo en la colchoneta. Brazos en Y, después T, después W, 5 s cada una, apretando la espalda.' },
  { id: 'arquero', name: 'Flexiones arquero (por lado)', unit: 'reps', base: 5, group: 'empuje', tip: 'Manos bien abiertas. Bajá hacia un lado con ese brazo doblado y el otro casi estirado.' },
  { id: 'pseudo', name: 'Pseudoplancha (flexión con manos a la cintura)', unit: 'reps', base: 6, group: 'empuje', tip: 'Manos a la altura de la cintura, dedos hacia afuera, cuerpo inclinado hacia adelante. Lento.' },
  { id: 'remo2', name: 'Remo inclinado con dos mancuernas', unit: 'reps', base: 12, group: 'tiron', tip: 'Inclinado a 45°, espalda recta. Llevá los codos atrás, 1 s arriba, bajá en 3 s.' },
  { id: 'remopausa', name: 'Remo a un brazo con pausa (por brazo)', unit: 'reps', base: 10, group: 'tiron', tip: 'Como el remo a un brazo, pero 2 s arriba y bajada en 4 s.' },
  { id: 'remo10', name: 'Remo a un brazo con las dos mancuernas (10 kg)', unit: 'reps', base: 10, group: 'tiron', tip: 'Agarrá las dos mancuernas juntas con una mano. Mano y rodilla en la silla, bajada en 3 s.' },
  { id: 'bulgmanc', name: 'Búlgara con mancuernas (por pierna)', unit: 'reps', base: 8, group: 'piernas', tip: 'Una mancuerna en cada mano, pie de atrás en la silla. Bajá lento sin golpear la rodilla.' },
  { id: 'pistol', name: 'Sentadilla a una pierna a la silla (por pierna)', unit: 'reps', base: 5, group: 'piernas', tip: 'Parado delante de la silla, bajá con una pierna hasta sentarte suave y subí sin impulso.' },
  { id: 'goblet', name: 'Sentadilla goblet', unit: 'reps', base: 12, group: 'piernas', tip: 'Una mancuerna contra el pecho, bajá con la espalda recta y los talones apoyados.' },
  { id: 'rumano', name: 'Peso muerto rumano a una pierna (por pierna)', unit: 'reps', base: 8, group: 'piernas', tip: 'Mancuerna en la mano contraria, cadera atrás, espalda recta. Apoyate en la pared si perdés el equilibrio.' },
  { id: 'planchapata', name: 'Plancha con brazo o pierna levantada', unit: 'seg', base: 30, group: 'core', tip: 'En plancha, levantá un brazo o una pierna y cambiá cada 10 s sin que gire la cadera.' },
  { id: 'planchalarga', name: 'Plancha larga (brazos adelantados)', unit: 'seg', base: 20, group: 'core', tip: 'Antebrazos más adelante que los hombros. Más difícil: abdomen y glúteos bien apretados.' },
  { id: 'bulg', name: 'Sentadilla búlgara (por pierna)', unit: 'reps', base: 8, group: 'piernas', tip: 'Pie de atrás sobre la silla. Bajá lento, sin golpear la rodilla.' },
  { id: 'sent313', name: 'Sentadilla lenta 3-1-3', unit: 'reps', base: 12, group: 'piernas', tip: '3 segundos para bajar, 1 abajo, 3 para subir.' },
  { id: 'zancada', name: 'Zancada hacia atrás (por pierna)', unit: 'reps', base: 10, group: 'piernas', tip: 'Paso atrás suave, apoyando la punta sin hacer ruido.' },
  { id: 'puente', name: 'Puente de glúteo a una pierna', unit: 'reps', base: 10, group: 'piernas', tip: 'Apretá el glúteo arriba 1 segundo.' },
  { id: 'wallsit', name: 'Sentadilla isométrica en la pared', unit: 'seg', base: 40, group: 'piernas', tip: 'Espalda en la pared, rodillas a 90°.' },
  { id: 'plancha', name: 'Plancha', unit: 'seg', base: 45, group: 'core', tip: 'Antebrazos en la colchoneta, abdomen y glúteos apretados.' },
  { id: 'planchalat', name: 'Plancha lateral (por lado)', unit: 'seg', base: 30, group: 'core', tip: 'Cadera alta, cuerpo en línea recta.' },
  { id: 'superman', name: 'Superman', unit: 'reps', base: 12, group: 'core', tip: 'Boca abajo, levantá brazos y piernas 2 segundos.' },
  { id: 'hollow', name: 'Hollow hold', unit: 'seg', base: 25, group: 'core', tip: 'Boca arriba, zona lumbar pegada al piso, brazos y piernas estirados.' },
];

// La rutina de fuerza del día vive en training.js (escaleras de variantes y rotación).
export { todaysPlan as todaysStrength } from './training.js';
