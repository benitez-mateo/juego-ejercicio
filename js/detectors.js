// Detectores de movimiento a partir de los puntos del cuerpo de MediaPipe.
// Son funciones puras (sin cámara) para poder probarlas con datos inventados.
//
// Índices de MediaPipe Pose: 0 nariz, 11/12 hombros, 13/14 codos, 15/16 muñecas, 23/24 caderas.
// "left" es el lado izquierdo de la persona.

export const LM = { NOSE: 0, L_SH: 11, R_SH: 12, L_EL: 13, R_EL: 14, L_WR: 15, R_WR: 16, L_HIP: 23, R_HIP: 24 };

const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const visible = (p, min = 0.5) => p && (p.visibility === undefined || p.visibility >= min);

// Detecta golpes de un brazo. Usa coordenadas 3D "de mundo" (en metros), así un directo
// que va hacia la cámara también cuenta aunque en la imagen el brazo se vea corto.
export class PunchDetector {
  constructor(side, opts = {}) {
    this.side = side;
    this.ids = side === 'left'
      ? { sh: LM.L_SH, el: LM.L_EL, wr: LM.L_WR }
      : { sh: LM.R_SH, el: LM.R_EL, wr: LM.R_WR };
    this.setSensitivity(opts.sensitivity ?? 1);
    this.armLen = 0.55; // largo estimado del brazo, se ajusta solo
    this.armed = true;
    this.prev = null;
    this.ext = 0;
    this.speed = 0;
    this.lastFire = -1e9;
    this.peakSinceFire = 0;
  }

  setSensitivity(s) {
    // s: 0.5 (estricto) a 1.5 (sensible)
    this.highExt = 0.86 - 0.1 * (s - 1);
    this.lowExt = 0.66 - 0.06 * (s - 1);
    this.speedT = 2.4 - 0.8 * (s - 1); // m/s de la muñeca
  }

  // world: puntos 3D en metros; img: puntos normalizados (para la visibilidad). t en ms.
  update(world, img, t) {
    const { sh, el, wr } = this.ids;
    if (!world || !visible(img?.[wr], 0.35) || !visible(img?.[sh], 0.35)) { this.prev = null; return null; }
    const S = world[sh], E = world[el], W = world[wr];
    const seg = dist3(S, E) + dist3(E, W);
    if (seg > 0.3 && seg < 0.9) this.armLen = this.armLen * 0.97 + Math.max(seg, this.armLen * 0.9) * 0.03;
    const ext = dist3(S, W) / this.armLen;

    let speed = 0, dExt = 0;
    if (this.prev) {
      const dt = Math.max(1, t - this.prev.t) / 1000;
      speed = dist3(W, this.prev.W) / dt;
      dExt = (ext - this.prev.ext) / dt;
    }
    this.speed = this.speed * 0.4 + speed * 0.6;
    this.prev = { t, W: { ...W }, ext };
    this.ext = ext;

    if (!this.armed) {
      this.peakSinceFire = Math.max(this.peakSinceFire, ext);
      const retracted = ext < this.lowExt;
      const pulledBack = t - this.lastFire > 350 && ext < this.peakSinceFire - 0.15;
      if (retracted || pulledBack || t - this.lastFire > 1500) this.armed = true;
      return null;
    }

    const straight = ext > this.highExt && dExt > 0;
    const fast = this.speed > this.speedT && dExt > 0.6 && ext > 0.5;
    if ((straight || fast) && t - this.lastFire > 180) {
      this.armed = false;
      this.lastFire = t;
      this.peakSinceFire = ext;
      return { type: 'punch', side: this.side, speed: this.speed, ext, t };
    }
    return null;
  }
}

// Detecta cuando te agachás (para esquivar) usando la altura de los hombros en la imagen.
export class DuckDetector {
  constructor() {
    this.baseY = null;
    this.down = false;
    this.lastChange = 0;
    this.depth = 0;
  }

  calibrate(img) {
    const m = this.mid(img);
    if (m) this.baseY = m.y;
  }

  mid(img) {
    const a = img?.[LM.L_SH], b = img?.[LM.R_SH];
    if (!visible(a, 0.4) || !visible(b, 0.4)) return null;
    return { y: (a.y + b.y) / 2, w: Math.max(0.05, dist2(a, b)) };
  }

  update(img, t) {
    const m = this.mid(img);
    if (!m) return null;
    if (this.baseY === null) this.baseY = m.y;
    const drop = (m.y - this.baseY) / m.w; // cuántos "anchos de hombros" bajaste
    this.depth = drop;
    // La base se actualiza despacio cuando estás parado, por si te movés de lugar.
    if (!this.down && drop < 0.25) this.baseY = this.baseY * 0.98 + m.y * 0.02;
    if (!this.down && drop > 0.55 && t - this.lastChange > 250) {
      this.down = true; this.lastChange = t;
      return { type: 'duck', t };
    }
    if (this.down && drop < 0.3 && t - this.lastChange > 250) {
      this.down = false; this.lastChange = t;
      return { type: 'rise', t };
    }
    return null;
  }
}

// Guardia: las dos muñecas arriba, cerca de la cara.
export function isGuard(img) {
  if (!img) return false;
  const n = img[LM.NOSE], ls = img[LM.L_SH], rs = img[LM.R_SH], lw = img[LM.L_WR], rw = img[LM.R_WR];
  if (![n, ls, rs, lw, rw].every((p) => visible(p, 0.4))) return false;
  const sw = Math.max(0.05, dist2(ls, rs));
  const shY = (ls.y + rs.y) / 2;
  const near = (w) => w.y < shY + 0.1 * sw && dist2(w, n) < 1.0 * sw;
  return near(lw) && near(rw);
}

// ¿Se ve bien a la persona? Devuelve un consejo si algo falta.
export function framingHint(img) {
  if (!img) return 'No te veo. Alejate un poco y poné el celu a la altura del pecho.';
  const need = [LM.NOSE, LM.L_SH, LM.R_SH, LM.L_WR, LM.R_WR, LM.L_HIP, LM.R_HIP];
  const ok = need.filter((i) => visible(img[i], 0.5)).length;
  if (ok === need.length) {
    const sw = dist2(img[LM.L_SH], img[LM.R_SH]);
    if (sw > 0.45) return 'Estás muy cerca: alejate un paso.';
    if (sw < 0.08) return 'Estás muy lejos: acercate un poco.';
    return null;
  }
  if (!visible(img[LM.L_HIP], 0.5) || !visible(img[LM.R_HIP], 0.5)) return 'Alejate hasta que se vea tu cintura.';
  return 'Que se vean tu cabeza, tus brazos y tu cintura.';
}

// Esquiva lateral (slip): la cabeza se corre hacia un costado respecto de la cadera.
// En la imagen de la cámara (sin espejo) el lado izquierdo de la persona queda a la derecha,
// así que una x mayor significa que te inclinaste hacia TU izquierda.
export class LeanDetector {
  constructor(opts = {}) {
    this.base = null;
    this.side = null; // 'left' | 'right' | null
    this.offset = 0;
    this.lastChange = -1e9;
    this.setSensitivity(opts.sensitivity ?? 1);
  }

  setSensitivity(s) {
    this.onT = 0.42 - 0.12 * (s - 1); // en anchos de hombros
    this.offT = this.onT * 0.55;
  }

  measure(img) {
    const n = img?.[LM.NOSE], ls = img?.[LM.L_SH], rs = img?.[LM.R_SH];
    if (!visible(n, 0.4) || !visible(ls, 0.4) || !visible(rs, 0.4)) return null;
    const sw = Math.max(0.05, dist2(ls, rs));
    const lh = img[LM.L_HIP], rh = img[LM.R_HIP];
    // Referencia: el centro de la cadera; si no se ve, el centro de los hombros (menos preciso).
    const ref = visible(lh, 0.4) && visible(rh, 0.4) ? (lh.x + rh.x) / 2 : (ls.x + rs.x) / 2;
    const headX = n.x * 0.7 + ((ls.x + rs.x) / 2) * 0.3;
    return (headX - ref) / sw;
  }

  calibrate(img) {
    const m = this.measure(img);
    if (m !== null) this.base = m;
  }

  update(img, t) {
    const m = this.measure(img);
    if (m === null) return null;
    if (this.base === null) this.base = m;
    const d = m - this.base;
    this.offset = d;
    // Si estás derecho, la referencia se reajusta despacio (por si cambiás de postura).
    if (!this.side && Math.abs(d) < this.offT) this.base = this.base * 0.97 + m * 0.03;
    if (!this.side && Math.abs(d) > this.onT && t - this.lastChange > 120) {
      this.side = d > 0 ? 'left' : 'right';
      this.lastChange = t;
      return { type: 'lean', side: this.side, t };
    }
    if (this.side && Math.abs(d) < this.offT) {
      this.side = null;
      this.lastChange = t;
      return { type: 'center', t };
    }
    return null;
  }
}
