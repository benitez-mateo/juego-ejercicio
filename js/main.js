// Interfaz del juego: pantallas, recompensas y conexión entre la cámara, la pelea y la base.
import * as S from './state.js';
import * as Base from './base.js';
import { todaysPortals, todaysMission, missionProgress, todaysStrength } from './content.js';
import { standings, myPosition, lastWeekResult, ago, WEEK_REWARDS, nemesisOf, rivalLine, leagueFeed, rankChanges, ghostFor } from './league.js';
import { Fight, gfxLevel } from './fight.js';
import { BoxingFight, rivalFor, rivalName } from './boxing.js';
import { bossHp } from './content.js';
import { sfx, unlock, configure as configureAudio, vibrate, say } from './audio.js';
import * as Coach from './coach.js';
import * as music from './music.js';
import { framingHint, isGuard, RepCounter, CAMERA_EXERCISES, HandsUp } from './detectors.js';
import * as P from './progression.js';
import { renderHunter } from './hunter.js';
import { artUrl, heroLayers } from './art.js';
import { iconize } from './icons.js';
import * as Notice from './notices.js';
import * as Cine from './cinematics.js';
import * as Tr from './training.js';
import * as Army from './army.js';
import * as Tech from './technique.js';
import { openEvaluation, closeEvaluation, evalInput, evalOpen, openWarmup } from './eval.js';

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let st = S.load();
// Completa lo que falte en la partida (partidas viejas o recién borradas).
function prepareState() {
  if (!st.base) st.base = Base.newBase();
  st.skills ||= {};
  Army.ensureArmy(st);
  Tr.ensureTraining(st);
  st.league ||= { week: '', above: [] };
  st.settings.ghost ??= true; // fantasma del némesis en los portales
  P.ensureGuild(st);
  st.gear ||= { items: [], equipped: {} };
  P.migrateGear(st.gear);
  st.tower ||= { floor: 1, best: 0, day: '', tries: 0 };
  st.days ||= {};
  Base.migrate(st.base);
  st.ring ||= { level: 0, day: '', wins: 0, losses: 0 };
  st.settings.cinematics ??= true; // portal, jefe y subida de rango
  st.settings.intro ??= 'auto'; // auto: completa la primera vez y después corta
  econTick();
  S.save();
}
prepareState();
// Calidad baja: sin animaciones decorativas ni desenfoques en los menús.
function applyGfx() { document.body.classList.toggle('lite', gfxLevel(st.settings.graphics) === 0); }
applyGfx();
configureAudio({ sound: st.settings.sound, voice: st.settings.voice });
music.configure({ enabled: st.settings.music, volume: st.settings.musicVol, style: st.settings.musicStyle === 'auto' ? undefined : st.settings.musicStyle });

let currentTab = 'inicio';
let tracker = null; // se carga cuando hace falta (pose.js trae MediaPipe)
let poseMod = null;
let fight = null;
let pendingPortal = null;

// ---------- Utilidades ----------
function toast(msg, ms = 2200) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add('hidden'), ms);
}

function lv(stat) { return S.statLevel(st.stats[stat]); }

function cleared() {
  st.energy.cleared ||= [];
  return st.energy.cleared;
}

function checkMission() {
  const m = todaysMission();
  const p = missionProgress(m, st.today);
  if (!st.daily.claimed && p >= m.goal) {
    st.daily.claimed = true;
    st.base.res.cristales += m.reward;
    S.save();
    Notice.notify('MISIÓN DIARIA CUMPLIDA', [m.text, `Recompensa: +${m.reward} cristales`], '#5fffb0');
    Notice.flush();
  }
}

// Resumen del día para el gráfico de progreso.
function logDay(add) {
  const k = S.dayKey();
  const d = (st.days[k] ||= { p: 0, dmg: 0, sq: 0, v: 0, sets: 0, min: 0, lvl: 0 });
  d.p += add.p || 0;
  d.dmg += add.dmg || 0;
  d.sq += add.sq || 0;
  d.sets += add.sets || 0;
  d.min += add.min || 0;
  d.v = Math.max(d.v, add.v || 0);
  d.lvl = P.hunterLevel(st);
  const keys = Object.keys(st.days).sort();
  while (keys.length > 120) delete st.days[keys.shift()];
}

// Sube los stats aplicando el bonus del laboratorio. Avisa si subiste de nivel o de rango.
function addStats(gain) {
  const before = P.statLevels(st);
  const rankBefore = P.hunterRank(st).label;
  const readyBefore = !!P.hunterRank(st).ready;
  const mult = Base.xpBonus(st.base);
  const real = {};
  for (const k of Object.keys(gain)) { real[k] = Math.round(gain[k] * mult); st.stats[k] += real[k]; }
  const after = P.statLevels(st);
  const ups = Object.keys(after).filter((k) => after[k] > before[k]).map((k) => `${{ fuerza: '💪 Fuerza', resistencia: '🛡️ Resistencia', velocidad: '⚡ Velocidad' }[k]} nivel ${after[k]}`);
  const after2 = P.hunterRank(st);
  const rankAfter = after2.label;
  if (after2.ready && !readyBefore) setTimeout(() => toast(`🏛️ ¡Listo para ascender! El Gremio te espera para la evaluación de rango ${P.RANK_TABLE[after2.target].id}.`, 4000), 1200);
  return { real, ups, rankUp: rankAfter !== rankBefore ? rankAfter : null };
}

// La base vieja ya no produce ni recibe oleadas: ahora produce el cuartel del ejército.
// La forja sube con tu rango oficial del Gremio.
function econTick() {
  if (st.base.raid) st.base.raid = null;
  st.base.lv.forja = Math.max(st.base.lv.forja || 0, (st.guild?.rank || 0) + 1);
  return Army.tick(st);
}

function combatFor() {
  Base.migrate(st.base);
  const c = P.combatStats(st, Base.damageBonus(st.base));
  c.loot += Army.squadBonuses(st).loot;
  return c;
}

// Botín de monstruos: objetos que caen al matar.
function rollDrops(sum, combat) {
  const lvl = sum.portal.level || Math.round(P.hunterLevel(st));
  const boost = (sum.portal.tier?.offset || 0) > 2 ? 0.3 : 0;
  const drops = [];
  const chance = 0.04 * (1 + combat.loot);
  for (let i = 0; i < (sum.kills || 0); i++) if (Math.random() < chance) drops.push(P.makeItem(lvl, boost));
  for (let i = 0; i < (sum.lootKills || 0); i++) if (Math.random() < chance * 2) drops.push(P.makeItem(lvl + 1, boost));
  if (sum.bossDefeated) drops.push(P.makeItem(lvl, boost + (sum.portal.kind === 'tower' && sum.portal.floor?.guardian ? 0.8 : 0.2)));
  return drops;
}

function addItems(items) {
  st.gear.items.push(...items);
  // Inventario de 40: si se llena, lo más flojo se desarma solo.
  while (st.gear.items.length > 40) {
    const eq = new Set(Object.values(st.gear.equipped));
    const cand = st.gear.items.filter((x) => !eq.has(x.id)).sort((a, b) => a.rarity - b.rarity || a.level - b.level)[0];
    if (!cand) break;
    st.base.res.piezas += P.salvageValue(cand);
    st.gear.items = st.gear.items.filter((x) => x !== cand);
  }
}

// ---------- Torre del Abismo ----------
function towerCard() {
  const f = P.towerFloor(st.tower.floor);
  const tries = P.towerTriesLeft(st);
  const rk = P.rankFor(f.level);
  const myLvl = P.hunterLevel(st);
  const diff = f.level - myLvl;
  const warn = diff > 6 ? '<span class="pill" style="border-color:var(--red);color:var(--red)">Muy peligroso</span>' : diff > 2 ? '<span class="pill gold">Difícil</span>' : '<span class="pill green">Parejo</span>';
  return `<div class="panel tower">
    <div class="row"><h3 style="margin:0">🗼 Torre del Abismo</h3>${warn}</div>
    <div style="margin-top:6px"><b>Piso ${f.n}</b> · ${esc(f.arc)}</div>
    <div class="small muted">${f.guardian ? '👑 Guardián: ' : 'Jefe: '}${esc(f.boss.name)} · Nivel ${f.level} (rango ${rk.label}) · ${f.minions} monstruos antes</div>
    ${f.story ? `<p class="small story">“${esc(f.story)}”</p>` : ''}
    <div class="small muted">Récord: piso ${Math.max(st.tower.best, 0) || '—'} · Intentos hoy: ${tries}/${P.TOWER_TRIES_PER_DAY} · No gasta energía</div>
    ${tries > 0 ? '<button class="btn primary" data-tower>Subir al piso ' + f.n + '</button>' : `<div class="small" style="margin-top:8px">Sin intentos hasta mañana.</div>`}
  </div>`;
}

function towerPortal() {
  const f = P.towerFloor(st.tower.floor);
  return {
    kind: 'tower',
    floor: f,
    level: f.level,
    boss: { ...f.boss, scale: 1 },
    tier: { id: 'tower', label: `Torre · Piso ${f.n}`, mult: 1, reward: 1.5, color: '#7df9ff' },
    hp: P.monsterHp(f.level) * (f.guardian ? 20 : 12),
    horde: { level: f.level, minions: f.minions, bossMult: f.guardian ? 20 : 12, endless: false, monsterHp: P.monsterHp, minion: (i, lvl) => P.minionFor('t' + f.n + '-' + i, lvl) },
  };
}

function openTowerSetup() {
  if (P.towerTriesLeft(st) <= 0) return toast('No te quedan intentos en la torre hoy.');
  showSetup(towerPortal());
}

// ---------- Oleadas ----------
// ---------- Rivales: némesis de la semana y avisos de la liga ----------
function rivalCard(list, pos) {
  const n = nemesisOf(list);
  if (!n) return '';
  const ni = list.indexOf(n) + 1;
  const me = list[pos - 1];
  const diff = n.score - me.score;
  const line = rivalLine(n.name, ni < pos ? 'ahead' : 'behind', 'home');
  return `<div class="panel rival-card" data-go="liga" role="button">
    <div class="row"><span>😈 Tu némesis: <b>${esc(n.name)}</b> <span class="muted small">#${ni} · ${n.rank}</span></span><span class="pill ${diff > 0 ? 'red' : 'green'}">${diff > 0 ? `+${S.fmt(diff)} arriba` : `${S.fmt(-diff)} abajo`}</span></div>
    <div class="small" style="margin-top:6px">“${esc(line)}”</div>
    <div class="small muted" style="margin-top:2px">${n.lastActive ? ago(n.lastActive) : 'todavía no entrenó esta semana'}${st.settings.ghost ? ' · En los portales peleás contra su fantasma' : ''}</div>
  </div>`;
}

// Una vez por cambio: quién te pasó y a quién pasaste desde la última vez que miraste.
function leagueAlerts(list) {
  const ch = rankChanges(st, list);
  S.save();
  const n = nemesisOf(list);
  const by = ch.passedBy.sort((a, b) => (b === n?.name) - (a === n?.name))[0];
  if (by) return setTimeout(() => toast(`⚠️ ${by} te pasó en la liga: “${rivalLine(by, 'passed')}”`, 4000), 600);
  const p = ch.passed.sort((a, b) => (b === n?.name) - (a === n?.name))[0];
  if (p) setTimeout(() => toast(`🏆 Pasaste a ${p} en la liga${ch.passed.length > 1 ? ` y ${ch.passed.length - 1} más` : ''}. ${p}: “${rivalLine(p, 'lost')}”`, 4000), 600);
}

// ---------- Evaluación del Gremio ----------
function evalCard() {
  const a = P.evalAvailable(st);
  if (!a.ready) return '';
  const r = P.RANK_TABLE[a.target];
  const last = st.guild.history[st.guild.history.length - 1];
  return `<div class="panel eval-card" style="--rc:${r.color}">
    <div class="row"><b>🏛️ Evaluación del Gremio · rango ${r.id}</b><span class="pill gold">Listo para ascender</span></div>
    <div class="small muted" style="margin:6px 0 10px">Tus stats ya dan para rango ${r.id}. Para subir, aprobá 2 de 3 pruebas con la cámara: golpes, flexiones y sentadilla en la pared.${last && !last.passed && last.target === a.target ? ` Último intento: ${last.golpes} golpes, ${last.flex} flexiones, ${last.pared} s.` : ''}</div>
    ${a.triedToday ? `<div class="small">Ya lo intentaste hoy. Próximo intento en <b>${S.fmtDuration(S.msToMidnight())}</b>.</div>` : '<button class="btn primary" data-eval>Rendir la evaluación</button>'}
  </div>`;
}

const foughtToday = () => (st.days[S.dayKey()]?.min || 0) > 0;

function startEvaluation(inSession = false) {
  const a = P.evalAvailable(st);
  if (!a.ready || a.triedToday) { if (inSession) nextStep(); return; }
  if (tracker) tracker.onFrame = () => {};
  openEvaluation({
    st,
    save: S.save,
    testMode: !!st.settings.testMode,
    foughtToday: foughtToday(),
    skipWarmup: inSession,
    camera: async (status) => {
      try {
        const Pm = await getPose();
        tracker = tracker || new Pm.Tracker($('#video'));
        if (!tracker.running) await tracker.start(status);
        return tracker.running ? tracker : null;
      } catch (e) {
        status(`No se pudo usar la cámara: ${e.message || e}`);
        return null;
      }
    },
    stopCamera,
    drawSkeleton: (...args) => poseMod?.drawSkeleton(...args),
    sfx,
    vibrate,
    onDone: (res) => {
      render();
      if (res.passed && st.settings.cinematics) Cine.rankUp(P.hunterRank(st));
      if (inSession && session) nextStep();
    },
  }, a.target);
}
$('#btn-eval-close').addEventListener('click', () => {
  closeEvaluation();
  render();
  const k = session?.steps[session.idx]?.kind;
  if (k === 'warmup' || k === 'eval') nextStep();
});

function raidCard() {
  const b = st.base;
  const r = Base.raidInfo(b);
  if (!r) return '';
  const name = `${r.type.icon} ${esc(r.type.name)}`;
  if (r.state === 'incoming') {
    if (r.in > 24 * 3600e3) return '';
    return `<div class="panel raid incoming">
      <h3>Oleada en camino</h3>
      <div><b>${name}</b> llegan en <b data-raid-cd>${S.fmtDuration(r.in)}</b></div>
      <div class="small muted" style="margin-top:4px">Vida estimada: ${S.fmt(r.hp)}. Cada nivel de 🗼 Torretas la debilita un 6%.</div>
    </div>`;
  }
  if (r.state === 'active') {
    return `<div class="panel raid active">
      <h3>⚠️ ¡Tu base está bajo ataque!</h3>
      <div><b>${name}</b> están saqueando. La producción está detenida.</div>
      <div class="bar boss" style="margin-top:8px"><i style="width:${(r.hp / r.maxHp) * 100}%"></i></div>
      <div class="small muted" style="margin-top:4px">${S.fmt(r.hp)} / ${S.fmt(r.maxHp)} de vida · Si no la frenás en <b data-raid-cd>${S.fmtDuration(r.left)}</b> perdés el ${Math.round(Base.raidLossPct(b) * 100)}% de tus recursos.</div>
      <button class="btn primary" data-defend>🛡️ Defender la base (no gasta energía)</button>
      <div class="small muted" style="margin-top:6px">Completar la misión de fuerza también le saca un 35% de vida.</div>
    </div>`;
  }
  if (r.state === 'done' && !r.seen) {
    const list = (o) => Object.entries(o || {}).filter(([, v]) => v > 0).map(([k, v]) => `${Base.RES[k].icon} ${S.fmt(v)}`).join(' · ');
    return r.result === 'won'
      ? `<div class="panel raid won"><h3>🏆 Oleada derrotada</h3><div>Frenaste a ${name}. Botín: ${list(r.loot)}</div><button class="btn" data-raid-ok>Genial</button></div>`
      : `<div class="panel raid active"><h3>💥 Te saquearon</h3><div>${name} se llevaron ${list(r.lost) || 'nada'}. Subí la 🧱 Muralla para perder menos.</div><button class="btn" data-raid-ok>Entendido</button></div>`;
  }
  return '';
}

function bindRaidCard() {
  document.querySelectorAll('[data-defend]').forEach((b) => b.addEventListener('click', () => { unlock(); openRaidSetup(); }));
  document.querySelectorAll('[data-raid-ok]').forEach((b) => b.addEventListener('click', () => { Base.markRaidSeen(st.base); S.save(); render(); }));
}

function raidPortal() {
  const r = st.base.raid;
  return {
    kind: 'raid',
    boss: { name: r.type.name, hue: r.type.hue, eye: r.type.eye, shape: 'swarm' },
    tier: { id: 'raid', label: 'Defensa de la base', mult: 1, reward: 1, color: '#ff7a2f' },
    hp: r.hp,
  };
}

// ---------- Ring de sombras ----------
function ringCard() {
  const r = rivalFor(st.ring.level);
  const usedToday = st.ring.day === S.dayKey();
  const where = st.ring.level === 0 ? 'Sin ranking' : st.ring.level >= 8 ? `Campeón · ${st.ring.level - 7} defensas` : `Puesto #${9 - st.ring.level} del ranking`;
  const who = r.defense ? `Defensa del título #${r.defense}` : r.rank === 1 ? 'Pelea por el título' : `#${r.rank} del ranking`;
  return `<div class="panel ring">
    <div class="row"><h3 style="margin:0">🥊 Ring de sombras</h3><span class="pill gold">${where}</span></div>
    <div class="rival"><span class="gl">🥊</span><div><b>${esc(rivalName(r))}</b><small>${who} · ${esc(r.style)} · Récord ${r.defense ? 'invicto' : r.record}</small></div></div>
    <div class="small muted">${esc(r.tip)} Esquivás moviendo la cabeza al costado, agachándote o con la guardia. No gasta energía.</div>
    ${usedToday
      ? `<div class="small" style="margin-top:8px">Ya peleaste hoy. El ring abre de nuevo en <b data-ring-cd>${S.fmtDuration(S.msToMidnight())}</b>.</div>`
      : '<button class="btn primary" data-ring>Subir al ring</button>'}
  </div>`;
}

function ringPortal() {
  const r = rivalFor(st.ring.level);
  return {
    kind: 'ring',
    rival: r,
    boss: { name: rivalName(r), hue: r.hue, eye: '#ffffff', shape: 'boxer' },
    tier: { id: 'ring', label: `Ring de sombras · ${r.style}`, mult: 0.9 + r.level * 0.04, reward: 1.6, color: '#ffd23f' },
    hp: Math.round((bossHp(st, 1) * 0.75 * r.hp) / 50) * 50,
  };
}

function openRingSetup() {
  if (st.ring.day === S.dayKey()) return toast('Ya peleaste en el ring hoy. Volvé mañana.');
  showSetup(ringPortal());
}

function openRaidSetup() {
  if (st.base.raid?.state !== 'active') return toast('No hay ninguna oleada atacando.');
  showSetup(raidPortal());
}

// ---------- Navegación ----------
document.querySelectorAll('#nav button').forEach((b) => b.addEventListener('click', () => {
  unlock();
  sfx.click();
  showTab(b.dataset.tab);
}));

function showTab(name) {
  if (musicPreview && name !== 'ajustes') { musicPreview = false; music.setMood('menu'); ensureMusic(); }
  currentTab = name;
  document.querySelectorAll('#nav button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.id === 'tab-' + name));
  render();
  window.scrollTo(0, 0);
}

function render() {
  S.rollDay();
  st.base.powerScale = 1.06 ** (P.hunterLevel(st) - 1);
  econTick();
  ({ inicio: renderHome, cazador: renderHunterTab, fuerza: renderStrength, base: renderBase, liga: renderLeague, ajustes: renderSettings })[currentTab]();
  iconize($('#tab-' + currentTab));
}

function renderHunterTab() {
  renderHunter($('#tab-cazador'), {
    st, save: S.save, addItems, toast, render: () => renderHunterTab(), unlock, sfx,
    combat: combatFor(), base: st.base, Base, esc, fmt: S.fmt,
  });
}

// ---------- Inicio ----------
function renderHome() {
  const rank = P.hunterRank(st);
  const hl = P.hunterLevel(st);
  const nextRank = P.rankFor(rank.to);
  const left = S.energyLeft();
  const portals = todaysPortals(st);
  const m = todaysMission();
  const mp = Math.min(m.goal, missionProgress(m, st.today));
  const list = standings(st);
  const pos = myPosition(list);
  const boostOn = Date.now() < st.base.boostUntil;

  const statRow = (key, label, icon) => `
    <div class="stat">
      <div class="row"><span>${icon} ${label}</span><span class="lv">Nv ${lv(key)}</span></div>
      <div class="bar"><i style="width:${(S.statProgress(st.stats[key]) * 100).toFixed(0)}%"></i></div>
    </div>`;

  $('#tab-inicio').innerHTML = `
    <div class="header${heroLayers(rank) ? ' hero' : ''}">
      ${heroLayers(rank)}
      <div>
        <div class="logo">PORTALES</div>
        <div class="hunter-name">${esc(st.name)} · Nivel ${hl.toFixed(1).replace('.', ',')}</div>
      </div>
      <div class="rank-badge ${rank.short.length > 2 ? 'long' : ''}${rank.index >= 5 ? ' top' : ''}" data-r="${rank.id}" style="--rc:${rank.color};--ri:${rank.index}" data-go="cazador">${rank.short}</div>
    </div>

    ${sessionCard()}

    ${evalCard()}

    <div class="panel">
      <div class="row small"><span>Cazador rango <b>${rank.label}</b></span><span class="muted">Siguiente: ${nextRank.label} (nivel ${rank.to})</span></div>
      <div class="bar gold" style="margin-top:6px"><i style="width:${Math.min(100, ((hl - rank.from) / (rank.to - rank.from)) * 100).toFixed(1)}%"></i></div>
      <div class="small muted" style="margin-top:4px">Tu nivel es el promedio de Fuerza, Resistencia y Velocidad.</div>
    </div>

    ${P.skillPoints(st).free > 0 ? `<div class="panel" data-go="cazador" role="button" style="border-color:var(--gold)"><div class="row"><span>✨ Tenés <b>${P.skillPoints(st).free}</b> punto${P.skillPoints(st).free > 1 ? 's' : ''} de habilidad para usar</span><span class="pill gold">Ver</span></div></div>` : ''}

    ${raidCard()}

    ${ringCard()}

    ${rivalCard(list, pos)}

    <div class="grid2">
      <div class="panel">
        <h3>Energía</h3>
        <div class="energy-dots">${[0, 1, 2].map((i) => `<i class="${i < left ? 'on' : ''}"></i>`).join('')}</div>
        <div class="small muted" id="energy-note">${left > 0 ? `${left} de ${S.MAX_ENERGY} portales hoy` : `Nuevos portales en <b id="cd">${S.fmtDuration(S.msToMidnight())}</b>`}</div>
      </div>
      <div class="panel">
        <h3>Racha</h3>
        <div class="big-num">🔥 ${st.streak.count}</div>
        <div class="small muted">${st.streak.count ? 'Podés descansar 1 día sin perderla' : 'Entrená hoy para empezarla'}</div>
      </div>
    </div>

    <div class="panel" style="margin-top:12px">
      <h3>Misión diaria</h3>
      <div class="row"><span>${esc(m.text)}</span><span class="pill ${st.daily.claimed ? 'green' : 'gold'}">${st.daily.claimed ? 'Cumplida' : `+${m.reward} 💎`}</span></div>
      <div class="bar green" style="margin-top:8px"><i style="width:${(mp / m.goal * 100).toFixed(0)}%"></i></div>
      <div class="small muted" style="margin-top:4px">${m.id === 'pps' ? mp.toFixed(1) : S.fmt(mp)} / ${m.goal}</div>
    </div>

    <h3 style="margin:16px 4px 8px;font-size:13px;letter-spacing:.12em;color:#9fd8ff">PORTALES DE HOY</h3>
    ${portals.map((p, i) => {
      const done = cleared().includes(i);
      const art = artUrl('jefes', p.boss.name);
      return `<button class="portal" data-portal="${i}" style="--pc:${p.tier.color}" ${done || left <= 0 ? 'disabled' : ''}>
        <div class="orb${art ? ' art' : ''}"${art ? ` style="background-image:url(${art})"` : ''}></div>
        <div><b>${esc(p.boss.name)}</b><small>${p.tier.label} · Nivel ${p.level} (${p.rank.label}) · 10 monstruos y el jefe</small></div>
        <span class="go">${done ? '✔' : left <= 0 ? '🔒' : 'ENTRAR'}</span>
      </button>`;
    }).join('')}

    ${towerCard()}

    <div class="panel" style="margin-top:4px" data-go="cazador" role="button">
      <h3>Estadísticas · tocá para ver equipo y habilidades</h3>
      ${statRow('fuerza', 'FUERZA', '💪')}
      ${statRow('resistencia', 'RESISTENCIA', '🛡️')}
      ${statRow('velocidad', 'VELOCIDAD', '⚡')}
      <div class="row small muted" style="margin-top:8px"><span>Récord: ${st.records.bestPps.toFixed(1)} golpes/seg</span><span>Combo máx: ${st.records.maxCombo}</span></div>
    </div>

    <div class="grid2">
      <div class="panel" data-go="liga" role="button">
        <h3>Liga semanal</h3>
        <div class="big-num">#${pos}</div>
        <div class="small muted">de ${list.length} cazadores</div>
      </div>
      <div class="panel" data-go="base" role="button">
        <h3>Ejército</h3>
        <div class="big-num">⚔️ ${Object.keys(Army.ensureArmy(st).allies).length}</div>
        <div class="small muted">aliados · 💎 ${S.fmt(st.base.res.cristales)}</div>
      </div>
    </div>
  `;
  document.querySelectorAll('[data-portal]').forEach((b) => b.addEventListener('click', () => { unlock(); openSetup(Number(b.dataset.portal)); }));
  bindRaidCard();
  leagueAlerts(list);
  document.querySelectorAll('[data-ring]').forEach((b) => b.addEventListener('click', () => { unlock(); openRingSetup(); }));
  document.querySelectorAll('[data-session]').forEach((b) => b.addEventListener('click', () => { unlock(); startSession(); }));
  document.querySelectorAll('[data-session-go]').forEach((b) => b.addEventListener('click', () => { unlock(); runStep(); }));
  document.querySelectorAll('[data-eval]').forEach((b) => b.addEventListener('click', () => { unlock(); startEvaluation(); }));
  document.querySelectorAll('[data-tower]').forEach((b) => b.addEventListener('click', () => { unlock(); openTowerSetup(); }));
  document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.go)));
}

// ---------- Entrenar hoy: la sesión del día encadenada ----------
let session = null;

function fightMinutes(kind) {
  const s = st.settings;
  const rounds = kind === 'raid' || kind === 'tower' ? Math.min(2, s.rounds) : s.rounds;
  return (rounds * s.roundSec + (rounds - 1) * s.restSec + 60) / 60;
}

// Arma la sesión con lo que te queda hoy: ring, un portal, la defensa si hay oleada y la misión de fuerza.
function sessionPlan() {
  const steps = [];
  if (st.ring.day !== S.dayKey()) steps.push({ kind: 'ring', label: '🥊 Ring de sombras', min: fightMinutes('ring') });
  const portals = todaysPortals(st);
  if (S.energyLeft() > 0) {
    const order = [1, 0, 2].filter((i) => !cleared().includes(i));
    if (order.length) {
      const i = order[0];
      steps.push({ kind: 'portal', index: i, label: `🌀 ${portals[i].tier.label}: ${portals[i].boss.name}`, min: fightMinutes() });
    }
  }
  if (st.base.raid?.state === 'active') steps.push({ kind: 'raid', label: '🛡️ Defender la base', min: fightMinutes('raid') });
  const plan = todaysStrength(st);
  const total = plan.reduce((a, e) => a + e.sets, 0);
  if (setsDone(plan) < total) steps.push({ kind: 'fuerza', label: '💪 Misión de fuerza', min: Math.max(4, (total - setsDone(plan)) * 1.6) });
  // La evaluación va primero (descansado, nunca después de pelear) y todo arranca con calentamiento.
  const ev = P.evalAvailable(st);
  if (ev.ready && !ev.triedToday && !foughtToday()) steps.unshift({ kind: 'eval', label: `🏛️ Evaluación rango ${P.RANK_TABLE[ev.target].id}`, min: 12 });
  if (steps.some((x) => x.kind !== 'fuerza')) steps.unshift({ kind: 'warmup', label: '🔥 Calentamiento', min: 2 });
  return steps;
}

function sessionCard() {
  if (session) {
    const step = session.steps[session.idx];
    return `<div class="panel session"><div class="row"><span>⚡ Sesión en curso · paso ${session.idx + 1} de ${session.steps.length}</span><button class="mini" data-session-go>Seguir</button></div><div class="small muted">${esc(step?.label || '')}</div></div>`;
  }
  const steps = sessionPlan();
  if (!steps.length) return `<div class="panel session done"><b>✅ Ya entrenaste todo lo de hoy.</b><div class="small muted">Mañana hay portales nuevos. Si querés más, la Torre sigue abierta y tu ejército sigue produciendo.</div></div>`;
  const min = Math.round(steps.reduce((a, x) => a + x.min, 0));
  return `<button class="session-btn" data-session>
    <span class="t">⚡ ENTRENAR HOY</span>
    <span class="m">Unos ${min} minutos · ${steps.length} paso${steps.length > 1 ? 's' : ''} seguidos</span>
    <span class="steps">${steps.map((x) => `<i>${esc(x.label)}</i>`).join('')}</span>
  </button>`;
}

function startSession() {
  const steps = sessionPlan();
  if (!steps.length) return;
  session = {
    steps, idx: 0, startedAt: Date.now(),
    startPos: myPosition(standings(st)),
    startRank: P.hunterRank(st).label,
    totals: { fuerza: 0, resistencia: 0, velocidad: 0, cristales: 0, chatarra: 0, punches: 0, kills: 0, squats: 0, sets: 0, drops: [], wins: 0 },
  };
  runStep();
}

function runStep() {
  const step = session?.steps[session.idx];
  if (!step) return showSessionSummary();
  if (step.kind === 'warmup') return openWarmup({ sfx, vibrate, testMode: !!st.settings.testMode }, () => nextStep());
  if (step.kind === 'eval') return startEvaluation(true);
  if (step.kind === 'ring') return openRingSetup();
  if (step.kind === 'portal') return openSetup(step.index);
  if (step.kind === 'raid') return openRaidSetup();
  if (step.kind === 'fuerza') { showTab('fuerza'); toast('💪 Último paso: la misión de fuerza', 2200); }
}

function nextStep() {
  if (!session) return;
  session.idx += 1;
  runStep();
}

function nextIsFight() {
  const n = session?.steps[session.idx + 1];
  return !!n && n.kind !== 'fuerza';
}

function addToSession(t) {
  if (!session) return;
  const T = session.totals;
  for (const k of Object.keys(t)) {
    if (k === 'drops') T.drops.push(...t.drops);
    else T[k] = (T[k] || 0) + (t[k] || 0);
  }
}

function showSessionSummary() {
  const s = session;
  session = null;
  stopCamera();
  if (!s) return;
  const T = s.totals;
  const pos = myPosition(standings(st));
  const rank = P.hunterRank(st).label;
  const min = Math.max(1, Math.round((Date.now() - s.startedAt) / 60000));
  $('#results-inner').innerHTML = `
    <div class="result-title" style="color:var(--gold)">¡SESIÓN COMPLETA!</div>
    <div class="result-sub">${min} minutos · ${s.steps.length} pasos · 🔥 racha de ${st.streak.count} día${st.streak.count === 1 ? '' : 's'}</div>
    ${rank !== s.startRank ? `<div class="record" style="font-size:20px">⬆️ Subiste de ${esc(s.startRank)} a ${esc(rank)}</div>` : ''}
    <div class="record">${pos < s.startPos ? `🏆 Liga: subiste del puesto #${s.startPos} al #${pos}` : `🏆 Liga: puesto #${pos}`}</div>
    <div class="kv">
      <div><small>Golpes</small><b>${S.fmt(T.punches)}</b></div>
      <div><small>Monstruos</small><b>${S.fmt(T.kills)}</b></div>
      <div><small>Sentadillas</small><b>${S.fmt(T.squats)}</b></div>
      <div><small>Series de fuerza</small><b>${T.sets}</b></div>
    </div>
    <div class="rewards">
      <span class="pill green">💪 +${S.fmt(T.fuerza)}</span>
      <span class="pill green">🛡️ +${S.fmt(T.resistencia)}</span>
      <span class="pill green">⚡ +${S.fmt(T.velocidad)}</span>
      <span class="pill">+${S.fmt(T.cristales)} 💎</span>
      <span class="pill">+${S.fmt(T.chatarra)} 🔩</span>
    </div>
    ${T.drops.length ? `<div class="drops"><h3>Botín de la sesión</h3>${T.drops.map((it) => `<div class="drop" style="--rc:${P.RARITIES[it.rarity].color}">${P.itemIcon(it)} <b>${esc(P.itemName(it))}</b> <small>${P.RARITIES[it.rarity].name} · Nv ${it.level}</small></div>`).join('')}</div>` : ''}
    ${Tech.hasData(st) ? '<button class="btn" id="btn-coach-open">🧠 Ver análisis de tu técnica</button>' : ''}
    <p class="small" style="text-align:center">🧘 Vuelta a la calma: 1 minuto respirando lento y estirando pecho y cadera. Y tomá agua.</p>
    <p class="muted small" style="text-align:center">Mañana te esperan 3 portales nuevos y otro rival en el ring.</p>
    <button class="btn primary" id="btn-results-ok">Volver al inicio</button>
  `;
  $('#results').classList.remove('hidden');
  sfx.win();
  $('#btn-results-ok').addEventListener('click', () => { $('#results').classList.add('hidden'); showTab('inicio'); });
  $('#btn-coach-open')?.addEventListener('click', () => openCoach());
}

// ---------- Entrenador de técnica ----------
function openCoach() {
  const { tips, good } = Tech.analyze(st);
  const hasKey = !!Tech.getKey();
  $('#coach-body').innerHTML = `
    <h2>🧠 Tu técnica de hoy</h2>
    ${tips.length ? `<h3>A mejorar</h3><ul class="coach-list">${tips.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    ${good.length ? `<h3>Bien hecho</h3><ul class="coach-list good">${good.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    <div id="coach-ai"></div>
    <div class="coach-actions">
      ${hasKey ? '<button class="btn primary" id="btn-coach-ai">✨ Preguntarle a la IA</button>' : '<p class="small muted">Para que la IA de Google te dé consejos, pegá tu clave gratis en Ajustes → Entrenador de técnica.</p>'}
      <button class="btn" id="btn-coach-copy">📋 Copiar resumen para ChatGPT</button>
      <button class="btn ghost" id="btn-coach-close">Cerrar</button>
    </div>`;
  $('#coach').classList.remove('hidden');
  $('#btn-coach-close').addEventListener('click', () => $('#coach').classList.add('hidden'));
  $('#btn-coach-copy').addEventListener('click', async () => {
    const txt = Tech.summaryText(st);
    try { await navigator.clipboard.writeText(txt); toast('📋 Copiado. Pegalo en ChatGPT o Claude.', 2500); } catch {
      $('#coach-ai').innerHTML = `<p class="small muted">No pude copiar solo. Mantené apretado el texto para copiarlo:</p><textarea class="coach-text" readonly>${esc(txt)}</textarea>`;
    }
  });
  $('#btn-coach-ai')?.addEventListener('click', async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    b.textContent = 'Pensando…';
    try {
      const txt = await Tech.askGemini(st);
      $('#coach-ai').innerHTML = `<h3>✨ La IA dice</h3><div class="coach-ai-text">${esc(txt).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>')}</div>`;
      b.remove();
    } catch (err) {
      $('#coach-ai').innerHTML = `<p class="small" style="color:#ff8a9e">${esc(err.message || err)}</p>`;
      b.disabled = false;
      b.textContent = '✨ Preguntarle a la IA';
    }
  });
}

// ---------- Preparación de la cámara ----------
async function getPose() {
  if (!poseMod) poseMod = await import('./pose.js');
  return poseMod;
}

function openSetup(index) {
  if (S.energyLeft() <= 0) return toast('No te queda energía hoy. Volvé mañana.');
  const portals = todaysPortals(st);
  showSetup({ ...portals[index], index });
}

function showSetup(portal) {
  pendingPortal = portal;
  nextFightStyle = pickFightStyle();
  music.prepare(nextFightStyle);
  $('#setup').classList.remove('hidden');
  $('#setup-title').textContent = pendingPortal.boss.name;
  const lvlTxt = pendingPortal.level ? `Nivel ${pendingPortal.level} · ` : '';
  const hpTxt = pendingPortal.horde ? `${pendingPortal.horde.minions} monstruos y el jefe` : `${S.fmt(pendingPortal.hp)} de vida`;
  $('#setup-boss').textContent = `${pendingPortal.tier.label} · ${lvlTxt}${hpTxt} · ${fightSettings(pendingPortal).rounds} rondas de ${st.settings.roundSec} s`;
  $('#setup-status').textContent = '';
  $('#btn-start').classList.add('hidden');
  $('#btn-cam').classList.toggle('hidden', !!tracker?.running);
  if (tracker?.running) attachSetupPreview();
}

$('#setup-close').addEventListener('click', () => {
  $('#setup').classList.add('hidden');
  if (session) { session = null; toast('Sesión cortada. Podés retomarla desde el Inicio.'); render(); }
  stopCamera();
});

$('#btn-cam').addEventListener('click', async () => {
  unlock();
  const status = $('#setup-status');
  try {
    $('#btn-cam').disabled = true;
    const P = await getPose();
    tracker = tracker || new P.Tracker($('#video'));
    await tracker.start((m) => { status.textContent = m; });
    if (!tracker.running) return; // se cerró la preparación mientras cargaba
    status.textContent = '';
    $('#btn-cam').classList.add('hidden');
    attachSetupPreview();
  } catch (e) {
    console.error(e);
    status.textContent = e?.name === 'NotAllowedError'
      ? 'No diste permiso para la cámara. Activalo en la configuración del navegador.'
      : `No se pudo iniciar la cámara: ${e.message || e}`;
  } finally {
    $('#btn-cam').disabled = false;
  }
});

let goodSince = 0;
let lastImg = null;
function attachSetupPreview() {
  const canvas = $('#skeleton');
  const ctx = canvas.getContext('2d');
  const msg = $('#cam-msg');
  goodSince = 0;
  let calibrated = false;
  const hands = new HandsUp(1000);
  tracker.onFrame = (f) => {
    const r = canvas.getBoundingClientRect();
    if (canvas.width !== r.width) { canvas.width = r.width; canvas.height = r.height; }
    poseMod.drawSkeleton(ctx, f.img, canvas.width, canvas.height);
    const hint = framingHint(f.img);
    // Ya calibrado: las dos manos arriba 1 s arrancan la pelea sin tocar el celu.
    if (calibrated) {
      if (hands.update(f.img, f.t)) { sfx.coin(); vibrate(60); startFight(false); return; }
      msg.textContent = hands.progress > 0 ? `Mantené las manos arriba… ${Math.round(hands.progress * 100)}%` : hint || '¡Listo! Levantá las dos manos arriba de la cabeza para empezar.';
      return;
    }
    lastImg = f.img;
    if (hint) { msg.textContent = hint; goodSince = 0; $('#btn-start').classList.add('hidden'); return; }
    const guard = isGuard(f.img);
    if (!goodSince) goodSince = f.t;
    if (!guard) { msg.textContent = '¡Te veo bien! Ahora ponete en guardia.'; goodSince = f.t; return; }
    const held = f.t - goodSince;
    msg.textContent = 'Quedate en guardia…';
    if (held > 1500) {
      calibrated = true;
      hands.fired = false;
      msg.textContent = '¡Listo! Levantá las dos manos arriba de la cabeza para empezar.';
      $('#btn-start').classList.remove('hidden');
      sfx.coin();
      vibrate(50);
    }
  };
}

$('#btn-start').addEventListener('click', () => startFight(false));
$('#btn-test').addEventListener('click', () => { unlock(); startFight(true); });

function stopCamera() {
  if (tracker) { tracker.stop(); tracker.onFrame = () => {}; }
}

// ---------- Música ----------
// El navegador solo deja sonar audio después de un toque, así que arranca con el primero.
function ensureMusic() {
  if (!st.settings.music) return music.stop();
  if (!fight && Cine.isPlaying()) return music.stop();
  if (!fight && !st.settings.menuMusic && !musicPreview) return music.stop();
  music.start();
  // Con el primer toque, grabar de a poco los temas que faltan (solo fuera de la pelea).
  if (!warmScheduled) { warmScheduled = true; setTimeout(() => music.warmUp(), 6000); }
}
let warmScheduled = false;
let nextFightStyle = null;
music.setBusyCheck(() => !!fight || entering);
document.addEventListener('pointerdown', () => { unlock(); ensureMusic(); }, true);
document.addEventListener('keydown', () => { unlock(); ensureMusic(); }, true);

// En "Automático" cada pelea suena con un estilo distinto al anterior.
function pickFightStyle() {
  const pref = st.settings.musicStyle;
  if (pref !== 'auto' && music.STYLES[pref]) return pref;
  const others = music.STYLE_IDS.filter((id) => id !== music.currentStyle().id);
  return others[Math.floor(Math.random() * others.length)];
}

function fightMood(f, now) {
  if (f.ended) return 'outro';
  if (f.phase === 'countdown') return 'build';
  if (f.phase === 'rest') return 'rest';
  if (f.burst && now < f.burst.end) return 'burst';
  if (f.bossHp / f.bossMax < 0.3 || f.hp <= 30 || f.round === f.settings.rounds) return 'final';
  return 'fight';
}

let musicPreview = false;

// ---------- Pelea ----------
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen');
    if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { /* no soportado */ }
}

// Antes de pelear, la cinemática de entrada al portal (se saltea con un toque).
let entering = false;
async function startFight(testMode) {
  hudLastHp = null;
  if (!pendingPortal || entering) return;
  if (st.settings.cinematics) {
    entering = true;
    $('#setup').classList.add('hidden');
    music.stop();
    await Cine.portalEntry(pendingPortal, { name: st.name });
    entering = false;
  }
  beginFight(testMode);
}

function beginFight(testMode) {
  if (!pendingPortal) return;
  const portal = pendingPortal;
  if (!portal.kind) st.energy.used += 1;
  if (portal.kind === 'ring') st.ring.day = S.dayKey();
  if (portal.kind === 'tower') {
    if (st.tower.day !== S.dayKey()) { st.tower.day = S.dayKey(); st.tower.tries = 0; }
    st.tower.tries += 1;
  }
  S.save();
  $('#setup').classList.add('hidden');
  $('#fight').classList.remove('hidden');
  $('#rest').classList.add('hidden');
  const useTest = testMode || st.settings.testMode || !tracker?.running;
  $('#test-pad').classList.toggle('hidden', !useTest);
  $('#test-pad').classList.toggle('ring', portal.kind === 'ring');
  $('#hud-boss').textContent = portal.boss.name;

  // Vista chica de la cámara durante la pelea
  const camBox = $('#fight-cam');
  camBox.innerHTML = '';
  camBox.classList.toggle('hidden', useTest && !tracker?.running);
  let skCtx = null;
  if (tracker?.running) {
    const v = $('#video');
    camBox.appendChild(v);
    const c = document.createElement('canvas');
    camBox.appendChild(c);
    skCtx = c.getContext('2d');
  }

  music.setStyle(nextFightStyle || pickFightStyle());
  music.setMood('build');
  if (st.settings.music) {
    music.start();
    const cs = music.currentStyle();
    toast(`🎵 ${cs.name}`, 1800);
  }
  musicPreview = false;
  const FightClass = portal.kind === 'ring' ? BoxingFight : Fight;
  const combat = combatFor();
  if (portal.kind === 'ring') combat.weapon = null; // en el ring se pelea a puño limpio
  $('#btn-pause').textContent = '⏸ Pausa';
  // Fantasma del némesis: lo que haría tu rival en este mismo portal.
  const ghost = !portal.kind && st.settings.ghost ? ghostFor(st, standings(st)) : null;
  $('#hud-rival').classList.toggle('hidden', !ghost);
  // Escuadrón del ejército: pelea a tu lado (menos en el ring, que es mano a mano).
  const squad = portal.kind === 'ring' ? null : Army.squadBonuses(st);
  fight = window.__fight = new FightClass({
    portal,
    settings: fightSettings(portal),
    combat,
    allies: squad?.strikers.map((x) => ({ ...x })) || [],
    taken: P.damageTakenFactor(portal.level || Math.round(P.hunterLevel(st)), combat) * (1 - (squad?.guard || 0)),
    canvas: $('#arena'),
    hud: { update: updateHud, onRest: showRest },
    onEnd: endFight,
    onPauseChange,
    ghost,
  });
  if (tracker?.running) {
    if (lastImg) fight.calibrate(lastImg);
    const hands = new HandsUp(1000);
    hands.fired = true; // venís con las manos arriba del gesto de inicio: primero bajalas
    tracker.onFrame = (f) => {
      // Manos arriba 1 s: en el descanso es "Estoy listo"; en la ronda pausa y vuelve a seguir.
      if (fight && !fight.ended && hands.update(f.img, f.t)) {
        if (fight.phase === 'rest' && !fight.paused) fight.skipRest();
        else fight.togglePause();
        sfx.coin();
        vibrate(60);
      }
      fight?.onPose(f);
      const c = skCtx.canvas;
      const r = c.getBoundingClientRect();
      if (c.width !== Math.round(r.width)) { c.width = Math.round(r.width); c.height = Math.round(r.height); }
      poseMod.drawSkeleton(skCtx, f.img, c.width, c.height, { left: fight && performance.now() - fight.punchL.lastFire < 150, right: fight && performance.now() - fight.punchR.lastFire < 150 });
    };
  }
  keepAwake(true);
}

// Las defensas son más cortas: como máximo 2 rondas.
function fightSettings(portal) {
  return portal.kind === 'raid' || portal.kind === 'tower' ? { ...st.settings, rounds: Math.min(2, st.settings.rounds) } : st.settings;
}

// Daño del fantasma hasta ahora: avanza con el tiempo de ronda, con algún arranque y alguna pausa como una persona.
function ghostNow(f, now) {
  const R = f.settings.roundSec * 1000;
  const total = f.settings.rounds * R;
  const left = Math.max(0, f.phaseEnd - now);
  const done = (f.round - 1) * R + (f.phase === 'round' ? R - left : f.phase === 'rest' || f.ended ? R : 0);
  const x = Math.min(1, Math.max(0, done / total));
  const wobble = 0.04 * Math.sin(x * 19 + f.ghost.total % 7) * x * (1 - x) * 4;
  return Math.round(f.ghost.total * Math.max(0, Math.min(1, x + wobble)));
}

function updateHud(f, now) {
  music.setMood(fightMood(f, now));
  const en = f.enemy;
  if (en?.boss && !f.bossCineShown) {
    f.bossCineShown = true;
    if (st.settings.cinematics) {
      f.banner = null;
      f.nextAttackAt = Math.max(f.nextAttackAt, now + 3500); // que no te ataque durante la presentación
      Cine.bossIntro(en.name, f.portal.floor?.guardian ? { label: '👑 GUARDIÁN DE LA TORRE', color: '#7df9ff' } : {});
    }
  }
  const name = en ? `${en.name} · Nv ${en.level}${en.boss ? ' 👑' : ''}` : f.portal.boss.name;
  if ($('#hud-boss').textContent !== name) $('#hud-boss').textContent = name;
  const h = f.portal.horde;
  $('#hud-wave').textContent = !h ? '' : f.bossDefeated ? `Saqueo · ${f.lootKills} extra` : en?.boss ? 'JEFE' : `Monstruo ${f.kills + 1}/${h.minions}`;
  const sk = f.skillState?.(now) || {};
  $('#hud-skills').innerHTML = [
    sk.charge != null ? `<button data-skill="charge" class="${sk.charge === 'lista' ? 'on' : sk.charge === 'disponible' ? 'ready' : ''}">💥<small>${typeof sk.charge === 'number' ? sk.charge + 's' : sk.charge === 'lista' ? '¡YA!' : 'guardia'}</small></button>` : '',
    sk.fury != null ? `<button data-skill="fury" class="${sk.fury === 'activa' ? 'on' : sk.fury === 'disponible' ? 'ready' : ''}">🔥<small>${typeof sk.fury === 'number' ? sk.fury + 's' : sk.fury === 'activa' ? 'activa' : '2 sent.'}</small></button>` : '',
  ].join('');
  const bossPct = (f.bossHp / f.bossMax) * 100;
  $('#hud-boss-bar').style.width = `${bossPct}%`;
  ghostBar($('#hud-boss-ghost'), bossPct, f.enemy);
  $('#hud-boss-hp').textContent = `${S.fmt(f.bossHp)} / ${S.fmt(f.bossMax)}`;
  $('#hud-hp').style.width = `${f.hp}%`;
  if (f.hp < (hudLastHp ?? f.hp)) { const box = $('.me-box'); box.classList.remove('hurt'); void box.offsetWidth; box.classList.add('hurt'); }
  hudLastHp = f.hp;
  $('#hud-hp-n').textContent = f.hp;
  const comboEl = $('#hud-combo'), comboTxt = f.combo >= 2 ? `Combo x${f.combo}` : '';
  if (comboEl.textContent !== comboTxt) {
    comboEl.textContent = comboTxt;
    if (comboTxt) comboEl.animate([{ transform: 'scale(1.35) skewX(-8deg)', filter: 'brightness(2)' }, { transform: 'none', filter: 'none' }], { duration: 220, easing: 'ease-out' });
  }
  $('#hud-pps').textContent = f.stats.punches ? `Golpes: ${f.stats.punches} · Récord ${f.stats.bestPps.toFixed(1)}/s` : '';
  if (f.ghost) {
    const g = ghostNow(f, now);
    const mine = f.stats.damage;
    const max = Math.max(1, g, mine);
    $('#hud-rival').innerHTML = `<div class="gr"><span>👻 ${esc(f.ghost.name)}</span><i style="width:${(g / max) * 100}%"></i><b>${S.fmt(g)}</b></div><div class="gr me"><span>Vos</span><i style="width:${(mine / max) * 100}%"></i><b>${S.fmt(mine)}</b></div>`;
  }
  const left = Math.max(0, f.phaseEnd - now);
  $('#hud-round').textContent = f.phase === 'countdown' ? 'PREPARATE' : `RONDA ${f.round}/${f.settings.rounds}`;
  $('#hud-time').textContent = S.fmtDuration(left + 999);
  if (f.phase === 'rest') {
    $('#rest-time').textContent = S.fmtDuration(left + 999);
  }
}

function showRest(on, f) {
  $('#rest').classList.toggle('hidden', !on);
  if (on) {
    $('#rest-stats').innerHTML = `
      <div><b>${f.stats.punches}</b>golpes</div>
      <div><b>${f.stats.maxCombo}</b>combo máx</div>
      <div><b>${f.stats.bestPps.toFixed(1)}</b>golpes/seg</div>
      <div><b>${Math.round((1 - f.bossHp / f.bossMax) * 100)}%</b>daño al jefe</div>`;
  }
}

$('#btn-skip-rest').addEventListener('click', () => fight?.skipRest());
$('#btn-pause').addEventListener('click', () => fight?.togglePause());
function onPauseChange(p) {
  $('#btn-pause').textContent = p ? '▶ Seguir' : '⏸ Pausa';
}
$('#btn-quit').addEventListener('click', () => {
  if (!fight) return;
  if (confirm('¿Salir de la pelea? Vas a perder el portal y no ganás recompensas.')) fight.finish('quit');
});

$('#hud-skills').addEventListener('pointerdown', (e) => {
  const b = e.target.closest('[data-skill]');
  if (b && fight && (st.settings.testMode || !tracker?.running)) fight.input(b.dataset.skill);
});

// Botones y teclado del modo prueba
document.querySelectorAll('#test-pad button').forEach((b) => b.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  const [kind, side] = b.dataset.k.split('-');
  fight?.input(kind, side);
}));
window.addEventListener('keydown', (e) => {
  if (evalOpen() && !e.repeat && st.settings.testMode) {
    const k = e.key.toLowerCase();
    if (k === 'j') evalInput('plus');
    if (k === 'k') evalInput('hold');
    return;
  }
  if (repState && !repState.done && st.settings.testMode && !e.repeat) {
    const k = e.key.toLowerCase();
    if (k === 'j' && repState.phase === 'go' && !repState.hold) addRep(repState);
    if (k === 'k') repState.fakeHold = !repState.fakeHold;
    return;
  }
  if (!fight || e.repeat) return;
  const k = e.key.toLowerCase();
  if (k === 'p') return fight.togglePause();
  if (k === 'j' || k === 'arrowleft') fight.input('punch', 'left');
  if (k === 'k' || k === 'arrowright') fight.input('punch', 'right');
  if (k === 's' || k === 'arrowdown') fight.input('duck');
  if (k === 'g' || k === 'arrowup') fight.input('guard');
  if (k === 'c') fight.input('charge');
  if (k === 'f') fight.input('fury');
  if (k === 'r') fight.input('knee');
  if (k === 'a') fight.input('lean', 'left');
  if (k === 'd') fight.input('lean', 'right');
});

// ---------- Recompensas ----------
function endFight(sum) {
  const f = fight;
  const ghostFight = fight;
  fight = null;
  keepAwake(false);
  music.setMood('menu');
  ensureMusic();
  $('#fight').classList.add('hidden');
  // Devolver el video a la pantalla de preparación y apagar la cámara
  $('.cam-wrap.big').prepend($('#video'));
  if (session && sum.result !== 'quit' && nextIsFight()) { if (tracker) tracker.onFrame = () => {}; } else stopCamera();

  if (sum.result === 'quit') {
    if (session) { session = null; }
    S.save();
    render();
    return toast('Saliste del portal.');
  }

  const tier = sum.portal.tier;
  const win = sum.result === 'win';
  const prev = { ...st.records };

  const isRaid = sum.portal.kind === 'raid';
  let raidLoot = null;
  if (isRaid) {
    econTick();
    raidLoot = Base.damageRaid(st.base, sum.damage);
  }
  const combat = combatFor();
  const isTower = sum.portal.kind === 'tower';
  const lootMult = 1 + combat.loot;
  let cristales = isRaid ? Math.round(sum.punches / 40) : Math.round(((win ? 14 : 4) * tier.reward + sum.punches / 40) * (isTower ? 0.5 : 1));
  if (sum.portal.kind !== 'ring') cristales = Math.round(cristales * (1 + Army.squadBonuses(st).crystals)); // exploradores y recolectores del escuadrón
  const chatarra = Math.round((sum.punches * 0.6 + sum.squats * 3 + (sum.kills || 0) * 4 + (sum.lootKills || 0) * 10) * lootMult);
  let towerLine = '';
  if (isTower && win) {
    const f = sum.portal.floor;
    cristales += f.reward.cristales;
    st.tower.best = Math.max(st.tower.best, f.n);
    st.tower.floor = f.n + 1;
    const nf = P.towerFloor(st.tower.floor);
    towerLine = `<div class="record">🗼 ¡Piso ${f.n} superado! Siguiente: piso ${nf.n}${nf.guardian ? ' (Guardián)' : ''}, nivel ${nf.level}.</div>`;
  } else if (isTower) {
    towerLine = '<div class="record" style="color:var(--muted)">🗼 La torre te escupió afuera. Entrená para subir tus stats y volvé a intentarlo.</div>';
  }
  const drops = rollDrops(sum, combat);
  addItems(drops);
  const gain = {
    resistencia: Math.round(sum.punches * 0.4 + sum.activeSec * 0.5),
    velocidad: Math.round(sum.burstPps * 25 + sum.bestPps * 10 + sum.maxCombo * 0.6),
    fuerza: Math.round(sum.squats * 3 + sum.dodges * 2 + sum.blocks + (sum.holdSec || 0) * 2 + (sum.exercisesOk || 0) * 10),
  };
  gain.resistencia += Math.round((sum.knees || 0) * 1.5 + (sum.quakeSquats || 0));

  const up = addStats(gain);
  Object.assign(gain, up.real);
  addToSession({ ...up.real, cristales: cristales + (raidLoot?.cristales || 0), chatarra: chatarra + (raidLoot?.chatarra || 0), punches: sum.punches, kills: (sum.kills || 0) + (sum.lootKills || 0) + (sum.bossDefeated ? 1 : 0), squats: sum.squats, drops, wins: win ? 1 : 0 });
  st.base.res.cristales += cristales;
  st.base.res.chatarra += chatarra;
  Tech.recordFight(st, sum);
  // Cada energía gastada te deja un aliado.
  let capLine = '';
  if (!sum.portal.kind) {
    const cap = Army.capture(st, { bossName: sum.portal.boss.name, bossDefeated: !!sum.bossDefeated, seed: sum.damage + sum.punches, tierOffset: sum.portal.tier?.offset || 0 });
    const role = Army.ROLES[cap.sp.role];
    capLine = cap.isNew
      ? `<div class="record" style="font-size:18px">🎖️ ¡${esc(cap.sp.name)} se unió a tu ejército! <small>${role.icon} ${role.name}</small></div>`
      : `<div class="record">🎖️ Otro ${esc(cap.sp.name)}: ${cap.up ? `¡subió a nivel ${cap.lvl}!` : 'suma experiencia'}</div>`;
  }

  const r = st.records;
  r.bestPps = Math.max(r.bestPps, sum.bestPps);
  r.maxPunches = Math.max(r.maxPunches, sum.punches);
  r.maxCombo = Math.max(r.maxCombo, sum.maxCombo);
  r.bestDamage = Math.max(r.bestDamage, sum.damage);
  r.totalPunches += sum.punches;
  r.totalSquats += sum.squats;
  if (win) r.bossesDefeated += 1;

  if (win && !sum.portal.kind) cleared().push(sum.portal.index);
  logDay({ p: sum.punches, dmg: sum.damage, sq: sum.squats, v: sum.burstPps, min: (sum.activeSec || 0) / 60 });
  const isRing = sum.portal.kind === 'ring';
  let ringLine = '';
  if (isRing) {
    if (win) {
      st.ring.wins += 1;
      st.ring.level += 1;
      const next = rivalFor(st.ring.level);
      const pos = st.ring.level >= 8 ? (st.ring.level === 8 ? '¡Sos el campeón del ring!' : 'Retuviste el título.') : `Subiste al puesto #${9 - st.ring.level} del ranking.`;
      ringLine = `<div class="record">🥊 ${pos} Mañana: ${esc(rivalName(next))}${next.defense ? ` (defensa #${next.defense})` : ''}.</div>`;
    } else {
      st.ring.losses += 1;
      ringLine = `<div class="record" style="color:var(--muted)">🥊 Revancha mañana contra ${esc(sum.portal.boss.name)}.</div>`;
    }
  }
  // Para la dificultad: guardamos el daño de las peleas en las que llegaste al final.
  if (!sum.portal.kind && (win || sum.result === 'escape')) {
    st.recentDamage.push(win ? Math.max(sum.damage, sum.bossMax) : sum.damage);
    st.recentDamage = st.recentDamage.slice(-8);
  }
  st.week.damage += sum.damage;
  const t = st.today;
  t.punches += sum.punches; t.squats += sum.squats; t.damage += sum.damage;
  t.maxCombo = Math.max(t.maxCombo, sum.maxCombo);
  t.bestPps = Math.max(t.bestPps, sum.burstPps);
  if (win) t.wins += 1;
  S.markTrained();
  st.history.push({ d: Date.now(), boss: sum.portal.boss.name, result: sum.result, punches: sum.punches, damage: sum.damage });
  st.history = st.history.slice(-60);
  S.save();
  checkMission();

  const records = [];
  if (sum.bestPps > prev.bestPps && prev.bestPps > 0) records.push(`Velocidad: ${sum.bestPps.toFixed(1)} golpes/seg`);
  if (sum.maxCombo > prev.maxCombo && prev.maxCombo > 0) records.push(`Combo: x${sum.maxCombo}`);
  if (sum.punches > prev.maxPunches && prev.maxPunches > 0) records.push(`Golpes en una pelea: ${sum.punches}`);

  if (raidLoot) Base.markRaidSeen(st.base);
  S.save();
  const title = isRing
    ? ({ win: sum.decision ? '¡GANASTE POR PUNTOS!' : '¡NOCAUT!', escape: 'PERDISTE POR PUNTOS', lose: 'TE NOQUEARON' }[sum.result])
    : isRaid
    ? ({ win: '¡BASE DEFENDIDA!', escape: 'LA OLEADA SIGUE', lose: 'TE REPLEGASTE' }[sum.result])
    : isTower
    ? ({ win: '¡PISO SUPERADO!', escape: 'SE ACABÓ EL TIEMPO', lose: 'CAÍSTE EN LA TORRE' }[sum.result])
    : ({ win: '¡VICTORIA!', escape: 'EL JEFE ESCAPÓ', lose: 'CAÍSTE' }[sum.result]);
  const raidLine = !isRaid ? '' : raidLoot
    ? `<div class="record">🏆 Botín de la oleada: ${Object.entries(raidLoot).map(([k, v]) => `${Base.RES[k].icon} ${S.fmt(v)}`).join(' · ')}</div>`
    : `<div class="record" style="color:var(--muted)">A la oleada le queda ${S.fmt(st.base.raid?.hp || 0)} de vida. Podés volver a defender cuando quieras.</div>`;
  const color = { win: 'var(--gold)', escape: 'var(--violet)', lose: 'var(--red)' }[sum.result];
  let ghostLine = '';
  const gf = ghostFight;
  if (gf?.ghost && sum.result !== 'quit') {
    const g = ghostNow(gf, gf.clock());
    const won = sum.damage >= g;
    ghostLine = `<div class="record ${won ? '' : 'muted'}">👻 ${won ? `Le ganaste al fantasma de ${esc(gf.ghost.name)}` : `${esc(gf.ghost.name)} hizo más daño en este portal`}: ${S.fmt(sum.damage)} contra ${S.fmt(g)}<br><small>“${esc(rivalLine(gf.ghost.name, won ? 'lost' : 'ahead', 'ghost'))}”</small></div>`;
  }
  const pct = Math.round((1 - sum.bossLeft / sum.bossMax) * 100);
  const resArt = artUrl('jefes', sum.portal.boss.name) || artUrl('fondos', sum.portal.tier?.id || 'normal');
  $('#results-inner').innerHTML = `
    ${resArt ? `<div class="result-art ${sum.result}" style="background-image:url(${resArt})"></div>` : ''}
    <div class="result-title ${sum.result}" style="color:${color}">${title}</div>
    <div class="result-sub">${esc(sum.portal.boss.name)} · ${pct}% de daño</div>
    ${raidLine}
    ${ringLine}
    ${towerLine}
    ${ghostLine}
    ${capLine}
    ${up.rankUp ? `<div class="record" style="font-size:20px">⬆️ ¡Subiste a rango ${esc(up.rankUp)}!</div>` : ''}
    ${up.ups.map((x) => `<div class="record">✨ ${esc(x)}</div>`).join('')}
    ${sum.portal.horde ? `<div class="result-sub">Monstruos derrotados: ${sum.kills + (sum.lootKills || 0)}${sum.bossDefeated ? ' + el jefe' : ''}</div>` : ''}
    ${records.map((x) => `<div class="record">🏅 ¡Nuevo récord! ${esc(x)}</div>`).join('')}
    <div class="kv">
      <div><small>Golpes</small><b>${sum.punches}</b></div>
      <div><small>Daño</small><b>${S.fmt(sum.damage)}</b></div>
      <div><small>Combo máx</small><b>x${sum.maxCombo}</b></div>
      <div><small>Golpes/seg</small><b>${sum.bestPps.toFixed(1)}</b></div>
      <div><small>Esquivas</small><b>${sum.dodges}</b></div>
      <div><small>Bloqueos</small><b>${sum.blocks}</b></div>
      <div><small>Sentadillas</small><b>${sum.squats}</b></div>
      <div><small>Golpes recibidos</small><b>${sum.hitsTaken}</b></div>
    </div>
    <div class="rewards">
      <span class="pill">+${cristales} 💎</span>
      <span class="pill">+${chatarra} 🔩</span>
      <span class="pill green">💪 +${gain.fuerza}</span>
      <span class="pill green">🛡️ +${gain.resistencia}</span>
      <span class="pill green">⚡ +${gain.velocidad}</span>
    </div>
    ${drops.length ? `<div class="drops"><h3>Botín</h3>${drops.map((it) => `<div class="drop" style="--rc:${P.RARITIES[it.rarity].color}">${P.itemIcon(it)} <b>${esc(P.itemName(it))}</b> <small>${P.RARITIES[it.rarity].name} · Nv ${it.level}</small></div>`).join('')}<div class="small muted">Equipalo en la pestaña Cazador.</div></div>` : ''}
    <p class="muted small" style="text-align:center">${isRaid && !raidLoot ? '' : 'Tu ejército te espera en la pestaña Ejército.'}</p>
    <button class="btn primary" id="btn-results-ok">${session ? (session.steps[session.idx + 1] ? `Siguiente: ${esc(session.steps[session.idx + 1].label)} →` : 'Ver resumen de la sesión') : 'Continuar'}</button>
  `;
  iconize($('#results-inner'));
  if (up.ups.length) Notice.notify('SUBISTE DE NIVEL', up.ups.map((x) => x.replace(/^\S+ /, '')), '#4fc3ff');
  $('#results').classList.remove('hidden');
  countUp('#results-inner .kv b');
  if (up.rankUp && st.settings.cinematics) Cine.rankUp(P.hunterRank(st));
  $('#btn-results-ok').addEventListener('click', () => {
    $('#results').classList.add('hidden');
    Notice.flush();
    if (session) { showTab('inicio'); nextStep(); return; }
    showTab('inicio');
  });
}

// ---------- Fuerza ----------
let setRestTimer = null;
function renderStrength() {
  const plan = todaysStrength(st);
  const done = st.strength.done;
  const countFor = (id) => done.filter((x) => x === id).length;
  const total = plan.reduce((a, e) => a + e.sets, 0);
  const nDone = setsDone(plan);
  const finished = nDone >= total;
  $('#tab-fuerza').innerHTML = `
    <div class="header"><div><div class="logo">FUERZA</div><div class="hunter-name">Entrenamiento del día · Nivel de fuerza ${lv('fuerza')}</div></div></div>
    ${session && session.steps[session.idx]?.kind === 'fuerza' ? `<div class="panel session"><div class="row"><span>⚡ Paso ${session.idx + 1} de ${session.steps.length} de tu sesión</span><button class="mini" data-session-end>Terminar sesión</button></div><div class="small muted">Cuando completes las series se cierra sola con el resumen.</div></div>` : ''}
    <div class="panel">
      <h3>Misión de fuerza</h3>
      <div class="small" style="margin-bottom:6px">${esc(Tr.dayLabel(st))}</div>
      <p class="small muted" style="margin-top:0">Sin saltos ni ruido. Usá la colchoneta y la silla. No gasta energía: podés hacerla aunque no te queden portales.</p>
      ${plan.some((e) => /silla/i.test(e.name + e.tip)) ? '<p class="small" style="color:#ffb86b">🪑 Silla firme, sin rueditas y apoyada contra la pared.</p>' : ''}
      ${plan.map((e) => {
        const n = countFor(e.id);
        return `<div class="ex">
          <div class="ex-tag ${e.main ? 'main' : ''}">${Tr.GROUP_NAMES[e.group] || ''} · ${e.main ? `Principal · escalón ${e.rung}/${e.rungs}` : 'Accesorio'}</div>
          <div class="row"><b>${esc(e.name)}</b><span class="pill">${e.target} ${e.unit === 'seg' ? 'seg' : 'reps'}</span></div>
          <p>${esc(e.tip)}</p>
          ${e.main ? `<p class="small muted">Rango ${e.lo}–${e.hi}${e.unit === 'seg' ? ' s' : ''}. Completá las 3 series y la próxima sube${e.nextName ? `; al llegar a ${e.hi} pasás a ${esc(e.nextName)}` : ''}.${(st.strength.counts?.[e.id] || []).length ? ` Hoy: ${st.strength.counts[e.id].join(' · ')}` : ''}</p>` : ''}
          <div class="sets">${Array.from({ length: e.sets }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}
            ${n < e.sets && CAMERA_EXERCISES[e.id] ? `<button class="btn primary" data-cam="${e.id}">📷 Contar</button>` : ''}
            <button class="btn ${n >= e.sets ? 'ghost' : CAMERA_EXERCISES[e.id] ? '' : 'primary'}" data-set="${e.id}" ${n >= e.sets ? 'disabled' : ''}>${n >= e.sets ? 'Listo' : 'Serie hecha'}</button>
          </div>
        </div>`;
      }).join('')}
    </div>
    <div class="panel">
      <div class="row"><span>${finished ? '¡Misión de fuerza completa!' : `${nDone} de ${total} series`}</span><span class="pill ${st.strength.claimed ? 'green' : 'gold'}">${st.strength.claimed ? 'Cobrado' : '+15 💎 +40 🔩'}</span></div>
      <div class="bar green" style="margin-top:8px"><i style="width:${(nDone / total) * 100}%"></i></div>
    </div>
    ${Tech.hasData(st) ? '<button class="btn" data-coach>🧠 Ver análisis de tu técnica</button>' : ''}
    <p class="small muted">Cada serie suma XP de FUERZA. Con 📷 la cámara cuenta tus repeticiones y la serie vale un 50% más. Los principales suben con lo que la cámara cuenta: si una serie queda corta, repetís ese número la próxima.</p>
  `;
  document.querySelectorAll('[data-coach]').forEach((b) => b.addEventListener('click', () => openCoach()));
  document.querySelectorAll('[data-session-end]').forEach((b) => b.addEventListener('click', () => showSessionSummary()));
  document.querySelectorAll('[data-cam]').forEach((b) => b.addEventListener('click', () => { unlock(); openRepCam(plan.find((e) => e.id === b.dataset.cam), plan); }));
  document.querySelectorAll('[data-set]').forEach((b) => b.addEventListener('click', () => { unlock(); completeSet(plan, b.dataset.set, false); }));
}

// Series hechas hoy que pertenecen al plan del día.
function setsDone(plan) {
  return plan.reduce((a, e) => a + Math.min(e.sets, st.strength.done.filter((x) => x === e.id).length), 0);
}

function completeSet(plan, id, verified, count) {
  const total = plan.reduce((a, e) => a + e.sets, 0);
  const ex = plan.find((e) => e.id === id);
  {
    st.strength.done.push(id);
    st.strength.counts ||= {};
    (st.strength.counts[id] ||= []).push(count ?? ex.target);
    st.training.trainedOnPlan = true;
    if (st.strength.counts[id].length === ex.sets) {
      const prog = Tr.onExerciseDone(st, ex, st.strength.counts[id]);
      if (prog && prog.kind !== 'keep') setTimeout(() => toast(prog.text, 3500), 2300);
    }
    const up = addStats({ fuerza: verified ? 12 : 8 });
    addToSession({ fuerza: up.real.fuerza, sets: 1 });
    logDay({ sets: 1 });
    if (up.ups.length) { Notice.notify('SUBISTE DE NIVEL', up.ups.map((x) => x.replace(/^\S+ /, '')), '#4fc3ff'); Notice.flush(); }
    S.markTrained();
    sfx.coin();
    const allDone = setsDone(plan) >= total;
    if (allDone && !st.strength.claimed) {
      st.strength.claimed = true;
      const bonus = addStats({ fuerza: 40 });
      addToSession({ fuerza: bonus.real.fuerza, cristales: 15, chatarra: 40 });
      st.base.res.cristales += 15;
      st.base.res.chatarra += 40;
      toast('💪 ¡Misión de fuerza completa! +15 💎 +40 🔩', 3000);
      if (st.base.raid?.state === 'active') {
        econTick();
        const loot = Base.damageRaid(st.base, Math.ceil(st.base.raid.maxHp * 0.35));
        setTimeout(() => toast(loot ? '🛡️ ¡Tus refuerzos terminaron con la oleada!' : '🛡️ Tus refuerzos le sacaron un 35% de vida a la oleada', 3500), 3100);
      }
    }
    S.save();
    renderStrength();
    if (allDone && session) { setTimeout(showSessionSummary, 1200); return; }
    if (!allDone) startSetRest(plan, id);
  }
}

// ---------- Contar repeticiones con la cámara ----------
let repCounter = null;
let repState = null;
async function openRepCam(ex, plan) {
  const cfg = CAMERA_EXERCISES[ex.id];
  const hold = !!cfg.hold;
  const uni = Coach.isUnilateral(ex);
  const tempo = Coach.tempoFor(ex.id);
  if (repState?.timer) clearInterval(repState.timer);
  repState = {
    ex, plan, done: false, hold, uni, side: 1, sideCounts: [], phase: 'intro', value: 0, holdMs: 0,
    phaseAt: performance.now(), seenSince: 0, lastRepT: 0, saidSlower: false, lastWarn: 0, lastSec: -1, fakeHold: false,
    cadence: tempo?.ph && !hold ? new Coach.Cadence(tempo.ph, say, () => (repState?.value ? Coach.numWord(repState.value) : '')) : null,
  };
  repCounter = null;
  if (tracker) tracker.onFrame = () => {};
  $('#rep-title').textContent = ex.name;
  $('#rep-place').textContent = cfg.place;
  $('#rep-goal').textContent = `${hold ? `Objetivo: ${ex.target} segundos` : `Objetivo: ${ex.target} repeticiones`}${uni ? ' por lado' : ''}`;
  $('#rep-count').textContent = '0';
  $('#rep-status').textContent = '';
  $('#rep-cam').classList.remove('hidden');
  $('#rep-wrap').prepend($('#video'));
  const state = repState;
  const intro = Coach.introLine(ex, hold, st.strength.done.length === 0);
  state.introMs = Math.max(3500, intro.length * 70); // que no corte la explicación
  say(intro);
  state.timer = setInterval(() => repTick(state), 100);
  let camOk = false;
  try {
    const Pm = await getPose();
    tracker = tracker || new Pm.Tracker($('#video'));
    if (!tracker.running) await tracker.start((m) => { $('#rep-status').textContent = m; });
    if (!tracker.running || repState !== state) return; // se cerró mientras cargaba
    camOk = true;
    $('#rep-status').textContent = 'Ponete en posición';
  } catch (e) {
    $('#rep-status').textContent = `No se pudo usar la cámara: ${e.message || e}. Podés marcar la serie a mano.`;
  }
  if (!camOk) {
    if (st.settings.testMode) { state.seenSince = performance.now(); state.testOnly = true; }
    return;
  }
  const v = $('#video');
  state.aspect = (v.videoWidth || 4) / (v.videoHeight || 3);
  repCounter = new RepCounter(ex.id, state.aspect);
  const canvas = $('#rep-skeleton');
  const ctx2 = canvas.getContext('2d');
  const hands = new HandsUp(1200);
  tracker.onFrame = (f) => {
    const r = canvas.getBoundingClientRect();
    if (canvas.width !== Math.round(r.width)) { canvas.width = Math.round(r.width); canvas.height = Math.round(r.height); }
    poseMod.drawSkeleton(ctx2, f.img, canvas.width, canvas.height);
    if (repState !== state || state.done) return;
    // Las dos manos arriba de la cabeza terminan la serie sin tocar el celu.
    if (hands.update(f.img, f.t)) { finishRepSet(false); return; }
    const ev = repCounter.update(f.img, f.t);
    state.visible = repCounter.angle !== null;
    state.holding = repCounter.holding;
    if (!state.visible) state.seenSince = 0;
    else if (!state.seenSince) state.seenSince = performance.now();
    const ang = repCounter.angle;
    if (state.phase === 'go' && ang != null && !state.hold) {
      const low = CAMERA_EXERCISES[state.ex.id].work?.(60);
      state.curExt = state.curExt == null ? ang : low ? Math.min(state.curExt, ang) : Math.max(state.curExt, ang);
    }
    if (state.phase === 'go' && ev?.type === 'rep') addRep(state);
  };
}

// Reloj de la serie: arranque guiado, tiempo de las isométricas, cambio de lado y avisos de voz.
function repTick(state) {
  if (repState !== state || state.done) { clearInterval(state.timer); return; }
  const now = performance.now();
  const { ex } = state;
  const visible = state.testOnly || state.visible;
  if (state.phase === 'intro' || state.phase === 'switch') {
    const wait = state.phase === 'switch' ? Coach.sideRest(ex) * 1000 : state.introMs;
    const since = now - state.phaseAt;
    const ready = state.phase === 'switch' ? since >= wait - 3000 : visible && state.seenSince && now - state.seenSince > 1500 && since > wait - 3000;
    if (state.phase === 'switch') $('#rep-status').textContent = `Cambio de lado: ${Math.max(0, Math.ceil((wait - since) / 1000))} s`;
    else $('#rep-status').textContent = visible ? 'Te veo. Arrancamos…' : 'Ponete en posición, que te vea entero';
    if (ready && !state.countAt) { state.countAt = now; say('tres, dos, uno, ¡ya!'); }
    if (state.countAt && now - state.countAt > 2600) {
      state.countAt = 0;
      state.phase = 'go';
      state.phaseAt = now;
      state.lastRepT = now;
      sfx.bell();
      if (state.hold) say('Aguantá');
      else setTimeout(() => state.cadence?.start(), 700);
    }
    return;
  }
  if (state.phase !== 'go') return;
  if (!visible && now - state.lastWarn > 7000) { state.lastWarn = now; say('No te veo. Acomodá el celu'); }
  if (state.hold) {
    const holding = state.testOnly ? state.fakeHold : state.holding;
    const dt = Math.min(250, now - (state.lastT || now));
    state.lastT = now;
    state.goMs = (state.goMs || 0) + dt;
    state.heldTotal = (state.heldTotal || 0) + (holding ? dt : 0);
    if (holding) state.holdMs += dt;
    else if (visible && state.holdMs > 2000 && now - state.lastWarn > 5000) { state.lastWarn = now; say('Volvé a la posición'); }
    const secs = Math.floor(state.holdMs / 1000);
    state.value = secs;
    $('#rep-count').textContent = String(secs);
    $('#rep-status').textContent = !visible ? 'No te veo bien: revisá dónde está el celu' : holding ? `¡Bien! Aguantá…${state.uni ? ` (lado ${state.side})` : ''}` : 'Ponete en posición (el tiempo corre solo cuando la postura es correcta)';
    if (secs !== state.lastSec) {
      state.lastSec = secs;
      const left = ex.target - secs;
      const t = Coach.tempoFor(ex.id) || {};
      if (secs > 0 && holding) sfx.click();
      if (secs > 0 && left > 0) {
        if (left <= 5) say(Coach.numWord(left));
        else if (secs % 10 === 0) say(t.every10 ? `${Coach.numWord(secs)}. ${t.every10}` : Coach.numWord(secs));
        else if (t.every5 && secs % 5 === 0) say(t.every5[(secs / 5) % t.every5.length]);
      }
      if (secs >= ex.target) sideDone(state);
    }
  } else {
    $('#rep-status').textContent = !visible ? 'No te veo bien: revisá dónde está el celu' : `Seguí la voz${state.uni ? ` · lado ${state.side}` : ''}${repCounter?.angle != null ? ` · ángulo ${Math.round(repCounter.angle)}°` : ''}`;
  }
}

function addRep(state) {
  const now = performance.now();
  const cyc = Coach.cycleSec(state.ex.id) * 1000;
  if (cyc && now - state.lastRepT < cyc * 0.55 && !state.saidSlower) { state.saidSlower = true; say('Más lento'); }
  (state.repLog ||= []).push({ dur: Math.round(now - state.lastRepT), ext: state.curExt == null ? null : Math.round(state.curExt) });
  state.curExt = null;
  state.lastRepT = now;
  state.value += 1;
  $('#rep-count').textContent = String(state.value);
  sfx.coin();
  vibrate(40);
  if (state.value >= state.ex.target) sideDone(state);
}

function sideDone(state) {
  state.cadence?.stop();
  if (state.uni && state.side === 1) {
    state.sideCounts.push(state.value);
    state.side = 2;
    state.phase = 'switch';
    state.phaseAt = performance.now();
    state.value = 0;
    state.holdMs = 0;
    state.lastSec = -1;
    state.saidSlower = false;
    if (repCounter) repCounter = new RepCounter(state.ex.id, state.aspect);
    $('#rep-count').textContent = '0';
    say(Coach.switchLine(state.ex));
    sfx.bell();
    vibrate([60, 60, 60]);
    return;
  }
  say('¡Serie completa!');
  finishRepSet(true);
}

// Cuenta final: en los ejercicios por lado vale el lado más flojo.
function repFinalCount(state) {
  if (!state) return 0;
  const cur = state.hold ? Math.floor(state.holdMs / 1000) : state.value;
  if (!state.uni) return cur;
  return state.side === 2 ? Math.min(state.sideCounts[0] ?? 0, cur) : 0;
}

function finishRepSet(auto) {
  if (!repState || repState.done) return;
  const state = repState;
  state.done = true;
  state.cadence?.stop();
  clearInterval(state.timer);
  const { ex, plan } = state;
  const count = repFinalCount(state);
  const ok = count >= ex.target || (count >= ex.target * 0.6 && !auto);
  if (count > 0) {
    const cur = state.hold ? Math.floor(state.holdMs / 1000) : state.value;
    Tech.recordSet(st, {
      id: ex.id, name: ex.name, unit: ex.unit, target: ex.target, count,
      sides: state.uni && state.side === 2 ? [state.sideCounts[0], cur] : null,
      reps: state.repLog || [],
      holdPct: state.hold && state.goMs > 3000 ? +(state.heldTotal / state.goMs).toFixed(2) : null,
    });
  }
  closeRepCam();
  const unit = CAMERA_EXERCISES[ex.id].hold ? 'segundos' : 'repeticiones';
  if (ok) {
    sfx.win();
    toast(`✅ ${count} ${unit}${state.uni ? ' por lado' : ''} verificadas`, 2000);
    completeSet(plan, ex.id, true, count);
  } else {
    toast(state.uni && state.side === 1 ? 'Falta el otro lado para que cuente la serie. Podés marcarla a mano.' : `La cámara contó ${count}. Con ${Math.ceil(ex.target * 0.6)} ya cuenta la serie.`, 3000);
  }
}

function closeRepCam() {
  $('#rep-cam').classList.add('hidden');
  if (tracker) tracker.onFrame = () => {};
  stopCamera();
  $('.cam-wrap.big').prepend($('#video'));
}
$('#btn-rep-done').addEventListener('click', () => finishRepSet(false));
$('#btn-rep-cancel').addEventListener('click', () => { if (repState) { repState.done = true; repState.cadence?.stop(); clearInterval(repState.timer); } closeRepCam(); });

function startSetRest(plan, lastId) {
  const ex = plan.find((e) => e.id === lastId);
  const remaining = ex.sets - st.strength.done.filter((x) => x === lastId).length;
  const nextEx = remaining > 0 ? ex : plan.find((e) => st.strength.done.filter((x) => x === e.id).length < e.sets);
  $('#set-rest-next').textContent = nextEx ? `Siguiente: ${nextEx.name} (${nextEx.target} ${nextEx.unit === 'seg' ? 'seg' : 'reps'})` : '';
  $('#set-rest').classList.remove('hidden');
  const end = Date.now() + 60000;
  clearInterval(setRestTimer);
  const tickFn = () => {
    const left = end - Date.now();
    $('#set-rest-time').textContent = S.fmtDuration(left + 999);
    if (left <= 0) { clearInterval(setRestTimer); sfx.bell(); vibrate(200); }
  };
  tickFn();
  setRestTimer = setInterval(tickFn, 250);
}
$('#btn-set-rest-skip').addEventListener('click', () => { clearInterval(setRestTimer); $('#set-rest').classList.add('hidden'); });

// ---------- Ejército ----------
let baseTimer = null;
function allyCard(key, sp, a, inSquad, compact) {
  const art = sp.boss ? artUrl('jefes', sp.name) : null;
  const role = Army.ROLES[sp.role];
  return `<div class="ally ${sp.boss ? 'boss' : ''} ${inSquad ? 'in' : ''}" ${sp.hue != null ? `style="--h:${sp.hue}"` : ''}>
    <div class="ally-pic${art ? ' art' : ''}"${art ? ` style="background-image:url(${art})"` : ''}>${art ? '' : sp.icon}<i>Nv ${a.lvl}</i></div>
    <div class="ally-info"><b>${esc(sp.name)}</b><small>${role.icon} ${role.name}${sp.boss ? ' · 👑 Jefe' : ''}</small>
      ${compact ? '' : `<div class="bar thin"><i style="width:${(a.xp / Army.xpNeeded(a.lvl)) * 100}%"></i></div><small class="muted">${a.xp}/${Army.xpNeeded(a.lvl)} para Nv ${a.lvl + 1} · capturado ${a.n} ${a.n === 1 ? 'vez' : 'veces'}</small>`}
    </div>
    <div class="ally-btns">
      <button class="mini" data-squad="${key}">${inSquad ? 'Al cuartel' : 'Al escuadrón'}</button>
      ${compact ? '' : `<button class="mini" data-train="${key}" ${st.base.res.chatarra < Army.trainCost(a) ? 'disabled' : ''}>Entrenar 🔩${S.fmt(Army.trainCost(a))}</button>`}
    </div>
  </div>`;
}

function renderBase() {
  const b = st.base;
  const army = Army.ensureArmy(st);
  econTick();
  const prod = Army.production(st);
  const bon = Army.squadBonuses(st);
  const slots = Army.squadSlots(st);
  const owned = Army.SPECIES.filter((sp) => army.allies[sp.key]);
  const RESV = [['cristales', '💎', 'Cristales'], ['chatarra', '🔩', 'Chatarra'], ['piezas', '🧩', 'Piezas'], ['aleacion', '🔷', 'Aleación']];
  const bonusTxt = [
    bon.strikers.length ? `⚔️ ${bon.strikers.length} atacan a tu lado` : '',
    bon.guard ? `🛡️ −${Math.round(bon.guard * 100)} % de daño recibido` : '',
    bon.loot ? `🧭 +${Math.round(bon.loot * 100)} % de botín` : '',
    bon.crystals ? `💎 +${Math.round(bon.crystals * 100)} % cristales` : '',
  ].filter(Boolean).join(' · ');
  $('#tab-base').innerHTML = `
    <div class="header"><div><div class="logo">EJÉRCITO</div><div class="hunter-name">Cada portal que hacés te deja un aliado · ${owned.length} de ${Army.SPECIES.length} especies</div></div></div>
    <div class="res-bar">${RESV.map(([k, i, n]) => `<div>${i} ${n}<b id="res-${k}">${S.fmt(b.res[k] || 0)}</b></div>`).join('')}</div>
    <div class="panel">
      <h3>Escuadrón · ${army.squad.length}/${slots}</h3>
      <div class="small muted" style="margin-bottom:8px">Pelean con vos en los portales y la torre (el ring es mano a mano). Más lugares al subir de rango en el Gremio.</div>
      ${army.squad.length ? army.squad.map((k) => allyCard(k, Army.speciesOf(k), army.allies[k], true, true)).join('') : '<div class="small">Todavía no tenés aliados. Entrá a un portal: si derrotás al jefe, se une él; si no, uno de sus monstruos.</div>'}
      ${bonusTxt ? `<div class="small" style="margin-top:8px;color:var(--green)">${bonusTxt}</div>` : ''}
    </div>
    <div class="panel">
      <h3>Cuartel</h3>
      <div class="small">Los aliados que no pelean trabajan. Por hora: 🔩 ${prod.chatarra.toFixed(0)} · 🧩 ${prod.piezas.toFixed(1)} · 💎 ${prod.cristales.toFixed(1)} · 🔷 ${prod.aleacion.toFixed(1)}</div>
      <div class="small muted" style="margin-top:4px">Junta hasta ${Army.OFFLINE_CAP_H} h mientras no estás. Volvé a cobrar.</div>
    </div>
    <h3 style="margin:16px 4px 8px;font-size:13px;letter-spacing:.12em;color:#9fd8ff">COLECCIÓN</h3>
    ${Army.SPECIES.map((sp) => {
      const a = army.allies[sp.key];
      if (a) return allyCard(sp.key, sp, a, army.squad.includes(sp.key), false);
      return `<div class="ally locked"><div class="ally-pic">❔</div><div class="ally-info"><b>${sp.boss ? `👑 ${esc(sp.name)}` : '???'}</b><small>${sp.boss ? 'Derrotá a este jefe en un portal para que se una' : 'Monstruo común: aparece en los portales'}</small></div></div>`;
    }).join('')}
    <p class="small muted">Los repetidos suben de nivel al aliado (un jefe vale doble). También podés entrenarlos con 🔩 chatarra. La 🧩 y la 🔷 sirven en la forja (Cazador → Equipo), que sube con tu rango del Gremio.</p>
  `;
  document.querySelectorAll('[data-squad]').forEach((btn) => btn.addEventListener('click', () => {
    unlock();
    econTick();
    if (!Army.toggleSquad(st, btn.dataset.squad)) return toast(`El escuadrón está lleno (${slots}). Sacá a alguno primero.`);
    sfx.click(); S.save(); renderBase();
  }));
  document.querySelectorAll('[data-train]').forEach((btn) => btn.addEventListener('click', () => {
    unlock();
    const r = Army.train(st, btn.dataset.train);
    if (!r) return toast('Te falta chatarra.');
    sfx.coin(); if (r.up) toast(`⬆️ ¡${Army.speciesOf(btn.dataset.train).name} subió a nivel ${r.lvl}!`);
    S.save(); renderBase();
  }));
  clearInterval(baseTimer);
  baseTimer = setInterval(() => {
    if (currentTab !== 'base') return clearInterval(baseTimer);
    if (econTick()) { refreshRes(); S.save(); }
  }, 5000);
}

function updateRaidCountdown() {
  const r = Base.raidInfo(st.base);
  if (!r) return;
  const ms = r.state === 'incoming' ? r.in : r.left;
  document.querySelectorAll('[data-raid-cd]').forEach((el) => { el.textContent = S.fmtDuration(ms); });
}

function refreshRes() {
  for (const k of ['cristales', 'chatarra', 'piezas', 'aleacion']) {
    const el = $('#res-' + k);
    if (el) el.textContent = S.fmt(st.base.res[k] || 0);
  }
}

// ---------- Liga ----------
function renderLeague() {
  const list = standings(st);
  const pos = myPosition(list);
  const feed = leagueFeed(list);
  leagueAlerts(list);
  const end = S.weekStart().getTime() + 7 * 86400000;
  $('#tab-liga').innerHTML = `
    <div class="header"><div><div class="logo">LIGA SEMANAL</div><div class="hunter-name">Termina en ${S.fmtDuration(end - Date.now())} · Puntos = daño total de la semana</div></div></div>
    <div class="panel">
      <div class="row"><span>Tu puesto</span><span class="big-num">#${pos}</span></div>
      <div class="small muted">Premios: 1° ${WEEK_REWARDS[1]} 💎 · 2° ${WEEK_REWARDS[2]} 💎 · 3° ${WEEK_REWARDS[3]} 💎 · top 10: 20 💎</div>
    </div>
    ${feed.length ? `<div class="panel"><h3>Actividad</h3>${feed.map((x) => `<div class="feed-row"><b>${x.nemesis ? '😈 ' : ''}${esc(x.name)}</b> <small class="muted">${x.ts ? ago(x.ts) : 'descansa hoy'}</small><div>“${esc(x.text)}”</div></div>`).join('')}</div>` : ''}
    <div class="panel" style="padding:6px">
      ${list.map((p, i) => `<div class="league-row ${p.me ? 'me' : ''} ${i < 3 ? 'top' : ''} ${p.nemesis ? 'nemesis' : ''}">
        <div class="pos">${i + 1}</div>
        <div><span class="rk" style="color:${(P.RANK_TABLE.find((r) => r.id === p.rank) || P.RANK_TABLE[0]).color}">${p.rank}</span>${esc(p.name)}${p.me ? ' (vos)' : ''}${p.nemesis ? ' 😈' : ''}<small>${p.me ? 'tu progreso' : `${p.nemesis ? 'tu némesis · ' : ''}${ago(p.lastActive)}`}</small></div>
        <div class="sc">${S.fmt(p.score)}</div>
      </div>`).join('')}
    </div>
  `;
}

function checkWeekReward() {
  const r = lastWeekResult(st);
  if (!r) return;
  st.week.rewardClaimedFor = r.weekId;
  if (st.week.lastWeekDamage > 0) {
    st.base.res.cristales += r.reward;
    toast(`🏆 Terminaste la semana pasada en el puesto ${r.pos}: +${r.reward} 💎`, 4500);
  }
  S.save();
}

// ---------- Ajustes ----------
function renderSettings() {
  const s = st.settings;
  const opt = (vals, cur, suf = '') => vals.map((v) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${v}${suf}</option>`).join('');
  $('#tab-ajustes').innerHTML = `
    <div class="header"><div><div class="logo">AJUSTES</div></div></div>
    <div class="panel">
      <h3>Cazador</h3>
      <div class="field"><span>Nombre</span><input type="text" id="set-name" maxlength="16" value="${esc(st.name)}"></div>
    </div>
    <div class="panel">
      <h3>Pelea</h3>
      <div class="field"><span>Rondas</span><select id="set-rounds">${opt([2, 3, 4, 5], s.rounds)}</select></div>
      <div class="field"><span>Duración de cada ronda</span><select id="set-roundSec">${opt([45, 60, 90, 120], s.roundSec, ' s')}</select></div>
      <div class="field"><span>Descanso entre rondas</span><select id="set-restSec">${opt([15, 20, 30, 45], s.restSec, ' s')}</select></div>
      <div class="field"><span>Sensibilidad de golpes</span><input type="range" id="set-sens" min="0.5" max="1.5" step="0.1" value="${s.sensitivity}"></div>
      <div class="field"><span>Calidad gráfica</span><select id="set-graphics">${[['auto', 'Automática'], ['alta', 'Alta'], ['baja', 'Baja (más fluido)']].map(([v, l]) => `<option value="${v}" ${(s.graphics || 'auto') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="field"><span>Voz de avisos</span><input type="checkbox" id="set-voice" ${s.voice ? 'checked' : ''}></div>
      <div class="field"><span>Sonidos</span><input type="checkbox" id="set-sound" ${s.sound ? 'checked' : ''}></div>
      <div class="field"><span>Fantasma del némesis en los portales</span><input type="checkbox" id="set-ghost" ${s.ghost ? 'checked' : ''}></div>
      <div class="field"><span>Mostrar botones de prueba</span><input type="checkbox" id="set-test" ${s.testMode ? 'checked' : ''}></div>
    </div>
    <div class="panel">
      <h3>Música</h3>
      <p class="small muted">Phonk oscuro y épico compuesto por el juego, sin derechos de autor. Explota cuando empieza la ronda, suma la melodía en la ráfaga y la ronda final, y en los descansos suena lenta (slowed).</p>
      <div class="field"><span>Música</span><input type="checkbox" id="set-music" ${s.music ? 'checked' : ''}></div>
      <div class="field"><span>Volumen</span><input type="range" id="set-musicVol" min="0" max="1" step="0.05" value="${s.musicVol}"></div>
      <div class="field"><span>Estilo</span><select id="set-musicStyle">
        <option value="auto" ${s.musicStyle === 'auto' ? 'selected' : ''}>Automático</option>
        ${music.STYLE_IDS.map((id) => `<option value="${id}" ${s.musicStyle === id ? 'selected' : ''}>${music.STYLES[id].name}</option>`).join('')}
      </select></div>
      <p class="small muted" id="music-desc"></p>
      <div class="field"><span>Música en los menús</span><input type="checkbox" id="set-menuMusic" ${s.menuMusic ? 'checked' : ''}></div>
      <button class="btn" id="btn-music-test">${musicPreview ? '⏹ Parar prueba' : '▶ Escuchar cómo suena en la pelea'}</button>
    </div>
    <div class="panel">
      <h3>Cinemáticas</h3>
      <div class="field"><span>Intro al abrir el juego</span><select id="set-intro">
        ${[['auto', 'Completa la 1ª vez, después corta'], ['full', 'Siempre completa'], ['short', 'Siempre corta'], ['off', 'Sin intro']].map(([v, l]) => `<option value="${v}" ${s.intro === v ? 'selected' : ''}>${l}</option>`).join('')}
      </select></div>
      <div class="field"><span>Cinemáticas de portal, jefe y rango</span><input type="checkbox" id="set-cine" ${s.cinematics ? 'checked' : ''}></div>
      <button class="btn" id="btn-intro">▶ Ver la intro completa</button>
    </div>
    <div class="panel">
      <h3>Cómo jugar</h3>
      <p class="small">Apoyá el celu a unos 2 metros, a la altura del pecho, y hacé sombra de boxeo. Cada golpe que detecta la cámara le pega al jefe.</p>
      <p class="small">Cuando escuches <b>"Agachate"</b>, hacé una sentadilla. Cuando escuches <b>"Guardia"</b>, subí las dos manos a la cara. Si esquivás o bloqueás, tu daño sube por 3 segundos.</p>
      <p class="small">En el <b>🥊 Ring de sombras</b> peleás contra boxeadores rivales, uno por día. Con la guardia arriba tus golpes pegan poco: esperá a que se abra (dice <b>¡ABIERTO!</b>) o esquivá y contraatacá. Cuando escuches <b>"Izquierda"</b> o <b>"Derecha"</b>, mové la cabeza y el torso para ese lado sin mover los pies; <b>"Abajo"</b> es agacharte y <b>"Guardia"</b> es cubrirte. Si no hay nocaut, deciden los jueces. En la compu: A y D para esquivar.</p>
      <p class="small">En los <b>portales</b> peleás contra 10 monstruos y después el jefe. Tus stats deciden cuánto pegás y cuánto te pegan: un monstruo de tu nivel es parejo, uno 10 niveles más bajo cae enseguida. Si matás al jefe antes de tiempo, seguí pegando: cada monstruo extra es botín.</p>
      <p class="small"><b>Habilidades</b>: el Golpe cargado se activa manteniendo la guardia 1,5 s, y la Furia haciendo 2 sentadillas seguidas cuando no te atacan. En la compu: C y F.</p>
      <p class="small"><b>Sin tocar el celu</b>: levantá las dos manos arriba de la cabeza 1 segundo para empezar la pelea, pausarla y seguir, saltear el descanso o terminar una serie de fuerza con cámara. En la compu: P pausa.</p>
      <p class="small"><b>Evaluación del Gremio</b>: cuando tus stats llegan al rango siguiente, quedás "listo para ascender". Para subir de letra aprobá 2 de 3 pruebas con la cámara (golpes, flexiones y sentadilla en la pared). Un intento por día, antes de pelear.</p>
      <p class="small">👊 No trabes el codo: golpeá y volvé rápido a la guardia.</p>
      <p class="small">En la <b>Ráfaga</b> tu daño se duplica: golpeá lo más rápido que puedas durante 8 segundos.</p>
      <p class="small">Si la cámara cuenta golpes de más o de menos, ajustá la sensibilidad. En la computadora, el modo prueba usa J/K para golpear, S para agacharte y G para la guardia.</p>
    </div>
    <div class="panel">
      <h3>Entrenador de técnica</h3>
      <p class="small muted">El juego analiza tus números solo, gratis. Si querés que además la IA de Google redacte los consejos, creá una clave gratis en <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">Google AI Studio</a> y pegala acá. Se guarda solo en este celu (no va en la copia de la partida). Solo se mandan números, nunca video ni fotos; en el plan gratis Google puede usarlos para mejorar sus modelos.</p>
      <div class="field"><span>Clave de Gemini</span><input type="password" id="set-gemini" placeholder="${Tech.getKey() ? '•••••• guardada' : 'Pegá tu clave'}" autocomplete="off"></div>
      ${Tech.getKey() ? '<button class="btn ghost" id="btn-gemini-del">Borrar clave</button>' : ''}
    </div>
    <div class="panel">
      <h3>Datos</h3>
      <p class="small muted">Tu progreso se guarda en este navegador. Las fotos del físico también, y se borran aparte desde Cazador → Físico.</p>
      <p class="small muted">Guardá una copia para no perder nada si cambiás de celu o se borra el navegador. La copia no incluye las fotos del físico.</p>
      <div class="grid2" style="margin-bottom:10px">
        <button class="btn" id="btn-backup">💾 Guardar copia</button>
        <button class="btn" id="btn-restore">📂 Recuperar copia</button>
      </div>
      <input type="file" id="restore-file" accept=".json,application/json" class="hidden">
      <button class="btn" id="btn-reset" style="border-color:var(--red);color:var(--red)">Borrar todo el progreso</button>
    </div>
  `;
  const bind = (id, fn) => $(id).addEventListener('change', (e) => { fn(e.target); S.save(); configureAudio({ sound: st.settings.sound, voice: st.settings.voice }); });
  bind('#set-name', (el) => { st.name = el.value.trim() || 'Cazador'; });
  bind('#set-rounds', (el) => { s.rounds = Number(el.value); });
  bind('#set-roundSec', (el) => { s.roundSec = Number(el.value); });
  bind('#set-restSec', (el) => { s.restSec = Number(el.value); });
  bind('#set-sens', (el) => { s.sensitivity = Number(el.value); });
  bind('#set-voice', (el) => { s.voice = el.checked; });
  bind('#set-graphics', (el) => { s.graphics = el.value; applyGfx(); });
  bind('#set-sound', (el) => { s.sound = el.checked; });
  bind('#set-test', (el) => { s.testMode = el.checked; });
  bind('#set-ghost', (el) => { s.ghost = el.checked; });
  bind('#set-intro', (el) => { s.intro = el.value; });
  bind('#set-cine', (el) => { s.cinematics = el.checked; });
  $('#btn-intro').addEventListener('click', () => playOpening(true));
  const syncMusic = () => {
    music.configure({ enabled: s.music, volume: s.musicVol });
    if (s.musicStyle !== 'auto') music.setStyle(s.musicStyle);
    const cs = music.currentStyle();
    $('#music-desc').textContent = `${s.musicStyle === 'auto' ? 'Cambia en cada pelea. Ahora: ' : ''}${cs.name}: ${cs.desc}.`;
    ensureMusic();
  };
  bind('#set-music', (el) => { s.music = el.checked; });
  bind('#set-musicVol', (el) => { s.musicVol = Number(el.value); });
  bind('#set-musicStyle', (el) => { s.musicStyle = el.value; });
  bind('#set-menuMusic', (el) => { s.menuMusic = el.checked; });
  ['#set-music', '#set-musicVol', '#set-musicStyle', '#set-menuMusic'].forEach((id) => $(id).addEventListener('change', syncMusic));
  $('#set-musicVol').addEventListener('input', (e) => music.configure({ volume: Number(e.target.value) }));
  $('#btn-music-test').addEventListener('click', (e) => {
    unlock();
    musicPreview = !musicPreview;
    if (musicPreview) {
      if (!s.music) { s.music = true; $('#set-music').checked = true; S.save(); music.configure({ enabled: true }); }
      music.setMood('fight');
      music.start();
    } else {
      music.setMood('menu');
    }
    e.target.textContent = musicPreview ? '⏹ Parar prueba' : '▶ Escuchar cómo suena en la pelea';
    ensureMusic();
  });
  syncMusic();
  $('#set-gemini').addEventListener('change', (e) => { if (e.target.value.trim()) { Tech.setKey(e.target.value); toast('Clave guardada en este celu', 2000); renderSettings(); } });
  $('#btn-gemini-del')?.addEventListener('click', () => { Tech.setKey(''); toast('Clave borrada'); renderSettings(); });
  $('#btn-backup').addEventListener('click', () => {
    S.save();
    const blob = new Blob([JSON.stringify({ juego: 'portales', version: 1, fecha: new Date().toISOString(), partida: st }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `portales-copia-${S.dayKey()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast('💾 Copia descargada. Guardala en Drive o mandátela por mail.', 3000);
  });
  $('#btn-restore').addEventListener('click', () => $('#restore-file').click());
  $('#restore-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    let data;
    try { data = JSON.parse(await file.text()); } catch { return toast('Ese archivo no es una copia de Portales.', 3000); }
    const save = data?.juego === 'portales' ? data.partida : null;
    if (!save || typeof save !== 'object' || !save.stats || !save.settings) return toast('Ese archivo no es una copia de Portales.', 3000);
    const lvl = (x) => S.statLevel(x || 0);
    const info = `Cazador ${save.name || ''}: fuerza ${lvl(save.stats.fuerza)}, resistencia ${lvl(save.stats.resistencia)}, velocidad ${lvl(save.stats.velocidad)} (copia del ${String(data.fecha || '').slice(0, 10)}).`;
    if (!confirm(`¿Recuperar esta copia? Reemplaza todo tu progreso actual.\n\n${info}`)) return;
    st = S.importState(save);
    prepareState();
    toast('📂 Progreso recuperado', 2500);
    showTab('inicio');
  });
  $('#btn-reset').addEventListener('click', () => {
    if (!confirm('¿Seguro? Se borra todo tu progreso.')) return;
    st = S.reset();
    prepareState();
    toast('Progreso borrado');
    showTab('inicio');
  });
}

// Los números de los resultados suben de 0 a su valor, como en los juegos.
function countUp(sel) {
  document.querySelectorAll(sel).forEach((el, i) => {
    const m = el.textContent.match(/^(\D*)([\d.,]+)(\D*)$/);
    if (!m) return;
    const dec = /^\d+[.,]\d$/.test(m[2]);
    const sep = dec ? m[2][m[2].length - 2] : '';
    const target = dec ? Number(m[2].replace(',', '.')) : Number(m[2].replace(/[.,]/g, ''));
    if (!target) return;
    const t0 = performance.now() + 250 + i * 90;
    const fmt = (v) => m[1] + (dec ? v.toFixed(1).replace('.', sep) : S.fmt(Math.round(v))) + m[3];
    el.textContent = fmt(0);
    const step = (now) => {
      const k = Math.min(1, Math.max(0, (now - t0) / 700));
      el.textContent = fmt(target * (1 - (1 - k) ** 3));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

// Daño fantasma: un tramo claro que se queda atrás y se vacía lento después del golpe.
let hudLastHp = null;
function ghostBar(el, pct, enemy) {
  const g = el._g ||= { pct, enemy, holdUntil: 0 };
  const now = performance.now();
  if (enemy !== g.enemy || pct > g.pct) { g.enemy = enemy; g.pct = pct; g.holdUntil = 0; } // enemigo nuevo: se llena de una
  else if (pct < g.pct) {
    if (!g.holdUntil) g.holdUntil = now + 350;
    if (now > g.holdUntil) g.pct = Math.max(pct, g.pct - (g.pct - pct) * 0.08 - 0.15);
  } else g.holdUntil = 0;
  if (Math.abs(g.pct - pct) < 0.2) { g.pct = pct; g.holdUntil = 0; }
  el.style.width = `${g.pct}%`;
}

// ---------- Arranque ----------
Notice.setGate(() => !fight && $('#results').classList.contains('hidden') && !Cine.isPlaying());
iconize($('#nav'));
// Cualquier parte que se redibuje sola (pestañas de Cazador, contadores) también recibe los íconos.
for (const el of [$('#tabs'), $('#results-inner')]) {
  let pend = false;
  new MutationObserver(() => { if (pend) return; pend = true; queueMicrotask(() => { pend = false; iconize(el); }); }).observe(el, { childList: true, subtree: true });
}
checkWeekReward();
render();

// Cinemática de apertura: completa la primera vez, después una versión corta con el título.
async function playOpening(forceFull = false) {
  const mode = forceFull ? 'full' : st.settings.intro;
  if (mode === 'off') return;
  const full = mode === 'full' || (mode === 'auto' && !st.introSeen);
  music.stop();
  await Cine.opening({ name: st.name, short: !full });
  if (full && !st.introSeen) { st.introSeen = true; S.save(); }
  ensureMusic();
}
playOpening();
// Si el juego queda abierto al cambiar de día o de semana, se actualiza solo.
let shownDay = S.dayKey();
function checkNewDay() {
  if (fight || S.dayKey() === shownDay) return false;
  shownDay = S.dayKey();
  S.rollDay();
  checkWeekReward();
  S.save();
  render();
  return true;
}
setInterval(() => {
  if (checkNewDay()) return;
  if (currentTab === 'inicio' && !fight) {
    const before = st.base.raid?.state;
    econTick();
    if (st.base.raid?.state !== before) { S.save(); return render(); }
    updateRaidCountdown();
    document.querySelectorAll('[data-ring-cd]').forEach((el) => { el.textContent = S.fmtDuration(S.msToMidnight()); });
    const cd = $('#cd');
    if (cd) {
      const ms = S.msToMidnight();
      cd.textContent = S.fmtDuration(ms);
      if (ms < 1500) setTimeout(render, 2000);
    }
  }
}, 1000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) music.stop(); else ensureMusic();
  if (!document.hidden && !fight && !checkNewDay()) render();
});
