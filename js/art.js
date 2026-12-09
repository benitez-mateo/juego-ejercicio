// Arte opcional (imágenes hechas con ChatGPT). Si una imagen no existe, el juego dibuja la figura de siempre.
// Para sumar una imagen: copiala en assets/arte/<carpeta>/<nombre>.webp|png y anotala en assets/arte/manifest.json.

export const slug = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

let manifest = {};
try {
  const r = await fetch('assets/arte/manifest.json', { cache: 'no-cache' });
  if (r.ok) manifest = await r.json();
} catch { /* sin arte: se usan las figuras */ }

// Devuelve la ruta de la imagen o '' si no hay.
export function artUrl(folder, name) {
  const file = manifest[folder]?.[slug(name)];
  return file ? `assets/arte/${folder}/${file}` : '';
}

const cache = new Map();
// Devuelve la imagen ya cargada, o null mientras carga o si no existe.
export function artImage(folder, name) {
  const url = artUrl(folder, name);
  if (!url) return null;
  let img = cache.get(url);
  if (!img) { img = new Image(); img.src = url; cache.set(url, img); }
  return img.complete && img.naturalWidth ? img : null;
}

// Precarga las imágenes de una pelea para que no aparezcan de golpe.
export function preload(list) { list.forEach(([f, n]) => artImage(f, n)); }

// Precarga todas las imágenes de una carpeta (por ejemplo, todos los monstruos).
export function preloadFolder(folder) {
  Object.values(manifest[folder] || {}).forEach((file) => {
    const url = `assets/arte/${folder}/${file}`;
    if (!cache.has(url)) { const img = new Image(); img.src = url; cache.set(url, img); }
  });
}

// Retrato del cazador según el rango: E, D, C, B, A y S tienen su imagen; arriba de S se usa la de S con aura.
const PORTRAITS = ['e', 'd', 'c', 'b', 'a', 's'];
export function hunterPortrait(rank) {
  for (let i = Math.min(rank.index ?? 0, 5); i >= 0; i--) {
    const url = artUrl('inicio', 'cazador-' + PORTRAITS[i]);
    if (url) return url;
  }
  return artUrl('inicio', 'cazador');
}

// Capas del retrato: imagen + aura que crece sola por encima de S.
export function heroLayers(rank) {
  const url = hunterPortrait(rank);
  if (!url) return '';
  const over = Math.max(0, (rank.index ?? 0) - 4); // S = 1, SS = 2, ...
  return `<div class="hero-img" style="background-image:url(${url})"></div>${over ? `<div class="hero-aura" style="--ov:${over};--rc:${rank.color}"></div>` : ''}`;
}
