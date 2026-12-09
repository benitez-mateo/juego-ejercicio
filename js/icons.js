// Íconos propios (SVG de línea con brillo) en lugar de emojis, para que se vean igual en todos los celulares.
// iconize(raíz) reemplaza los emojis conocidos dentro del texto de la pantalla.
const P = {
  casa: '<path d="M3 11 12 3l9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
  espada: '<path d="M14.5 3.5 20.5 3.5 20.5 9.5 9 21 3 15z"/><path d="m6 12 6 6M3 21l3-3"/>',
  fuerza: '<path d="M2 12h20"/><rect x="4" y="7" width="3" height="10" rx="1"/><rect x="17" y="7" width="3" height="10" rx="1"/><path d="M1.5 9.5v5M22.5 9.5v5"/>',
  fabrica: '<path d="M3 21V10l6 4V10l6 4V4h4v17z"/><path d="M7 17h2M12 17h2"/>',
  trofeo: '<path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/><path d="M12 14v4M8 21h8l-1-3H9z"/>',
  engranaje: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/><circle cx="12" cy="12" r="7"/>',
  escudo: '<path d="M12 2 4 5v6c0 5 3.5 9 8 11 4.5-2 8-6 8-11V5z"/><path d="m9 12 2 2 4-4"/>',
  rayo: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  ring: '<path d="M4 7v12M20 7v12"/><path d="M4 10h16M4 13.5h16M4 17h16"/><circle cx="12" cy="6" r="2.2"/>',
  tornillo: '<path d="M12 2l7 4v8l-7 4-7-4V6z"/><circle cx="12" cy="10" r="2.5"/><path d="M12 18v4"/>',
  pieza: '<path d="M4 8h4a2 2 0 1 1 4 0h4v4a2 2 0 1 1 0 4v4H4v-4a2 2 0 1 0 0-4z"/>',
  gema: '<path d="M6 3h12l4 6-10 12L2 9z"/><path d="M2 9h20M9 3 7.5 9 12 21l4.5-12L15 3"/>',
  aleacion: '<path d="M12 2 21 7v10l-9 5-9-5V7z"/><path d="M12 7 16.5 9.5v5L12 17l-4.5-2.5v-5z"/>',
  llama: '<path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 3 3 5 1-3 1-7 1-10z"/>',
  dron: '<rect x="8" y="10" width="8" height="5" rx="2"/><path d="M8 12H4M16 12h4M4 9v6M20 9v6M2.5 9h3M18.5 9h3"/><circle cx="12" cy="12.5" r="1"/>',
  caja: '<path d="M3 7 12 3l9 4v10l-9 4-9-4z"/><path d="m3 7 9 4 9-4M12 11v10"/>',
  torreta: '<path d="M6 21h12l-2-6H8z"/><rect x="8" y="9" width="8" height="6" rx="1.5"/><path d="M16 11h6"/><path d="M12 9V6"/>',
  muro: '<path d="M2 6h20v14H2z"/><path d="M2 10.5h20M2 15h20M8 6v4.5M16 6v4.5M5 10.5V15M12 10.5V15M19 10.5V15M8 15v5M16 15v5"/>',
  yunque: '<path d="M3 7h13a5 5 0 0 1-5 5H9v3h4v3H5v-3h4v-3H6A3 3 0 0 1 3 9z"/><path d="M4 21h16"/>',
  matraz: '<path d="M9 2h6M10 2v6L4 19a2 2 0 0 0 2 3h12a2 2 0 0 0 2-3L14 8V2"/><path d="M7 15h10"/>',
  lupa: '<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/><path d="M7.5 10a2.5 2.5 0 0 1 2.5-2.5"/>',
  nucleo: '<path d="M12 2 20 12 12 22 4 12z"/><path d="M12 7l4 5-4 5-4-5z"/>',
  puño: '<path d="M7 11V7a1.5 1.5 0 0 1 3 0v3M10 10V6a1.5 1.5 0 0 1 3 0v4M13 10V6.5a1.5 1.5 0 0 1 3 0V11M16 10a1.5 1.5 0 0 1 3 0v4a7 7 0 0 1-7 7h-1a6 6 0 0 1-6-6v-2a2 2 0 0 1 2-2h3"/>',
};

const MAP = {
  '🏠': 'casa', '🗡️': 'espada', '🗡': 'espada', '💪': 'fuerza', '🏭': 'fabrica', '🏆': 'trofeo', '⚙️': 'engranaje',
  '🛡️': 'escudo', '🛡': 'escudo', '⚡': 'rayo', '🥊': 'ring', '🔩': 'tornillo', '🧩': 'pieza', '💎': 'gema', '🔷': 'aleacion',
  '🔥': 'llama', '🛸': 'dron', '📦': 'caja', '🗼': 'torreta', '🧱': 'muro', '⚒️': 'yunque', '🧪': 'matraz', '🔬': 'lupa', '💠': 'nucleo',
};

export const svg = (name) => `<svg class="ico-svg ico-${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name]}</svg>`;

const SRC = (Object.keys(MAP).sort((a, b) => b.length - a.length).map((e) => e.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'));
const RE = new RegExp(SRC, 'g');
const TEST = new RegExp(SRC);

export function iconize(root) {
  if (!root) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (TEST.test(n.nodeValue) && !n.parentElement.closest('svg, input, textarea, option') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const n of nodes) {
    RE.lastIndex = 0;
    const span = document.createElement('span');
    span.innerHTML = n.nodeValue.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])).replace(RE, (e) => svg(MAP[e]));
    n.replaceWith(...span.childNodes);
  }
}
