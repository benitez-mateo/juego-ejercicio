// Avisos tipo "ventana del sistema": caja azul translúcida con texto que se escribe solo.
// Nunca aparecen en mitad de una pelea: se juntan y se muestran al final, cortos y salteables con un toque.
import { sfx } from './audio.js';

const queue = [];
let showing = false;
let canShow = () => true;

export function setGate(fn) { canShow = fn; }

export function notify(title, lines = [], color = '#4fc3ff') {
  queue.push({ title, lines: [].concat(lines), color });
}

export function flush() {
  if (showing || !queue.length) return;
  if (!canShow()) { setTimeout(flush, 600); return; }
  showing = true;
  const n = queue.shift();
  const el = document.createElement('div');
  el.className = 'sysnote';
  el.style.setProperty('--nc', n.color);
  el.innerHTML = `<div class="sysnote-box"><div class="sysnote-t"><span>◆</span> ${n.title}</div><div class="sysnote-l"></div><div class="sysnote-h">Tocá para seguir${queue.length ? ` · ${queue.length} más` : ''}</div></div>`;
  document.body.appendChild(el);
  const box = el.querySelector('.sysnote-l');
  const full = n.lines.map((l) => `<p>${l}</p>`).join('');
  const plain = n.lines.join('\n');
  let i = 0, done = false, timer = null, auto = null;
  const render = () => { box.innerHTML = plain.slice(0, i).split('\n').map((l) => `<p>${l}</p>`).join(''); };
  const finish = () => { done = true; clearInterval(timer); box.innerHTML = full; auto = setTimeout(close, 2600); };
  const close = () => {
    clearTimeout(auto); clearInterval(timer);
    el.classList.add('out');
    setTimeout(() => { el.remove(); showing = false; flush(); }, 220);
  };
  sfx.coin();
  timer = setInterval(() => {
    i += 1;
    if (i % 3 === 0) sfx.click();
    render();
    if (i >= plain.length) finish();
  }, 22);
  el.addEventListener('click', () => (done ? close() : finish()));
}
