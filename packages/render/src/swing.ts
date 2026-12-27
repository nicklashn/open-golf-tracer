/**
 * The golfer's swing on the video: the body as thin lines and the path of the hands (blue going
 * back, orange coming down), as in "Look at the swing". The poses (`shot.swing`) are in source-video
 * seconds and fractions of the source frame, so they follow trims, speed, slow motion and reframing
 * like the roll line does.
 */
import type { MediaRef, Shot } from '@golf/schema';
import type { Painter } from './painter';
import type { Affine } from './tracer';
import type { Rect } from './vector';

/** The joints of a stored pose, in order (x, y each): left then right of every pair. */
export const SWING_JOINTS = ['lSh', 'rSh', 'lEl', 'rEl', 'lWr', 'rWr', 'lHip', 'rHip', 'lKn', 'rKn', 'lAn', 'rAn'] as const;
const BONES = [
  [0, 1],
  [6, 7],
  [0, 6],
  [1, 7],
  [0, 2],
  [2, 4],
  [1, 3],
  [3, 5],
  [6, 8],
  [8, 10],
  [7, 9],
  [9, 11],
] as const;
const BACK = '#4aa8ff';
const DOWN = '#ff8a3d';
/** Source seconds the drawing takes to appear at address and to go after the finish. */
export const SWING_FADE_S = 0.25;

export type ShotSwing = NonNullable<Shot['swing']>;
type Size = Pick<MediaRef, 'width' | 'height'>;

export const hasSwing = (shot: Pick<Shot, 'swing'>): boolean => !!shot.swing && (shot.swing.body || shot.swing.path) && shot.swing.t.length >= 2;

export function swingFade(sw: Pick<ShotSwing, 't'>, s: number): number {
  const from = sw.t[0];
  const to = sw.t[sw.t.length - 1];
  return Math.max(0, Math.min(1, Math.min(s - from, to + SWING_FADE_S - s) / SWING_FADE_S));
}

/** The stored pose at source second `s`, between its two neighbours. */
function poseAt(sw: ShotSwing, s: number): number[] {
  let i = 0;
  while (i < sw.t.length - 2 && sw.t[i + 1] <= s) i++;
  const f = Math.max(0, Math.min(1, (s - sw.t[i]) / Math.max(1e-9, sw.t[i + 1] - sw.t[i])));
  return sw.poses[i].map((v, k) => v + (sw.poses[i + 1][k] - v) * f);
}

const handsOf = (p: number[]): [number, number] => [(p[8] + p[10]) / 2, (p[9] + p[11]) / 2];
const lineWidth = (m: Size, tf: Affine) => Math.max(1.5, 0.0022 * Math.hypot(m.width, m.height) * tf.scale);

export function drawSwing(p: Painter, sw: ShotSwing, media: Size, tf: Affine, s: number): void {
  const fade = swingFade(sw, s);
  if (fade <= 0) return;
  const X = (x: number) => (x * media.width - tf.ox) * tf.scale;
  const Y = (y: number) => (y * media.height - tf.oy) * tf.scale;
  const w = lineWidth(media, tf);
  const now = poseAt(sw, s);
  if (sw.path) {
    for (const [from, to, color] of [
      [sw.t[0], sw.top, BACK],
      [sw.top, sw.t[sw.t.length - 1], DOWN],
    ] as const) {
      const pts = sw.poses.filter((_, i) => sw.t[i] >= from && sw.t[i] <= Math.min(to, s)).map(handsOf);
      if (s > from && s < to) pts.push(handsOf(now));
      if (pts.length < 2) continue;
      const line = p.path();
      pts.forEach(([x, y], i) => (i ? line.lineTo(X(x), Y(y)) : line.moveTo(X(x), Y(y))));
      p.stroke(line, w * 1.3, color, { alpha: fade });
    }
  }
  if (sw.body) {
    const bones = p.path();
    for (const [a, b] of BONES) bones.moveTo(X(now[2 * a]), Y(now[2 * a + 1])).lineTo(X(now[2 * b]), Y(now[2 * b + 1]));
    p.stroke(bones, w * 2.2, '#000000', { alpha: 0.4 * fade });
    p.stroke(bones, w, '#ffffff', { alpha: fade });
  }
}

/** Output-pixel box the swing may draw into at source second `s` (no rasterising). */
export function swingBounds(sw: ShotSwing, media: Size, tf: Affine, s: number): Rect | null {
  if (swingFade(sw, s) <= 0) return null;
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  for (const pose of sw.poses) {
    for (let k = 0; k < pose.length; k += 2) {
      x1 = Math.min(x1, pose[k]);
      x2 = Math.max(x2, pose[k]);
      y1 = Math.min(y1, pose[k + 1]);
      y2 = Math.max(y2, pose[k + 1]);
    }
  }
  const pad = lineWidth(media, tf) * 2 + 2;
  const x = (x1 * media.width - tf.ox) * tf.scale - pad;
  const y = (y1 * media.height - tf.oy) * tf.scale - pad;
  return { x, y, w: (x2 - x1) * media.width * tf.scale + 2 * pad, h: (y2 - y1) * media.height * tf.scale + 2 * pad };
}
