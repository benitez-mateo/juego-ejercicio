// Liga semanal contra cazadores rivales controlados por el juego.
// Cada rival tiene su ritmo, sus días de descanso y sus rachas, así la tabla se mueve como si fueran personas.
import { rng, weekStart, weekKey, hash } from './state.js';

const NAMES = [
  'Kael_R', 'luciano.fit', 'NeoValk', 'Sombra77', 'mati_box', 'RinKurosawa', 'Tomi Ferraro', 'IronVex',
  'nahuel.ok', 'Valkiria_X', 'DrakoMB', 'agus_entrena', 'Hikaru09', 'ZeroPulse', 'facu.jab', 'LunaGris',
  'Ragnar_AR', 'juli.fx', 'Nox', 'Brunno', 'SaitoK', 'cami.fight', 'Vortek', 'elRulo', 'Kenji_7', 'Mora',
  'Thiago.S', 'Blitz', 'ana.hunter', 'Kuro', 'Sebas_GG', 'Ivo Rex',
];
const RANK_LETTERS = ['E', 'D', 'C', 'B', 'A', 'S'];

// Puntaje esperado de una semana para el jugador.
function referenceScore(state) {
  if (state.week.ref) return state.week.ref;
  const last = state.week.lastWeekDamage || 0;
  const recent = state.recentDamage.slice(-5);
  const avg = recent.length ? recent.reduce((a, b) => a + b, 0) / recent.length : 2000;
  const ref = Math.max(6000, last * 0.9, avg * 4.5);
  state.week.ref = ref;
  return ref;
}

export function standings(state, now = new Date()) {
  const wk = weekKey(now);
  const r = rng('liga-' + wk);
  const pool = [...NAMES];
  const ref = referenceScore(state);
  const start = weekStart(now).getTime();
  const elapsedDays = (now.getTime() - start) / 86400000; // 0..7
  const myRank = RANK_LETTERS.indexOf(rankLetter(state.xp));

  const rivals = [];
  for (let i = 0; i < 19; i++) {
    const name = pool.splice(Math.floor(r() * pool.length), 1)[0];
    // Fuerza del rival entre 0.35x y 1.6x de tu referencia, con más gente cerca de tu nivel.
    const skill = 0.35 + 1.25 * ((r() + r()) / 2);
    const weekly = ref * skill;
    const seed = hash(name + wk);
    const rr = rng(seed);
    // Días que entrena esta semana y hora favorita.
    const days = [];
    for (let d = 0; d < 7; d++) days.push(rr() < 0.65);
    const hour = 9 + Math.floor(rr() * 13);
    const perDay = weekly / Math.max(1, days.filter(Boolean).length);
    let score = 0;
    let lastActive = null;
    for (let d = 0; d < 7; d++) {
      if (!days[d]) continue;
      const sessionAt = d + (hour + rr() * 2) / 24;
      const amount = perDay * (0.7 + rr() * 0.6);
      if (elapsedDays >= sessionAt) { score += amount; lastActive = sessionAt; }
    }
    const rl = Math.max(0, Math.min(5, myRank + Math.round((skill - 1) * 2 + (rr() - 0.5))));
    rivals.push({
      name,
      rank: RANK_LETTERS[rl],
      score: Math.round(score),
      lastActive: lastActive === null ? null : start + lastActive * 86400000,
      me: false,
    });
  }
  rivals.push({ name: state.name || 'Vos', rank: rankLetter(state.xp), score: Math.round(state.week.damage), lastActive: null, me: true });
  rivals.sort((a, b) => b.score - a.score);
  return rivals;
}

function rankLetter(xp) {
  const t = [0, 1500, 5000, 12000, 25000, 50000];
  let i = 0;
  for (let k = 0; k < t.length; k++) if (xp >= t[k]) i = k;
  return RANK_LETTERS[i];
}

export function myPosition(list) { return list.findIndex((x) => x.me) + 1; }

export const WEEK_REWARDS = { 1: 120, 2: 80, 3: 50 };

// Premio de la semana pasada según tu puesto final.
export function lastWeekResult(state) {
  if (!state.week.lastWeekId || state.week.rewardClaimedFor === state.week.lastWeekId) return null;
  const end = new Date(weekStart().getTime() - 1000); // domingo pasado 23:59
  const fake = { ...state, week: { ...state.week, damage: state.week.lastWeekDamage, ref: state.week.lastWeekRef || 0 } };
  const list = standings(fake, end);
  const pos = myPosition(list);
  return { pos, reward: WEEK_REWARDS[pos] || (pos <= 10 ? 20 : 5), weekId: state.week.lastWeekId };
}

export function ago(ts) {
  if (!ts) return 'sin actividad aún';
  const m = Math.floor((Date.now() - ts) / 60000);
  if (m < 60) return `entrenó hace ${Math.max(1, m)} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `entrenó hace ${h} h`;
  return `entrenó hace ${Math.floor(h / 24)} d`;
}
