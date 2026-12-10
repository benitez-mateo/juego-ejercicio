// Motor de la pelea contra el jefe. Recibe golpes, esquivas y guardia, y dibuja todo en un canvas.
import { PunchDetector, DuckDetector, KneeDetector, isGuard } from './detectors.js';
import { sfx, say, vibrate } from './audio.js';
import { artImage, preload, preloadFolder } from './art.js';

const ATTACKS = {
  duck: { label: '¡AGACHATE!', voice: 'Agachate', hint: 'Bajá con una sentadilla' },
  guard: { label: '¡GUARDIA!', voice: 'Guardia', hint: 'Subí las dos manos a la cara' },
};

// Números grandes: 1.234 → "1,2 mil"
// ---------- Calidad gráfica ----------
// 2 alta, 1 media, 0 baja. En "auto" arranca con lo que funcionó la última vez y baja sola si el celu no da abasto.
const GFX_KEY = 'portales-gfx-auto';
export function gfxLevel(setting) {
  if (setting === 'alta') return 2;
  if (setting === 'baja') return 0;
  const saved = Number(localStorage.getItem(GFX_KEY));
  if (localStorage.getItem(GFX_KEY) !== null && saved >= 0 && saved <= 2) return saved;
  return matchMedia('(pointer: coarse)').matches ? 1 : 2; // celulares arrancan en media
}

// Los brillos con sombra (shadowBlur) son lo más caro del canvas: en calidad media o baja se apagan.
function limitGlow(ctx, fight) {
  const proto = Object.getPrototypeOf(ctx);
  const desc = Object.getOwnPropertyDescriptor(proto, 'shadowBlur') || Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'shadowBlur');
  if (!desc?.set) return;
  Object.defineProperty(ctx, 'shadowBlur', {
    configurable: true,
    get() { return desc.get.call(ctx); },
    set(v) { desc.set.call(ctx, fight.gfx >= 2 ? v : 0); },
  });
}

function fmtDmg(n) {
  if (n < 10000) return String(n);
  if (n < 1e6) return (n / 1000).toFixed(1).replace('.', ',') + ' mil';
  return (n / 1e6).toFixed(1).replace('.', ',') + ' M';
}

export class Fight {
  // opts: { portal, settings, combat (ver progression.combatStats), taken, canvas, hud, onEnd }
  // portal.horde = { level, minions, endless } convierte la pelea en una mazmorra: monstruos en fila y un jefe.
  constructor(opts) {
    Object.assign(this, opts);
    this.pausedMs = 0; // tiempo total en pausa: el reloj de la pelea se frena mientras dure
    this.pausedAt = null;
    this.ctx = this.canvas.getContext('2d', { alpha: false });
    this.gfxAuto = !['alta', 'baja'].includes(this.settings.graphics);
    this.gfx = gfxLevel(this.settings.graphics);
    // Con cámara: el dibujo va a 30 cuadros por segundo (deja el celu libre para el detector)
    // y los ataques avisan con tiempo extra, porque la cámara llega un poco tarde.
    this.frameGap = this.camera ? 1000 / 30 : 0;
    this.extraTele = this.camera ? (this.settings.dodgeExtra ?? 2) * 1000 : 0;
    this.frameMs = this.frameGap || 16;
    this.slowFrames = 0;
    limitGlow(this.ctx, this);
    this.taken ??= 1;
    this.kills = 0;
    this.lootKills = 0;
    this.bossDefeated = false;
    this.secondWindUsed = false;
    this.chargeReadyAt = 0;
    this.charged = false;
    this.furyReadyAt = 0;
    this.furyUntil = 0;
    this.duckTimes = [];
    this.knee = new KneeDetector();
    this.exercise = null;

    if (this.portal.horde) this.spawnEnemy();
    else { this.bossMax = this.portal.hp; this.bossHp = this.bossMax; }
    this.hp = 100;
    this.round = 1;
    this.phase = 'countdown';
    this.phaseEnd = 0;
    this.combo = 0;
    this.lastPunchT = 0;
    this.punchTimes = [];
    this.stats = { punches: 0, left: 0, right: 0, squats: 0, dodges: 0, blocks: 0, hitsTaken: 0, damage: 0, maxCombo: 0, bestPps: 0, burstPps: 0, activeSec: 0, holdSec: 0, quakeSquats: 0, knees: 0, exercisesOk: 0 };
    this.attack = null;
    this.nextAttackAt = 0;
    this.burst = null;
    this.burstDone = false;
    this.counterUntil = 0;
    this.particles = [];
    this.floaters = [];
    this.fists = [];
    this.shake = 0;
    this.bossFlash = 0;
    this.redFlash = 0;
    this.banner = null;
    this.guardSince = 0;
    this.guardNow = false;
    this.ducking = false;
    this.lastDuckT = -1e9;
    this.ended = false;
    this.t0 = this.clock();
    this.punchL = new PunchDetector('left', { sensitivity: this.settings.sensitivity });
    this.punchR = new PunchDetector('right', { sensitivity: this.settings.sensitivity });
    this.duck = new DuckDetector();
    this.lastFrameT = this.clock();
    preload([['jefes', this.portal.boss.name], ['fondos', this.portal.tier?.id || 'normal']]);
    if (this.portal.horde) preloadFolder('monstruos');
    this.bgSeed = Array.from({ length: 40 }, () => ({ x: Math.random(), y: Math.random(), s: Math.random() * 2 + 0.5, v: Math.random() * 0.02 + 0.005 }));
    this.startPhase('countdown', 4000);
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  // ---------- Entradas ----------
  onPose({ img, world, t }) {
    if (this.ended || this.paused) return;
    const fighting = this.phase === 'round';
    const pl = this.punchL.update(world, img, t);
    const pr = this.punchR.update(world, img, t);
    if (fighting && pl) this.punch('left', pl.speed);
    if (fighting && pr) this.punch('right', pr.speed);
    const d = this.duck.update(img, t);
    if (d?.type === 'duck') this.onDuck();
    if (d?.type === 'rise') this.ducking = false;
    this.setGuard(isGuard(img));
    const now = this.clock();
    this.tryCharge(now);
    const kn = this.knee.update(img, t);
    if (kn) this.onKnee(now);
  }

  calibrate(img) { this.duck.calibrate(img); }

  // Para el modo de prueba (botones o teclado).
  input(kind, side) {
    if (this.ended || this.paused) return;
    if (kind === 'punch' && this.phase === 'round') this.punch(side, 3);
    if (kind === 'duck') { this.onDuck(); setTimeout(() => { this.ducking = false; }, 500); }
    if (kind === 'guard') { this.setGuard(true); clearTimeout(this._g); this._g = setTimeout(() => this.setGuard(false), 900); }
    if (kind === 'charge') this.tryCharge(this.clock(), true);
    if (kind === 'knee') this.onKnee(this.clock());
    if (kind === 'fury') this.tryFury(this.clock(), true);
  }

  // ---------- Habilidades activas (por gesto) ----------
  skillState(now = this.clock()) {
    const c = this.combat;
    return {
      charge: c?.charge ? (this.charged ? 'lista' : now >= this.chargeReadyAt ? 'disponible' : Math.ceil((this.chargeReadyAt - now) / 1000)) : null,
      fury: c?.fury ? (now < this.furyUntil ? 'activa' : now >= this.furyReadyAt ? 'disponible' : Math.ceil((this.furyReadyAt - now) / 1000)) : null,
    };
  }

  tryCharge(now, force = false) {
    const c = this.combat?.charge;
    if (!c || this.charged || now < this.chargeReadyAt || this.attack || this.phase !== 'round') return;
    if (!force && !(this.guardNow && now - this.guardSince > 1500)) return;
    this.charged = true;
    this.showBanner('💥 GOLPE CARGADO', 'Tu próximo golpe pega fuerte', '#ffb13b', 1000);
    sfx.coin();
  }

  tryFury(now, force = false) {
    const c = this.combat?.fury;
    if (!c || now < this.furyReadyAt || this.attack || this.phase !== 'round') return;
    if (!force) {
      this.duckTimes = this.duckTimes.filter((t) => now - t < 4000);
      if (this.duckTimes.length < 2) return;
    }
    this.duckTimes = [];
    this.furyUntil = now + c.ms;
    this.furyReadyAt = now + c.ms + c.cd * (1 - (this.combat.cooldown || 0));
    this.showBanner('🔥 FURIA', `Daño x${c.mult.toFixed(2)}`, '#ff7a2f', 1200);
    say('Furia');
    sfx.warn();
  }

  // ---------- Mazmorra: monstruos en fila ----------
  spawnEnemy() {
    const h = this.portal.horde;
    const isBoss = !this.bossDefeated && this.kills >= h.minions;
    const lvl = h.level + (this.bossDefeated ? Math.floor(this.lootKills / 4) : 0);
    const max = isBoss ? Math.round(h.monsterHp(lvl) * h.bossMult) : h.monsterHp(lvl);
    const look = isBoss ? { ...this.portal.boss, scale: 1 } : h.minion(this.kills + this.lootKills, lvl);
    this.enemy = { boss: isBoss, level: lvl, name: isBoss ? this.portal.boss.name : look.name, look };
    this.bossMax = max;
    this.bossHp = max;
    this._deadT = 0;
    if (isBoss) { this.showBanner('¡APARECIÓ EL JEFE!', this.portal.boss.name, '#ff4d6d', 1600); say('Apareció el jefe'); }
  }

  onEnemyDown() {
    const h = this.portal.horde;
    if (!h) return this.finish('win');
    const now = this.clock();
    if (this.enemy.boss) {
      this.bossDefeated = true;
      sfx.win();
      if (!h.endless) return this.finish('win');
      this.showBanner('¡JEFE DERROTADO!', 'Saqueo: seguí pegando para ganar más botín', '#ffe066', 2200);
      say('Jefe derrotado. A saquear');
    } else {
      if (this.bossDefeated) this.lootKills += 1; else this.kills += 1;
      this.floaters.push({ x: this.canvas.width / 2, y: this.canvas.height * 0.25, text: this.bossDefeated ? '+💰' : `${this.kills}/${h.minions}`, t: now, color: '#ffe066', big: true });
    }
    this.burstParticles(this.canvas.width / 2, this.canvas.height * 0.42, 50, '#ffe066');
    this.spawnEnemy();
  }

  // Daño que recibís (en % de vida), ajustado por nivel del monstruo, armadura y habilidades.
  takeDamage(raw) {
    const dmg = Math.max(1, Math.round(raw * this.taken));
    this.hp = Math.max(0, this.hp - dmg);
    if (this.hp <= 0 && this.combat?.secondWind && !this.secondWindUsed) {
      this.secondWindUsed = true;
      this.hp = Math.round(100 * this.combat.secondWind);
      setTimeout(() => this.showBanner('❤️‍🔥 SEGUNDO ALIENTO', 'Volviste a pararte', '#5fffb0', 1500), 1100);
    }
    return dmg;
  }

  setGuard(on) {
    const now = this.clock();
    if (on && !this.guardNow) this.guardSince = now;
    this.guardNow = on;
  }

  onDuck() {
    const now = this.clock();
    this.ducking = true;
    this.lastDuckT = now;
    if (this.exercise?.type === 'quake' && this.exercise.phase === 'go') { this.exercise.count += 1; this.stats.quakeSquats += 1; sfx.block(); this.checkExercise(now); }
    if (!this.attack) { this.duckTimes.push(now); this.tryFury(now); }
    if (this.phase === 'round' || this.phase === 'rest') this.stats.squats += 1;
  }

  punch(side, speed = 0) {
    const now = this.clock();
    if (this.attack && this.attack.type === 'guard' && this.guardNow) return; // con guardia no golpeás
    if (now - this.lastPunchT > 1600) this.combo = 0;
    this.combo += 1;
    this.lastPunchT = now;
    this.stats.punches += 1;
    this.stats[side] += 1;
    this.stats.maxCombo = Math.max(this.stats.maxCombo, this.combo);
    this.punchTimes.push(now);
    while (this.punchTimes.length && now - this.punchTimes[0] > 2000) this.punchTimes.shift();
    if (this.punchTimes.length >= 3) this.stats.bestPps = Math.max(this.stats.bestPps, this.punchTimes.length / 2);

    const c = this.combat;
    let dmg = c.atk;
    dmg *= 1 + Math.min(c.comboCap, Math.floor(this.combo / 10) * 0.1);
    if (speed > 3.5) dmg *= 1 + 0.01 * c.levels.velocidad;
    if (now < this.furyUntil) dmg *= c.fury.mult;
    let charged = false;
    if (this.charged) { this.charged = false; charged = true; dmg *= c.charge.mult; this.chargeReadyAt = now + c.charge.cd * (1 - (c.cooldown || 0)); }
    const inBurst = this.burst && now < this.burst.end;
    if (inBurst) { dmg *= 2; this.burst.count += 1; }
    const counter = now < this.counterUntil;
    if (counter) dmg *= c.counterMult;
    const crit = Math.random() < c.critChance;
    if (crit) dmg *= c.critMult;
    const mod = this.punchMod?.(now); // los modos especiales pueden cambiar el daño (p. ej. guardia del rival)
    if (mod) dmg *= mod.mult;
    dmg = Math.round(dmg);

    this.bossHp = Math.max(0, this.bossHp - dmg);
    this.stats.damage += dmg;
    this.bossFlash = 1;
    this.shake = Math.min(14, this.shake + (crit ? 10 : 4));
    const W = this.canvas.width, H = this.canvas.height;
    const hx = W * (0.5 + (side === 'left' ? -0.08 : 0.08) + (Math.random() - 0.5) * 0.12);
    const hy = H * (0.38 + (Math.random() - 0.5) * 0.15);
    this.fists.push({ side, t: now, x: hx, y: hy });
    this.burstParticles(hx, hy, crit ? 40 : 18, crit ? '#ffffff' : '#7fd8ff');
    this.floaters.push({ x: hx, y: hy - 20, text: (mod?.label ? mod.label + ' ' : '') + (charged ? '💥 ' : '') + (crit ? '¡CRÍTICO! ' : '') + fmtDmg(dmg), t: now, color: mod?.color || (crit ? '#ffe066' : counter ? '#5fffb0' : '#ffffff'), big: crit || mod?.big });
    sfx.hit(crit || charged);
    if (charged) this.shake = 26;
    if (this.bossHp <= 0) this.onEnemyDown();
  }

  // ---------- Fases ----------
  // Aliados del ejército: cada guerrero del escuadrón ataca cada tanto.
  updateAllies(now) {
    if (!this.allies?.length || this.ended || this.bossHp <= 0) return;
    this.allies.forEach((a, i) => {
      a.next ??= now + a.every * (0.5 + 0.2 * i);
      if (now < a.next) return;
      a.next = now + a.every * (0.85 + Math.random() * 0.3);
      const dmg = Math.round(this.combat.atk * a.mult);
      this.bossHp = Math.max(0, this.bossHp - dmg);
      this.stats.damage += dmg;
      this.stats.allyDamage = (this.stats.allyDamage || 0) + dmg;
      this.bossFlash = 0.6;
      const W = this.canvas.width, H = this.canvas.height;
      const x = W * (0.25 + 0.5 * Math.random()), y = H * 0.46;
      this.burstParticles(x, y, 14, '#c9a6ff');
      this.floaters.push({ x, y: y - 20, text: `${a.icon} ${fmtDmg(dmg)}`, t: now, color: '#d9c8ff' });
      sfx.hit(false);
      if (this.bossHp <= 0) this.onEnemyDown();
    });
  }

  startPhase(p, dur) {
    this.phase = p;
    this.phaseEnd = this.clock() + dur;
    if (p === 'round') {
      sfx.bell();
      say(`Ronda ${this.round}`);
      this.nextAttackAt = this.clock() + 5000 + Math.random() * 3000;
      this.burstDone = false;
      this.burstAt = this.clock() + (0.3 + Math.random() * 0.35) * dur;
      // Un ataque de ejercicio por ronda (no en el ring), lejos de la ráfaga.
      this.exerciseAt = this.portal.kind === 'ring' ? Infinity : this.clock() + (this.burstAt - this.clock() > dur * 0.45 ? 0.15 + Math.random() * 0.1 : 0.7 + Math.random() * 0.1) * dur;
      this.exercise = null;
      this.showBanner(`RONDA ${this.round}`, '¡A pelear!');
    }
    if (p === 'rest') {
      this.attack = null;
      this.exercise = null;
      this.burst = null;
      this.hp = Math.min(100, this.hp + 25);
      sfx.bell();
      say('Descanso. Tomá agua.');
      this.hud.onRest?.(true, this);
    }
  }

  skipRest() { if (this.phase === 'rest') this.phaseEnd = this.clock(); }

  showBanner(title, sub, color = '#7fd8ff', ms = 1400) {
    this.banner = { title, sub, color, t: this.clock(), ms };
  }

  update(now) {
    const left = this.phaseEnd - now;
    if (this.phase === 'countdown') {
      const n = Math.ceil(left / 1000);
      if (n !== this._cd && n <= 3 && n > 0) { this._cd = n; sfx.click(); say(String(n)); }
      if (left <= 0) this.startPhase('round', this.settings.roundSec * 1000);
    } else if (this.phase === 'round') {
      this.updateAllies(now);
      this.stats.activeSec += (now - this.lastFrameT) / 1000;
      // Ráfaga
      if (!this.burstDone && !this.attack && now >= this.burstAt) {
        this.burstDone = true;
        this.burst = { start: now, end: now + 8000, count: 0 };
        this.showBanner('¡RÁFAGA!', 'Daño x2 durante 8 segundos', '#ffe066', 1500);
        say('¡Ráfaga! Golpeá lo más rápido que puedas');
        sfx.warn();
      }
      if (this.burst && now >= this.burst.end && !this.burst.done) {
        this.burst.done = true;
        const pps = this.burst.count / 8;
        this.stats.burstPps = Math.max(this.stats.burstPps, pps);
        this.stats.bestPps = Math.max(this.stats.bestPps, pps);
        this.showBanner(`${pps.toFixed(1)} golpes/seg`, 'Ráfaga terminada', '#ffe066');
      }
      const inBurst = this.burst && now < this.burst.end;
      // Ataques de ejercicio (agarre, terremoto, rodillazos)
      if (!this.exercise && !this.attack && !inBurst && now >= this.exerciseAt && left > 18000) this.spawnExercise(now);
      if (this.exercise) this.updateExercise(now);
      // Ataques del jefe
      if (!this.attack && !this.exercise && !inBurst && now >= this.nextAttackAt && left > 3000) this.spawnAttack(now);
      if (this.attack && now >= this.attack.impact) this.resolveAttack(now);
      if (left <= 0) {
        if (this.round >= this.settings.rounds) this.finish(this.portal.horde ? (this.bossDefeated ? 'win' : 'escape') : this.bossHp <= 0 ? 'win' : 'escape');
        else this.startPhase('rest', this.settings.restSec * 1000);
      }
    } else if (this.phase === 'rest') {
      if (left <= 0) {
        this.hud.onRest?.(false, this);
        this.round += 1;
        this.startPhase('round', this.settings.roundSec * 1000);
      }
    }
    if (this.combo && now - this.lastPunchT > 1600) this.combo = 0;
  }

  // ---------- Ataques de ejercicio ----------
  // Agarre: aguantá agachado. Terremoto: 5 sentadillas lentas. Rodillazos: rodillas al pecho alternadas.
  spawnExercise(now) {
    this.exerciseAt = Infinity;
    const r = Math.random();
    const type = r < 0.34 ? 'grab' : r < 0.67 ? 'quake' : 'knees';
    const lvl = this.round - 1;
    const cfg = {
      grab: { label: '¡AGARRE!', voice: 'Te agarró. Bajá y aguantá', hint: 'Sentadilla isométrica: quedate abajo', need: 8 + lvl * 2, time: 3000 },
      quake: { label: '¡TERREMOTO!', voice: 'Terremoto. Cinco sentadillas', hint: 'Sentadillas lentas, sin saltar', need: 5, time: 16000 },
      knees: { label: '¡RODILLAZOS!', voice: 'Rodillas al pecho', hint: 'De pie, rodillas al pecho alternadas. Pisá suave', need: 10 + lvl * 2, time: 14000 },
    }[type];
    this.exercise = { type, ...cfg, start: now, phase: 'warn', goAt: now + 1600, count: 0, holdMs: 0, lastDown: now };
    this.showBanner(cfg.label, cfg.hint, '#ff9a3c', 1600);
    say(cfg.voice);
    sfx.warn();
    vibrate([80, 60, 80]);
  }

  onKnee(now) {
    const e = this.exercise;
    if (e?.type === 'knees' && e.phase === 'go') { e.count += 1; this.stats.knees += 1; sfx.click(); this.checkExercise(now); }
  }

  isDown(now) { return this.ducking || now - this.lastDuckT < 600; }

  updateExercise(now) {
    const e = this.exercise;
    if (e.phase === 'warn') {
      if (now >= e.goAt) { e.phase = 'go'; e.deadline = now + (e.type === 'grab' ? e.time + e.need * 1000 + 1500 : e.time); e.lastDown = now; }
      return;
    }
    if (e.type === 'grab') {
      const dt = now - (e.lastT || now);
      e.lastT = now;
      if (this.isDown(now)) { e.holdMs += dt; e.lastDown = now; this.stats.holdSec += dt / 1000; }
      // Si no bajás en 3 s, o subís más de 0,8 s después de haber empezado, te suelta un golpe.
      if ((e.holdMs === 0 && now - e.goAt > e.time) || (e.holdMs > 0 && now - e.lastDown > 800)) return this.failExercise(now);
      e.count = Math.floor(e.holdMs / 1000);
      this.checkExercise(now);
    }
    if (this.exercise && now >= e.deadline) this.failExercise(now);
  }

  checkExercise(now) {
    const e = this.exercise;
    if (!e || e.count < e.need) return;
    this.exercise = null;
    this.stats.exercisesOk += 1;
    this.nextAttackAt = now + 4000;
    this.counterUntil = now + (this.combat?.counterMs || 3000) + 1000;
    // Romper el ataque le hace daño al enemigo.
    const dmg = Math.round(this.bossMax * 0.12);
    this.bossHp = Math.max(0, this.bossHp - dmg);
    this.stats.damage += dmg;
    this.bossFlash = 1; this.shake = 18;
    this.burstParticles(this.canvas.width / 2, this.canvas.height * 0.42, 60, '#ffb13b');
    this.showBanner(e.type === 'grab' ? '¡TE SOLTASTE!' : e.type === 'quake' ? '¡AGUANTASTE EL TEMBLOR!' : '¡RODILLAZOS!', `−${dmg} al enemigo · contraataque`, '#5fffb0', 1500);
    sfx.win();
    if (this.bossHp <= 0) this.onEnemyDown();
  }

  failExercise(now) {
    const e = this.exercise;
    this.exercise = null;
    this.nextAttackAt = now + 4000;
    const missing = 1 - Math.min(1, e.count / e.need);
    const dmg = this.takeDamage(10 + 14 * missing);
    this.stats.hitsTaken += 1;
    this.combo = 0;
    this.redFlash = 1; this.shake = 22;
    sfx.hurt();
    vibrate([60, 40, 120]);
    this.showBanner(`-${dmg} VIDA`, e.type === 'grab' ? 'Te levantaste antes de tiempo' : `Te faltaron ${e.need - e.count}`, '#ff4d6d', 1300);
    if (this.hp <= 0) this.finish('lose');
  }

  drawExercise(now, W, H) {
    const e = this.exercise;
    if (!e || e.phase !== 'go') return;
    const { ctx } = this;
    const x = W * 0.12, y = H * 0.6, w = W * 0.76, h = W * 0.05;
    ctx.save();
    ctx.fillStyle = 'rgba(10, 8, 25, .75)';
    ctx.fillRect(x - 8, y - W * 0.11, w + 16, h + W * 0.15);
    ctx.fillStyle = 'rgba(255,255,255,.12)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#ffb13b';
    ctx.fillRect(x, y, w * Math.min(1, e.count / e.need), h);
    ctx.font = `900 italic ${Math.round(W * 0.06)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe2b0';
    const unit = e.type === 'grab' ? 's' : '';
    ctx.fillText(`${e.label.replace(/[¡!]/g, '')} ${e.count}${unit} / ${e.need}${unit}`, W / 2, y - W * 0.03);
    const tl = Math.max(0, Math.ceil((e.deadline - now) / 1000));
    ctx.font = `600 ${Math.round(W * 0.035)}px system-ui, sans-serif`;
    ctx.fillStyle = '#e8f4ff';
    ctx.fillText(e.type === 'grab' ? (e.holdMs ? 'Aguantá abajo…' : 'Bajá ya') : `${tl} s`, W / 2, y + h + W * 0.045);
    ctx.restore();
  }

  spawnAttack(now) {
    const type = Math.random() < 0.55 ? 'duck' : 'guard';
    const tele = Math.max(1300, 2000 - this.round * 150) + (this.extraTele || 0);
    this.attack = { type, start: now, impact: now + tele };
    this.showBanner(ATTACKS[type].label, ATTACKS[type].hint, '#ff4d6d', tele);
    say(ATTACKS[type].voice);
    sfx.warn();
    vibrate(80);
  }

  resolveAttack(now) {
    const a = this.attack;
    this.attack = null;
    this.nextAttackAt = now + 6000 + Math.random() * 5000 - this.round * 500;
    let ok = false;
    if (a.type === 'duck') ok = this.ducking || this.lastDuckT >= a.start - 200;
    if (a.type === 'guard') ok = this.guardNow && now - this.guardSince > 150;
    if (ok) {
      if (a.type === 'duck') { this.stats.dodges += 1; sfx.dodge(); } else { this.stats.blocks += 1; sfx.block(); }
      this.counterUntil = now + (this.combat?.counterMs || 3000);
      this.showBanner(a.type === 'duck' ? '¡ESQUIVA!' : '¡BLOQUEO!', `Contraataque: daño x${(this.combat?.counterMult || 1.5).toFixed(1).replace('.', ',')}`, '#5fffb0', 1200);
    } else {
      const raw = (this.enemy && !this.enemy.boss ? 9 : 14) * (this.portal.tier.mult || 1) + this.round * 2;
      const dmg = this.takeDamage(raw);
      this.stats.hitsTaken += 1;
      this.combo = 0;
      this.redFlash = 1;
      this.shake = 22;
      sfx.hurt();
      vibrate([60, 40, 120]);
      this.showBanner(`-${dmg} VIDA`, a.type === 'duck' ? 'Tenías que agacharte' : 'Tenías que subir la guardia', '#ff4d6d', 1100);
      if (this.hp <= 0) this.finish('lose');
    }
  }

  finish(result) {
    if (this.ended) return;
    this.ended = true;
    this.result = result;
    if (this.burst && !this.burst.done) {
      const secs = Math.max(1, (Math.min(this.clock(), this.burst.end) - this.burst.start) / 1000);
      if (secs >= 3) this.stats.burstPps = Math.max(this.stats.burstPps, this.burst.count / secs);
    }
    if (result === 'win') { sfx.win(); say('¡Jefe derrotado!'); this.showBanner('¡JEFE DERROTADO!', '', '#ffe066', 2500); }
    if (result === 'lose') { sfx.lose(); say('Caíste'); this.showBanner('CAÍSTE', '', '#ff4d6d', 2500); }
    if (result === 'escape') { sfx.lose(); say('El jefe escapó'); this.showBanner('EL JEFE ESCAPÓ', '', '#a67bff', 2500); }
    if (result === 'quit') { this.stop(); this.onEnd(this.summary()); return; }
    setTimeout(() => { this.stop(); this.onEnd(this.summary()); }, 2600);
  }

  summary() {
    return {
      result: this.result,
      portal: this.portal,
      bossLeft: this.portal.horde ? (this.bossDefeated ? 0 : this.bossHp) : this.bossHp,
      bossMax: this.bossMax,
      kills: this.kills,
      lootKills: this.lootKills,
      bossDefeated: this.portal.horde ? this.bossDefeated : this.result === 'win',
      holdSec: Math.round(this.stats.holdSec),
      rounds: this.round,
      ...this.stats,
    };
  }

  stop() { cancelAnimationFrame(this.raf); this.stopped = true; }

  // ---------- Pausa ----------
  // Reloj propio: en pausa no avanza, así los ataques, rondas y cooldowns quedan congelados.
  clock() { return (this.pausedAt ?? performance.now()) - (this.pausedMs || 0); }
  get paused() { return this.pausedAt !== null && this.pausedAt !== undefined; }
  pause() { if (!this.paused && !this.ended) { this.pausedAt = performance.now(); this.onPauseChange?.(true); } }
  resume() {
    if (!this.paused) return;
    this.pausedMs += performance.now() - this.pausedAt;
    this.pausedAt = null;
    this.onPauseChange?.(false);
  }
  togglePause() { this.paused ? this.resume() : this.pause(); }

  drawPause() {
    const { ctx } = this;
    const W = this.canvas.width, H = this.canvas.height;
    ctx.save();
    ctx.fillStyle = 'rgba(5,8,20,.72)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = `900 ${Math.round(W * 0.12)}px "Chakra Petch", system-ui, sans-serif`;
    ctx.fillText('PAUSA', W / 2, H * 0.42);
    ctx.font = `600 ${Math.round(W * 0.038)}px system-ui, sans-serif`;
    ctx.fillStyle = '#bfe9ff';
    ctx.fillText('Tomá agua. Para seguir: las dos manos arriba', W / 2, H * 0.5);
    ctx.fillText('de la cabeza 1 segundo, o tocá Seguir.', W / 2, H * 0.5 + W * 0.05);
    ctx.restore();
  }

  // ---------- Dibujo ----------
  frame() {
    if (this.stopped) return;
    const now = this.clock();
    if (this.frameGap && this.lastFrameT && now - this.lastFrameT < this.frameGap - 4 && !this.paused) {
      this.raf = requestAnimationFrame((t) => this.frame(t));
      return;
    }
    this.watchPerf(now);
    this.resize();
    if (!this.ended && !this.paused) this.update(now);
    this.draw(now);
    if (this.paused) this.drawPause();
    this.hud.update?.(this, now);
    this.lastFrameT = now;
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  // Si los cuadros tardan mucho seguido, baja la calidad un escalón (y lo recuerda para la próxima pelea).
  watchPerf(now) {
    const dt = now - (this.lastFrameT || now);
    if (dt <= 0 || dt > 500 || this.paused) return; // pestaña en segundo plano, pausa, etc.
    this.frameMs = this.frameMs * 0.95 + dt * 0.05;
    if (!this.gfxAuto || this.gfx <= 0 || now - this.t0 < 2500) return;
    const target = this.frameGap || 16.7;
    this.slowFrames = this.frameMs > target * 1.45 ? this.slowFrames + 1 : 0;
    if (this.slowFrames > (this.frameGap ? 30 : 60)) {
      this.gfx -= 1;
      this.slowFrames = 0;
      this.frameMs = target;
      try { localStorage.setItem(GFX_KEY, String(this.gfx)); } catch {}
    }
  }

  resize() {
    const c = this.canvas;
    const dpr = Math.min([0.75, 1.25, 2][this.gfx] ?? 2, window.devicePixelRatio || 1);
    const w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  }

  burstParticles(x, y, n, color) {
    if (this.gfx === 0) n = Math.ceil(n / 3); else if (this.gfx === 1) n = Math.ceil(n * 0.6);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = 2 + Math.random() * 9;
      this.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, color, r: 1 + Math.random() * 3 });
    }
  }

  draw(now) {
    const { ctx } = this;
    const W = this.canvas.width, H = this.canvas.height;
    const hue = this.portal.boss.hue;
    this.watchEnemy(now, W, H);
    ctx.save();
    const sx = (Math.random() - 0.5) * this.shake, sy = (Math.random() - 0.5) * this.shake;
    this.shake *= 0.85;
    // Cámara: se acerca un poco con cada golpe y mucho en el golpe final.
    const kc = this.killCam ? Math.max(0, 1 - (now - this.killCam.t) / this.killCam.ms) : 0;
    const zoom = 1 + (this.bossFlash || 0) * 0.014 + Math.sin(kc * Math.PI) * 0.09;
    ctx.translate(W / 2 + sx, H * 0.45 + sy);
    ctx.scale(zoom, zoom);
    ctx.translate(-W / 2, -H * 0.45);

    this.drawBackground(now, W, H);
    if (this.gfx >= 1) this.drawGodRays(now, W, H);

    // El enemigo nuevo se materializa desde el portal.
    const sp = this._spawnT ? Math.max(0, Math.min(1, (now - this._spawnT) / 500)) : 1;
    ctx.save();
    if (sp < 1) {
      const e = 1 - (1 - sp) ** 3;
      ctx.globalAlpha = e;
      ctx.translate(W / 2, H * 0.45); ctx.scale(0.6 + 0.4 * e, 0.6 + 0.4 * e); ctx.translate(-W / 2, -H * 0.45);
    }
    this.drawBoss(now, W, H);
    ctx.restore();
    if (sp < 1) this.drawSpawnFlash(sp, W, H);
    this.drawDeathFx(now, W, H);

    // Puños del cazador
    this.fists = this.fists.filter((f) => now - f.t < 220);
    for (const f of this.fists) {
      const k = (now - f.t) / 220;
      if (this.combat?.weapon) { this.drawWeapon(f, k, W, H); continue; }
      const fromX = f.side === 'left' ? W * 0.12 : W * 0.88;
      const fromY = H * 1.02;
      const x = fromX + (f.x - fromX) * Math.min(1, k * 2.2);
      const y = fromY + (f.y - fromY) * Math.min(1, k * 2.2);
      const trail = ctx.createLinearGradient(fromX, fromY, x, y);
      trail.addColorStop(0, 'rgba(80, 160, 255, 0)');
      trail.addColorStop(1, `rgba(150, 225, 255, ${0.75 * (1 - k)})`);
      ctx.strokeStyle = trail;
      ctx.lineWidth = W * 0.07 * (1 - k * 0.5);
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(fromX, fromY); ctx.lineTo(x, y); ctx.stroke();
      ctx.shadowColor = '#4fc3ff'; ctx.shadowBlur = 30;
      const fist = ctx.createRadialGradient(x, y, 0, x, y, W * 0.06);
      fist.addColorStop(0, `rgba(255, 255, 255, ${1 - k})`);
      fist.addColorStop(0.45, `rgba(140, 215, 255, ${0.9 * (1 - k)})`);
      fist.addColorStop(1, 'rgba(80, 120, 255, 0)');
      ctx.fillStyle = fist;
      ctx.beginPath(); ctx.arc(x, y, W * 0.06, 0, Math.PI * 2); ctx.fill();
      if (k < 0.5) { // onda de impacto
        ctx.strokeStyle = `rgba(200, 240, 255, ${0.8 * (1 - k * 2)})`;
        ctx.lineWidth = W * 0.006;
        ctx.beginPath(); ctx.arc(f.x, f.y, W * (0.03 + k * 0.18), 0, Math.PI * 2); ctx.stroke();
      }
      ctx.shadowBlur = 0;
    }

    // Chispas
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const p of this.particles) {
      p.x += p.vx; p.y += p.vy; p.vy += 0.25; p.vx *= 0.96; p.life -= 0.03;
      ctx.fillStyle = p.color;
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (W / 400), 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Números de daño: saltan con rebote y caen en arco
    this.floaters = this.floaters.filter((f) => now - f.t < 950);
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    for (const f of this.floaters) {
      const k = (now - f.t) / 950;
      f.dx ??= (Math.random() - 0.5) * W * 0.12;
      const pop = k < 0.12 ? 0.6 + (k / 0.12) * 0.7 : 1.3 - Math.min(0.3, (k - 0.12) * 1.5);
      const size = Math.round(W * (f.big ? 0.08 : 0.055) * pop);
      const x = f.x + f.dx * k, y = f.y - H * 0.09 * Math.sin(Math.min(1, k * 1.4) * Math.PI * 0.6) + (k > 0.6 ? (k - 0.6) * H * 0.06 : 0);
      ctx.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
      ctx.font = `italic 900 ${size}px "Chakra", system-ui, sans-serif`;
      ctx.strokeStyle = 'rgba(5, 3, 15, 0.85)'; ctx.lineWidth = size * 0.18;
      ctx.strokeText(f.text, x, y);
      if (f.big) { ctx.shadowColor = f.color; ctx.shadowBlur = size * 0.6; }
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, x, y);
      ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = 1;

    if (this.gfx >= 1) this.drawFog(now, W, H);
    this.drawVignette(W, H);
    if (this.hp > 0 && this.hp < 35 && !this.ended) { // latido rojo con poca vida
      const beat = Math.max(0, Math.sin(now / 160)) ** 8;
      const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.7);
      v.addColorStop(0, 'rgba(255,0,40,0)'); v.addColorStop(1, `rgba(255,0,40,${0.25 + beat * 0.35})`);
      ctx.fillStyle = v; ctx.fillRect(-20, -20, W + 40, H + 40);
    }

    // Ataque en preparación
    this.drawAttack(now, W, H);
    if (this.redFlash > 0.02) {
      ctx.fillStyle = `rgba(255, 0, 40, ${this.redFlash * 0.45})`;
      ctx.fillRect(-20, -20, W + 40, H + 40);
      this.redFlash *= 0.9;
    }
    if (this.burst && now < this.burst.end) {
      ctx.strokeStyle = `rgba(255, 224, 102, ${0.5 + 0.4 * Math.sin(now / 80)})`;
      ctx.lineWidth = W * 0.02;
      ctx.strokeRect(0, 0, W, H);
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0); // carteles y franjas sin zoom ni temblor
    // Cartel grande: franja de luz que cruza la pantalla y título con brillo
    if (this.banner) {
      const b = this.banner;
      const k = (now - b.t) / b.ms;
      if (k > 1) this.banner = null;
      else {
        const pop = Math.min(1, k * 7);
        const out = k > 0.82 ? (1 - k) / 0.18 : 1;
        const y = H * 0.66;
        const bandH = W * (b.sub ? 0.2 : 0.15) * Math.min(1, k * 10);
        ctx.globalAlpha = out;
        const band = ctx.createLinearGradient(0, 0, W, 0);
        band.addColorStop(0, 'rgba(0,0,0,0)'); band.addColorStop(0.5, 'rgba(5,3,15,0.72)'); band.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = band; ctx.fillRect(0, y - bandH * 0.62, W, bandH);
        const edge = ctx.createLinearGradient(0, 0, W, 0);
        edge.addColorStop(0, 'rgba(0,0,0,0)'); edge.addColorStop(0.5, b.color); edge.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = edge;
        const ew = W * Math.min(1, k * 4);
        ctx.fillRect(W / 2 - ew / 2, y - bandH * 0.62, ew, Math.max(2, W * 0.004));
        ctx.fillRect(W / 2 - ew / 2, y + bandH * 0.38, ew, Math.max(2, W * 0.004));
        ctx.textAlign = 'center';
        const size = Math.round(W * 0.105 * (1.35 - 0.35 * pop));
        ctx.font = `italic 900 ${size}px "Chakra", system-ui, sans-serif`;
        ctx.shadowColor = b.color; ctx.shadowBlur = 30;
        ctx.fillStyle = b.color;
        ctx.fillText(b.title, W / 2 + (1 - pop) * W * 0.1, y);
        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.globalAlpha = out * (1 - pop) ;
        ctx.fillText(b.title, W / 2 + (1 - pop) * W * 0.1, y);
        ctx.globalAlpha = out;
        if (b.sub) {
          ctx.font = `600 ${Math.round(W * 0.042)}px "Chakra", system-ui, sans-serif`;
          ctx.fillStyle = '#e8f4ff';
          ctx.fillText(b.sub, W / 2, y + W * 0.07);
        }
        ctx.globalAlpha = 1;
      }
    }
    this.drawLetterbox(now, W, H);
    ctx.restore();
  }

  // ---------- Efectos de cine ----------
  // Detecta cuándo cae un enemigo (o aparece uno nuevo) para disparar los efectos.
  watchEnemy(now, W, H) {
    const e = this.enemy || null;
    if (e !== this._seenEnemy) {
      const prev = this._seenEnemy;
      if (prev) this.startDeath(prev, now, W, H);
      if (e && prev !== undefined) this._spawnT = now + (prev?.boss ? 1100 : e.boss ? 300 : 120);
      this._seenEnemy = e;
    }
    if (!this.portal.horde && this.bossHp <= 0 && !this._koDone) { this._koDone = true; this.startDeath({ boss: true, look: this.portal.boss }, now, W, H); }
  }

  startDeath(prev, now, W, H) {
    const big = !!prev.boss;
    const hue = prev.look?.hue ?? this.portal.boss.hue;
    this.deaths ||= [];
    const look = prev.look || {};
    this.deaths.push({ t: now, big, hue, img: big && look.shape !== 'swarm' ? artImage('jefes', look.name || prev.name) : null });
    const cx = W / 2, cy = H * 0.42;
    for (let i = 0; i < (big ? 140 : 45); i++) {
      const a = Math.random() * Math.PI * 2, v = (big ? 4 : 2) + Math.random() * (big ? 16 : 9);
      this.particles.push({ x: cx + (Math.random() - 0.5) * W * 0.3, y: cy + (Math.random() - 0.5) * H * 0.25, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 3, life: 1.2, color: `hsl(${hue + Math.random() * 40}, 100%, ${60 + Math.random() * 30}%)`, r: 1 + Math.random() * (big ? 5 : 3) });
    }
    if (big) { this.killCam = { t: now, ms: 1600 }; this.shake = 30; this.whiteFlash = 1; }
    else this.whiteFlash = Math.max(this.whiteFlash || 0, 0.35);
  }

  drawDeathFx(now, W, H) {
    const { ctx } = this;
    this.deaths = (this.deaths || []).filter((d) => now - d.t < (d.big ? 1600 : 700));
    for (const d of this.deaths) {
      const ms = d.big ? 1600 : 700;
      const k = (now - d.t) / ms;
      const cx = W / 2, cy = H * 0.42;
      if (d.img && k < 0.65) { // el jefe se desintegra en luz
        const kk = k / 0.65;
        const h = H * 0.62 * (1 + kk * 0.15), w = h * (d.img.width / d.img.height);
        const x = W / 2 - w / 2 + (Math.random() - 0.5) * W * 0.03 * (1 - kk), y = H * 0.44 - h / 2 - kk * H * 0.04;
        ctx.save();
        ctx.globalAlpha = 1 - kk;
        ctx.drawImage(d.img, x, y, w, h);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.min(1, kk * 3) * (1 - kk);
        ctx.drawImage(d.img, x, y, w, h); ctx.drawImage(d.img, x, y, w, h);
        ctx.restore();
      }
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < (d.big ? 3 : 1); i++) { // anillos de energía
        const kk = Math.max(0, k * (d.big ? 1.4 : 1) - i * 0.12);
        if (kk <= 0 || kk >= 1) continue;
        ctx.strokeStyle = `hsla(${d.hue + 20}, 100%, 75%, ${(1 - kk) * 0.9})`;
        ctx.lineWidth = W * 0.02 * (1 - kk);
        const rr = d.big ? 0.9 : 0.45;
        ctx.beginPath(); ctx.ellipse(cx, cy, W * rr * kk, W * rr * 0.6 * kk, 0, 0, Math.PI * 2); ctx.stroke();
      }
      if (d.big && k < 0.7) { // rayos de luz que salen del cuerpo
        const a = (1 - k / 0.7);
        for (let i = 0; i < 14; i++) {
          const ang = (i / 14) * Math.PI * 2 + now / 900;
          const len = Math.max(W, H) * (0.4 + 0.6 * Math.min(1, k * 4));
          const g = ctx.createLinearGradient(cx, cy, cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
          g.addColorStop(0, `hsla(${d.hue + 30}, 100%, 85%, ${0.5 * a})`); g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(ang - 0.06) * len, cy + Math.sin(ang - 0.06) * len);
          ctx.lineTo(cx + Math.cos(ang + 0.06) * len, cy + Math.sin(ang + 0.06) * len);
          ctx.closePath(); ctx.fill();
        }
      }
      ctx.restore();
    }
    if (this.whiteFlash > 0.02) {
      ctx.fillStyle = `rgba(255, 250, 240, ${this.whiteFlash * 0.75})`;
      ctx.fillRect(-W, -H, W * 3, H * 3);
      this.whiteFlash *= 0.88;
    }
  }

  drawSpawnFlash(sp, W, H) {
    const { ctx } = this;
    const cx = W / 2, cy = H * 0.42;
    const r = W * (0.1 + sp * 0.6);
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, `rgba(255,255,255,${0.6 * (1 - sp)})`);
    g.addColorStop(0.5, `hsla(${this.portal.boss.hue}, 100%, 70%, ${0.35 * (1 - sp)})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2); ctx.restore();
  }

  // Rayos de luz que salen del portal, detrás del enemigo.
  drawGodRays(now, W, H) {
    const { ctx } = this;
    const hue = this.portal.boss.hue;
    const cx = W / 2, cy = H * 0.3;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 7; i++) {
      const ang = Math.PI / 2 + Math.sin(now / 3000 + i * 1.7) * 0.9;
      const w = 0.05 + 0.04 * Math.sin(now / 1700 + i);
      const len = H * 0.9;
      const g = ctx.createLinearGradient(cx, cy, cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
      g.addColorStop(0, `hsla(${hue + 20}, 100%, 75%, ${0.1 + 0.05 * Math.sin(now / 800 + i)})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(ang - w) * len, cy + Math.sin(ang - w) * len);
      ctx.lineTo(cx + Math.cos(ang + w) * len, cy + Math.sin(ang + w) * len);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  // Niebla baja que se mueve por delante del enemigo.
  drawFog(now, W, H) {
    const { ctx } = this;
    const hue = this.portal.boss.hue;
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const x = ((now / (9000 + i * 4000)) % 1) * W * 2 - W * 0.5 + i * W * 0.4;
      const y = H * (0.8 + i * 0.06);
      const r = W * (0.55 + i * 0.15);
      ctx.globalAlpha = (0.1 - i * 0.02) * 10;
      for (const xx of [x - W * 1.5, x, x + W * 1.5]) {
        if (xx + r < 0 || xx - r > W) continue;
        ctx.drawImage(this.fogSprite(hue), xx - r, y - r, r * 2, r * 2);
      }
    }
    ctx.restore();
  }

  // Mancha de niebla dibujada una sola vez (antes eran 9 degradados por cuadro).
  fogSprite(hue) {
    if (this._fog?.hue === hue) return this._fog.c;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, `hsla(${hue}, 40%, 60%, 0.1)`);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    this._fog = { hue, c };
    return c;
  }

  // Franjas negras de cine en los momentos grandes.
  drawLetterbox(now, W, H) {
    const { ctx } = this;
    const kc = this.killCam ? (now - this.killCam.t) / this.killCam.ms : 1;
    const target = kc < 1 ? Math.sin(Math.min(1, kc) * Math.PI) : 0;
    this._lb = (this._lb || 0) + (target - (this._lb || 0)) * 0.15;
    if (this._lb < 0.01) return;
    const h = H * 0.09 * this._lb;
    ctx.fillStyle = '#000';
    ctx.fillRect(-W, -H, W * 3, H + h);
    ctx.fillRect(-W, H - h, W * 3, H + h);
  }

  // Fondo del portal: cielo, remolino detrás del jefe, piso con grilla y partículas.
  drawBackground(now, W, H) {
    const { ctx } = this;
    const hue = this.portal.boss.hue;
    const bg = artImage('fondos', this.portal.tier?.id || 'normal');
    // El cielo y la imagen de fondo no cambian: se dibujan una vez en un canvas aparte y se copian.
    const key = `${W}x${H}:${hue}:${bg ? 1 : 0}`;
    if (this._bg?.key !== key) {
      const c = document.createElement('canvas');
      c.width = W + 40; c.height = H + 40;
      const b = c.getContext('2d', { alpha: false });
      b.translate(20, 20);
      const g = b.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, `hsl(${hue}, 50%, 5%)`);
      g.addColorStop(0.55, `hsl(${hue}, 55%, 13%)`);
      g.addColorStop(1, `hsl(${hue}, 45%, 3%)`);
      b.fillStyle = g;
      b.fillRect(-20, -20, W + 40, H + 40);
      if (bg) {
        const sc = Math.max(W / bg.width, H / bg.height);
        b.globalAlpha = 0.85;
        b.drawImage(bg, (W - bg.width * sc) / 2, (H - bg.height * sc) / 2, bg.width * sc, bg.height * sc);
      }
      this._bg = { key, c };
    }
    ctx.drawImage(this._bg.c, -20, -20);
    if (!bg) {
      this.drawVortex(now, W, H, hue);
    }

    if (!bg) this.drawFloor(now, W, H, hue);
    if (this.gfx === 0) return;

    // Partículas flotando
    for (const p of this.bgSeed) {
      p.y -= p.v * 0.05;
      if (p.y < 0) p.y = 1;
      ctx.fillStyle = `hsla(${hue + 20}, 90%, 70%, ${0.25 + 0.3 * Math.sin(now / 600 + p.x * 10) ** 2})`;
      ctx.beginPath(); ctx.arc(p.x * W, p.y * H, p.s * (W / 400), 0, Math.PI * 2); ctx.fill();
    }
  }

  drawFloor(now, W, H, hue) {
    const { ctx } = this;
    const hz = H * 0.72;
    const floor = ctx.createLinearGradient(0, hz, 0, H);
    floor.addColorStop(0, `hsla(${hue}, 60%, 8%, 0.6)`);
    floor.addColorStop(1, `hsla(${hue}, 50%, 2%, 0.95)`);
    ctx.fillStyle = floor;
    ctx.fillRect(-20, hz, W + 40, H - hz + 20);
    ctx.strokeStyle = `hsla(${hue + 10}, 90%, 60%, 0.18)`;
    ctx.lineWidth = Math.max(1, W * 0.002);
    ctx.beginPath();
    for (let i = -8; i <= 8; i++) { ctx.moveTo(W / 2 + i * W * 0.04, hz); ctx.lineTo(W / 2 + i * W * 0.3, H); }
    const off = (now / 1400) % 1;
    for (let i = 0; i < 7; i++) { const t = ((i + off) / 7) ** 2; const y = hz + t * (H - hz); ctx.moveTo(0, y); ctx.lineTo(W, y); }
    ctx.stroke();
    const line = ctx.createLinearGradient(0, 0, W, 0);
    line.addColorStop(0, 'transparent'); line.addColorStop(0.5, `hsla(${hue + 10}, 100%, 70%, 0.7)`); line.addColorStop(1, 'transparent');
    ctx.fillStyle = line;
    ctx.fillRect(0, hz - 1, W, Math.max(2, W * 0.004));

  }

  // Remolino del portal que gira detrás del jefe.
  drawVortex(now, W, H, hue) {
    const { ctx } = this;
    const cx = W / 2, cy = H * 0.42, R = Math.min(W, H) * 0.62;
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
    glow.addColorStop(0, `hsla(${hue + 20}, 100%, 70%, 0.35)`);
    glow.addColorStop(0.35, `hsla(${hue}, 90%, 45%, 0.18)`);
    glow.addColorStop(1, `hsla(${hue}, 80%, 30%, 0)`);
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, 0.92);
    ctx.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const r = R * (0.25 + i * 0.085);
      const rot = (now / (2200 + i * 500)) * (i % 2 ? -1 : 1) + i;
      ctx.strokeStyle = `hsla(${hue + i * 6}, 95%, ${60 + i * 2}%, ${0.32 - i * 0.025})`;
      ctx.lineWidth = Math.max(1, W * (0.012 - i * 0.0009));
      for (let j = 0; j < 3; j++) {
        ctx.beginPath();
        ctx.arc(0, 0, r, rot + (j * Math.PI * 2) / 3, rot + (j * Math.PI * 2) / 3 + 1.1);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  drawVignette(W, H) {
    const { ctx } = this;
    if (this._vig?.W !== W || this._vig?.H !== H) {
      const v = ctx.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.35, W / 2, H * 0.45, Math.max(W, H) * 0.75);
      v.addColorStop(0, 'rgba(0,0,0,0)');
      v.addColorStop(1, 'rgba(0,0,0,0.7)');
      this._vig = { W, H, v };
    }
    ctx.fillStyle = this._vig.v;
    ctx.fillRect(-20, -20, W + 40, H + 40);
  }

  // Dibuja una imagen de ChatGPT como jefe/rival, con respiración, brillo al recibir golpes y aura.
  drawArt(img, now, W, H, { hue, dead, charging, cyK = 0.44, hK = 0.62 }) {
    const { ctx } = this;
    const h = H * hK * (1 + Math.sin(now / 700) * 0.012);
    const w = h * (img.width / img.height);
    const x = W / 2 - w / 2 + (this.bossFlash > 0.1 ? (Math.random() - 0.5) * W * 0.02 : 0);
    const y = H * cyK - h / 2 - (charging ? H * 0.02 : 0);
    ctx.save();
    if (dead) ctx.globalAlpha = Math.max(0, 1 - (now - (this._deadT ||= now)) / 2000);
    ctx.shadowColor = charging ? '#ff2d55' : `hsl(${hue}, 100%, 60%)`;
    ctx.shadowBlur = W * 0.06;
    ctx.drawImage(img, x, y, w, h);
    ctx.shadowBlur = 0;
    if (this.bossFlash > 0.05) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha *= Math.min(1, this.bossFlash);
      ctx.drawImage(img, x, y, w, h);
    }
    ctx.restore();
    this.bossFlash *= 0.8;
  }

  // Cada arma deja un rastro distinto: dagas = dos cortes finos, espada = arco,
  // hacha = tajo pesado naranja, lanza = estocada recta.
  drawWeapon(f, k, W, H) {
    const { ctx } = this;
    const w = this.combat.weapon;
    const a = 1 - k;
    const dir = f.side === 'left' ? 1 : -1;
    ctx.save();
    ctx.lineCap = 'round';
    if (w === 'dagas') {
      ctx.shadowColor = '#7df9ff'; ctx.shadowBlur = 18;
      ctx.strokeStyle = `rgba(200, 250, 255, ${a})`;
      ctx.lineWidth = W * 0.012;
      for (const off of [-0.03, 0.03]) {
        ctx.beginPath();
        ctx.moveTo(f.x - dir * W * 0.12, f.y - W * (0.1 - off));
        ctx.lineTo(f.x + dir * W * 0.12, f.y + W * (0.1 + off));
        ctx.stroke();
      }
    } else if (w === 'espada') {
      ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 24;
      ctx.strokeStyle = `rgba(235, 245, 255, ${a})`;
      ctx.lineWidth = W * 0.022 * (1 - k * 0.6);
      const start = dir > 0 ? Math.PI * 1.1 : -Math.PI * 0.1;
      ctx.beginPath();
      ctx.arc(f.x, f.y + W * 0.08, W * 0.2, start, start + dir * Math.PI * 0.8 * Math.min(1, k * 3), dir < 0);
      ctx.stroke();
    } else if (w === 'hacha') {
      ctx.shadowColor = '#ff7a2f'; ctx.shadowBlur = 30;
      ctx.strokeStyle = `rgba(255, 170, 90, ${a})`;
      ctx.lineWidth = W * 0.045 * (1 - k * 0.5);
      ctx.beginPath();
      ctx.moveTo(f.x - dir * W * 0.05, f.y - W * 0.2);
      ctx.quadraticCurveTo(f.x + dir * W * 0.1, f.y, f.x - dir * W * 0.02, f.y + W * 0.18);
      ctx.stroke();
    } else if (w === 'lanza') {
      ctx.shadowColor = '#a67bff'; ctx.shadowBlur = 22;
      const fromX = f.side === 'left' ? W * 0.2 : W * 0.8;
      const reach = Math.min(1, k * 3);
      const x = fromX + (f.x - fromX) * reach, y = H * 0.95 + (f.y - H * 0.95) * reach;
      ctx.strokeStyle = `rgba(210, 190, 255, ${a})`;
      ctx.lineWidth = W * 0.014;
      ctx.beginPath(); ctx.moveTo(fromX, H * 0.95); ctx.lineTo(x, y); ctx.stroke();
      ctx.fillStyle = `rgba(255, 255, 255, ${a})`;
      ctx.beginPath(); ctx.arc(x, y, W * 0.025, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  drawAttack(now, W, H) {
    this.drawExercise(now, W, H);
    if (!this.attack) return;
    const { ctx } = this;
    const k = (now - this.attack.start) / (this.attack.impact - this.attack.start);
    const pulse = 0.35 + 0.35 * Math.abs(Math.sin(now / 90));
    const edge = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.7);
    edge.addColorStop(0, 'rgba(255,40,80,0)'); edge.addColorStop(1, `rgba(255,40,80,${pulse})`);
    ctx.fillStyle = edge;
    ctx.fillRect(-20, -20, W + 40, H + 40);
    // Anillo que se cierra
    ctx.strokeStyle = '#ff4d6d';
    ctx.lineWidth = W * 0.015;
    ctx.beginPath(); ctx.arc(W / 2, H * 0.5, Math.max(0, W * 0.5 * (1 - k) + W * 0.05), 0, Math.PI * 2); ctx.stroke();
  }

  drawBoss(now, W, H) {
    const { ctx } = this;
    const b = this.enemy?.look || this.portal.boss;
    const hue = b.hue;
    const cx = W / 2;
    const charging = !!this.attack;
    const breathe = Math.sin(now / 700) * H * 0.008;
    const s = Math.min(W, H * 0.75) * 0.0028 * (b.scale || 1); // escala
    const cy = H * 0.42 + breathe - (charging ? H * 0.02 : 0);
    const dead = this.bossHp <= 0;
    const img = b.shape !== 'swarm' && (artImage('jefes', b.name) || artImage('monstruos', b.name));
    if (img) return this.drawArt(img, now, W, H, { hue, dead, charging, hK: 0.62 * Math.max(0.8, b.scale || 1), cyK: b.scale && b.scale < 1 ? 0.47 : 0.44 });
    ctx.save();
    ctx.translate(cx, cy);
    if (dead) { ctx.globalAlpha = Math.max(0, 1 - (now - (this._deadT ||= now)) / 2000); }
    ctx.scale(s, s);

    // Aura
    const aura = ctx.createRadialGradient(0, 0, 10, 0, 0, 190);
    aura.addColorStop(0, `hsla(${charging ? 350 : hue}, 90%, 55%, 0.45)`);
    aura.addColorStop(1, `hsla(${hue}, 90%, 40%, 0)`);
    ctx.fillStyle = aura;
    ctx.beginPath(); ctx.arc(0, 0, 190, 0, Math.PI * 2); ctx.fill();

    const body = `hsl(${hue}, 25%, ${12 + this.bossFlash * 30}%)`;
    const edge = `hsl(${hue}, 80%, ${55 + this.bossFlash * 25}%)`;
    this.bossFlash *= 0.8;
    ctx.fillStyle = body;
    ctx.strokeStyle = edge;
    ctx.lineWidth = 3;
    ctx.shadowColor = edge; ctx.shadowBlur = 15;

    if (b.shape === 'swarm') {
      // Oleada: varios enemigos chicos; van cayendo a medida que les sacás vida.
      const n = Math.max(1, Math.ceil(9 * (this.bossHp / this.bossMax)));
      const spots = [[0, 0], [-110, -30], [110, -30], [-60, 70], [60, 70], [-160, 60], [160, 60], [-40, -120], [40, -120]];
      for (let i = 0; i < n; i++) {
        const [x, y] = spots[i];
        const bob = Math.sin(now / 300 + i) * 8;
        ctx.save();
        ctx.translate(x, y + bob);
        ctx.fillStyle = body; ctx.strokeStyle = edge; ctx.lineWidth = 3;
        ctx.shadowColor = edge; ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.moveTo(-34, -10); ctx.lineTo(0, -38); ctx.lineTo(34, -10); ctx.lineTo(26, 30); ctx.lineTo(-26, 30); ctx.closePath();
        ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-30, 0); ctx.lineTo(-52, -18 + Math.sin(now / 120 + i) * 6); ctx.moveTo(30, 0); ctx.lineTo(52, -18 + Math.cos(now / 120 + i) * 6); ctx.stroke();
        ctx.shadowColor = b.eye; ctx.shadowBlur = 16;
        ctx.fillStyle = charging ? '#ffffff' : b.eye;
        ctx.beginPath(); ctx.ellipse(-10, -8, 6, 3, 0.3, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(10, -8, 6, 3, -0.3, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      ctx.restore();
      return;
    }

    const poly = (pts) => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill(); ctx.stroke(); };

    if (b.shape === 'knight') {
      poly([[-70, -20], [70, -20], [95, 160], [-95, 160]]); // capa/torso
      poly([[-120, -40], [-55, -60], [-45, 10], [-110, 30]]); // hombrera izq
      poly([[120, -40], [55, -60], [45, 10], [110, 30]]); // hombrera der
      poly([[-40, -130], [40, -130], [48, -60], [0, -35], [-48, -60]]); // casco
      poly([[-38, -120], [-70, -175], [-30, -135]]); // cuerno
      poly([[38, -120], [70, -175], [30, -135]]);
      poly([[-15, -10], [15, -10], [10, 120], [-10, 120]]); // detalle
    } else if (b.shape === 'golem') {
      poly([[-90, -50], [90, -50], [110, 120], [-110, 120]]);
      poly([[-150, -60], [-90, -70], [-85, 60], [-160, 50]]);
      poly([[150, -60], [90, -70], [85, 60], [160, 50]]);
      poly([[-50, -130], [50, -130], [60, -55], [-60, -55]]);
      ctx.fillStyle = `hsla(${hue + 30}, 90%, 65%, 0.9)`;
      poly([[-120, -70], [-110, -115], [-100, -68]]);
      poly([[110, -75], [125, -125], [135, -70]]);
      poly([[-20, -50], [-5, -95], [10, -50]]);
      ctx.fillStyle = body;
    } else {
      poly([[-80, -30], [80, -30], [100, 140], [-100, 140]]);
      poly([[-75, -140], [75, -140], [90, -40], [0, -5], [-90, -40]]);
      poly([[-70, -135], [-95, -200], [-40, -145]]);
      poly([[70, -135], [95, -200], [40, -145]]);
      ctx.fillStyle = '#0b0710';
      poly([[-45, -45], [45, -45], [25, -20], [-25, -20]]); // fauces
      ctx.fillStyle = body;
    }
    // Ojos
    ctx.shadowColor = b.eye; ctx.shadowBlur = 25;
    ctx.fillStyle = charging ? '#ffffff' : b.eye;
    const ey = b.shape === 'golem' ? -95 : b.shape === 'beast' ? -90 : -85;
    ctx.beginPath(); ctx.ellipse(-20, ey, 11, 5, 0.25, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(20, ey, 11, 5, -0.25, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}
