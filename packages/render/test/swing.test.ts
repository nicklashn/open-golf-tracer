import { describe, expect, it } from 'vitest';
import { migrateProject, type Project } from '@golf/schema';
import { Surface, frameBounds, hasSwing, renderOverlay, swingFade } from '../src';
import { scene } from '../../../tests/parity/scene';

const W = 960;
const H = 540;

/** Hands (joints 4 and 5) move left from address (t=2) to the top (t=3), and back (t=3.5); the body stands still. */
const pose = (x: number) => [0.5, 0.4, 0.54, 0.4, 0.5, 0.45, 0.54, 0.45, x, 0.5, x, 0.5, 0.5, 0.6, 0.54, 0.6, 0.5, 0.7, 0.54, 0.7, 0.5, 0.8, 0.54, 0.8];
const SWING = { body: true, path: true, top: 3, t: [2, 2.5, 3, 3.25, 3.5], poses: [0.52, 0.4, 0.3, 0.4, 0.52].map(pose) };

function project(swing: Partial<typeof SWING>): Project {
  const base = scene();
  return migrateProject({
    ...base,
    layers: [],
    clips: [{ id: 'c', kind: 'video', mediaId: 'm1', in: 0, out: 25, speed: 1 }],
    shots: [{ ...base.shots[0], mediaId: 'm1', impactTime: 9, visible: false, swing: { ...SWING, ...swing } }],
  } as unknown as Project);
}
function draw(p: Project, t: number) {
  const s = new Surface(W, H);
  renderOverlay(s, { project: p, width: W, height: H, locale: 'en', images: new Map() }, t);
  return s.dirty ? s.toRGBA({ x: 0, y: 0, w: W, h: H })!.data : null;
}
const at = (d: Uint8ClampedArray | null, x: number, y: number) =>
  d ? [...d.slice((Math.round(y * H) * W + Math.round(x * W)) * 4).slice(0, 4)] : [0, 0, 0, 0];

describe('swing on the video', () => {
  it('draws nothing unless it is switched on', () => {
    expect(hasSwing({ swing: { ...SWING, body: false, path: false } })).toBe(false);
    expect(draw(project({ body: false, path: false }), 3)).toBeNull();
  });

  it('draws the body in white, also while the tracer is hidden', () => {
    const [r, g, b, a] = at(draw(project({}), 3), 0.5, 0.75);
    expect(Math.min(r, g, b)).toBeGreaterThan(200);
    expect(a).toBeGreaterThan(200);
  });

  it('draws the hands blue going back and orange coming down, only as far as they are', () => {
    const only = project({ body: false });
    const back = at(draw(only, 3), 0.35, 0.5);
    expect(back[2]).toBeGreaterThan(back[0]);
    expect(at(draw(only, 2.5), 0.35, 0.5)[3]).toBe(0);
    const down = at(draw(only, 3.5), 0.35, 0.5);
    expect(down[0]).toBeGreaterThan(down[2]);
  });

  it('comes at address and goes after the finish', () => {
    expect(swingFade(SWING, 1.9)).toBe(0);
    expect(swingFade(SWING, 3)).toBe(1);
    expect(swingFade(SWING, 4)).toBe(0);
    expect(draw(project({}), 4)).toBeNull();
  });

  it('stays inside the bounds the exporter uses', () => {
    const p = project({});
    for (const t of [2.1, 2.7, 3, 3.4, 3.6]) {
      const s = new Surface(W, H);
      const oc = { project: p, width: W, height: H, locale: 'en' as const, images: new Map() };
      const d = renderOverlay(s, oc, t)!;
      const b = frameBounds(oc, t)!;
      expect(d.x).toBeGreaterThanOrEqual(b.x);
      expect(d.y).toBeGreaterThanOrEqual(b.y);
      expect(d.x + d.w).toBeLessThanOrEqual(b.x + b.w);
      expect(d.y + d.h).toBeLessThanOrEqual(b.y + b.h);
    }
  });
});
