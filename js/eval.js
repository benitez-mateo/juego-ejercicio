// Evaluación del Gremio: prueba física real, contada con la cámara, para subir de letra de rango.
// Tres pruebas (golpes 30 s, flexiones 60 s, sentadilla en la pared). Se aprueba con 2 de 3.
// Un intento por día. Los resultados quedan guardados para ver el progreso mes a mes.
import { PunchDetector, RepCounter } from './detectors.js';
import { EVAL_TESTS, RANK_TABLE, evalReward } from './progression.js';
import { dayKey } from './state.js';
import { say } from './audio.js';
import { numWord } from './coach.js';

const $ = (s) => document.querySelector(s);

const PLACE = {
  golpes: 'Celu de frente, a la altura del pecho, a unos 2 metros. Golpes rectos al aire, los dos brazos.',
  flex: 'Celu de costado, apoyado en el piso, a unos 2 metros. Bajá hasta casi tocar la colchoneta.',
  pared: 'Celu de costado, a la altura de la cintura. Espalda contra la pared, rodillas a 90°. El tiempo corre mientras aguantes.',
};
const DURATION = { golpes: 30000, flex: 60000, pared: 0 };
const COUNTDOWN = 5000;

let E = null; // estado de la evaluación abierta

// ctx: { st, save, camera(status) -> Promise<tracker|null>, stopCamera, drawSkeleton, sfx, vibrate, testMode, onDone(result) }
export function openEvaluation(ctx, target) {
  const rank = RANK_TABLE[target];
  E = { ctx, target, rank, idx: -1, results: {}, phase: 'intro', tracker: null };
  $('#eval').classList.remove('hidden');
  $('#eval-wrap').classList.add('hidden');
  $('#eval-status').textContent = '';
  body(`
    <h2>Evaluación del Gremio</h2>
    <p class="muted">Para que el Gremio te reconozca como <b style="color:${rank.color}">rango ${rank.id}</b> tenés que aprobar <b>2 de estas 3 pruebas</b>. Un intento por día.</p>
    <div class="eval-list">
      ${EVAL_TESTS.map((t) => `<div class="eval-item"><span>${t.icon} ${t.name}</span><b>mínimo ${t.min(target)} ${t.unit}</b></div>`).join('')}
    </div>
    <p class="small muted">Primero 2 minutos de calentamiento y 2 minutos de descanso entre pruebas, para que la marca sea justa y compare mes a mes. Si aprobás: rango ${rank.id}, +5 % de daño y +${evalReward(target)} 💎.</p>
    ${ctx.foughtToday ? '<p class="small" style="color:#ffb86b">Hoy ya peleaste: la evaluación se rinde descansado, al empezar el día. Volvé mañana y hacela antes de pelear.</p>' : ''}
  `);
  actions(ctx.foughtToday ? `<button class="btn" id="eval-later">Entendido</button>` : `<button class="btn primary" id="eval-go">${ctx.skipWarmup ? 'Empezar' : 'Empezar con el calentamiento'}</button>`);
  $('#eval-go')?.addEventListener('click', () => (ctx.skipWarmup ? nextTest() : warmup(() => nextTest())));
  $('#eval-later')?.addEventListener('click', () => closeEvaluation());
}

// Calentamiento guiado: nunca golpear rápido en frío.
const WARMUP = [
  'Círculos de brazos, adelante y atrás',
  'Rotaciones de hombros, cadera y tobillos',
  'Sentadillas suaves, sin apuro',
  'Sombra lenta: golpes a medio ritmo, sin trabar el codo',
];
function warmup(next, title = 'Antes de empezar') {
  const total = E.ctx.testMode ? 3000 : 120000;
  const t0 = performance.now();
  body(`
    <div class="eval-step">${title}</div>
    <h2>🔥 Calentamiento</h2>
    <div class="eval-list">${WARMUP.map((w, i) => `<div class="eval-item" id="warm-${i}"><span>${w}</span><b>30 s</b></div>`).join('')}</div>
    <div class="time huge" id="eval-warm-time">2:00</div>
  `);
  actions(`<button class="btn primary" id="eval-warm-done" disabled>${E.warmOnly ? 'Listo, a pelear' : 'Listo, a la primera prueba'}</button><button class="btn ghost" id="eval-warm-skip">Ya calenté recién</button>`);
  const go = () => { stopTimers(); next(); };
  $('#eval-warm-done').addEventListener('click', go);
  $('#eval-warm-skip').addEventListener('click', go);
  stopTimers();
  E.timer = setInterval(() => {
    if (!E) return;
    const el = performance.now() - t0;
    const left = Math.max(0, total - el);
    const sec = Math.ceil(left / 1000);
    $('#eval-warm-time').textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    const cur = Math.min(WARMUP.length - 1, Math.floor((el / total) * WARMUP.length));
    if (cur !== E.warmCur) { E.warmCur = cur; say(WARMUP[cur]); }
    WARMUP.forEach((_, i) => $(`#warm-${i}`)?.classList.toggle('ok', i < cur || left === 0));
    if (left === 0) { stopTimers(); E.ctx.sfx.bell(); say('Listo el calentamiento'); $('#eval-warm-done').disabled = false; }
  }, 250);
}

// Calentamiento suelto (paso 0 de "Entrenar hoy"). Usa la misma ventana.
export function openWarmup(ctx, onDone) {
  E = { ctx, warmOnly: true, idx: -1, results: {}, tracker: null };
  $('#eval').classList.remove('hidden');
  $('#eval-wrap').classList.add('hidden');
  $('#eval-status').textContent = '';
  warmup(() => { closeEvaluation(); onDone?.(); }, 'Entrenar hoy · paso 1');
}

export function closeEvaluation() {
  if (!E) return;
  stopTimers();
  if (E.tracker) E.tracker.onFrame = () => {};
  if (!E.warmOnly) {
    E.ctx.stopCamera();
    $('.cam-wrap.big').prepend($('#video'));
  }
  $('#eval').classList.add('hidden');
  E = null;
}

// Para el modo prueba (botones o teclas J/K).
export function evalInput(kind) {
  if (!E || !E.cur || !E.cur.running) return;
  if (kind === 'hold') { E.cur.fakeHold = !E.cur.fakeHold; renderLive(); return; }
  count(1);
}
export const evalOpen = () => !!E;

function body(html) { $('#eval-body').innerHTML = html; }
function actions(html) { $('#eval-actions').innerHTML = html; }
function stopTimers() { if (E?.timer) { clearInterval(E.timer); E.timer = null; } }

async function nextTest() {
  E.idx += 1;
  if (E.idx >= EVAL_TESTS.length) return finish();
  const test = EVAL_TESTS[E.idx];
  const min = test.min(E.target);
  E.cur = { test, min, value: 0, running: false, startAt: 0, holdStarted: false, lostSince: 0, fakeHold: false, lastSec: -1 };
  body(`
    <div class="eval-step">Prueba ${E.idx + 1} de ${EVAL_TESTS.length}</div>
    <h2>${test.icon} ${test.name}</h2>
    <p class="small muted">${PLACE[test.id]}</p>
  `);
  $('#eval-goal').textContent = `mínimo ${min}`;
  $('#eval-count').textContent = '0';
  $('#eval-timer').textContent = '';
  $('#eval-wrap').classList.remove('hidden');
  $('#eval-wrap').prepend($('#video'));
  say(`Prueba ${numWord(E.idx + 1)}: ${test.name}. ${PLACE[test.id]}`);
  actions(`<button class="btn primary" id="eval-ready">Estoy en posición</button>`);
  $('#eval-ready').addEventListener('click', () => startCountdown());

  const tr = await E.ctx.camera((m) => { if (E) $('#eval-status').textContent = m; });
  if (!E) return;
  E.tracker = tr;
  if (!tr) {
    $('#eval-status').textContent = E.ctx.testMode
      ? 'Modo prueba: usá el botón +1 (o la tecla J). En la pared, el botón Aguantar (o K).'
      : 'Sin cámara no se puede evaluar: el Gremio necesita contar las repeticiones.';
    if (!E.ctx.testMode) $('#eval-ready').disabled = true;
    return;
  }
  $('#eval-status').textContent = 'Ponete en posición y tocá el botón.';
  const v = $('#video');
  const aspect = (v.videoWidth || 4) / (v.videoHeight || 3);
  E.cur.punchL = new PunchDetector('left');
  E.cur.punchR = new PunchDetector('right');
  E.cur.reps = test.id === 'golpes' ? null : new RepCounter(test.id === 'flex' ? 'flex' : 'wallsit', aspect);
  const canvas = $('#eval-skeleton');
  const g = canvas.getContext('2d');
  tr.onFrame = (f) => {
    const r = canvas.getBoundingClientRect();
    if (canvas.width !== Math.round(r.width)) { canvas.width = Math.round(r.width); canvas.height = Math.round(r.height); }
    E?.ctx.drawSkeleton(g, f.img, canvas.width, canvas.height);
    onFrame(f);
  };
}

function onFrame(f) {
  const c = E?.cur;
  if (!c) return;
  if (c.test.id === 'golpes') {
    const a = c.punchL.update(f.world, f.img, f.t);
    const b = c.punchR.update(f.world, f.img, f.t);
    if (c.running) count((a ? 1 : 0) + (b ? 1 : 0));
    return;
  }
  const ev = c.reps.update(f.img, f.t);
  if (!c.running) return;
  if (c.test.id === 'flex') { if (ev?.type === 'rep') count(1); return; }
  c.holding = c.reps.holding;
}

function count(n) {
  const c = E.cur;
  if (!n || c.test.id === 'pared') return;
  c.value += n;
  $('#eval-count').textContent = String(c.value);
  E.ctx.sfx.coin();
  if (c.value === c.min) { E.ctx.vibrate(80); $('#eval-status').textContent = '✅ ¡Mínimo superado! Seguí sumando.'; say('¡Mínimo superado!'); }
}

function startCountdown() {
  const c = E.cur;
  const t0 = performance.now();
  actions(E.ctx.testMode ? testButtons(c.test.id) : '');
  bindTestButtons();
  $('#eval-status').textContent = c.test.id === 'pared' ? 'Bajá a la posición. El tiempo arranca cuando la cámara te vea a 90°.' : '';
  stopTimers();
  E.timer = setInterval(() => {
    if (!E) return;
    const left = COUNTDOWN - (performance.now() - t0);
    if (left > 0) {
      const s = Math.ceil(left / 1000);
      if ($('#eval-timer').textContent !== String(s)) { $('#eval-timer').textContent = String(s); E.ctx.sfx.click(); if (s <= 3) say(numWord(s)); }
      return;
    }
    stopTimers();
    begin();
  }, 100);
}

function testButtons(id) {
  return id === 'pared'
    ? `<button class="btn" id="eval-hold">Aguantar (prueba)</button><button class="btn ghost" id="eval-stop">Terminar</button>`
    : `<button class="btn" id="eval-plus">+1 (prueba)</button>`;
}
function bindTestButtons() {
  $('#eval-plus')?.addEventListener('click', () => evalInput('plus'));
  $('#eval-hold')?.addEventListener('click', () => evalInput('hold'));
  $('#eval-stop')?.addEventListener('click', () => endTest());
}

function begin() {
  const c = E.cur;
  c.running = true;
  c.startAt = performance.now();
  if (E.idx === 0) { E.ctx.st.guild.lastDay = dayKey(); E.ctx.save(); } // cuenta como el intento del día
  E.ctx.sfx.bell();
  say(c.test.id === 'pared' ? '¡Ya! Bajá y aguantá' : c.test.id === 'golpes' ? '¡Ya! Golpeá' : '¡Ya!');
  E.ctx.vibrate(120);
  if (!E.ctx.testMode && c.test.id === 'pared') actions(`<button class="btn ghost" id="eval-stop">Terminar</button>`);
  $('#eval-stop')?.addEventListener('click', () => endTest());
  let last = performance.now();
  E.timer = setInterval(() => {
    if (!E) return;
    const now = performance.now();
    const dt = now - last;
    last = now;
    if (c.test.id === 'pared') {
      const holding = c.fakeHold || c.holding;
      if (holding) { c.holdStarted = true; c.lostSince = 0; c.ms = (c.ms || 0) + dt; }
      else if (c.holdStarted) {
        c.lostSince ||= now;
        if (now - c.lostSince > 1500) return endTest(); // te paraste: se termina
      }
      c.value = Math.floor((c.ms || 0) / 1000);
      if (c.value !== c.lastSec) {
        c.lastSec = c.value;
        $('#eval-count').textContent = String(c.value);
        if (c.value > 0) E.ctx.sfx.click();
        if (c.value > 0 && c.value % 10 === 0 && c.value !== c.min) say(numWord(c.value));
        if (c.value === c.min) { E.ctx.vibrate(80); E.ctx.sfx.coin(); $('#eval-status').textContent = '✅ ¡Mínimo superado! Aguantá todo lo que puedas.'; say('¡Mínimo superado! Aguantá'); }
      }
      $('#eval-timer').textContent = c.holdStarted ? (holding ? '' : '¡Volvé a bajar!') : 'Bajá…';
      if (c.value >= 300) endTest();
      return;
    }
    const left = DURATION[c.test.id] - (now - c.startAt);
    const ls = Math.max(0, Math.ceil(left / 1000));
    if (ls !== c.lastLeft) {
      c.lastLeft = ls;
      if (ls <= 5 && ls > 0) say(numWord(ls));
      else if (ls === Math.round(DURATION[c.test.id] / 2000)) say('La mitad');
      else if (ls === 10) say('Diez segundos');
    }
    $('#eval-timer').textContent = String(ls);
    if (left <= 0) endTest();
  }, 100);
}

function renderLive() {
  const b = $('#eval-hold');
  if (b) b.textContent = E.cur.fakeHold ? 'Soltar (prueba)' : 'Aguantar (prueba)';
}

function endTest() {
  if (!E?.cur?.running) return;
  stopTimers();
  const c = E.cur;
  c.running = false;
  const ok = c.value >= c.min;
  E.results[c.test.id] = c.value;
  if (E.tracker) E.tracker.onFrame = () => {};
  $('#eval-wrap').classList.add('hidden');
  $('#eval-status').textContent = '';
  ok ? E.ctx.sfx.win() : E.ctx.sfx.lose();
  say(ok ? `¡Aprobada! ${numWord(c.value)} ${c.test.unit}` : `${numWord(c.value)} ${c.test.unit}. Terminó la prueba`);
  const last = E.idx + 1 >= EVAL_TESTS.length;
  body(`
    <div class="eval-step">Prueba ${E.idx + 1} de ${EVAL_TESTS.length}</div>
    <h2>${c.test.icon} ${c.test.name}</h2>
    <div class="eval-result ${ok ? 'ok' : 'fail'}"><b>${c.value}</b> ${c.test.unit}<small>${ok ? 'Aprobada' : `No alcanzó (mínimo ${c.min})`}</small></div>
    ${last ? '' : '<p class="small muted">Descanso obligatorio: tomá agua y recuperá el aire.</p><div class="time huge" id="eval-rest-time">2:00</div>'}
  `);
  actions(`<button class="btn primary" id="eval-next" ${last ? '' : 'disabled'}>${last ? 'Ver resultado' : 'Siguiente prueba'}</button>`);
  $('#eval-next').addEventListener('click', () => { stopTimers(); nextTest(); });
  if (last) return;
  const total = E.ctx.testMode ? 2000 : 120000;
  const t0 = performance.now();
  E.timer = setInterval(() => {
    if (!E) return;
    const left = Math.max(0, total - (performance.now() - t0));
    const sec = Math.ceil(left / 1000);
    $('#eval-rest-time').textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    if (left === 0) { stopTimers(); E.ctx.sfx.bell(); E.ctx.vibrate(80); $('#eval-next').disabled = false; }
  }, 250);
}

function finish() {
  const { st, save } = E.ctx;
  const passedTests = EVAL_TESTS.filter((t) => (E.results[t.id] || 0) >= t.min(E.target));
  const passed = passedTests.length >= 2;
  const entry = { day: dayKey(), target: E.target, golpes: E.results.golpes || 0, flex: E.results.flex || 0, pared: E.results.pared || 0, passed };
  st.guild.history.push(entry);
  while (st.guild.history.length > 120) st.guild.history.shift();
  st.guild.lastDay = dayKey();
  const reward = evalReward(E.target);
  if (passed) {
    st.guild.rank = E.target;
    st.base.res.cristales += reward;
  }
  save();
  E.ctx.stopCamera();
  body(`
    <h2>${passed ? `¡Ascendiste a rango ${E.rank.id}!` : 'Evaluación no aprobada'}</h2>
    <div class="eval-list">
      ${EVAL_TESTS.map((t) => { const v = E.results[t.id] || 0; const ok = v >= t.min(E.target); return `<div class="eval-item ${ok ? 'ok' : 'fail'}"><span>${ok ? '✅' : '❌'} ${t.name}</span><b>${v} / ${t.min(E.target)}</b></div>`; }).join('')}
    </div>
    <p class="muted">${passed ? `El Gremio te reconoce. +5 % de daño y +${reward} 💎.` : `Aprobaste ${passedTests.length} de 3; hacían falta 2. Mañana podés volver a intentarlo.`}</p>
  `);
  actions(`<button class="btn primary" id="eval-ok">Continuar</button>`);
  const done = E.ctx.onDone;
  const res = { passed, target: E.target };
  $('#eval-ok').addEventListener('click', () => { closeEvaluation(); done?.(res); });
}
