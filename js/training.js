// Misión de fuerza: progresión doble con escalera de variantes y rotación planificada.
// - Cada grupo (empuje, tirón, piernas, core) tiene un ejercicio PRINCIPAL que sube por una escalera.
//   Dentro de un escalón se suma 1 repetición (o 5 s) cada vez que completás las 3 series al objetivo.
//   Al llegar al tope del rango, pasás a la variante siguiente, más difícil, desde abajo del rango.
// - Los días alternan A/B: en A son principales empuje y piernas; en B, tirón y core. El resto del día
//   son accesorios que rotan. El tipo de día avanza cuando entrenás, no con el calendario
//   (sirve igual si entrenás todos los días o día por medio).
import { EXERCISES } from './content.js';
import { dayKey } from './state.js';

const GROUPS = ['empuje', 'tiron', 'piernas', 'core'];
export const GROUP_NAMES = { empuje: 'Empuje', tiron: 'Tirón', piernas: 'Piernas', core: 'Core' };

export const LADDERS = {
  empuje: [{ id: 'flex', lo: 8, hi: 15 }, { id: 'flexdecl', lo: 8, hi: 15 }, { id: 'flexdiam', lo: 8, hi: 15 }, { id: 'arquero', lo: 5, hi: 10 }, { id: 'pseudo', lo: 6, hi: 12 }],
  tiron: [{ id: 'remo2', lo: 12, hi: 20 }, { id: 'remo', lo: 12, hi: 20 }, { id: 'remopausa', lo: 10, hi: 15 }, { id: 'remo10', lo: 10, hi: 15 }],
  piernas: [{ id: 'sent313', lo: 10, hi: 20 }, { id: 'bulg', lo: 8, hi: 15 }, { id: 'bulgmanc', lo: 8, hi: 15 }, { id: 'pistol', lo: 5, hi: 10 }],
  core: [{ id: 'plancha', lo: 30, hi: 60, step: 5 }, { id: 'planchapata', lo: 30, hi: 60, step: 5 }, { id: 'planchalarga', lo: 20, hi: 45, step: 5 }],
};

const ACCESSORIES = {
  empuje: [{ id: 'pike', lo: 6, hi: 12 }, { id: 'fondos', lo: 8, hi: 15 }],
  tiron: [{ id: 'vuelos', lo: 12, hi: 20 }, { id: 'ytw', lo: 30, hi: 60, step: 5 }],
  piernas: [{ id: 'zancada', lo: 8, hi: 15 }, { id: 'puente', lo: 8, hi: 15 }, { id: 'goblet', lo: 12, hi: 20 }, { id: 'wallsit', lo: 40, hi: 90, step: 10 }, { id: 'rumano', lo: 8, hi: 12 }],
  core: [{ id: 'planchalat', lo: 20, hi: 45, step: 5 }, { id: 'superman', lo: 10, hi: 15 }, { id: 'hollow', lo: 20, hi: 45, step: 5 }],
};

const DAY_MAINS = [['empuje', 'piernas'], ['tiron', 'core']];
const exById = (id) => EXERCISES.find((e) => e.id === id);

export function ensureTraining(st) {
  st.training ||= {};
  const t = st.training;
  t.cycle ??= 0;
  t.planDay ??= '';
  t.plan ??= null;
  t.trainedOnPlan ??= false;
  t.rung ||= { empuje: 0, tiron: 0, piernas: 0, core: 0 };
  t.target ||= {};
  t.accN ||= {};
  t.accUses ||= {};
  return t;
}

// Plan del día (se arma una vez y queda fijo todo el día).
export function todaysPlan(st) {
  const t = ensureTraining(st);
  const today = dayKey();
  if (t.planDay === today && t.plan) return t.plan;
  if (t.plan && t.trainedOnPlan) t.cycle += 1;
  t.trainedOnPlan = false;
  const mains = DAY_MAINS[t.cycle % 2];
  t.plan = GROUPS.map((g) => {
    if (mains.includes(g)) {
      const ladder = LADDERS[g];
      const r = Math.min(t.rung[g], ladder.length - 1);
      const step = ladder[r];
      const target = Math.min(step.hi, t.target[step.id] ?? step.lo);
      return { ...exById(step.id), target, sets: 3, main: true, group: g, lo: step.lo, hi: step.hi, rung: r + 1, rungs: ladder.length, nextName: ladder[r + 1] ? exById(ladder[r + 1].id).name : null };
    }
    const list = ACCESSORIES[g];
    const n = t.accN[g] || 0;
    t.accN[g] = n + 1;
    const acc = list[n % list.length];
    const uses = t.accUses[acc.id] || 0;
    t.accUses[acc.id] = uses + 1;
    const target = Math.min(acc.hi, acc.lo + Math.floor(uses / 2) * (acc.step || 1));
    return { ...exById(acc.id), target, sets: 3, main: false, group: g, lo: acc.lo, hi: acc.hi };
  });
  t.planDay = today;
  return t.plan;
}

export function dayLabel(st) {
  const t = ensureTraining(st);
  const m = DAY_MAINS[t.cycle % 2];
  return `Día ${t.cycle % 2 ? 'B' : 'A'}: principales ${GROUP_NAMES[m[0]].toLowerCase()} y ${GROUP_NAMES[m[1]].toLowerCase()}`;
}

// Se llama cuando terminás las 3 series de un ejercicio. counts = lo que hiciste en cada serie.
// Devuelve un mensaje si progresaste.
export function onExerciseDone(st, ex, counts) {
  const t = ensureTraining(st);
  if (!ex.main) return null;
  const ladder = LADDERS[ex.group];
  const r = Math.min(t.rung[ex.group], ladder.length - 1);
  const step = ladder[r];
  if (step.id !== ex.id) return null; // ya cambió de escalón
  const ok = counts.length >= ex.sets && counts.every((c) => c >= ex.target);
  if (!ok) return { kind: 'keep', text: `${ex.name}: la próxima vez de nuevo a ${ex.target}. Cuando hagas las 3 series completas, sube.` };
  const inc = step.step || 1;
  const unit = ex.unit === 'seg' ? 's' : '';
  if (ex.target + inc <= step.hi) {
    t.target[ex.id] = ex.target + inc;
    return { kind: 'more', text: `📈 ${ex.name}: la próxima vez ${ex.target + inc}${unit} por serie.` };
  }
  if (r + 1 < ladder.length) {
    t.rung[ex.group] = r + 1;
    const next = exById(ladder[r + 1].id);
    return { kind: 'up', text: `🆙 ¡Dominaste ${ex.name}! Siguiente escalón: ${next.name}.` };
  }
  t.target[ex.id] = step.hi;
  return { kind: 'top', text: `👑 ${ex.name} dominado: estás en la cima de la escalera.` };
}
