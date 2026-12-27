import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import { findPositions } from './phases';
import { cleanPoses, joinHands, MP_INDEX, type P3, type Pose } from './pose';

export interface Swing {
  poses: Pose[];
  /** Source-video seconds of each pose. */
  t: number[];
  /** Source-video seconds of P1–P8. */
  positions: number[];
  /** Backswing time ÷ downswing time; null when it cannot be right (the start was not found well). */
  tempo: number | null;
  /** Picture width ÷ height. */
  aspect: number;
}

export type SwingFailure = 'noPerson' | 'noSwing' | 'video' | 'model';
export class SwingError extends Error {
  constructor(readonly code: SwingFailure) {
    super(code);
  }
}

/** Seconds of video looked at around the strike. */
const BEFORE = 2.6;
const AFTER = 1.4;
const MAX_HZ = 60;
const MODEL_SIDE = 960;

let landmarker: Promise<PoseLandmarker> | null = null;
/** The model wants rising timestamps for as long as it lives, across all videos. */
let clock = 0;

/** MediaPipe's pose model, served by this app itself (scripts/copy-assets.mjs) and run in the browser. */
function getLandmarker(): Promise<PoseLandmarker> {
  landmarker ??= (async () => {
    const { PoseLandmarker } = await import('@mediapipe/tasks-vision');
    const files = { wasmLoaderPath: '/pose/vision_wasm_internal.js', wasmBinaryPath: '/pose/vision_wasm_internal.wasm' };
    const make = (delegate: 'GPU' | 'CPU') =>
      PoseLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: '/pose/pose_landmarker_full.task', delegate },
        runningMode: 'VIDEO',
        numPoses: 1,
        minPoseDetectionConfidence: 0.4,
        minPosePresenceConfidence: 0.4,
        minTrackingConfidence: 0.4,
      });
    return make('GPU').catch(() => make('CPU'));
  })();
  landmarker.catch(() => (landmarker = null));
  return landmarker;
}

export function seekTo(video: HTMLVideoElement, t: number, ms = 5000): Promise<boolean> {
  if (Math.abs(video.currentTime - t) < 1e-4 && video.readyState >= 2) return Promise.resolve(true);
  return new Promise((done) => {
    const end = (ok: boolean) => {
      clearTimeout(timer);
      video.removeEventListener('seeked', yes);
      video.removeEventListener('error', no);
      done(ok);
    };
    const yes = () => end(true);
    const no = () => end(false);
    const timer = setTimeout(no, ms);
    video.addEventListener('seeked', yes);
    video.addEventListener('error', no);
    video.currentTime = t;
  });
}

function loaded(video: HTMLVideoElement): Promise<void> {
  if (video.readyState >= 2) return Promise.resolve();
  return new Promise((ok, fail) => {
    const timer = setTimeout(() => fail(new SwingError('video')), 20_000);
    video.addEventListener('loadeddata', () => (clearTimeout(timer), ok()), { once: true });
    video.addEventListener('error', () => (clearTimeout(timer), fail(new SwingError('video'))), { once: true });
  });
}

/** Follows the golfer's body around the strike at `impact` (source-video seconds). */
export async function analyzeSwing(
  src: string,
  opts: { impact: number; fps: number; duration: number; onProgress?: (share: number) => void; signal?: AbortSignal },
): Promise<Swing> {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.crossOrigin = 'anonymous';
  // Browsers may stop decoding a video that is not in the page.
  video.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
  document.body.append(video);
  try {
    video.src = src;
    const [model] = await Promise.all([
      getLandmarker().catch(() => {
        throw new SwingError('model');
      }),
      loaded(video),
    ]);
    const W = video.videoWidth;
    const H = video.videoHeight;
    if (!W || !H) throw new SwingError('video');
    const scale = Math.min(1, MODEL_SIDE / Math.max(W, H));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(W * scale);
    canvas.height = Math.round(H * scale);
    const ctx = canvas.getContext('2d')!;

    const step = 1 / Math.min(MAX_HZ, opts.fps || 30);
    const from = Math.max(0, opts.impact - BEFORE);
    const to = Math.min(opts.duration, opts.impact + AFTER);
    const n = Math.max(1, Math.floor((to - from) / step));
    const raw: (Pose | null)[] = [];
    const t: number[] = [];
    let missed = 0;
    clock += 2000; // a new video: far from the last frame of the one before
    for (let i = 0; i < n; i++) {
      opts.signal?.throwIfAborted();
      const at = from + (i + 0.5) * step;
      if (!(await seekTo(video, at))) {
        if (++missed > 5) throw new SwingError('video');
        continue;
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      clock += 1000 * step;
      const found = model.detectForVideo(canvas, Math.round(clock)).landmarks[0];
      raw.push(found ? joinHands(MP_INDEX.map((k): P3 => [(found[k]!.x * W) / H, found[k]!.y, found[k]!.visibility ?? 1])) : null);
      t.push(at);
      if (i % 4 === 0) opts.onProgress?.(i / n);
    }
    if (raw.filter(Boolean).length < raw.length * 0.4) throw new SwingError('noPerson');
    const poses = cleanPoses(raw);
    let impactAt = 0;
    t.forEach((x, i) => {
      if (Math.abs(x - opts.impact) < Math.abs(t[impactAt]! - opts.impact)) impactAt = i;
    });
    const found = findPositions(poses, impactAt);
    if (!found) throw new SwingError('noSwing');
    const positions = found.map((i) => t[i]!);
    const tempo = (positions[3]! - positions[0]!) / (positions[5]! - positions[3]!);
    return { poses, t, positions, tempo: tempo > 1 && tempo < 5 ? tempo : null, aspect: W / H };
  } finally {
    video.removeAttribute('src');
    video.load();
    video.remove();
  }
}
