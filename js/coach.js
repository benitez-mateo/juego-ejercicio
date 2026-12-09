// Guía de voz para las series con cámara: te dice qué hacer, marca el tempo y cuenta.
// El tempo de cada ejercicio es una lista de fases: palabra que dice la voz y segundos.

const NUM = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez',
  'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte'];
export const numWord = (n) => (n <= 20 ? NUM[n] : String(n));

// Tempos del entrenador (bajada-pausa-subida-pausa) convertidos en fases habladas.
// Formato: [palabra, segundos]. cue = indicación corta al empezar.
const P = (...ph) => ph.filter(([, s]) => s > 0);
export const TEMPO = {
  flex: { ph: P(['Abajo', 2], ['Arriba', 1]), cue: 'Cuerpo recto, pecho casi al piso' },
  flexdecl: { ph: P(['Abajo', 2], ['Arriba', 1]), cue: 'Pies en la silla, cuerpo recto' },
  flexdiam: { ph: P(['Abajo', 2], ['Arriba', 1]), cue: 'Codos pegados al cuerpo' },
  arquero: { ph: P(['Abajo lento', 3], ['Arriba', 1]), cue: 'Bajá hacia el brazo doblado, el otro casi estirado' },
  pseudo: { ph: P(['Abajo lento', 3], ['Arriba', 1]), cue: 'Hombros adelante de las manos, cuerpo firme' },
  pike: { ph: P(['Abajo', 2], ['Arriba', 1]), cue: 'Cadera arriba, la cabeza va hacia el piso' },
  fondos: { ph: P(['Abajo', 2], ['Arriba', 1]), cue: 'Hombros lejos de las orejas, codos a noventa' },
  remo2: { ph: P(['Tirá', 1], ['Aguantá', 1], ['Bajá lento', 3]), cue: 'Espalda recta, codos atrás' },
  remo: { ph: P(['Tirá', 1], ['Aguantá', 1], ['Bajá lento', 3]), cue: 'Mano y rodilla en la silla, tirá hacia la cadera' },
  remopausa: { ph: P(['Tirá', 1], ['Aguantá', 2], ['Bajá lento', 4]), cue: 'Arriba aguantás dos segundos' },
  remo10: { ph: P(['Tirá', 1], ['Aguantá', 1], ['Bajá lento', 3]), cue: 'Las dos mancuernas juntas, espalda quieta' },
  vuelos: { ph: P(['Abrí', 1], ['Aguantá', 1], ['Bajá', 2]), cue: 'Brazos casi estirados, apretá atrás de los hombros' },
  sent313: { ph: P(['Bajá', 3], ['Aguantá', 1], ['Subí', 3]), cue: 'Lento todo el tiempo, talones apoyados' },
  bulg: { ph: P(['Bajá lento', 3], ['Subí', 1]), cue: 'Rodilla de atrás sin tocar el piso' },
  bulgmanc: { ph: P(['Bajá lento', 3], ['Subí', 1]), cue: 'Una mancuerna en cada mano, torso derecho' },
  pistol: { ph: P(['Bajá lento', 3], ['Tocá la silla', 1], ['Subí', 2]), cue: 'Tocá la silla sin dejarte caer, subí sin impulso' },
  goblet: { ph: P(['Abajo', 2], ['Aguantá', 1], ['Arriba', 1]), cue: 'Mancuerna en el pecho, talones apoyados' },
  zancada: { ph: P(['Atrás y abajo', 2], ['Arriba', 1]), cue: 'Paso atrás suave, sin ruido' },
  puente: { ph: P(['Arriba', 1], ['Apretá', 1], ['Bajá', 2]), cue: 'Empujá con el talón, apretá el glúteo' },
  rumano: { ph: P(['Bajá lento', 3], ['Subí', 1], ['Apretá', 1]), cue: 'Cadera atrás, espalda recta, si hace falta tocá la pared' },
  superman: { ph: P(['Arriba', 1], ['Aguantá', 2], ['Abajo', 1]), cue: 'Mirá al piso, cuello largo' },
  // Isométricos
  plancha: { cue: 'Abdomen y glúteos apretados, cuerpo recto' },
  planchapata: { cue: 'Levantá un brazo o una pierna, cadera quieta', every10: 'Cambiá' },
  planchalarga: { cue: 'Antebrazos adelante, apretá todo' },
  planchalat: { cue: 'Cadera alta, cuerpo en línea' },
  hollow: { cue: 'Zona lumbar pegada al piso. Si se despega, doblá las rodillas' },
  wallsit: { cue: 'Espalda en la pared, rodillas a noventa' },
  ytw: { cue: 'Boca abajo, apretá la espalda', every5: ['Y', 'T', 'W'] },
};
export const tempoFor = (id) => TEMPO[id] || null;
export const cycleSec = (id) => (TEMPO[id]?.ph || []).reduce((a, [, s]) => a + s, 0);

// Por lado, y cuánto descanso para cambiar.
const SIDE_REST = { arquero: 10, remo: 10, remopausa: 10, remo10: 10, zancada: 10, planchalat: 10, bulg: 15, bulgmanc: 15, pistol: 15, rumano: 15, puente: 15 };
export const isUnilateral = (ex) => ex.id in SIDE_REST || /por (lado|pierna|brazo)/i.test(ex.name);
export const sideRest = (ex) => SIDE_REST[ex.id] || 10;
const sideWord = (ex) => (/pierna/i.test(ex.name) || ['bulg', 'bulgmanc', 'pistol', 'rumano', 'puente', 'zancada'].includes(ex.id) ? 'pierna' : /brazo/i.test(ex.name) || ex.id.startsWith('remo') ? 'brazo' : 'lado');

// Metrónomo hablado: repite las fases del tempo mientras está andando.
export class Cadence {
  constructor(phases, say, getPrefix) {
    this.phases = phases;
    this.say = say;
    this.getPrefix = getPrefix || (() => '');
    this.timer = null;
    this.running = false;
  }
  start() {
    if (this.running || !this.phases) return;
    this.running = true;
    this.step(0, 0);
  }
  stop() { this.running = false; clearTimeout(this.timer); this.timer = null; }
  step(pi, sec) {
    if (!this.running) return;
    const [word, len] = this.phases[pi];
    if (sec === 0) {
      const pre = pi === 0 ? this.getPrefix() : '';
      this.say(pre ? `${pre}. ${word}` : word);
    } else if (len >= 3) this.say(numWord(sec + 1));
    const next = sec + 1 < len ? [pi, sec + 1] : [(pi + 1) % this.phases.length, 0];
    this.timer = setTimeout(() => this.step(...next), 1000);
  }
}

// Texto que dice la voz al abrir la serie.
export function introLine(ex, hold, firstOfDay) {
  const name = ex.name.replace(/\s*\(.*\)/, '');
  const side = isUnilateral(ex) ? ` Primero un ${sideWord(ex)}, después te aviso para cambiar.` : '';
  const cue = TEMPO[ex.id]?.cue ? ` ${TEMPO[ex.id].cue}.` : '';
  const air = firstOfDay && !hold ? ' Soltá el aire al subir.' : '';
  if (hold) return `${name}. ${numWord(ex.target)} segundos.${side}${cue} Ponete en posición.`;
  return `${name}. ${numWord(ex.target)} repeticiones.${side}${cue}${air} Seguí mi voz.`;
}
export const switchLine = () => 'Cambio de lado';
export { sideWord };
