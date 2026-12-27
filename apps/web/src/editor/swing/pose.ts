/**
 * The golfer's body as 15 points per frame, in units of the picture height (x = px / H, y = px / H),
 * so angles and distances are not stretched.
 */
export const KP = {
  nose: 0, lEar: 1, rEar: 2, lSh: 3, rSh: 4, lEl: 5, rEl: 6, lWr: 7, rWr: 8,
  lHip: 9, rHip: 10, lKn: 11, rKn: 12, lAn: 13, rAn: 14,
} as const; // prettier-ignore

/** Index of each point in MediaPipe's 33. */
export const MP_INDEX = [0, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

export const BONES: readonly (readonly [number, number])[] = [
  [KP.lSh, KP.rSh],
  [KP.lHip, KP.rHip],
  [KP.lSh, KP.lHip],
  [KP.rSh, KP.rHip],
  [KP.lSh, KP.lEl],
  [KP.lEl, KP.lWr],
  [KP.rSh, KP.rEl],
  [KP.rEl, KP.rWr],
  [KP.lHip, KP.lKn],
  [KP.lKn, KP.lAn],
  [KP.rHip, KP.rKn],
  [KP.rKn, KP.rAn],
];

/** x, y, how sure the model is (0–1). */
export type P3 = [number, number, number];
export type Pose = P3[];
export interface V2 {
  x: number;
  y: number;
}

const mid = (p: Pose, a: number, b: number): V2 => ({ x: (p[a]![0] + p[b]![0]) / 2, y: (p[a]![1] + p[b]![1]) / 2 });
export const dist = (a: V2, b: V2) => Math.hypot(a.x - b.x, a.y - b.y);
export const hands = (p: Pose) => mid(p, KP.lWr, KP.rWr);
export const torso = (p: Pose) => dist(mid(p, KP.lSh, KP.rSh), mid(p, KP.lHip, KP.rHip));

export function quantile(xs: number[], q: number): number {
  const s = xs.filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return NaN;
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  return s[lo]! + (s[Math.ceil(pos)]! - s[lo]!) * (pos - lo);
}
export const median = (xs: number[]) => quantile(xs, 0.5);

/**
 * Both hands hold the club, so the wrists are close together. When they are not, the model guessed
 * one of them wrong (dark sleeves at the top of the swing); the wrist it is surer of is used for both.
 */
export function joinHands(p: Pose): Pose {
  const a = p[KP.lWr]!;
  const b = p[KP.rWr]!;
  if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.5 * torso(p)) return p;
  const out = p.slice();
  if (a[2] < b[2]) out[KP.lWr] = [b[0], b[1], a[2]];
  else out[KP.rWr] = [a[0], a[1], b[2]];
  return out;
}

const MIN_VIS = 0.25;

/** Fills frames and points the model missed (linear between the neighbours) and smooths lightly (1-2-1). */
export function cleanPoses(raw: (Pose | null)[]): Pose[] {
  const n = raw.length;
  if (!raw.some(Boolean)) return [];
  const out: Pose[] = Array.from({ length: n }, () => []);
  for (let k = 0; k < MP_INDEX.length; k++) {
    let good = raw.flatMap((p, i) => (p && p[k]![2] >= MIN_VIS ? [i] : []));
    if (good.length < n * 0.2) good = raw.flatMap((p, i) => (p ? [i] : []));
    let g = 0;
    for (let i = 0; i < n; i++) {
      while (g < good.length - 1 && good[g + 1]! <= i) g++;
      const a = good[g]!;
      const b = good[Math.min(g + 1, good.length - 1)]!;
      const pa = raw[a]![k]!;
      const pb = raw[b]![k]!;
      const f = i <= a || a === b ? 0 : Math.min(1, (i - a) / (b - a));
      out[i]!.push([pa[0] + (pb[0] - pa[0]) * f, pa[1] + (pb[1] - pa[1]) * f, i === a ? pa[2] : 0.1]);
    }
  }
  return out.map((pose, i) =>
    pose.map((pt, k): P3 => {
      const a = out[Math.max(0, i - 1)]![k]!;
      const c = out[Math.min(n - 1, i + 1)]![k]!;
      return [(a[0] + 2 * pt[0] + c[0]) / 4, (a[1] + 2 * pt[1] + c[1]) / 4, pt[2]];
    }),
  );
}

/** The joints the renderer stores and draws (SWING_JOINTS in @golf/render), as our points. */
const DRAWN = [KP.lSh, KP.rSh, KP.lEl, KP.rEl, KP.lWr, KP.rWr, KP.lHip, KP.rHip, KP.lKn, KP.rKn, KP.lAn, KP.rAn];
const MAX_STORED = 240;

/** The swing from address to finish as it is stored on the shot; `aspect` is picture width ÷ height. */
export function storedSwing(s: { poses: Pose[]; t: number[]; positions: number[] }, aspect: number): { top: number; t: number[]; poses: number[][] } {
  const round = (v: number) => Math.round(v * 1e4) / 1e4;
  const inside = s.t.flatMap((t, i) => (t >= s.positions[0]! - 1e-6 && t <= s.positions[7]! + 1e-6 ? [i] : []));
  const step = Math.ceil(inside.length / MAX_STORED);
  const keep = inside.filter((_, i) => i % step === 0);
  return {
    top: s.positions[3]!,
    t: keep.map((i) => round(s.t[i]!)),
    poses: keep.map((i) => DRAWN.flatMap((k) => [round(s.poses[i]![k]![0] / aspect), round(s.poses[i]![k]![1])])),
  };
}

/** The pose at time `t`, between the two nearest samples; null outside them. */
export function poseAt(poses: Pose[], times: number[], t: number): Pose | null {
  const n = times.length;
  if (!n || t < times[0]! - 0.05 || t > times[n - 1]! + 0.05) return null;
  let i = 0;
  while (i < n - 2 && times[i + 1]! <= t) i++;
  const j = Math.min(n - 1, i + 1);
  const f = i === j ? 0 : Math.max(0, Math.min(1, (t - times[i]!) / (times[j]! - times[i]!)));
  return poses[i]!.map((p, k): P3 => {
    const q = poses[j]![k]!;
    return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, Math.min(p[2], q[2])];
  });
}
