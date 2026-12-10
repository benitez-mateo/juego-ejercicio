// Ring de sombras: combate de boxeo contra rivales inventados.
// Vos tirás golpes y además tenés que esquivar los de él: inclinarte a un costado (jab/directo),
// agacharte (gancho) o cubrirte (uppercut). Sin saltos ni desplazamientos.
import { Fight } from './fight.js';
import { LeanDetector } from './detectors.js';
import { sfx, say, vibrate } from './audio.js';

// Rivales de la escalera (todos inventados). weights: probabilidad de cada ataque.
// tele: ms entre el aviso y el impacto. combo: chance de encadenar golpes. gap: pausa entre ataques.
export const RIVALS = [
  { first: 'Bruno', nick: 'Yunque', last: 'Salvatierra', style: 'Presionador', tip: 'Tira ganchos pesados: agachate a tiempo.', record: '9-4', weights: { slipL: 1, slipR: 1, hook: 3, upper: 1 }, tele: 1500, combo: 0.1, gap: [3800, 6000], open: 2600, hp: 0.8, hue: 20, glove: '#e8433a', skin: '#c98b62', hair: '#2a1a12' },
  { first: 'Kenji', nick: 'Relámpago', last: 'Arata', style: 'Jabeador', tip: 'Jab rápido a la cara: corré la cabeza al costado.', record: '14-2', weights: { slipL: 3, slipR: 3, hook: 1, upper: 0.5 }, tele: 1400, combo: 0.2, gap: [3400, 5500], open: 2300, hp: 0.85, hue: 200, glove: '#2f7bff', skin: '#e0b48a', hair: '#0d0d10' },
  { first: 'Iván', nick: 'Muro', last: 'Kozlov', style: 'Guardia cerrada', tip: 'Casi nunca se abre. Aprovechá cada hueco y cuidate del uppercut.', record: '17-3', weights: { slipL: 1, slipR: 1, hook: 1, upper: 3 }, tele: 1400, combo: 0.2, gap: [3600, 5500], open: 1700, hp: 0.9, hue: 230, glove: '#3a3f4a', skin: '#e8c3a3', hair: '#c9b48a' },
  { first: 'Dante', nick: 'Zurdo', last: 'Ibarra', style: 'Zurdo engañoso', tip: 'Mezcla todo y encadena dos golpes seguidos.', record: '19-4', weights: { slipL: 2, slipR: 2, hook: 2, upper: 1 }, tele: 1300, combo: 0.35, gap: [3200, 5000], open: 2100, hp: 0.95, hue: 140, glove: '#18b36b', skin: '#b5835a', hair: '#1a120c' },
  { first: 'Rafa', nick: 'Huracán', last: 'Montiel', style: 'Volumen', tip: 'No para nunca: combos de tres. Respirá en los huecos.', record: '22-5', weights: { slipL: 2, slipR: 2, hook: 2, upper: 1 }, tele: 1250, combo: 0.5, gap: [2600, 4200], open: 2000, hp: 1, hue: 35, glove: '#ff9a1f', skin: '#d29a6e', hair: '#3a2416' },
  { first: 'Tomás', nick: 'Fantasma', last: 'Leiva', style: 'Contragolpeador', tip: 'Se abre poco y pega rápido. Esquivá y contraatacá.', record: '25-2', weights: { slipL: 3, slipR: 3, hook: 2, upper: 1 }, tele: 1150, combo: 0.4, gap: [2800, 4400], open: 1600, hp: 1.05, hue: 270, glove: '#9b5cff', skin: '#e6bd96', hair: '#151018' },
  { first: 'Nikolai', nick: 'Cero', last: 'Petrov', style: 'Técnico', tip: 'Lee todo lo que hacés. Golpes rápidos y combos largos.', record: '28-1', weights: { slipL: 2, slipR: 2, hook: 2, upper: 2 }, tele: 1100, combo: 0.5, gap: [2600, 4000], open: 1700, hp: 1.1, hue: 190, glove: '#e6f2ff', skin: '#f0cfb2', hair: '#e8e2d0' },
  { first: 'Darío', nick: 'Eclipse', last: 'Valdés', style: 'Campeón', tip: 'El campeón del ring. Todo, más rápido.', record: '31-0', weights: { slipL: 2, slipR: 2, hook: 2, upper: 2 }, tele: 1050, combo: 0.55, gap: [2400, 3800], open: 1600, hp: 1.2, hue: 45, glove: '#ffd23f', skin: '#a8724b', hair: '#0b0806' },
];

export const rivalName = (r) => `${r.first} "${r.nick}" ${r.last}`;

// Rival según tu nivel en la escalera. Después del campeón vienen defensas del título, cada vez más difíciles.
export function rivalFor(level) {
  if (level < RIVALS.length) return { ...RIVALS[level], level, rank: RIVALS.length - level, defense: 0 };
  const n = level - RIVALS.length + 1;
  const base = RIVALS[(level - 1) % (RIVALS.length - 1) + 1];
  return {
    ...base,
    level,
    rank: 0,
    defense: n,
    style: `Retador · ${base.style}`,
    tele: Math.max(900, 1050 - n * 25),
    combo: Math.min(0.65, base.combo + 0.05),
    hp: 1.2 + n * 0.03,
  };
}

const MOVES = {
  slipL: { label: '⬅ ESQUIVÁ', hint: 'Corré la cabeza a tu izquierda', voice: 'Izquierda', okText: '¡ESQUIVA!' },
  slipR: { label: 'ESQUIVÁ ➡', hint: 'Corré la cabeza a tu derecha', voice: 'Derecha', okText: '¡ESQUIVA!' },
  hook: { label: '⬇ ABAJO', hint: 'Gancho: agachate', voice: 'Abajo', okText: '¡POR ABAJO!' },
  upper: { label: '🛡 CUBRITE', hint: 'Uppercut: subí la guardia', voice: 'Guardia', okText: '¡BLOQUEO!' },
};

function pickWeighted(w) {
  const entries = Object.entries(w);
  let r = Math.random() * entries.reduce((a, [, v]) => a + v, 0);
  for (const [k, v] of entries) { r -= v; if (r <= 0) return k; }
  return entries[0][0];
}

export class BoxingFight extends Fight {
  constructor(opts) {
    super(opts);
    this.rival = this.portal.rival;
    this.lean = new LeanDetector({ sensitivity: this.settings.sensitivity });
    this.lastLean = null;
    this.testLean = null;
    this.openUntil = 0;
    this.nextOpenAt = this.clock() + 7000;
    this.whiff = null; // animación cuando esquivás
    this.stats.slips = 0;
    this.decision = false;
  }

  // ---------- Entradas ----------
  onPose(f) {
    super.onPose(f);
    if (this.paused) return;
    const e = this.lean.update(f.img, f.t);
    if (e?.type === 'lean') this.lastLean = e;
  }

  calibrate(img) { super.calibrate(img); this.lean.calibrate(img); }

  input(kind, side) {
    if (this.paused) return;
    if (kind === 'lean') {
      const now = this.clock();
      this.testLean = { side, until: now + 600 };
      this.lastLean = { side, t: now };
      return;
    }
    super.input(kind, side);
  }

  leanSide(now) {
    if (this.testLean && now < this.testLean.until) return this.testLean.side;
    return this.lean.side;
  }

  // Tus golpes: con la guardia del rival arriba pegan poco; cuando se abre, pegan fuerte.
  punchMod(now) {
    if (now < this.counterUntil) return { mult: 1.3, label: 'CONTRA', color: '#5fffb0', big: true };
    if (now < this.openUntil) return { mult: 1.4, label: '', color: '#ffe066' };
    return { mult: 0.45, label: '🛡', color: '#9fb0c8' };
  }

  // ---------- Ritmo del combate ----------
  startPhase(p, dur) {
    super.startPhase(p, dur);
    const now = this.clock();
    if (p === 'round') {
      this.nextAttackAt = now + 3500 + Math.random() * 2000;
      this.nextOpenAt = now + 1500 + Math.random() * 1500;
      this.showBanner(`RONDA ${this.round}`, `${this.rival.first} "${this.rival.nick}" te espera`);
    }
    if (p === 'rest') this.openUntil = 0;
  }

  update(now) {
    super.update(now);
    if (this.ended || this.phase !== 'round') return;
    // Ciclo de guardia del rival: cada tanto baja las manos y te deja un hueco.
    if (!this.attack && now >= this.nextOpenAt && now >= this.openUntil) {
      this.openUntil = now + this.rival.open;
      this.nextOpenAt = this.openUntil + 2200 + Math.random() * 2600;
      sfx.click();
    }
    if (this.attack && now < this.openUntil) this.openUntil = now; // cuando ataca, deja de estar abierto
  }

  spawnAttack(now) {
    if (this.pendingCombo) return;
    this.launch(pickWeighted(this.rival.weights), now, this.comboQueue());
  }

  comboQueue() {
    const q = [];
    if (this.round >= 2 || this.rival.level >= 3) {
      if (Math.random() < this.rival.combo) q.push(pickWeighted(this.rival.weights));
      if (q.length && Math.random() < this.rival.combo * 0.6) q.push(pickWeighted(this.rival.weights));
    }
    return q;
  }

  launch(type, now, queue, inCombo = false) {
    const base = Math.max(900, this.rival.tele - (this.round - 1) * 60);
    const tele = (inCombo ? Math.max(850, base * 0.85) : base) + (this.extraTele || 0);
    this.attack = { type, start: now, impact: now + tele, queue };
    const m = MOVES[type];
    this.showBanner(m.label, m.hint, '#ff4d6d', tele);
    say(m.voice);
    sfx.warn();
    vibrate(60);
  }

  resolveAttack(now) {
    const a = this.attack;
    this.attack = null;
    let ok = false;
    let wrongSide = false;
    if (a.type === 'slipL' || a.type === 'slipR') {
      const want = a.type === 'slipL' ? 'left' : 'right';
      const cur = this.leanSide(now);
      const recent = this.lastLean && this.lastLean.t >= a.start - 150 ? this.lastLean.side : null;
      ok = cur === want || (recent === want && cur !== (want === 'left' ? 'right' : 'left'));
      wrongSide = !ok && (cur && cur !== want);
    }
    if (a.type === 'hook') ok = this.ducking || this.lastDuckT >= a.start - 200;
    if (a.type === 'upper') ok = this.guardNow && now - this.guardSince > 120;

    if (ok) {
      if (a.type === 'upper') { this.stats.blocks += 1; sfx.block(); } else { this.stats.dodges += 1; sfx.dodge(); }
      if (a.type === 'slipL' || a.type === 'slipR') this.stats.slips += 1;
      this.whiff = { type: a.type, t: now };
      this.counterUntil = now + 2200;
      if (a.queue.length) this.floaters.push({ x: this.canvas.width / 2, y: this.canvas.height * 0.3, text: MOVES[a.type].okText, t: now, color: '#5fffb0', big: true });
      else this.showBanner(MOVES[a.type].okText, '¡Contraataque! Pegale ahora', '#5fffb0', 1100);
    } else {
      const dmg = this.takeDamage(9 * this.portal.tier.mult + this.round * 2 + (a.queue.length ? 0 : 2));
      this.stats.hitsTaken += 1;
      this.combo = 0;
      this.redFlash = 1;
      this.shake = 24;
      sfx.hurt();
      vibrate([60, 40, 120]);
      const why = wrongSide ? 'Te moviste para el otro lado' : MOVES[a.type].hint;
      this.showBanner(`-${dmg} VIDA`, why, '#ff4d6d', 1000);
      if (this.hp <= 0) return this.finish('lose');
    }

    if (a.queue.length && this.phase === 'round') {
      const [next, ...rest] = a.queue;
      // Pequeña pausa para que se lea el siguiente aviso.
      this.attack = null;
      this.pendingCombo = { at: now + 250, type: next, rest };
    } else {
      const [g0, g1] = this.rival.gap;
      this.nextAttackAt = now + g0 + Math.random() * (g1 - g0) - (this.round - 1) * 300;
      // Después de un ataque suele quedar abierto un momento.
      if (ok) { this.openUntil = now + 1200; this.nextOpenAt = now + 3500 + Math.random() * 2000; }
    }
  }

  frame(now) {
    if (this.pendingCombo && !this.ended && this.phase === 'round' && now >= this.pendingCombo.at) {
      const p = this.pendingCombo;
      this.pendingCombo = null;
      this.launch(p.type, now, p.rest, true);
    } else if (this.pendingCombo && this.phase !== 'round') this.pendingCombo = null;
    super.frame(now);
  }

  // Si no hay KO, deciden los jueces.
  finish(result) {
    if (this.ended) return;
    if (result === 'escape') {
      const dealt = 1 - this.bossHp / this.bossMax;
      const taken = (100 - this.hp) / 100;
      this.decision = true;
      result = dealt >= 0.5 && dealt > taken ? 'win' : 'escape';
    }
    super.finish(result);
    if (result === 'win') {
      say(this.decision ? 'Ganaste por puntos' : '¡Nocaut!');
      this.showBanner(this.decision ? 'GANASTE' : '¡NOCAUT!', this.decision ? 'Decisión de los jueces' : '', '#ffe066', 2500);
    }
    if (result === 'escape') { say('Perdiste por puntos'); this.showBanner('DECISIÓN', 'Perdiste por puntos', '#a67bff', 2500); }
    if (result === 'lose') { say('Nocaut. Perdiste'); this.showBanner('KO', 'Te noquearon', '#ff4d6d', 2500); }
  }

  summary() {
    return { ...super.summary(), decision: this.decision, slips: this.stats.slips };
  }

  // ---------- Dibujo ----------
  drawAttack(now, W, H) {
    if (!this.attack) return;
    const { ctx } = this;
    const a = this.attack;
    const k = Math.min(1, (now - a.start) / (a.impact - a.start));
    ctx.fillStyle = `rgba(255, 40, 80, ${0.06 + 0.1 * k + 0.06 * Math.abs(Math.sin(now / 90))})`;
    ctx.fillRect(-20, -20, W + 40, H + 40);
    // Indicador de hacia dónde moverte (la pantalla está en espejo: tu izquierda es la izquierda de la pantalla).
    const s = W * 0.085;
    const pos = { slipL: [W * 0.16, H * 0.47], slipR: [W * 0.84, H * 0.47], hook: [W / 2, H * 0.56], upper: [W / 2, H * 0.56] }[a.type];
    ctx.save();
    ctx.translate(pos[0] + (a.type === 'slipL' ? -1 : a.type === 'slipR' ? 1 : 0) * k * W * 0.04, pos[1] + (a.type === 'hook' ? k * H * 0.02 : 0));
    ctx.fillStyle = '#ff4d6d';
    ctx.shadowColor = '#ff4d6d'; ctx.shadowBlur = 20;
    ctx.globalAlpha = 0.6 + 0.4 * Math.abs(Math.sin(now / 110));
    const arrow = (rot) => {
      ctx.save(); ctx.rotate(rot);
      ctx.beginPath();
      ctx.moveTo(-s * 1.6, 0); ctx.lineTo(-s * 0.4, -s * 0.9); ctx.lineTo(-s * 0.4, -s * 0.35);
      ctx.lineTo(s * 1.2, -s * 0.35); ctx.lineTo(s * 1.2, s * 0.35); ctx.lineTo(-s * 0.4, s * 0.35); ctx.lineTo(-s * 0.4, s * 0.9);
      ctx.closePath(); ctx.fill(); ctx.restore();
    };
    if (a.type === 'slipL') arrow(0);
    if (a.type === 'slipR') arrow(Math.PI);
    if (a.type === 'hook') arrow(-Math.PI / 2);
    ctx.restore();
    // Barra de tiempo hasta el impacto
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(W * 0.25, H * 0.75, W * 0.5, H * 0.01);
    ctx.fillStyle = '#ff4d6d';
    ctx.fillRect(W * 0.25, H * 0.75, W * 0.5 * (1 - k), H * 0.01);
  }

  // Fondo del ring: estadio a oscuras, público, flashes de cámaras y reflectores.
  drawBackground(now, W, H) {
    const { ctx } = this;
    const hue = this.rival.hue;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#05040b');
    g.addColorStop(0.55, `hsl(${hue}, 35%, 9%)`);
    g.addColorStop(1, '#040308');
    ctx.fillStyle = g;
    ctx.fillRect(-20, -20, W + 40, H + 40);
    // Público
    this.crowd ||= Array.from({ length: 34 }, (_, i) => ({ x: i / 33, r: 0.025 + Math.random() * 0.012, row: i % 2, ph: Math.random() * 6 }));
    for (const c of this.crowd) {
      const y = H * (0.5 + c.row * 0.045) + Math.sin(now / 400 + c.ph) * H * 0.004;
      ctx.fillStyle = c.row ? '#0d0a16' : '#120e1e';
      ctx.beginPath(); ctx.arc(c.x * W, y, c.r * W, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(c.x * W - c.r * W * 1.3, y + c.r * W * 0.8, c.r * W * 2.6, H * 0.1);
    }
    // Flashes de cámaras
    this.flashes ||= [];
    if (Math.random() < 0.06) this.flashes.push({ x: Math.random() * W, y: H * (0.45 + Math.random() * 0.12), t: now });
    this.flashes = this.flashes.filter((f) => now - f.t < 160);
    for (const f of this.flashes) {
      const k = 1 - (now - f.t) / 160;
      const fl = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, W * 0.05);
      fl.addColorStop(0, `rgba(255,255,255,${k})`); fl.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = fl; ctx.fillRect(f.x - W * 0.05, f.y - W * 0.05, W * 0.1, W * 0.1);
    }
    // Lona del ring
    const hz = H * 0.74;
    const lona = ctx.createLinearGradient(0, hz, 0, H);
    lona.addColorStop(0, `hsl(${hue}, 30%, 16%)`); lona.addColorStop(1, `hsl(${hue}, 30%, 5%)`);
    ctx.fillStyle = lona;
    ctx.beginPath(); ctx.moveTo(W * 0.1, hz); ctx.lineTo(W * 0.9, hz); ctx.lineTo(W * 1.3, H + 20); ctx.lineTo(-W * 0.3, H + 20); ctx.closePath(); ctx.fill();
    // Reflectores
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const side of [-1, 1]) {
      const sx = W / 2 + side * W * 0.35 + Math.sin(now / 1800 + side) * W * 0.04;
      const cone = ctx.createLinearGradient(0, 0, 0, H * 0.85);
      cone.addColorStop(0, 'rgba(255, 245, 220, 0.22)'); cone.addColorStop(1, 'rgba(255, 245, 220, 0)');
      ctx.fillStyle = cone;
      ctx.beginPath(); ctx.moveTo(sx - W * 0.03, -10); ctx.lineTo(sx + W * 0.03, -10); ctx.lineTo(W / 2 + side * W * 0.02 + W * 0.28, H * 0.85); ctx.lineTo(W / 2 + side * W * 0.02 - W * 0.28, H * 0.85); ctx.closePath(); ctx.fill();
    }
    const spot = ctx.createRadialGradient(W / 2, H * 0.82, 0, W / 2, H * 0.82, W * 0.45);
    spot.addColorStop(0, 'rgba(255, 240, 210, 0.18)'); spot.addColorStop(1, 'rgba(255, 240, 210, 0)');
    ctx.fillStyle = spot; ctx.fillRect(0, H * 0.6, W, H * 0.4);
    ctx.restore();
  }

  drawBoss(now, W, H) {
    const { ctx } = this;
    const r = this.rival;
    const s = Math.min(W, H * 0.75) * 0.0028;
    const cx = W / 2;
    const bob = Math.sin(now / 260) * 6;
    const sway = Math.sin(now / 520) * 10;
    const open = now < this.openUntil;
    const ko = this.bossHp <= 0;
    const a = this.attack;
    const k = a ? Math.min(1, (now - a.start) / (a.impact - a.start)) : 0;

    // Cuerdas del ring (detrás)
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const y = H * (0.5 + i * 0.075);
      ctx.strokeStyle = i === 1 ? 'rgba(255,255,255,0.35)' : `hsla(${r.hue}, 70%, 55%, 0.45)`;
      ctx.lineWidth = W * 0.008;
      ctx.beginPath(); ctx.moveTo(-20, y); ctx.quadraticCurveTo(W / 2, y + H * 0.02, W + 20, y); ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.translate(cx + sway * s, H * 0.44 + bob * s);
    if (ko) {
      const t = (now - (this._koT ||= now)) / 1000;
      ctx.translate(0, Math.min(1, t) * 120 * s);
      ctx.rotate(Math.min(1, t) * 0.5);
      ctx.globalAlpha = Math.max(0.2, 1 - t * 0.4);
    }
    ctx.scale(s, s);

    // Retroceso cuando le pegás
    const flinch = this.bossFlash;
    const headX = flinch * (Math.random() - 0.5) * 16;
    const headY = -118 - flinch * 8;

    // Aura
    const aura = ctx.createRadialGradient(0, -40, 10, 0, -40, 200);
    aura.addColorStop(0, `hsla(${a ? 350 : r.hue}, 90%, 55%, ${open ? 0.25 : 0.4})`);
    aura.addColorStop(1, `hsla(${r.hue}, 90%, 40%, 0)`);
    ctx.fillStyle = aura;
    ctx.beginPath(); ctx.arc(0, -40, 200, 0, Math.PI * 2); ctx.fill();

    // Torso y shorts
    ctx.fillStyle = r.skin;
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 3;
    const poly = (pts) => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill(); ctx.stroke(); };
    poly([[-62, -85], [62, -85], [48, 60], [-48, 60]]);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    poly([[-8, -70], [8, -70], [5, 40], [-5, 40]]);
    ctx.fillStyle = `hsl(${r.hue}, 70%, 35%)`;
    poly([[-52, 55], [52, 55], [62, 140], [8, 140], [0, 105], [-8, 140], [-62, 140]]);
    ctx.fillStyle = '#f5f5f5';
    ctx.fillRect(-52, 55, 104, 10);

    // Cabeza
    ctx.save();
    ctx.translate(headX, headY);
    ctx.fillStyle = r.skin;
    ctx.beginPath(); ctx.ellipse(0, 0, 34, 40, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = r.hair;
    ctx.beginPath(); ctx.ellipse(0, -22, 34, 20, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = `hsl(${r.hue}, 80%, 50%)`; // vincha
    ctx.fillRect(-34, -20, 68, 7);
    ctx.fillStyle = a ? '#ff4d6d' : '#111';
    ctx.shadowColor = '#ff4d6d'; ctx.shadowBlur = a ? 12 : 0;
    ctx.beginPath(); ctx.ellipse(-12, -3, 5, a ? 2 : 3.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(12, -3, 5, a ? 2 : 3.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-9, 20); ctx.lineTo(9, 20); ctx.stroke(); // protector bucal
    // Blanco en el mentón cuando está abierto
    if (open && !ko) {
      const p = 0.5 + 0.5 * Math.sin(now / 90);
      ctx.strokeStyle = `rgba(255, 224, 102, ${0.5 + 0.5 * p})`;
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(0, 18, 22 + p * 8, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();

    // Guantes
    const glove = (x, y, rad, hot = false) => {
      ctx.save();
      ctx.fillStyle = r.glove;
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.lineWidth = 3;
      if (hot) { ctx.shadowColor = '#ff4d6d'; ctx.shadowBlur = 30; }
      ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.beginPath(); ctx.arc(x - rad * 0.3, y - rad * 0.35, rad * 0.35, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f5f5f5';
      ctx.fillRect(x - rad * 0.7, y + rad * 0.75, rad * 1.4, rad * 0.4);
      ctx.restore();
    };
    const arm = (x1, y1, x2, y2) => {
      ctx.strokeStyle = r.skin; ctx.lineWidth = 26; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    };
    const L = { sx: -58, sy: -75 }, R = { sx: 58, sy: -75 };
    let gl = { x: -36, y: -120, r: 30 }, gr = { x: 36, y: -120, r: 30 };
    if (open) { gl = { x: -78, y: 0, r: 28 }; gr = { x: 78, y: 0, r: 28 }; }
    if (ko) { gl = { x: -90, y: 40, r: 28 }; gr = { x: 90, y: 40, r: 28 }; }
    let hot = null;
    if (a) {
      // Fase 1 (k < 0.55): carga el golpe. Fase 2: el guante viene hacia vos y crece.
      const wind = Math.min(1, k / 0.55);
      const go = Math.max(0, (k - 0.55) / 0.45);
      const grow = 30 + go * go * 180;
      if (a.type === 'slipL' || a.type === 'slipR') {
        // Golpe recto a tu cara: viene un poco del lado contrario al que tenés que ir.
        const sign = a.type === 'slipL' ? 1 : -1;
        hot = { x: sign * (60 - wind * 20) * (1 - go) + sign * 15 * go, y: -110 + wind * 10 - go * 10, r: grow };
      } else if (a.type === 'hook') {
        hot = { x: -150 * wind * (1 - go) + go * 10, y: -115, r: 30 + go * go * 160 };
      } else {
        hot = { x: 20, y: 20 + wind * 40 - go * 190, r: 30 + go * go * 170 };
      }
      if (a.type === 'hook' || a.type === 'slipR') gl = hot; else gr = hot;
    }
    if (this.whiff && now - this.whiff.t < 400) {
      const w = (now - this.whiff.t) / 400;
      const side = this.whiff.type === 'slipL' ? -1 : this.whiff.type === 'slipR' ? 1 : 0;
      const g = this.whiff.type === 'hook' || this.whiff.type === 'slipR' ? gl : gr;
      g.x += side * 140 * w;
      g.y += (this.whiff.type === 'hook' ? 0 : -40) * w;
    }
    const drawArmAndGlove = (sh, g) => { arm(sh.sx, sh.sy, g.x * 0.85, g.y * 0.85); };
    // El guante que viene hacia vos se dibuja al final (adelante de todo).
    const front = a ? (a.type === 'hook' || a.type === 'slipR' ? 'l' : 'r') : null;
    if (front !== 'l') { drawArmAndGlove(L, gl); glove(gl.x, gl.y, gl.r); }
    if (front !== 'r') { drawArmAndGlove(R, gr); glove(gr.x, gr.y, gr.r); }
    if (front === 'l') { drawArmAndGlove(L, gl); glove(gl.x, gl.y, gl.r, true); }
    if (front === 'r') { drawArmAndGlove(R, gr); glove(gr.x, gr.y, gr.r, true); }

    // Estado de la guardia sobre la cabeza
    if (!ko && !a) {
      ctx.textAlign = 'center';
      ctx.font = '900 22px system-ui, sans-serif';
      if (open) {
        ctx.fillStyle = `rgba(255, 224, 102, ${0.6 + 0.4 * Math.sin(now / 80)})`;
        ctx.fillText('¡ABIERTO!', 0, -185);
      } else {
        ctx.fillStyle = 'rgba(180, 195, 220, 0.6)';
        ctx.fillText('GUARDIA', 0, -185);
      }
    }
    ctx.restore();
  }
}
