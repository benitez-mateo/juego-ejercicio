// Cámara + MediaPipe Pose. Emite los puntos del cuerpo en cada cuadro.
import { FilesetResolver, PoseLandmarker } from '../vendor/mediapipe/vision_bundle.mjs';

const WASM = new URL('../vendor/mediapipe/wasm', import.meta.url).href;
const MODEL = new URL('../models/pose_landmarker_lite.task', import.meta.url).href;

let landmarker = null;
let loading = null;

export let delegate = null; // 'GPU' | 'CPU' en el hilo principal
export async function loadModel(onStatus = () => {}, gpuOnly = false) {
  if (landmarker) return landmarker;
  if (loading) return loading;
  loading = (async () => {
    onStatus('Cargando el detector de movimiento…');
    const fileset = await FilesetResolver.forVisionTasks(WASM);
    const make = (delegate) => PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL, delegate },
      runningMode: 'VIDEO',
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    if (gpuOnly) { landmarker = await make('GPU'); delegate = 'GPU'; return landmarker; }
    try { landmarker = await make('GPU'); delegate = 'GPU'; } catch { landmarker = await make('CPU'); delegate = 'CPU'; }
    return landmarker;
  })();
  try { return await loading; } finally { loading = null; }
}

// Detector en un hilo aparte (worker). Si el navegador no lo soporta, se usa el hilo principal.
let worker = null;
let workerDelegate = null;
let workerReady = null;
function startWorker(onStatus) {
  if (workerReady) return workerReady;
  workerReady = new Promise((resolve) => {
    if (typeof Worker === 'undefined' || typeof createImageBitmap === 'undefined' || typeof OffscreenCanvas === 'undefined') return resolve(null);
    let w;
    try { w = new Worker(new URL('./pose-worker.js', import.meta.url), { type: 'module' }); } catch { return resolve(null); }
    const fail = () => { w.terminate(); resolve(null); };
    const timer = setTimeout(fail, 45000);
    w.onerror = () => { clearTimeout(timer); fail(); };
    w.onmessage = (e) => {
      if (e.data.type === 'ready') { clearTimeout(timer); worker = w; workerDelegate = e.data.delegate; resolve(w); }
      if (e.data.type === 'error') { clearTimeout(timer); console.warn('Pose worker:', e.data.message); fail(); }
    };
    onStatus('Cargando el detector de movimiento…');
    w.postMessage({ type: 'init' });
  });
  return workerReady;
}

export class Tracker {
  constructor(video) {
    this.video = video;
    this.stream = null;
    this.running = false;
    this.onFrame = () => {};
    this.lastTs = -1;
    this.fps = 0; // cuadros analizados por segundo
    this.busy = false;
    this.mode = null; // 'worker' | 'main'
    this.delegate = null; // 'GPU' | 'CPU'
    this.detectMs = 0; // lo que tarda el detector por cuadro
  }

  async start(onStatus) {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Este navegador no permite usar la cámara. Probá con Chrome y que la página sea https.');
    // Si llaman a stop() mientras esto carga, no hay que prender nada al terminar.
    const gen = this.gen = (this.gen || 0) + 1;
    onStatus?.('Pidiendo permiso para la cámara…');
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
      audio: false,
    });
    if (gen !== this.gen) { stream.getTracks().forEach((t) => t.stop()); return; }
    this.stream = stream;
    this.video.srcObject = this.stream;
    this.video.muted = true;
    this.video.playsInline = true;
    await this.video.play();
    if (gen !== this.gen) return;
    let w = await startWorker(onStatus || (() => {}));
    // Si en el worker no anda la GPU (cae a CPU, ~10 lecturas por segundo), probamos la GPU en el hilo principal.
    if (w && workerDelegate === 'CPU') {
      try { await loadModel(onStatus, true); w = null; } catch { /* sigue el worker en CPU */ }
    }
    if (!w && !landmarker) await loadModel(onStatus);
    if (gen !== this.gen) return;
    this.mode = w ? 'worker' : 'main';
    this.delegate = w ? workerDelegate : delegate;
    if (w) w.onmessage = (e) => this.onResult(e.data);
    this.busy = false;
    this.running = true;
    this.loop();
  }

  onResult(d) {
    if (d.type !== 'result') return;
    this.busy = false;
    if (!this.running) return;
    this.countFps(d.t);
    if (d.ms) this.detectMs = this.detectMs ? this.detectMs * 0.9 + d.ms * 0.1 : d.ms;
    try { this.onFrame({ img: d.img, world: d.world, t: d.t }); } catch (e) { console.error(e); }
  }

  countFps(ts) {
    const dt = ts - this.lastTs;
    this.lastTs = ts;
    if (dt > 0 && dt < 2000) this.fps = this.fps * 0.9 + (1000 / dt) * 0.1;
  }

  loop() {
    if (!this.running) return;
    const v = this.video;
    if (v.readyState >= 2 && !this.busy) {
      const ts = performance.now();
      if (this.mode === 'worker') {
        // Un cuadro por vez: si el detector está ocupado, se saltea este y se usa el próximo.
        this.busy = true;
        const vw = v.videoWidth || 640, vh = v.videoHeight || 480;
        const sc = Math.min(1, 320 / Math.max(vw, vh));
        createImageBitmap(v, { resizeWidth: Math.round(vw * sc), resizeHeight: Math.round(vh * sc), resizeQuality: 'low' })
          .then((bitmap) => {
            if (!this.running) { bitmap.close(); this.busy = false; return; }
            worker.postMessage({ type: 'frame', bitmap, t: ts }, [bitmap]);
          })
          .catch(() => { this.busy = false; });
      } else {
        const t = ts <= this.lastTs ? this.lastTs + 1 : ts;
        try {
          const t0 = performance.now();
          const res = landmarker.detectForVideo(v, t);
          const ms = performance.now() - t0;
          this.detectMs = this.detectMs ? this.detectMs * 0.9 + ms * 0.1 : ms;
          this.countFps(t);
          this.onFrame({ img: res.landmarks?.[0] || null, world: res.worldLandmarks?.[0] || null, t });
        } catch (e) { console.warn(e); }
      }
    }
    if ('requestVideoFrameCallback' in v) v.requestVideoFrameCallback(() => this.loop());
    else requestAnimationFrame(() => this.loop());
  }

  stop() {
    this.gen = (this.gen || 0) + 1;
    this.running = false;
    this.busy = false;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
  }
}

// Dibuja el "esqueleto" sobre la vista de la cámara (en espejo).
const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [24, 26], [25, 27], [26, 28]];
export function drawSkeleton(ctx, img, w, h, flash = {}) {
  ctx.clearRect(0, 0, w, h);
  if (!img) return;
  const P = (i) => ({ x: (1 - img[i].x) * w, y: img[i].y * h, v: img[i].visibility ?? 1 });
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (const [a, b] of BONES) {
    const A = P(a), B = P(b);
    if (A.v < 0.4 || B.v < 0.4) continue;
    ctx.strokeStyle = 'rgba(120, 210, 255, 0.9)';
    ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke();
  }
  for (const i of [0, 11, 12, 13, 14, 15, 16, 23, 24]) {
    const p = P(i);
    if (p.v < 0.4) continue;
    const hot = (i === 15 && flash.left) || (i === 16 && flash.right);
    ctx.fillStyle = hot ? '#ffffff' : '#bfe9ff';
    ctx.beginPath(); ctx.arc(p.x, p.y, hot ? 9 : 4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.shadowBlur = 0;
}
