// Detector de pose en un hilo aparte: así el juego dibuja fluido mientras MediaPipe trabaja.
// Recibe cuadros de la cámara (ImageBitmap) y devuelve los puntos del cuerpo.
import { FilesetResolver, PoseLandmarker } from '../vendor/mediapipe/vision_bundle.mjs';

const WASM = new URL('../vendor/mediapipe/wasm', import.meta.url).href;
const MODEL = new URL('../models/pose_landmarker_lite.task', import.meta.url).href;

let landmarker = null;
let lastTs = -1;

async function init() {
  // En un worker de módulo MediaPipe no puede usar importScripts: cargamos su script a mano
  // en el ámbito global para que quede definido self.ModuleFactory.
  const loader = await (await fetch(`${WASM}/vision_wasm_internal.js`)).text();
  (0, eval)(`${loader}\n;self.ModuleFactory = ModuleFactory;`);
  const fileset = await FilesetResolver.forVisionTasks(WASM);
  const make = (delegate) => PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODEL, delegate },
    runningMode: 'VIDEO',
    numPoses: 1,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
  let delegate = 'GPU';
  try { landmarker = await make('GPU'); } catch { delegate = 'CPU'; landmarker = await make('CPU'); }
  return delegate;
}

self.onmessage = async (e) => {
  const m = e.data;
  if (m.type === 'init') {
    try { self.postMessage({ type: 'ready', delegate: await init() }); } catch (err) { self.postMessage({ type: 'error', message: String(err?.message || err) }); }
    return;
  }
  if (m.type === 'frame') {
    let img = null, world = null, ms = 0;
    try {
      const ts = m.t > lastTs ? m.t : lastTs + 1;
      lastTs = ts;
      const t0 = performance.now();
      const res = landmarker.detectForVideo(m.bitmap, ts);
      ms = performance.now() - t0;
      img = res.landmarks?.[0] || null;
      world = res.worldLandmarks?.[0] || null;
    } catch (err) { console.warn(err); }
    m.bitmap.close?.();
    self.postMessage({ type: 'result', img, world, t: m.t, ms });
  }
};
