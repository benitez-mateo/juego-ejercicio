// Liga semanal contra cazadores rivales controlados por el juego.
// Cada rival tiene su ritmo, sus días de descanso y sus rachas, así la tabla se mueve como si fueran personas.
import { rng, weekStart, weekKey, hash } from './state.js';
import { hunterRank, RANK_TABLE } from './progression.js';

const NAMES = [
  'Kael_R', 'luciano.fit', 'NeoValk', 'Sombra77', 'mati_box', 'RinKurosawa', 'Tomi Ferraro', 'IronVex',
  'nahuel.ok', 'Valkiria_X', 'DrakoMB', 'agus_entrena', 'Hikaru09', 'ZeroPulse', 'facu.jab', 'LunaGris',
  'Ragnar_AR', 'juli.fx', 'Nox', 'Brunno', 'SaitoK', 'cami.fight', 'Vortek', 'elRulo', 'Kenji_7', 'Mora',
  'Thiago.S', 'Blitz', 'ana.hunter', 'Kuro', 'Sebas_GG', 'Ivo Rex',
];
const RANK_LETTERS = RANK_TABLE.map((r) => r.id);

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
  const myRank = hunterRank(state).index;

  const rivals = [];
  for (let i = 0; i < 19; i++) {
    const name = pool.splice(Math.floor(r() * pool.length), 1)[0];
    // Fuerza del rival entre 0.35x y 1.6x de tu referencia, con más gente cerca de tu nivel.
    // El primero es tu némesis de la semana: siempre un poco por encima tuyo, para que sea pareja.
    const nem = i === 0;
    const skill = nem ? 1.02 + 0.14 * r() : 0.35 + 1.25 * ((r() + r()) / 2);
    const weekly = ref * skill;
    const seed = hash(name + wk);
    const rr = rng(seed);
    // Días que entrena esta semana y hora favorita.
    const days = [];
    for (let d = 0; d < 7; d++) days.push(rr() < (nem ? 0.8 : 0.65));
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
    const rl = Math.max(0, Math.min(RANK_LETTERS.length - 1, myRank + Math.round((skill - 1) * 2 + (rr() - 0.5))));
    rivals.push({
      name,
      rank: RANK_LETTERS[rl],
      score: Math.round(score),
      lastActive: lastActive === null ? null : start + lastActive * 86400000,
      me: false,
      nemesis: nem,
      skill,
      trainsToday: days[Math.min(6, Math.floor(elapsedDays))],
    });
  }
  rivals.push({ name: state.name || 'Vos', rank: RANK_LETTERS[hunterRank(state).index], score: Math.round(state.week.damage), lastActive: null, me: true });
  rivals.sort((a, b) => b.score - a.score);
  return rivals;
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

// ---------- Que los rivales se sientan personas ----------
// Cada rival tiene una personalidad fija que decide cómo habla. Nunca se burlan de los días de descanso:
// descansar es parte del entrenamiento y los rivales también descansan.
const PERSONAS = {
  picante: {
    ahead: ['Te veo por el espejito 😏', 'Seguí intentando, che', 'Esta semana es mía', 'Hoy metí otra sesión, alcanzame si podés'],
    behind: ['Hoy te paso', 'Disfrutá el puesto que dura poco', 'Me estoy calentando recién', 'Te tengo en la mira'],
    passed: ['Chau, nos vemos 👋', 'Te pasé. Así de simple.', '¿Viste quién está arriba ahora?'],
    lost: ['Bien ahí, pero no te relajes', 'Ok, ese golpe dolió. Mañana vuelvo.'],
    rest: ['Hoy descanso. Mañana vuelvo con todo.'],
  },
  tranqui: {
    ahead: ['Vamos bien, a mi ritmo', 'Constancia > todo', 'Otro día más sumando'],
    behind: ['Buena semana la tuya 👊', 'Voy de a poco, ya llego', 'Hoy tocó entrenar tranqui'],
    passed: ['Uh, te pasé sin querer jaja', 'Sumé un poco hoy, nada más'],
    lost: ['Bien jugado, crack', 'Me pasaste, ¡bien ahí!'],
    rest: ['Día de descanso, el cuerpo también entrena así.'],
  },
  numeros: {
    ahead: ['Subí 0,3 golpes/seg esta semana 📈', 'Mi promedio de daño subió 6 %', 'Estoy en mi mejor semana del mes'],
    behind: ['Me faltan pocos puntos para alcanzarte', 'Según mis cuentas te paso el jueves', 'Analizando tus números 🧮'],
    passed: ['Te pasé por poquito. Datos son datos.', 'Lo calculé: era hoy.'],
    lost: ['Interesante. Recalculando…', 'Tu ritmo de esta semana está muy bien.'],
    rest: ['Descanso programado. Vuelvo mañana con datos.'],
  },
  motivador: {
    ahead: ['¡Vamos que se puede! Te espero arriba 💪', 'Hoy entrené pensando en vos, rival', '¡Qué semana, gente!'],
    behind: ['¡Nos vemos en la cima!', 'Me inspirás a entrenar más', 'Vamos los dos, que esto está bueno'],
    passed: ['¡Te pasé! Pero dale, vos podés volver', 'Arriba, arriba 🔥'],
    lost: ['¡Grande! Así se hace', 'Me pasaste, me encanta esta pelea'],
    rest: ['Hoy recupero. Ustedes denle con todo.'],
  },
  misterioso: {
    ahead: ['…', 'Las sombras no duermen', 'Seguís abajo'],
    behind: ['Paciencia', 'Te observo', 'El portal decide'],
    passed: ['Silencio. Arriba.', '…te pasé'],
    lost: ['Interesante', 'Esto recién empieza'],
    rest: ['Hoy no.'],
  },
};
const PERSONA_IDS = Object.keys(PERSONAS);

export function personaOf(name) { return PERSONA_IDS[hash('p-' + name) % PERSONA_IDS.length]; }

// Frase del rival para una situación. Cambia cada día pero es la misma todo el día.
export function rivalLine(name, situation, salt = '') {
  const pool = PERSONAS[personaOf(name)][situation] || PERSONAS.tranqui.ahead;
  return pool[hash(name + situation + salt + new Date().toDateString()) % pool.length];
}

export function nemesisOf(list) { return list.find((x) => x.nemesis) || null; }

// Actividad reciente de la liga: quién entrenó hoy y qué dijo.
export function leagueFeed(list, now = Date.now()) {
  const me = list.findIndex((x) => x.me);
  const feed = [];
  list.forEach((p, i) => {
    if (p.me) return;
    const recent = p.lastActive && now - p.lastActive < 30 * 3600000;
    const near = Math.abs(i - me) <= 3 || p.nemesis;
    if (!near) return;
    if (recent) feed.push({ name: p.name, rank: p.rank, nemesis: p.nemesis, ts: p.lastActive, text: rivalLine(p.name, i < me ? 'ahead' : 'behind') });
    else if (p.trainsToday === false) feed.push({ name: p.name, rank: p.rank, nemesis: p.nemesis, ts: null, text: rivalLine(p.name, 'rest') });
  });
  feed.sort((a, b) => (b.nemesis - a.nemesis) || ((b.ts || 0) - (a.ts || 0)));
  return feed.slice(0, 5);
}

// Avisos de "te pasó" / "lo pasaste" comparando con lo que viste la última vez.
export function rankChanges(state, list) {
  const wk = weekKey();
  const lg = (state.league ||= { week: '', above: [] });
  const me = list.findIndex((x) => x.me);
  const above = list.slice(0, me).map((x) => x.name);
  const out = { passedBy: [], passed: [] };
  if (lg.week === wk) {
    out.passedBy = above.filter((n) => !lg.above.includes(n));
    out.passed = lg.above.filter((n) => !above.includes(n));
  }
  lg.week = wk;
  lg.above = above;
  return out;
}

// Puntaje "fantasma" del némesis en un portal: lo que haría él en tu misma pelea.
export function ghostFor(state, list) {
  const n = nemesisOf(list);
  if (!n) return null;
  const recent = state.recentDamage.slice(-5);
  const avg = recent.length ? recent.reduce((a, b) => a + b, 0) / recent.length : 1500;
  const jitter = 0.9 + (hash(n.name + new Date().toDateString()) % 100) / 400; // 0,9 a 1,15
  return { name: n.name, rank: n.rank, total: Math.round(avg * n.skill * jitter) };
}
