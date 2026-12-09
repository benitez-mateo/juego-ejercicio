// Fotos de progreso físico. Se guardan SOLO en este navegador (IndexedDB): nunca se suben a ningún lado.
import { dayKey } from './state.js';

const DB = 'portales-fotos';
const STORE = 'fotos';
const POSES = { frente: 'Frente', perfil: 'Perfil', espalda: 'Espalda' };
const WEEK = 7 * 864e5;
const REWARD = 20; // 💎 por la primera foto de cada semana

// ---------- IndexedDB ----------
let dbp = null;
function db() {
  if (!dbp) {
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  return dbp;
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(STORE, mode);
    const out = fn(t.objectStore(STORE));
    t.oncomplete = () => res(out?.result);
    t.onerror = () => rej(t.error);
  });
}
const allPhotos = async () => (await tx('readonly', (s) => s.getAll()) || []).sort((a, b) => a.t - b.t);
const putPhoto = (p) => tx('readwrite', (s) => s.put(p));
const delPhoto = (id) => tx('readwrite', (s) => s.delete(id));
const clearPhotos = () => tx('readwrite', (s) => s.clear());

// Las URL de las imágenes se crean una vez por foto y se reutilizan.
const urls = new Map();
function url(p, thumb) {
  const k = p.id + (thumb ? 't' : '');
  if (!urls.has(k)) urls.set(k, URL.createObjectURL(thumb ? p.thumb : p.blob));
  return urls.get(k);
}
function forget(id) {
  for (const k of [id, id + 't']) { if (urls.has(k)) { URL.revokeObjectURL(urls.get(k)); urls.delete(k); } }
}

const fmtDate = (t) => new Date(t).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' });
const kg = (w) => `${String(w).replace('.', ',')} kg`;
function weightDiff(a, b) {
  const d = Math.round((b - a) * 10) / 10;
  return d === 0 ? 'mismo peso' : `${d > 0 ? '+' : ''}${kg(d)}`;
}
function between(a, b) {
  const d = Math.round((b - a) / 864e5);
  if (d < 1) return 'el mismo día';
  if (d < 14) return `${d} día${d === 1 ? '' : 's'}`;
  if (d < 70) return `${Math.round(d / 7)} semanas`;
  return `${Math.round(d / 30.4)} meses`;
}

// ---------- Vista "Físico" en la pestaña Cazador ----------
let pose = 'frente';
let cmp = { a: null, b: null, n: 0 };

export async function renderPhotos(el, ctx) {
  ctx.st.photos ||= { lastReward: 0, timer: 10, ghost: true };
  el.innerHTML = '<div class="panel"><p class="small muted" style="margin:0">Cargando fotos…</p></div>';
  let photos = [];
  try { photos = await allPhotos(); } catch (e) {
    el.innerHTML = `<div class="panel"><p class="small">Este navegador no deja guardar fotos (${ctx.esc(e?.message || e)}). Si estás en modo incógnito, abrí el juego en una pestaña normal.</p></div>`;
    return;
  }
  const last = photos[photos.length - 1];
  const daysSince = last ? Math.floor((Date.now() - last.t) / 864e5) : null;
  const ofPose = photos.filter((p) => p.pose === pose);
  if (!ofPose.find((p) => p.id === cmp.a)) cmp.a = ofPose[0]?.id ?? null;
  // Con una foto nueva, "Ahora" pasa a ser la última.
  if (!ofPose.find((p) => p.id === cmp.b) || cmp.n !== photos.length) cmp.b = ofPose[ofPose.length - 1]?.id ?? null;
  cmp.n = photos.length;
  const A = ofPose.find((p) => p.id === cmp.a);
  const B = ofPose.find((p) => p.id === cmp.b);
  const rewardReady = Date.now() - (ctx.st.photos.lastReward || 0) >= WEEK;
  const opts = (cur) => ofPose.map((p) => `<option value="${p.id}" ${p.id === cur ? 'selected' : ''}>${fmtDate(p.t)}${p.weight ? ` · ${kg(p.weight)}` : ''}</option>`).join('');

  el.innerHTML = `
    <div class="panel">
      <div class="row"><h3 style="margin:0">📸 Registro de físico</h3>${rewardReady ? `<span class="pill gold">+${REWARD} 💎</span>` : ''}</div>
      <p class="small" style="margin-bottom:6px">🔒 Las fotos se guardan <b>solo en este teléfono</b>. No se suben a internet ni las ve nadie más. Si borrás los datos del navegador se pierden, así que de vez en cuando bajá las que quieras guardar.</p>
      <p class="small muted" style="margin-top:0">${last
        ? (daysSince >= 7 ? `Tu última foto fue hace ${daysSince} días. ¡Toca una nueva!` : `Última foto ${daysSince === 0 ? 'hoy' : `hace ${daysSince} día${daysSince === 1 ? '' : 's'}`}. La próxima en ${7 - daysSince} día${7 - daysSince === 1 ? '' : 's'}.`)
        : 'Sacá tu primera foto: es el "antes" contra el que te vas a comparar.'}
        Una por semana alcanza: mismo lugar, misma luz y a la misma hora (mejor a la mañana).</p>
      <button class="btn primary" data-shoot>Sacar foto</button>
    </div>
    <div class="panel">
      <h3>Antes y ahora</h3>
      <div class="seg">${Object.entries(POSES).map(([k, n]) => `<button data-pose="${k}" class="${pose === k ? 'active' : ''}">${n} (${photos.filter((p) => p.pose === k).length})</button>`).join('')}</div>
      ${ofPose.length < 2
        ? `<p class="small muted" style="margin:0">${ofPose.length ? 'Con una foto más de ' : 'Sacá dos fotos de '}${POSES[pose].toLowerCase()} vas a poder compararlas deslizando el dedo.</p>`
        : `<div class="ph-pick">
            <label>Antes<select data-cmp="a">${opts(cmp.a)}</select></label>
            <label>Ahora<select data-cmp="b">${opts(cmp.b)}</select></label>
          </div>
          <div class="ph-compare" style="--cut:50%">
            <img src="${url(A)}" alt="Antes">
            <img src="${url(B)}" alt="Ahora" class="top">
            <i class="ph-line"></i>
            <span class="ph-tag l">ANTES</span><span class="ph-tag r">AHORA</span>
          </div>
          <input type="range" class="ph-slider" min="0" max="100" value="50" aria-label="Deslizá para comparar">
          <p class="small muted" style="margin-bottom:0">${between(A.t, B.t)} entre las dos fotos${A.weight && B.weight ? ` · ${weightDiff(A.weight, B.weight)}` : ''}.</p>`}
    </div>
    <div class="panel">
      <h3>Todas las fotos (${photos.length})</h3>
      ${photos.length ? `<div class="ph-grid">${[...photos].reverse().map((p) => `<button data-open="${p.id}"><img src="${url(p, true)}" alt=""><small>${fmtDate(p.t)} · ${POSES[p.pose]}</small></button>`).join('')}</div>` : '<p class="small muted" style="margin:0">Todavía no hay fotos.</p>'}
      ${photos.length ? '<button class="btn ghost" data-wipe style="margin-top:10px">Borrar todas las fotos</button>' : ''}
    </div>
  `;
  const redo = () => renderPhotos(el, ctx);
  el.querySelector('[data-shoot]').addEventListener('click', () => { ctx.unlock(); openCamera(ctx, photos, redo); });
  el.querySelectorAll('[data-pose]').forEach((b) => b.addEventListener('click', () => { pose = b.dataset.pose; ctx.sfx.click(); redo(); }));
  el.querySelectorAll('[data-cmp]').forEach((s) => s.addEventListener('change', () => { cmp[s.dataset.cmp] = s.value; redo(); }));
  const box = el.querySelector('.ph-compare');
  const slider = el.querySelector('.ph-slider');
  if (box) {
    const set = (v) => { box.style.setProperty('--cut', `${v}%`); slider.value = v; };
    slider.addEventListener('input', () => set(slider.value));
    const drag = (e) => { const r = box.getBoundingClientRect(); set(Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100))); };
    box.addEventListener('pointerdown', (e) => { box.setPointerCapture(e.pointerId); drag(e); });
    box.addEventListener('pointermove', (e) => { if (e.buttons) drag(e); });
  }
  el.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => openViewer(ctx, photos.find((p) => p.id === b.dataset.open), redo)));
  el.querySelector('[data-wipe]')?.addEventListener('click', async () => {
    if (!confirm(`¿Borrar las ${photos.length} fotos de este teléfono? No se pueden recuperar.`)) return;
    await clearPhotos();
    photos.forEach((p) => forget(p.id));
    ctx.toast('Fotos borradas');
    redo();
  });
}

// ---------- Ver una foto ----------
function openViewer(ctx, p, onDone) {
  const ov = overlay(`
    <div class="setup-inner">
      <button class="close" data-x aria-label="Cerrar">✕</button>
      <h2>${POSES[p.pose]}</h2>
      <p class="muted small">${fmtDate(p.t)}${p.weight ? ` · ${kg(p.weight)}` : ''}</p>
      <img class="ph-full" src="${url(p)}" alt="Foto del ${fmtDate(p.t)}">
      <button class="btn primary" data-dl>Guardar en el teléfono</button>
      <button class="btn ghost" data-del style="color:var(--red)">Borrar foto</button>
    </div>`);
  ov.querySelector('[data-x]').addEventListener('click', () => ov.remove());
  ov.querySelector('[data-dl]').addEventListener('click', () => exportPhoto(p));
  ov.querySelector('[data-del]').addEventListener('click', async () => {
    if (!confirm('¿Borrar esta foto?')) return;
    await delPhoto(p.id);
    forget(p.id);
    ov.remove();
    onDone();
  });
}

// En el celu abre "Compartir" (Guardar imagen, Drive, etc.); en la compu la descarga.
async function exportPhoto(p) {
  const name = `portales-${dayKey(new Date(p.t))}-${p.pose}.jpg`;
  const file = new File([p.blob], name, { type: 'image/jpeg' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = url(p);
  a.download = name;
  a.click();
}

function overlay(html) {
  const ov = document.createElement('section');
  ov.className = 'overlay';
  ov.innerHTML = html;
  document.getElementById('app').appendChild(ov);
  return ov;
}

// ---------- Cámara ----------
function openCamera(ctx, photos, onDone) {
  const cfg = ctx.st.photos;
  let facing = 'user';
  let stream = null;
  let shot = null; // { blob, thumb, w, h }
  let countdown = null;
  const lastWeight = [...photos].reverse().find((p) => p.weight)?.weight || '';
  const ghostOf = (k) => [...photos].reverse().find((p) => p.pose === k);

  const ov = overlay(`
    <div class="setup-inner">
      <button class="close" data-x aria-label="Cerrar">✕</button>
      <h2>Foto de progreso</h2>
      <p class="muted small">🔒 Se guarda solo en este teléfono.</p>
      <div class="seg" data-poses>${Object.entries(POSES).map(([k, n]) => `<button data-p="${k}" class="${pose === k ? 'active' : ''}">${n}</button>`).join('')}</div>
      <div class="cam-wrap big ph-cam">
        <video playsinline muted></video>
        <img class="ph-ghost" alt="">
        <img class="ph-shot hidden" alt="Foto recién sacada">
        <div class="ph-count hidden"></div>
        <div class="cam-msg" data-msg>Pidiendo permiso para la cámara…</div>
      </div>
      <div data-live>
        <div class="ph-tools">
          <button class="mini" data-flip>🔄 Girar cámara</button>
          <button class="mini" data-timer></button>
          <button class="mini" data-ghost></button>
        </div>
        <button class="btn primary" data-snap disabled>📸 Sacar</button>
        <p class="small muted">Tip: apoyá el celu a la altura del pecho, a 2 o 3 metros, con el temporizador. La foto anterior se ve transparente para que te pares en el mismo lugar.</p>
      </div>
      <div data-review class="hidden">
        <div class="field"><span>Peso (opcional)</span><input type="number" inputmode="decimal" step="0.1" min="30" max="200" placeholder="kg" value="${lastWeight}" data-weight style="max-width:35%"></div>
        <button class="btn primary" data-save>Guardar foto</button>
        <button class="btn ghost" data-retry>Repetir</button>
      </div>
    </div>`);
  const $ = (s) => ov.querySelector(s);
  const video = $('video');
  const ghost = $('.ph-ghost');
  const msg = $('[data-msg]');

  const syncTools = () => {
    $('[data-timer]').textContent = cfg.timer ? `⏱ ${cfg.timer} s` : '⏱ Sin temporizador';
    $('[data-ghost]').textContent = cfg.ghost ? '👻 Guía: sí' : '👻 Guía: no';
    const g = ghostOf(pose);
    ghost.classList.toggle('hidden', !cfg.ghost || !g || !!shot);
    if (g) ghost.src = url(g);
    video.classList.toggle('mirror', facing === 'user');
  };

  async function start() {
    stop();
    msg.classList.remove('hidden');
    msg.textContent = 'Pidiendo permiso para la cámara…';
    $('[data-snap]').disabled = true;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Este navegador no permite usar la cámara. Probá con Chrome y que la página sea https.');
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1920 } },
        audio: false,
      });
      video.srcObject = stream;
      await video.play();
      msg.classList.add('hidden');
      $('[data-snap]').disabled = false;
    } catch (e) {
      msg.textContent = e?.name === 'NotAllowedError'
        ? 'No diste permiso para la cámara. Activalo en la configuración del navegador.'
        : `No se pudo iniciar la cámara: ${e.message || e}`;
    }
    syncTools();
  }
  function stop() { stream?.getTracks().forEach((t) => t.stop()); stream = null; }
  function close() { clearInterval(countdown); stop(); ov.remove(); }

  // Recorta al mismo formato 3:4 que se ve en pantalla.
  async function capture() {
    const vw = video.videoWidth, vh = video.videoHeight;
    if (!vw) return;
    let sw = vw, sh = vh;
    if (vw / vh > 3 / 4) sw = Math.round(vh * 3 / 4); else sh = Math.round(vw * 4 / 3);
    const sx = (vw - sw) / 2, sy = (vh - sh) / 2;
    const draw = (w) => {
      const c = document.createElement('canvas');
      c.width = w; c.height = Math.round(w * 4 / 3);
      const g = c.getContext('2d');
      if (facing === 'user') { g.translate(c.width, 0); g.scale(-1, 1); } // igual que un espejo, como te viste
      g.drawImage(video, sx, sy, sw, sh, 0, 0, c.width, c.height);
      return new Promise((r) => c.toBlob(r, 'image/jpeg', w > 400 ? 0.88 : 0.75));
    };
    const w = Math.min(sw, 1200);
    shot = { blob: await draw(w), thumb: await draw(240), w, h: Math.round(w * 4 / 3) };
    ctx.sfx.coin();
    const img = $('.ph-shot');
    img.src = URL.createObjectURL(shot.blob);
    img.classList.remove('hidden');
    $('[data-live]').classList.add('hidden');
    $('[data-review]').classList.remove('hidden');
    syncTools();
  }

  function retry() {
    URL.revokeObjectURL($('.ph-shot').src);
    shot = null;
    $('.ph-shot').classList.add('hidden');
    $('[data-live]').classList.remove('hidden');
    $('[data-review]').classList.add('hidden');
    syncTools();
  }

  $('[data-x]').addEventListener('click', close);
  ov.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => {
    pose = b.dataset.p;
    ov.querySelectorAll('[data-p]').forEach((x) => x.classList.toggle('active', x === b));
    syncTools();
  }));
  $('[data-flip]').addEventListener('click', () => { facing = facing === 'user' ? 'environment' : 'user'; start(); });
  $('[data-timer]').addEventListener('click', () => { cfg.timer = { 0: 5, 5: 10, 10: 0 }[cfg.timer] ?? 10; ctx.save(); syncTools(); });
  $('[data-ghost]').addEventListener('click', () => { cfg.ghost = !cfg.ghost; ctx.save(); syncTools(); });
  $('[data-snap]').addEventListener('click', () => {
    if (countdown) return;
    if (!cfg.timer) return capture();
    const el = $('.ph-count');
    let n = cfg.timer;
    el.textContent = n;
    el.classList.remove('hidden');
    ctx.sfx.click();
    countdown = setInterval(() => {
      n -= 1;
      if (n > 0) { el.textContent = n; ctx.sfx.click(); return; }
      clearInterval(countdown);
      countdown = null;
      el.classList.add('hidden');
      capture();
    }, 1000);
  });
  $('[data-retry]').addEventListener('click', retry);
  $('[data-save]').addEventListener('click', async () => {
    const w = parseFloat(String($('[data-weight]').value).replace(',', '.'));
    const p = { id: `${Date.now()}`, t: Date.now(), pose, blob: shot.blob, thumb: shot.thumb, w: shot.w, h: shot.h, weight: w > 0 ? Math.round(w * 10) / 10 : null };
    try {
      await putPhoto(p);
    } catch (e) {
      return ctx.toast(`No se pudo guardar: ${e?.message || e}`, 3500);
    }
    navigator.storage?.persist?.().catch(() => {}); // pide que el navegador no la borre solo
    URL.revokeObjectURL($('.ph-shot').src);
    if (Date.now() - (cfg.lastReward || 0) >= WEEK) {
      cfg.lastReward = Date.now();
      ctx.base.res.cristales += REWARD;
      ctx.toast(`📸 Foto guardada · +${REWARD} 💎 por el registro semanal`, 3000);
    } else {
      ctx.toast('📸 Foto guardada en este teléfono');
    }
    ctx.save();
    close();
    onDone();
  });

  syncTools();
  start();
}
