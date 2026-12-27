import { describe, expect, it } from 'vitest';
import { findPositions, swingStart } from '@/editor/swing/phases';
import { cleanPoses, hands, joinHands, KP, poseAt, storedSwing, type P3, type Pose } from '@/editor/swing/pose';

const HZ = 60;

/** A standing golfer (torso 0.2 of the picture) with both hands at (x, y). */
function golfer(x: number, y: number): Pose {
  const p: Pose = Array.from({ length: 15 }, (): P3 => [0.5, 0.2, 1]);
  p[KP.lSh] = [0.52, 0.3, 1];
  p[KP.rSh] = [0.48, 0.3, 1];
  p[KP.lHip] = [0.52, 0.5, 1];
  p[KP.rHip] = [0.48, 0.5, 1];
  p[KP.lWr] = [x + 0.005, y, 1];
  p[KP.rWr] = [x - 0.005, y, 1];
  return p;
}

const ease = (f: number) => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, f)))) / 2;

/** Waits 1 s, backswing 0.9 s, downswing 0.3 s, through 0.5 s, holds the finish 0.8 s. */
function swing(): Pose[] {
  const height = (t: number) => {
    if (t < 1) return 0.55 + 0.001 * Math.sin(t * 9); // small movements over the ball
    if (t < 1.9) return 0.55 - 0.35 * ease((t - 1) / 0.9);
    if (t < 2.2) return 0.2 + 0.35 * ((t - 1.9) / 0.3) ** 2;
    return 0.55 - 0.35 * Math.sin((Math.PI / 2) * Math.min(1, (t - 2.2) / 0.5));
  };
  return Array.from({ length: 3.5 * HZ }, (_, i) => golfer(0.5 + 0.3 * (height(i / HZ) - 0.55), height(i / HZ)));
}

describe('swing positions', () => {
  it('finds the eight positions in order, near where they are', () => {
    const at = findPositions(swing())!.map((i) => i / HZ);
    expect(at).toHaveLength(8);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(Math.abs(at[0]! - 1)).toBeLessThan(0.2);
    expect(Math.abs(at[3]! - 1.9)).toBeLessThan(0.05);
    expect(Math.abs(at[5]! - 2.2)).toBeLessThan(0.05);
  });

  it('uses the strike the shot analysis found when it fits, not when it is far off', () => {
    expect(findPositions(swing(), Math.round(2.17 * HZ))![5]).toBe(Math.round(2.17 * HZ));
    expect(Math.abs(findPositions(swing(), 200)![5]! / HZ - 2.2)).toBeLessThan(0.05);
  });

  it('says no when nobody swings', () => {
    expect(findPositions(Array.from({ length: 200 }, () => golfer(0.5, 0.55)))).toBeNull();
    expect(findPositions([])).toBeNull();
  });

  it('starts the backswing when the hands leave, not at the lowest moment of the wait', () => {
    const poses = swing();
    const H = poses.map(hands);
    H[20] = { x: H[20]!.x, y: H[20]!.y + 0.003 };
    expect(swingStart(H, Math.round(1.9 * HZ), Math.round(0.3 * HZ), 0.2)! / HZ).toBeGreaterThan(0.8);
  });
});

describe('poses', () => {
  it('moves a wrist guessed far from the other to the surer one', () => {
    const p = golfer(0.5, 0.2);
    p[KP.lWr] = [0.9, 0.7, 0.3];
    expect(joinHands(p)[KP.lWr]!.slice(0, 2)).toEqual(p[KP.rWr]!.slice(0, 2));
    expect(joinHands(golfer(0.5, 0.2))).toEqual(golfer(0.5, 0.2));
  });

  it('fills frames without a golfer from the neighbours', () => {
    const out = cleanPoses([golfer(0.4, 0.5), golfer(0.4, 0.5), null, golfer(0.6, 0.5), golfer(0.6, 0.5)]);
    expect(out).toHaveLength(5);
    expect(hands(out[2]!).x).toBeCloseTo(0.5, 5);
    expect(cleanPoses([null, null])).toEqual([]);
  });

  it('stores address to finish as fractions of the frame, and not too many poses', () => {
    const poses = Array.from({ length: 700 }, () => golfer(0.25, 0.5));
    const t = poses.map((_, i) => i / 100);
    const s = storedSwing({ poses, t, positions: [1, 2, 3, 4, 4.5, 5, 5.5, 6] }, 0.5);
    expect([s.t[0], s.top]).toEqual([1, 4]);
    expect(s.t.length).toBeLessThanOrEqual(240);
    expect(s.poses).toHaveLength(s.t.length);
    expect(s.poses[0]!.slice(8, 12)).toEqual([0.51, 0.5, 0.49, 0.5]);
  });

  it('gives the pose between two samples and none outside them', () => {
    const poses = [golfer(0.4, 0.5), golfer(0.6, 0.5)];
    expect(hands(poseAt(poses, [1, 2], 1.5)!).x).toBeCloseTo(0.5, 5);
    expect(poseAt(poses, [1, 2], 3)).toBeNull();
    expect(poseAt([], [], 0)).toBeNull();
  });
});
