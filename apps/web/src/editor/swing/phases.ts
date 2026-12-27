import { dist, hands, median, quantile, torso, type Pose, type V2 } from './pose';

/** The eight positions golfers talk about (P1–P8), in order. */
export const POSITIONS = ['address', 'takeaway', 'halfBack', 'top', 'halfDown', 'impact', 'release', 'finish'] as const;
export type Position = (typeof POSITIONS)[number];

/** How high the hands are, as a share of the way from address to top, and distances in torso lengths. */
const CAL = { topMin: 0.9, lowTol: 0.45, takeaway: 0.134, halfBack: 0.561, halfDown: 0.538, impactEps: 0.03, release: 0.422, finishSpeed: 0.1 };

/** The downswing: the fastest big drop of the hands, from a high point to about address height. */
function findDownswing(ys: number[], T: number): { i: number; j: number } | null {
  const low = quantile(ys, 0.95);
  let best: { i: number; j: number; speed: number } | null = null;
  for (let i = 0; i < ys.length; i++) {
    if (ys[i]! > low - CAL.topMin * T) continue;
    const j = ys.findIndex((y, k) => k > i && y >= low - CAL.lowTol * T);
    if (j < 0) break;
    const speed = (ys[j]! - ys[i]!) / (j - i);
    if (!best || speed > best.speed) best = { i, j, speed };
  }
  return best;
}

/**
 * Where the backswing starts: back from the top until the hands stand still. Their height alone is
 * not enough, because while a golfer waits over the ball any earlier moment can happen to be the lowest.
 */
export function swingStart(H: V2[], top: number, down: number, T: number): number | null {
  const w = Math.max(1, Math.round(down * 0.25));
  const avg = (k: number): V2 => {
    const part = H.slice(Math.max(0, k - w), k + w + 1);
    return { x: part.reduce((s, h) => s + h.x, 0) / part.length, y: part.reduce((s, h) => s + h.y, 0) / part.length };
  };
  let k = top;
  while (k > 0 && H[k]!.y - H[top]!.y < 0.5 * T) k--; // past a pause at the top
  for (; k >= 2 * w; k--) if (dist(avg(k), avg(k - 2 * w)) < 0.04 * T) return k - w;
  return null;
}

/**
 * Sample indices of P1–P8 from the path of the hands, or null when there is no full swing.
 * `impactAt`: the sample nearest the strike the shot analysis found; it wins when it fits.
 */
export function findPositions(poses: Pose[], impactAt?: number): number[] | null {
  const n = poses.length;
  if (n < 12) return null;
  const H = poses.map(hands);
  const T = median(poses.map(torso));
  if (!T) return null;
  const ys = H.map((h) => h.y);
  const ds = findDownswing(ys, T);
  if (!ds) return null;
  const dur = ds.j - ds.i;

  let top = ds.i;
  for (let k = ds.i; k >= Math.max(0, ds.i - 4 * dur - 3); k--) if (ys[k]! < ys[top]!) top = k;
  const address = swingStart(H, top, ds.j - top, T);
  if (address == null || top - address < 3) return null;
  const yA = ys[address]!;
  const span = yA - ys[top]!;
  if (span <= 0) return null;
  const up = (k: number) => (yA - ys[k]!) / span;

  const last = Math.min(n - 1, ds.j + 2 * dur + 2);
  let impact = top + 1;
  for (let k = top + 1; k <= last; k++) {
    if (ys[k]! > ys[impact]!) impact = k;
    if (ys[k]! >= yA - CAL.impactEps * T) break;
  }
  if (impactAt != null && impactAt > top + 1 && Math.abs(impactAt - impact) <= Math.max(3, dur)) impact = impactAt;

  const speed = H.map((_, k) => dist(H[Math.min(n - 1, k + 1)]!, H[Math.max(0, k - 1)]!));
  const peak = Math.max(...speed.slice(top, impact + 1));
  let finish = Math.min(n - 1, impact + 6 * (impact - top) + 4);
  for (let k = impact + Math.max(2, impact - top); k < n; k++) {
    if (up(k) > 0.6 && speed[k]! < CAL.finishSpeed * peak) {
      finish = k;
      break;
    }
  }
  if (finish - impact < 2) return null;

  const first = (from: number, to: number, ok: (k: number) => boolean) => {
    for (let k = from; k <= to; k++) if (ok(k)) return k;
    return Math.round((from + to) / 2);
  };
  const takeaway = first(address + 1, top - 1, (k) => up(k) >= CAL.takeaway);
  const halfBack = first(takeaway + 1, top - 1, (k) => up(k) >= CAL.halfBack);
  const halfDown = first(top + 1, impact - 1, (k) => up(k) <= CAL.halfDown);
  const release = first(impact + 1, finish - 1, (k) => up(k) >= CAL.release);
  const ev = [address, takeaway, halfBack, top, halfDown, impact, release, finish];
  return ev.every((e, i) => i === 0 || e > ev[i - 1]!) ? ev : null;
}
