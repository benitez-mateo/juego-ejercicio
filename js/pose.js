// Cámara + MediaPipe Pose. Emite los puntos del cuerpo en cada cuadro.
import { FilesetResolver, PoseLandmarker } from '../vendor/mediapipe/vision_bundle.mjs';

const WASM = new URL('../vendor/mediapipe/wasm', import.meta.url).href;
const MODEL = new URL('../models/pose_landmarker_lite.task', import.meta.url).href;

let landmarker = null;
let loading = null;

export async function loadModel(onStatus = () => {}) {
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
    try { landmarker = await make('GPU'); } catch { landmarker = await make('CPU'); }
    return landmarker;
  })();
  try { return await loading; } finally { loading = null; }
}

export class Tracker {
  constructor(video) {
    this.video = video;
    this.stream = null;
    this.running = false;
    this.onFrame = () => {};
    this.lastTs = -1;
    this.fps = 0;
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
    await loadModel(onStatus);
    if (gen !== this.gen) return;
    this.running = true;
    this.loop();
  }

  loop() {
    if (!this.running) return;
    const v = this.video;
    if (v.readyState >= 2) {
      let ts = performance.now();
      if (ts <= this.lastTs) ts = this.lastTs + 1;
      const dt = ts - this.lastTs;
      this.lastTs = ts;
      this.fps = this.fps * 0.9 + (1000 / Math.max(1, dt)) * 0.1;
      try {
        const res = landmarker.detectForVideo(v, ts);
        this.onFrame({ img: res.landmarks?.[0] || null, world: res.worldLandmarks?.[0] || null, t: ts });
      } catch (e) { console.warn(e); }
    }
    if ('requestVideoFrameCallback' in v) v.requestVideoFrameCallback(() => this.loop());
    else requestAnimationFrame(() => this.loop());
  }

  stop() {
    this.gen = (this.gen || 0) + 1;
    this.running = false;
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
  ctx.shadowColor = '#4fc3ff';
  ctx.shadowBlur = 8;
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
