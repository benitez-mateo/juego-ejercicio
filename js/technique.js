// Entrenador de técnica: junta lo que mide la cámara en el día y lo convierte en consejos con reglas claras.
// Opcional: arma un resumen para pegar en ChatGPT, o se lo pasa a Gemini con la clave del jugador.
import { dayKey } from './state.js';
import { cycleSec } from './coach.js';

// Ángulo ideal al que tenés que llegar en cada repetición (codo, rodilla o cadera).
const IDEAL = {
  flex: [90, 'low', 'Bajá un poco más: pecho casi al piso, codos a 90°'],
  flexdecl: [90, 'low', 'Bajá un poco más, hasta que los codos lleguen a 90°'],
  flexdiam: [90, 'low', 'Bajá un poco más, con los codos pegados'],
  arquero: [90, 'low', 'Bajá más sobre el brazo doblado'],
  pseudo: [95, 'low', 'Bajá más, con los hombros adelante de las manos'],
  pike: [95, 'low', 'Llevá la cabeza más cerca del piso'],
  fondos: [90, 'low', 'Bajá hasta que el codo llegue a 90°'],
  remo: [75, 'low', 'Tirá más alto: el codo tiene que pasar la espalda'],
  remo2: [75, 'low', 'Tirá más alto: los codos tienen que pasar la espalda'],
  remopausa: [75, 'low', 'Tirá más alto antes de la pausa'],
  remo10: [80, 'low', 'Tirá más alto aunque pese más'],
  sent313: [90, 'low', 'Bajá más: muslos paralelos al piso'],
  goblet: [90, 'low', 'Bajá más, con los talones apoyados'],
  bulg: [95, 'low', 'Bajá más: la rodilla de atrás cerca del piso'],
  bulgmanc: [95, 'low', 'Bajá más: la rodilla de atrás cerca del piso'],
  zancada: [95, 'low', 'Paso un poco más largo y bajá más'],
  pistol: [100, 'low', 'Bajá hasta tocar bien la silla'],
  puente: [170, 'high', 'Subí más la cadera y apretá el glúteo arriba'],
};

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const sd = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };

export function ensureTech(st) {
  const today = dayKey();
  if (!st.technique || st.technique.day !== today) st.technique = { day: today, sets: [], fights: [] };
  return st.technique;
}

// set = { id, name, unit, target, count, sides:[n,n]?, reps:[{dur, ext}], holdPct? }
export function recordSet(st, set) { ensureTech(st).sets.push(set); }
export function recordFight(st, sum) {
  ensureTech(st).fights.push({
    kind: sum.portal.kind || 'portal', punches: sum.punches, bestPps: +(sum.bestPps || 0).toFixed(1), maxCombo: sum.maxCombo,
    dodges: sum.dodges, blocks: sum.blocks, hitsTaken: sum.hitsTaken, squats: sum.squats, min: +((sum.activeSec || 0) / 60).toFixed(1),
  });
}

export function hasData(st) { const t = ensureTech(st); return t.sets.length > 0 || t.fights.length > 0; }

// Consejos con reglas. Devuelve { tips, good } (texto corto cada uno).
export function analyze(st) {
  const t = ensureTech(st);
  const tips = [], good = [];
  const byEx = {};
  for (const s of t.sets) (byEx[s.id] ||= []).push(s);
  for (const [id, sets] of Object.entries(byEx)) {
    const name = sets[0].name.replace(/\s*\(.*\)/, '');
    const reps = sets.flatMap((s) => s.reps || []);
    const ideal = IDEAL[id];
    const extAll = reps.map((r) => r.ext).filter((x) => x != null);
    if (ideal && extAll.length >= 3) {
      const ext = extAll;
      const avg = mean(ext);
      const off = ideal[1] === 'low' ? avg - ideal[0] : ideal[0] - avg;
      if (off > 8) tips.push(`${name}: ${ideal[2]} (llegaste a ${Math.round(avg)}° en promedio, ideal ${ideal[0]}°).`);
      else good.push(`${name}: buen rango de movimiento (${Math.round(avg)}°).`);
      if (sd(ext) > 12) tips.push(`${name}: la profundidad cambió mucho entre repeticiones. Buscá que todas lleguen igual de abajo.`);
    }
    const cyc = cycleSec(id);
    if (cyc && reps.length >= 3) {
      const dur = mean(reps.map((r) => r.dur)) / 1000;
      if (dur < cyc * 0.7) tips.push(`${name}: fuiste rápido, ${dur.toFixed(1)} s por repetición cuando el tempo pide ${cyc} s. Más lento = más músculo y menos lesiones.`);
      else good.push(`${name}: respetaste el tempo (${dur.toFixed(1)} s por repetición).`);
    }
    if (sets.length >= 2) {
      const first = sets[0].count, last = sets[sets.length - 1].count;
      if (first > 0 && last < first * 0.8) tips.push(`${name}: de la primera a la última serie bajaste ${Math.round((1 - last / first) * 100)} %. Descansá un poco más entre series.`);
    }
    for (const s of sets) {
      if (s.holdPct != null && s.holdPct < 0.85) { tips.push(`${name}: perdiste la postura parte del tiempo (la mantuviste el ${Math.round(s.holdPct * 100)} %). Mejor menos segundos y perfectos.`); break; }
    }
    const sided = sets.filter((s) => s.sides?.length === 2);
    if (sided.length) {
      const a = mean(sided.map((s) => s.sides[0])), b = mean(sided.map((s) => s.sides[1]));
      const lo = Math.min(a, b), hi = Math.max(a, b);
      if (hi > 0 && lo < hi * 0.8) tips.push(`${name}: un lado rinde ${Math.round((1 - lo / hi) * 100)} % menos que el otro (lado ${a < b ? 1 : 2}). Empezá por ese lado.`);
    }
  }
  if (!t.sets.length) tips.push('Contá las series de fuerza con 📷 para que pueda revisar tu técnica.');
  const portalFights = t.fights;
  if (portalFights.length) {
    const hit = portalFights.reduce((a, f) => a + f.hitsTaken, 0);
    const def = portalFights.reduce((a, f) => a + f.dodges + f.blocks, 0);
    if (hit > def) tips.push(`Peleas: te pegaron ${hit} veces y esquivaste o bloqueaste ${def}. Después de cada combinación volvé a la guardia.`);
    else good.push(`Peleas: defendiste bien (${def} esquivas o bloqueos contra ${hit} golpes recibidos).`);
    const pps = Math.max(...portalFights.map((f) => f.bestPps));
    if (pps > 0) good.push(`Tu mejor ráfaga fue de ${pps} golpes por segundo.`);
  }
  return { tips, good };
}

// Resumen con los números del día, para pegar en una IA.
export function summaryText(st) {
  const t = ensureTech(st);
  const { tips, good } = analyze(st);
  const lines = ['Datos de mi entrenamiento de hoy, medidos con la cámara del celular (ángulos de articulaciones en grados, tiempos en segundos):'];
  for (const s of t.sets) {
    const reps = s.reps || [];
    const ext = reps.map((r) => r.ext).filter((x) => x != null);
    lines.push(`- ${s.name}: ${s.count}${s.unit === 'seg' ? ' s' : ' reps'} (objetivo ${s.target})${s.sides ? `, lado 1: ${s.sides[0]}, lado 2: ${s.sides[1]}` : ''}${ext.length ? `, ángulo más profundo promedio ${Math.round(mean(ext))}° (rango ${Math.round(Math.min(...ext))}-${Math.round(Math.max(...ext))})` : ''}${reps.length ? `, ${(mean(reps.map((r) => r.dur)) / 1000).toFixed(1)} s por repetición` : ''}${s.holdPct != null ? `, postura correcta el ${Math.round(s.holdPct * 100)} % del tiempo` : ''}.`);
  }
  for (const f of t.fights) lines.push(`- Pelea de sombra de boxeo (${f.kind}): ${f.punches} golpes, ráfaga máxima ${f.bestPps}/s, ${f.dodges} esquivas, ${f.blocks} bloqueos, ${f.hitsTaken} golpes recibidos, ${f.squats} sentadillas, ${f.min} min.`);
  if (tips.length || good.length) lines.push('', 'Lo que detectó el juego:', ...tips.map((x) => `- A mejorar: ${x}`), ...good.map((x) => `- Bien: ${x}`));
  lines.push('', 'Entreno en mi habitación con colchoneta, una silla y dos mancuernas de 5 kg, sin saltos. ¿En qué puedo mejorar mi técnica? Dame como máximo 5 consejos cortos y concretos, basados solo en estos datos.');
  return lines.join('\n');
}

// ---------- Gemini (opcional, con la clave del jugador) ----------
// La clave queda solo en este navegador, fuera de la partida y de las copias.
const KEY = 'portales-gemini-key';
const MODEL_KEY = 'portales-gemini-model';
export const getKey = () => localStorage.getItem(KEY) || '';
export const setKey = (k) => (k ? localStorage.setItem(KEY, k.trim()) : localStorage.removeItem(KEY));

async function pickModel(key) {
  const cached = localStorage.getItem(MODEL_KEY);
  if (cached) return cached;
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}&pageSize=200`);
  if (!r.ok) throw new Error(r.status === 400 || r.status === 403 ? 'La clave no es válida.' : `Google respondió ${r.status}.`);
  const data = await r.json();
  const ok = (data.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent') && /gemini/.test(m.name) && !/(image|tts|audio|live|embedding|preview-tts|thinking)/.test(m.name));
  const score = (n) => (/flash-lite/.test(n) ? 3 : /flash/.test(n) ? 2 : 1) * 100 + (parseFloat((n.match(/gemini-(\d+(\.\d+)?)/) || [])[1]) || 0) - (/preview|exp/.test(n) ? 50 : 0);
  ok.sort((a, b) => score(b.name) - score(a.name));
  if (!ok.length) throw new Error('No encontré un modelo disponible para tu clave.');
  const name = ok[0].name.replace(/^models\//, '');
  localStorage.setItem(MODEL_KEY, name);
  return name;
}

export async function askGemini(st) {
  const key = getKey();
  if (!key) throw new Error('Falta tu clave de Google AI Studio (Ajustes → Entrenador de técnica).');
  const model = await pickModel(key);
  const body = {
    systemInstruction: { parts: [{ text: 'Sos un entrenador de calistenia y boxeo que habla en español rioplatense, directo y motivador. Usá solo los datos que te dan; si algo no se puede saber con esos números, no lo inventes. Respondé con 3 a 5 consejos cortos en viñetas y una frase final para la próxima sesión. Nada de consejos médicos.' }] },
    contents: [{ role: 'user', parts: [{ text: summaryText(st) }] }],
    generationConfig: { temperature: 0.5, maxOutputTokens: 600 },
  };
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  if (!r.ok) {
    if (r.status === 404) localStorage.removeItem(MODEL_KEY);
    if (r.status === 429) throw new Error('Llegaste al límite gratis de hoy de Google. Probá mañana.');
    throw new Error(`Google respondió ${r.status}. Revisá la clave.`);
  }
  const data = await r.json();
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
  if (!text) throw new Error('La IA no devolvió respuesta.');
  return text.trim();
}
