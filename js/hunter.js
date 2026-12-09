// Pestaña "Cazador": stats, poder de combate, equipo, habilidades, gráfico de progreso y fotos del físico.
import * as P from './progression.js';
import { dayKey, statProgress } from './state.js';
import { renderPhotos } from './photos.js';
import { heroLayers } from './art.js';

let view = 'resumen';
let chartRange = 28;

export function renderHunter(el, ctx) {
  const { st } = ctx;
  const rank = P.hunterRank(st);
  const hl = P.hunterLevel(st);
  const pts = P.skillPoints(st);
  el.innerHTML = `
    <div class="header${heroLayers(rank) ? ' hero small-hero' : ''}">
      ${heroLayers(rank)}
      <div><div class="logo">CAZADOR</div><div class="hunter-name">${ctx.esc(st.name)} · Rango ${rank.label} · Nivel ${hl.toFixed(1).replace('.', ',')}</div></div>
      <div class="rank-badge ${rank.short.length > 2 ? 'long' : ''}${rank.index >= 5 ? ' top' : ''}" data-r="${rank.id}" style="--rc:${rank.color};--ri:${rank.index}">${rank.short}</div>
    </div>
    <div class="seg">
      <button data-v="resumen" class="${view === 'resumen' ? 'active' : ''}">Progreso</button>
      <button data-v="equipo" class="${view === 'equipo' ? 'active' : ''}">Equipo</button>
      <button data-v="habilidades" class="${view === 'habilidades' ? 'active' : ''}">Habilidades${pts.free > 0 ? ` (${pts.free})` : ''}</button>
      <button data-v="fisico" class="${view === 'fisico' ? 'active' : ''}">Físico</button>
    </div>
    <div id="hunter-body"></div>
  `;
  el.querySelectorAll('[data-v]').forEach((b) => b.addEventListener('click', () => { view = b.dataset.v; renderHunter(el, ctx); }));
  const body = el.querySelector('#hunter-body');
  if (view === 'resumen') summary(body, ctx);
  if (view === 'equipo') gear(body, ctx);
  if (view === 'habilidades') skills(body, ctx);
  if (view === 'fisico') renderPhotos(body, ctx);
}

// ---------- Progreso ----------
function summary(el, ctx) {
  const { st, combat: c, fmt } = ctx;
  const L = P.statLevels(st);
  const row = (k, label, icon, what) => `
    <div class="stat">
      <div class="row"><span>${icon} ${label}</span><span class="lv">Nv ${L[k]}</span></div>
      <div class="bar"><i style="width:${(statProgress(st.stats[k]) * 100).toFixed(0)}%"></i></div>
      <div class="small muted" style="margin-top:3px">${what}</div>
    </div>`;
  el.innerHTML = `
    <div class="panel">
      <h3>Stats</h3>
      ${row('fuerza', 'FUERZA', '💪', 'Daño de cada golpe. Sube con sentadillas, esquivas y la misión de fuerza.')}
      ${row('resistencia', 'RESISTENCIA', '🛡️', 'Cuánto te pegan los monstruos. Sube con golpes y tiempo peleando.')}
      ${row('velocidad', 'VELOCIDAD', '⚡', 'Críticos y bonus de golpes rápidos. Sube con ráfagas y combos.')}
    </div>
    <div class="panel">
      <h3>Poder de combate</h3>
      <div class="combat-grid">
        <div><small>Daño/golpe</small><b>${fmt(c.atk)}</b></div>
        <div><small>Crítico</small><b>${Math.round(c.critChance * 100)}% x${c.critMult.toFixed(1)}</b></div>
        <div><small>Armadura</small><b>−${Math.round((1 - (1 - c.armor) * (1 - c.ironSkin)) * 100)}%</b></div>
      </div>
      <p class="small muted" style="margin-bottom:0">Contra un monstruo de tu nivel necesitás unos ${Math.ceil(P.monsterHp(Math.round(P.hunterLevel(st))) / c.atk)} golpes. Uno de nivel ${Math.max(1, Math.round(P.hunterLevel(st)) - 10)} cae con ${Math.max(1, Math.ceil(P.monsterHp(Math.max(1, Math.round(P.hunterLevel(st)) - 10)) / c.atk))}.</p>
    </div>
    <div class="panel">
      <h3>Tu progreso</h3>
      <div class="seg">
        ${[7, 28, 90].map((n) => `<button data-r="${n}" class="${chartRange === n ? 'active' : ''}">${n} días</button>`).join('')}
      </div>
      <div id="charts"></div>
      <div class="row small muted"><span>Récord: ${st.records.bestPps.toFixed(1)} golpes/seg</span><span>Total: ${fmt(st.records.totalPunches)} golpes</span></div>
    </div>
  `;
  el.insertAdjacentHTML('beforeend', guildPanel(st));
  el.querySelectorAll('[data-r]').forEach((b) => b.addEventListener('click', () => { chartRange = Number(b.dataset.r); summary(el, ctx); }));
  charts(el.querySelector('#charts'), st);
}

function lastDays(st, n) {
  const out = [];
  const now = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const k = dayKey(d);
    out.push({ k, label: `${d.getDate()}/${d.getMonth() + 1}`, ...(st.days[k] || {}) });
  }
  return out;
}

// Sin peleas todavía: una sola tarjeta con una curva de muestra y un botón para ir a pelear.
function emptyCharts(el) {
  el.innerHTML = `<div class="chart-empty">
    <svg viewBox="0 0 320 110" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="ce-f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4fc3ff" stop-opacity=".25"/><stop offset="1" stop-color="#4fc3ff" stop-opacity="0"/></linearGradient></defs>
      <path d="M0,95 C40,92 60,80 95,78 S150,60 185,55 S250,30 320,14 V110 H0 Z" fill="url(#ce-f)"/>
      <path class="ce-line" d="M0,95 C40,92 60,80 95,78 S150,60 185,55 S250,30 320,14" fill="none" stroke="#4fc3ff" stroke-width="2.5" stroke-dasharray="6 6" vector-effect="non-scaling-stroke"/>
      <circle cx="0" cy="95" r="5" fill="#ffe066"/>
    </svg>
    <b>Tu primera pelea empieza este gráfico</b>
    <p class="small muted">Acá vas a ver tus golpes por día, tu velocidad, los minutos peleando y tu nivel de cazador.</p>
    <button class="btn primary" id="ce-go">⚔️ Pelear ahora</button>
  </div>`;
  el.querySelector('#ce-go').addEventListener('click', () => {
    document.querySelector('#nav [data-tab="inicio"]')?.click();
    setTimeout(() => document.querySelector('.portal:not([disabled])')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
  });
}

// Un gráfico por medida (nunca dos escalas en el mismo). Tocá o pasá el dedo para ver el valor.
function charts(el, st) {
  const data = lastDays(st, chartRange);
  if (!Object.values(st.days || {}).some((d) => d.p > 0 || d.min > 0)) return emptyCharts(el);
  const defs = [
    { key: 'p', title: 'Golpes por día', kind: 'bar', fmt: (v) => `${Math.round(v)} golpes` },
    { key: 'v', title: 'Velocidad (mejor ráfaga)', kind: 'line', fmt: (v) => `${v.toFixed(1)} golpes/seg` },
    { key: 'min', title: 'Minutos peleando', kind: 'bar', fmt: (v) => `${v.toFixed(1)} min` },
    { key: 'lvl', title: 'Nivel de cazador', kind: 'line', fmt: (v) => `nivel ${v.toFixed(1)}`, carry: true },
  ];
  el.innerHTML = defs.map((d, i) => `<div class="chart" data-i="${i}"><div class="ttl">${d.title}<span data-last></span></div><svg viewBox="0 0 320 120" preserveAspectRatio="none" role="img" aria-label="${d.title}"></svg><div class="tip">&nbsp;</div></div>`).join('');
  defs.forEach((d, i) => {
    const box = el.querySelector(`[data-i="${i}"]`);
    let vals = data.map((x) => x[d.key] || 0);
    if (d.carry) { let last = 0; vals = vals.map((v) => (v ? (last = v) : last)); }
    const max = Math.max(...vals, d.key === 'v' ? 1 : 1e-9);
    const W = 320, H = 120, padB = 14, top = 10;
    const n = vals.length;
    const bw = W / n;
    const y = (v) => H - padB - (v / max) * (H - padB - top);
    let marks = '';
    if (d.kind === 'bar') {
      const w = Math.max(1, bw - 2); // 2px de separación entre barras
      vals.forEach((v, j) => {
        if (v <= 0) return;
        const x = j * bw + 1, yy = y(v), h = H - padB - yy;
        const r = Math.min(4, w / 2, h);
        marks += `<path d="M${x},${H - padB} V${yy + r} Q${x},${yy} ${x + r},${yy} H${x + w - r} Q${x + w},${yy} ${x + w},${yy + r} V${H - padB} Z" fill="#4fc3ff"/>`;
      });
    } else {
      const pts = vals.map((v, j) => (v > 0 ? `${j * bw + bw / 2},${y(v)}` : null));
      let path = '', pen = false;
      pts.forEach((p) => { if (!p) { pen = false; return; } path += (pen ? 'L' : 'M') + p; pen = true; });
      marks = `<path d="${path}" fill="none" stroke="#4fc3ff" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`;
      if (pts.filter(Boolean).length === 1) { const [px, py] = pts.find(Boolean).split(','); marks += `<circle cx="${px}" cy="${py}" r="4" fill="#4fc3ff"/>`; }
    }
    const axis = `<line x1="0" y1="${H - padB}" x2="${W}" y2="${H - padB}" stroke="rgba(255,255,255,.18)" stroke-width="1" vector-effect="non-scaling-stroke"/>
      <text x="2" y="${H - 2}" font-size="9" fill="#8f9bbf">${data[0].label}</text>
      <text x="${W - 2}" y="${H - 2}" font-size="9" fill="#8f9bbf" text-anchor="end">hoy</text>`;
    const svg = box.querySelector('svg');
    svg.innerHTML = axis + marks + `<rect x="0" y="0" width="${W}" height="${H}" fill="transparent"/>`;
    const lastV = [...vals].reverse().find((v) => v > 0);
    box.querySelector('[data-last]').textContent = lastV ? d.fmt(lastV) : 'sin datos aún';
    const tip = box.querySelector('.tip');
    const show = (e) => {
      const r = svg.getBoundingClientRect();
      const j = Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left) / r.width) * n)));
      tip.textContent = `${data[j].label}: ${vals[j] ? d.fmt(vals[j]) : 'sin entrenar'}`;
    };
    svg.addEventListener('pointermove', show);
    svg.addEventListener('pointerdown', show);
  });
}

// ---------- Equipo ----------
function gear(el, ctx) {
  const { st, base, fmt, esc } = ctx;
  const forja = base.lv.forja || 0;
  const eq = st.gear.equipped;
  const items = st.gear.items;
  const byId = (id) => items.find((x) => x.id === id);
  const craft = P.craftCost(Math.round(P.hunterLevel(st)));
  const canCraft = forja >= 1 && base.res.piezas >= craft.piezas && base.res.cristales >= craft.cristales;
  const sorted = [...items].sort((a, b) => (Object.values(eq).includes(b.id) - Object.values(eq).includes(a.id)) || a.slot.localeCompare(b.slot) || b.rarity - a.rarity || b.level - a.level);

  el.innerHTML = `
    <div class="panel">
      <h3>Equipado</h3>
      <div class="slots">
        ${Object.entries(P.SLOTS).map(([k, s]) => {
          const it = byId(eq[k]);
          return `<div class="slot" style="--rc:${it ? P.RARITIES[it.rarity].color : 'rgba(255,255,255,.15)'}">
            <div class="t">${s.icon} ${s.name}</div>
            ${it ? `<b>${esc(P.itemName(it))}${it.plus ? ` +${it.plus}` : ''}</b><small>Nv ${it.level} · ${P.itemDesc(it)}</small>` : `<small>${k === 'arma' ? 'Puño limpio' : 'Vacío'}</small>`}
          </div>`;
        }).join('')}
      </div>
    </div>
    <div class="panel">
      <h3>⚒️ Forja</h3>
      ${forja < 1
        ? '<p class="small muted" style="margin:0">Construí la Forja en tu base para fabricar y mejorar equipo. Mientras tanto, los monstruos y jefes sueltan objetos.</p>'
        : `<p class="small muted" style="margin-top:0">Forja nivel ${forja}: mejora hasta +${P.maxPlus(forja)}. Fabricar un objeto de tu nivel cuesta 🧩${fmt(craft.piezas)} y 💎${craft.cristales}.</p>
           <button class="btn" data-craft ${canCraft ? '' : 'disabled'}>Fabricar objeto al azar</button>`}
    </div>
    <div class="panel">
      <h3>Inventario (${items.length}/40)</h3>
      ${items.length ? '' : '<p class="small muted" style="margin:0">Todavía no tenés objetos. Los jefes siempre sueltan uno, y los monstruos a veces.</p>'}
      ${sorted.map((it) => {
        const on = eq[it.slot] === it.id;
        const cost = P.upgradeCost(it);
        const capped = it.plus >= P.maxPlus(forja);
        const can = forja >= 1 && !capped && base.res.piezas >= cost.piezas && base.res.aleacion >= cost.aleacion;
        const costTxt = forja < 1 ? 'Necesita forja' : capped ? 'Tope de la forja' : `🧩${fmt(cost.piezas)}${cost.aleacion ? ` 🔷${fmt(cost.aleacion)}` : ''}`;
        return `<div class="item ${on ? 'eq' : ''}" style="--rc:${P.RARITIES[it.rarity].color}">
          <div class="ic">${P.itemIcon(it)}</div>
          <div class="tx"><b>${esc(P.itemName(it))}${it.plus ? ` +${it.plus}` : ''}</b><small>${P.RARITIES[it.rarity].name} · Nv ${it.level}${on ? ' · Equipado' : ''}</small><small>${P.itemDesc(it)}</small></div>
          <div class="acts">
            <button data-eq="${it.id}">${on ? 'Quitar' : 'Equipar'}</button>
            <button data-up="${it.id}" ${can ? '' : 'disabled'} title="${costTxt}">Mejorar<br><small>${costTxt}</small></button>
            ${on ? '' : `<button data-sal="${it.id}">Desarmar<br><small>+🧩${P.salvageValue(it)}</small></button>`}
          </div>
        </div>`;
      }).join('')}
    </div>
  `;
  const redo = () => { ctx.save(); ctx.render(); };
  el.querySelector('[data-craft]')?.addEventListener('click', () => {
    if (!canCraft) return;
    base.res.piezas -= craft.piezas;
    base.res.cristales -= craft.cristales;
    const it = P.makeItem(P.hunterLevel(st), 0.12 * forja);
    ctx.addItems([it]);
    ctx.sfx.coin();
    ctx.toast(`⚒️ ${P.itemName(it)} (${P.RARITIES[it.rarity].name})`);
    redo();
  });
  el.querySelectorAll('[data-eq]').forEach((b) => b.addEventListener('click', () => {
    const it = byId(b.dataset.eq);
    if (eq[it.slot] === it.id) delete eq[it.slot]; else eq[it.slot] = it.id;
    ctx.sfx.click();
    redo();
  }));
  el.querySelectorAll('[data-up]').forEach((b) => b.addEventListener('click', () => {
    const it = byId(b.dataset.up);
    const cost = P.upgradeCost(it);
    if (base.res.piezas < cost.piezas || base.res.aleacion < cost.aleacion || it.plus >= P.maxPlus(forja)) return;
    base.res.piezas -= cost.piezas;
    base.res.aleacion -= cost.aleacion;
    it.plus += 1;
    ctx.sfx.coin();
    redo();
  }));
  el.querySelectorAll('[data-sal]').forEach((b) => b.addEventListener('click', () => {
    const it = byId(b.dataset.sal);
    if (it.rarity >= 2 && !confirm(`¿Desarmar ${P.itemName(it)} (${P.RARITIES[it.rarity].name})? No se puede deshacer.`)) return;
    base.res.piezas += P.salvageValue(it);
    st.gear.items = st.gear.items.filter((x) => x !== it);
    ctx.sfx.click();
    ctx.save();
    ctx.render();
  }));
}

// ---------- Habilidades ----------
function skills(el, ctx) {
  const { st } = ctx;
  const pts = P.skillPoints(st);
  el.innerHTML = `
    <div class="panel">
      <div class="row"><h3 style="margin:0">Puntos de habilidad</h3><span class="pill ${pts.free > 0 ? 'gold' : ''}">${pts.free} libres</span></div>
      <p class="small muted" style="margin-bottom:0">Ganás un punto cada vez que sube de nivel cualquiera de tus stats. Subir una habilidad del nivel N al N+1 cuesta N+1 puntos.</p>
    </div>
    <div class="panel">
      ${Object.entries(P.SKILLS).map(([id, s]) => {
        const l = st.skills[id] || 0;
        const cost = P.skillCost(l);
        const max = l >= P.SKILL_MAX;
        return `<div class="skill">
          <div class="ic">${s.icon}</div>
          <div class="tx"><b>${s.name}</b> <span class="muted small">${s.type} · Nv ${l}/${P.SKILL_MAX}</span>
            <small>${s.desc(Math.max(1, l))}</small>
            ${s.gesture ? `<small class="g">Gesto: ${s.gesture}</small>` : ''}
          </div>
          <button class="up" data-sk="${id}" ${max || pts.free < cost ? 'disabled' : ''}>${max ? 'Máx' : l ? `Subir<br>${cost} pts` : `Aprender<br>${cost} pt`}</button>
        </div>`;
      }).join('')}
    </div>
  `;
  el.querySelectorAll('[data-sk]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.sk;
    const l = st.skills[id] || 0;
    if (P.skillPoints(st).free < P.skillCost(l) || l >= P.SKILL_MAX) return;
    st.skills[id] = l + 1;
    ctx.sfx.coin();
    ctx.save();
    ctx.render();
  }));
}

// ---------- Evaluación del Gremio: rango oficial e historial mes a mes ----------
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
function guildPanel(st) {
  const rank = P.hunterRank(st);
  const official = P.RANK_TABLE[st.guild?.rank || 0];
  const hist = st.guild?.history || [];
  const byMonth = {};
  for (const h of hist) {
    const m = h.day.slice(0, 7);
    const b = (byMonth[m] ||= { golpes: 0, flex: 0, pared: 0, n: 0 });
    b.golpes = Math.max(b.golpes, h.golpes);
    b.flex = Math.max(b.flex, h.flex);
    b.pared = Math.max(b.pared, h.pared);
    b.n += 1;
  }
  const months = Object.keys(byMonth).sort().reverse().slice(0, 12);
  const label = (m) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;
  return `
    <div class="panel">
      <h3>🏛️ Gremio</h3>
      <div class="row small"><span>Rango oficial <b style="color:${official.color}">${official.id}</b> · +${Math.round((st.guild?.rank || 0) * 5)} % de daño</span>${rank.ready ? `<span class="pill gold">Listo para ${P.RANK_TABLE[rank.target].id}</span>` : ''}</div>
      ${rank.ready ? `<div class="small muted" style="margin-top:4px">Tus stats ya están en ${rank.potential.label}. Rendí la evaluación desde el Inicio para ascender.</div>` : '<div class="small muted" style="margin-top:4px">Cuando tus stats lleguen al rango siguiente, el Gremio te va a evaluar con la cámara.</div>'}
      ${months.length ? `
        <table class="guild-hist" style="margin-top:10px">
          <thead><tr><th>Mes (mejor marca)</th><th>👊 30 s</th><th>💪 60 s</th><th>🧱 pared</th></tr></thead>
          <tbody>${months.map((m) => `<tr><td>${label(m)}</td><td>${byMonth[m].golpes}</td><td>${byMonth[m].flex}</td><td>${byMonth[m].pared} s</td></tr>`).join('')}</tbody>
        </table>
        <div class="small muted" style="margin-top:6px">Intentos: ${hist.length} · aprobados: ${hist.filter((h) => h.passed).length}</div>` : ''}
    </div>`;
}
