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
    this.highExt = 0.8 - 0.1 * (s - 1);
    this.lowExt = 0.64 - 0.06 * (s - 1);
    this.speedT = 2.0 - 0.7 * (s - 1); // m/s de la muñeca
    this.speed2dT = 3.2 - 1.0 * (s - 1); // anchos de hombros por segundo, en la imagen
  }

  // world: puntos 3D en metros; img: puntos normalizados (para la visibilidad). t en ms.
  update(world, img, t) {
    const { sh, el, wr } = this.ids;
    // Un puño rápido sale borroso y MediaPipe le baja la "visibilidad": se acepta aunque sea baja,
    // y si se pierde un cuadro suelto no se olvida el anterior.
    if (!world || !visible(img?.[wr], 0.15) || !visible(img?.[sh], 0.3)) {
      if (this.prev && t - this.prev.t > 250) this.prev = null;
      return null;
    }
    const S = world[sh], E = world[el], W = world[wr];
    // Lo mismo en la imagen (2D), medido en anchos de hombros: sirve cuando el golpe va directo a la cámara
    // y la profundidad 3D que estima el modelo es poco confiable.
    const ls = img[LM.L_SH], rs = img[LM.R_SH];
    const sw = Math.max(0.04, dist2(ls, rs));
    const W2 = img[wr], S2 = img[sh];
    const ext2 = dist2(W2, S2) / sw;
    const seg = dist3(S, E) + dist3(E, W);
    if (seg > 0.3 && seg < 0.9) this.armLen = this.armLen * 0.97 + Math.max(seg, this.armLen * 0.9) * 0.03;
    const ext = dist3(S, W) / this.armLen;

    let speed = 0, dExt = 0, speed2d = 0, dExt2 = 0;
    if (this.prev) {
      const dt = Math.max(1, t - this.prev.t) / 1000;
      speed = dist3(W, this.prev.W) / dt;
      dExt = (ext - this.prev.ext) / dt;
      speed2d = dist2(W2, this.prev.W2) / sw / dt;
      dExt2 = (ext2 - this.prev.ext2) / dt;
    }
    this.speed = this.speed * 0.4 + speed * 0.6;
    this.speed2d = speed2d;
    this.prev = { t, W: { ...W }, ext, W2: { x: W2.x, y: W2.y }, ext2 };
    this.ext = ext;

    if (!this.armed) {
      this.peakSinceFire = Math.max(this.peakSinceFire, ext);
      const retracted = ext < this.lowExt;
      const pulledBack = t - this.lastFire > 350 && ext < this.peakSinceFire - 0.15;
      if (retracted || pulledBack || t - this.lastFire > 1500) this.armed = true;
      return null;
    }

    const straight = ext > this.highExt && dExt > 0;
    const fast = this.speed > this.speedT && dExt > 0.4 && ext > 0.45;
    // En la imagen: la muñeca sale disparada lejos del hombro (gancho, cross o directo en diagonal).
    const fast2d = speed2d > this.speed2dT && dExt2 > 1.0 && ext2 > 0.5;
    if ((straight || fast || fast2d) && t - this.lastFire > 180) {
      this.armed = false;
      this.lastFire = t;
      this.peakSinceFire = ext;
      return { type: 'punch', side: this.side, speed: this.speed, ext, t };
    }
    return null;
  }
}

// Detecta cuando te agachás (para esquivar) usando la altura de los hombros en la imagen.
// Mira la nariz y los hombros: si al bajar los hombros salen de cuadro, alcanza con la nariz.
// La distancia se mide en anchos de hombros tomados de pie (al agacharte cerca del celu los hombros
// se ven más anchos y eso escondía la bajada).
export class DuckDetector {
  constructor() {
    this.base = null; // { nose, sh, w }
    this.down = false;
    this.lastChange = 0;
    this.depth = 0;
    this.downT = 0.4; // anchos de hombros para contar que te agachaste
    this.upT = 0.22;
  }

  calibrate(img) {
    const m = this.measure(img);
    if (m && m.sh !== null) this.base = { nose: m.nose, sh: m.sh, w: m.w };
  }

  measure(img) {
    const a = img?.[LM.L_SH], b = img?.[LM.R_SH], n = img?.[LM.NOSE];
    const shOk = visible(a, 0.4) && visible(b, 0.4);
    const nOk = visible(n, 0.4);
    if (!shOk && !nOk) return null;
    return { sh: shOk ? (a.y + b.y) / 2 : null, nose: nOk ? n.y : null, w: shOk ? Math.max(0.05, dist2(a, b)) : null };
  }

  update(img, t) {
    const m = this.measure(img);
    if (!m) return null;
    if (!this.base) {
      if (m.sh === null) return null;
      this.base = { nose: m.nose, sh: m.sh, w: m.w };
    }
    const B = this.base;
    if (B.nose === null && m.nose !== null && !this.down) B.nose = m.nose;
    // Los hombros mandan (mirar abajo mueve la nariz, no los hombros); la nariz solo si los hombros no se ven.
    let drop;
    if (m.sh !== null) drop = (m.sh - B.sh) / B.w;
    else if (m.nose !== null && B.nose !== null) drop = (m.nose - B.nose) / B.w;
    else return null;
    const vdrop = drop;
    // Velocidad de bajada (anchos de hombros por segundo): si bajás rápido, la esquiva cuenta
    // antes de llegar al fondo (adelanta uno o dos cuadros de la cámara).
    const vel = this.prevT != null && t > this.prevT ? (vdrop - this.prevDrop) / ((t - this.prevT) / 1000) : 0;
    this.prevDrop = vdrop; this.prevT = t;
    this.depth = drop;
    // La base se actualiza despacio cuando estás parado, por si te movés de lugar.
    if (!this.down && drop < this.upT && m.sh !== null) {
      B.sh = B.sh * 0.97 + m.sh * 0.03;
      if (m.nose !== null) B.nose = (B.nose ?? m.nose) * 0.97 + m.nose * 0.03;
      B.w = B.w * 0.97 + m.w * 0.03;
    }
    const fastDown = vdrop > this.downT * 0.55 && vel > 1.6;
    if (!this.down && (drop > this.downT || fastDown) && t - this.lastChange > 200) {
      this.down = true; this.lastChange = t;
      return { type: 'duck', t };
    }
    if (this.down && drop < this.upT && t - this.lastChange > 200) {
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

// ---------- Contador de repeticiones para la misión de fuerza ----------
// Mide un ángulo del cuerpo (codo, rodilla o cadera) y cuenta una repetición
// cada vez que vas de la posición de descanso a la de esfuerzo y volvés.
const ANG = {
  codo: [[11, 13, 15], [12, 14, 16]],
  rodilla: [[23, 25, 27], [24, 26, 28]],
  cadera: [[11, 23, 25], [12, 24, 26]],
  linea: [[11, 23, 27], [12, 24, 28]],
};

export const CAMERA_EXERCISES = {
  flex: { joint: 'codo', rest: (a) => a > 150, work: (a) => a < 100, place: 'Poné el celu en el piso, de costado, a unos 2 metros. Que se vea todo tu cuerpo.' },
  flexdiam: { joint: 'codo', rest: (a) => a > 150, work: (a) => a < 105, place: 'Celu en el piso, de costado, a unos 2 metros.' },
  flexdecl: { joint: 'codo', rest: (a) => a > 150, work: (a) => a < 105, place: 'Celu en el piso, de costado, a unos 2 metros.' },
  pike: { joint: 'codo', rest: (a) => a > 150, work: (a) => a < 110, place: 'Celu en el piso, de costado, a unos 2 metros.' },
  remo: { joint: 'codo', min: true, rest: (a) => a > 145, work: (a) => a < 95, place: 'Celu de costado, a la altura de la silla, a unos 2 metros. Que se vea el brazo que tira.' },
  remo2: { joint: 'codo', min: true, rest: (a) => a > 145, work: (a) => a < 95, place: 'Celu de costado, a la altura de la cintura, a unos 2 metros.' },
  remopausa: { joint: 'codo', min: true, rest: (a) => a > 145, work: (a) => a < 95, place: 'Celu de costado, a la altura de la silla, a unos 2 metros. Que se vea el brazo que tira.' },
  remo10: { joint: 'codo', min: true, rest: (a) => a > 145, work: (a) => a < 95, place: 'Celu de costado, a la altura de la silla, a unos 2 metros. Que se vea el brazo que tira.' },
  arquero: { joint: 'codo', min: true, rest: (a) => a > 150, work: (a) => a < 100, place: 'Celu en el piso, de frente o de costado, a unos 2 metros.' },
  pseudo: { joint: 'codo', rest: (a) => a > 150, work: (a) => a < 110, place: 'Celu en el piso, de costado, a unos 2 metros.' },
  bulgmanc: { joint: 'rodilla', min: true, rest: (a) => a > 150, work: (a) => a < 110, place: 'Celu de costado, a la altura de la cintura, a unos 2-3 metros. Que se vean tus piernas.' },
  pistol: { joint: 'rodilla', min: true, rest: (a) => a > 150, work: (a) => a < 105, place: 'Celu de costado, a la altura de la cintura, a unos 2-3 metros.' },
  goblet: { joint: 'rodilla', min: true, rest: (a) => a > 155, work: (a) => a < 110, place: 'Celu de frente o de costado, a la altura de la cintura, a unos 2-3 metros.' },
  planchapata: { joint: 'linea', hold: (a, img) => a > 150 && horizontal(img), place: 'Celu en el piso, de costado, a unos 2 metros. Que se vea de la cabeza a los pies.' },
  planchalarga: { joint: 'linea', hold: (a, img) => a > 155 && horizontal(img), place: 'Celu en el piso, de costado, a unos 2 metros. Que se vea de la cabeza a los pies.' },
  fondos: { joint: 'codo', rest: (a) => a > 150, work: (a) => a < 105, place: 'Celu de costado, a la altura de la silla, a unos 2 metros.' },
  bulg: { joint: 'rodilla', min: true, rest: (a) => a > 150, work: (a) => a < 110, place: 'Celu de costado, a la altura de la cintura, a unos 2-3 metros. Que se vean tus piernas.' },
  sent313: { joint: 'rodilla', min: true, rest: (a) => a > 155, work: (a) => a < 110, place: 'Celu de frente o de costado, a la altura de la cintura, a unos 2-3 metros.' },
  zancada: { joint: 'rodilla', min: true, rest: (a) => a > 150, work: (a) => a < 110, place: 'Celu de costado, a la altura de la cintura, a unos 2-3 metros.' },
  puente: { joint: 'cadera', rest: (a) => a < 145, work: (a) => a > 163, place: 'Celu en el piso, de costado, a unos 2 metros.' },
  plancha: { joint: 'linea', hold: (a, img) => a > 155 && horizontal(img), place: 'Celu en el piso, de costado, a unos 2 metros. Que se vea de la cabeza a los pies.' },
  planchalat: { joint: 'linea', hold: (a, img) => a > 150 && horizontal(img), place: 'Celu en el piso, de frente a tu cuerpo, a unos 2 metros.' },
  wallsit: { joint: 'rodilla', min: true, hold: (a) => a > 65 && a < 120, place: 'Celu de costado, a la altura de la cintura, a unos 2 metros.' },
};

function horizontal(img) {
  const sh = img[11].visibility > img[12].visibility ? img[11] : img[12];
  const an = img[27].visibility > img[28].visibility ? img[27] : img[28];
  return Math.abs(sh.y - an.y) < Math.abs(sh.x - an.x) * 0.6;
}

export function jointAngle(img, idx, aspect = 4 / 3) {
  const [a, b, c] = idx.map((i) => img[i]);
  if (![a, b, c].every((p) => visible(p, 0.4))) return null;
  const v1 = { x: (a.x - b.x) * aspect, y: a.y - b.y };
  const v2 = { x: (c.x - b.x) * aspect, y: c.y - b.y };
  const cos = (v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y) || 1);
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

export class RepCounter {
  constructor(exerciseId, aspect = 4 / 3) {
    this.cfg = CAMERA_EXERCISES[exerciseId];
    this.aspect = aspect;
    this.reps = 0;
    this.state = 'rest';
    this.angle = null;
    this.holdMs = 0;
    this.holding = false;
    this.lastT = null;
    this.smooth = null;
  }

  measure(img) {
    if (!img) return null;
    const vals = ANG[this.cfg.joint].map((idx) => jointAngle(img, idx, this.aspect)).filter((v) => v !== null);
    if (!vals.length) return null;
    // Rodillas: la que más se dobla. Resto: el lado que mejor se ve (el primero visible).
    return this.cfg.min ? Math.min(...vals) : vals[0];
  }

  update(img, t) {
    const a = this.measure(img);
    const dt = this.lastT === null ? 0 : Math.min(250, t - this.lastT);
    this.lastT = t;
    if (a === null) { this.holding = false; return null; }
    this.smooth = this.smooth === null ? a : this.smooth * 0.5 + a * 0.5;
    this.angle = this.smooth;
    if (this.cfg.hold) {
      this.holding = this.cfg.hold(this.smooth, img);
      if (this.holding) this.holdMs += dt;
      return null;
    }
    if (this.state === 'rest' && this.cfg.work(this.smooth)) { this.state = 'work'; return { type: 'half' }; }
    if (this.state === 'work' && this.cfg.rest(this.smooth)) { this.state = 'rest'; this.reps += 1; return { type: 'rep', reps: this.reps }; }
    return null;
  }
}

// Rodillas al pecho (de pie, sin saltar): la rodilla sube cerca de la altura de la cadera.
export class KneeDetector {
  constructor() { this.up = { left: false, right: false }; this.last = 0; this.lastSide = null; }
  update(img, t) {
    if (!img) return null;
    const torso = (side) => {
      const sh = img[side === 'left' ? 11 : 12], hip = img[side === 'left' ? 23 : 24], knee = img[side === 'left' ? 25 : 26];
      if (!visible(sh, 0.4) || !visible(hip, 0.4) || !visible(knee, 0.3)) return null;
      const len = Math.max(0.05, Math.abs(hip.y - sh.y));
      return (knee.y - hip.y) / len; // parado ~0,9-1,1; rodilla arriba < 0,45
    };
    for (const side of ['left', 'right']) {
      const r = torso(side);
      if (r === null) continue;
      if (!this.up[side] && r < 0.45 && t - this.last > 200) {
        this.up[side] = true;
        this.last = t;
        // Cuenta si alterna de pierna (o si pasó un rato desde la anterior).
        if (this.lastSide !== side || t - this.last > 1500) { this.lastSide = side; return { type: 'knee', side, t }; }
      }
      if (this.up[side] && r > 0.65) this.up[side] = false;
    }
    return null;
  }
}

// Las dos manos arriba de la cabeza durante un rato (1 s): sirve para empezar, pausar y seguir sin tocar el celu.
// Dispara una vez; para volver a disparar hay que bajar las manos.
export class HandsUp {
  constructor(ms = 1000) { this.ms = ms; this.since = null; this.fired = false; this.progress = 0; }
  static check(img) {
    if (!img) return false;
    const n = img[LM.NOSE], ls = img[LM.L_SH], rs = img[LM.R_SH], lw = img[LM.L_WR], rw = img[LM.R_WR];
    if (![n, ls, rs, lw, rw].every((p) => visible(p, 0.4))) return false;
    const sw = Math.max(0.05, dist2(ls, rs));
    return lw.y < n.y - 0.15 * sw && rw.y < n.y - 0.15 * sw;
  }
  update(img, t) {
    const up = HandsUp.check(img);
    if (!up) { this.since = null; this.fired = false; this.progress = 0; return false; }
    if (this.fired) return false;
    if (this.since === null) this.since = t;
    this.progress = Math.min(1, (t - this.since) / this.ms);
    if (t - this.since >= this.ms) { this.fired = true; this.progress = 0; return true; }
    return false;
  }
  reset() { this.since = null; this.fired = true; this.progress = 0; } // exige bajar las manos antes del próximo
}
