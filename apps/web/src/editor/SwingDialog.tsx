'use client';

import type { Shot } from '@golf/schema';
import { Pause, Play } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Segmented, Select, Switch } from '@/components/ui/controls';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { useI18n } from '@/lib/i18n/client';
import { refreshMedia } from './mediaUrls';
import * as ops from './ops';
import { useEditor } from './store';
import { analyzeSwing, SwingError, type Swing, type SwingFailure } from './swing/analyze';
import { POSITIONS } from './swing/phases';
import { BONES, hands, poseAt, storedSwing } from './swing/pose';

/** Swings already followed, for as long as the page is open. */
const cache = new Map<string, Swing>();
const keyOf = (s: Shot) => `${s.mediaId}@${s.impactTime.toFixed(3)}`;

type State = { swing: Swing } | { progress: number } | { failed: SwingFailure };

function useSwing(shot: Shot | null): State {
  const [state, setState] = useState<State>({ progress: 0 });
  const media = useEditor((s) => (shot ? s.media[shot.mediaId] : undefined));
  const src = media?.urls.proxy ?? media?.urls.original;
  const key = shot ? keyOf(shot) : '';
  const latest = useRef({ media, src, shot });
  latest.current = { media, src, shot };
  const ready = !!src;
  useEffect(() => {
    const { media: m, src: url, shot: s } = latest.current;
    if (!s || !m || !url) return;
    const done = cache.get(key);
    if (done) {
      setState({ swing: done });
      return;
    }
    const stop = new AbortController();
    setState({ progress: 0 });
    const run = (from: string) =>
      analyzeSwing(from, {
        impact: s.impactTime,
        fps: m.fps,
        duration: m.duration,
        signal: stop.signal,
        onProgress: (p) => !stop.signal.aborted && setState({ progress: p }),
      });
    run(url)
      .catch(async (e: unknown) => {
        // The signed URL may have expired: once more with a fresh one.
        const fresh = e instanceof SwingError && e.code === 'video' && !stop.signal.aborted ? await refreshMedia(m.id) : null;
        const again = fresh?.urls.proxy ?? fresh?.urls.original;
        if (!again) throw e;
        return run(again);
      })
      .then((swing) => {
        cache.set(key, swing);
        if (!stop.signal.aborted) setState({ swing });
      })
      .catch((e: unknown) => {
        if (!stop.signal.aborted) setState({ failed: e instanceof SwingError ? e.code : 'video' });
      });
    return () => stop.abort();
  }, [key, ready]);
  return state;
}

/** Body, path of the hands (blue back, orange down) on top of the picture. */
function draw(canvas: HTMLCanvasElement, swing: Swing, t: number, body: boolean, path: boolean): void {
  const ctx = canvas.getContext('2d');
  const { clientWidth: w, clientHeight: h } = canvas;
  if (!ctx || !w || !h) return;
  const dpr = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (path) {
    const [start, , , top, , , , end] = swing.positions as [number, number, number, number, number, number, number, number];
    for (const [a, b, color] of [
      [start, top, '#4aa8ff'],
      [top, end, '#ff8a3d'],
    ] as const) {
      const pts = swing.poses.filter((_, i) => swing.t[i]! >= a - 1e-6 && swing.t[i]! <= Math.min(b, t) + 1e-6).map(hands);
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(2.5, h / 160);
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p.x * h, p.y * h) : ctx.moveTo(p.x * h, p.y * h)));
      ctx.stroke();
    }
  }
  const pose = body ? poseAt(swing.poses, swing.t, t) : null;
  if (!pose) return;
  for (const [color, width] of [
    ['rgba(0,0,0,.45)', Math.max(5, h / 90)],
    ['#ffffff', Math.max(2.5, h / 190)],
  ] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (const [a, b] of BONES) {
      ctx.moveTo(pose[a]![0] * h, pose[a]![1] * h);
      ctx.lineTo(pose[b]![0] * h, pose[b]![1] * h);
    }
    ctx.stroke();
  }
}

type Speed = '1' | '0.5' | '0.25' | '0.1';

/** Speed, play state and the position last chosen, shared by the two videos. */
interface Control {
  playing: boolean;
  speed: Speed;
  /** Jump to this position; `n` makes the same one count again. */
  jump: { position: number; n: number };
  body: boolean;
  path: boolean;
}

function SwingVideo({
  shot,
  name,
  control,
  onPosition,
  onEnd,
  onSwing,
}: {
  shot: Shot;
  name: string;
  control: Control;
  onPosition?: (i: number) => void;
  onEnd?: () => void;
  /** The swing has been followed. */
  onSwing?: (swing: Swing) => void;
}) {
  const { t, f } = useI18n();
  const state = useSwing(shot);
  const src = useEditor((s) => s.media[shot.mediaId]?.urls.proxy ?? s.media[shot.mediaId]?.urls.original);
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const swing = 'swing' in state ? state.swing : null;
  const live = useRef({ control, onPosition, onEnd, onSwing });
  live.current = { control, onPosition, onEnd, onSwing };

  useEffect(() => {
    if (swing) live.current.onSwing?.(swing);
  }, [swing]);

  useEffect(() => {
    const v = video.current;
    if (!v || !swing) return;
    v.currentTime = swing.positions[control.jump.position]!;
  }, [swing, control.jump]);

  useEffect(() => {
    const v = video.current;
    if (!v || !swing) return;
    v.playbackRate = Number(control.speed);
    if (!control.playing) {
      v.pause();
      return;
    }
    // From where it stands (two videos: each from the same position); from address when it is at the end.
    if (v.currentTime >= swing.positions[7]! - 0.05) v.currentTime = swing.positions[0]!;
    void v.play().catch(() => live.current.onEnd?.());
  }, [swing, control.playing, control.speed]);

  useEffect(() => {
    if (!swing) return;
    let raf = 0;
    let shown = -1;
    const loop = () => {
      const v = video.current;
      if (v && canvas.current) {
        const now = v.currentTime;
        draw(canvas.current, swing, now, live.current.control.body, live.current.control.path);
        let at = 0;
        swing.positions.forEach((p, i) => {
          if (now >= p - 0.012) at = i;
        });
        if (at !== shown) live.current.onPosition?.((shown = at));
        if (!v.paused && now > Math.min(swing.t.at(-1)!, swing.positions[7]! + 0.3)) {
          v.pause();
          live.current.onEnd?.();
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [swing]);

  return (
    <figure className="min-w-0 flex-1">
      <div className="relative mx-auto w-fit overflow-hidden rounded-md bg-black">
        <video ref={video} src={src} muted playsInline preload="auto" crossOrigin="anonymous" className="block max-h-[62vh] max-w-full" />
        <canvas ref={canvas} className="pointer-events-none absolute inset-0 size-full" aria-hidden />
        {'progress' in state ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/60 p-4 text-center text-sm text-white" role="status">
            {t.swing.working}
            <progress className="w-40" value={state.progress} max={1} aria-label={t.swing.working} />
          </div>
        ) : null}
        {'failed' in state ? (
          <p className="absolute inset-0 flex items-center justify-center bg-black/70 p-6 text-center text-sm text-white" role="alert">
            {t.swing.failed[state.failed]}
          </p>
        ) : null}
      </div>
      <figcaption className="mt-2 text-center text-[13px] text-fg-muted">
        {name}
        {swing?.tempo ? ` · ${f(t.swing.tempo, { n: swing.tempo.toFixed(1) })}` : ''}
      </figcaption>
    </figure>
  );
}

/**
 * "Look at the swing": the golfer's body and the path of the hands on the shot's own video, stepped
 * through the eight positions, alone or beside another shot. It shows and does not judge: what one
 * camera sees is too rough for advice. Everything runs in the browser.
 */
export function SwingDialog({ shot, open, onOpenChange }: { shot: Shot; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t, f } = useI18n();
  const T = t.swing;
  const shots = useEditor((s) => s.doc.shots);
  const others = shots.filter((s) => s.id !== shot.id && s.kind !== 'putt');
  const [otherId, setOtherId] = useState('');
  const other = others.find((s) => s.id === otherId) ?? null;
  const [at, setAt] = useState(0);
  const [swing, setSwing] = useState<Swing | null>(null);
  const [control, setControl] = useState<Control>({
    playing: false,
    speed: '0.25',
    jump: { position: 0, n: 0 },
    body: shot.swing?.body ?? true,
    path: shot.swing?.path ?? true,
  });
  const set = (c: Partial<Control>) => setControl((old) => ({ ...old, ...c }));
  /** What is drawn in the video itself follows the two switches as long as it is on. */
  const inVideo = (on: boolean, show: Pick<Control, 'body' | 'path'> = control) => {
    if (!on || !(show.body || show.path)) ops.setSwing(shot.id, null);
    else if (swing) ops.setSwing(shot.id, { ...storedSwing(swing, swing.aspect), body: show.body, path: show.path });
  };
  const show = (c: Partial<Pick<Control, 'body' | 'path'>>) => {
    set(c);
    if (shot.swing) inVideo(true, { body: control.body, path: control.path, ...c });
  };
  const stop = useCallback(() => setControl((old) => ({ ...old, playing: false })), []);
  const goTo = (position: number) => setControl((old) => ({ ...old, playing: false, jump: { position, n: old.jump.n + 1 } }));
  const nameOf = (s: Shot) => f(t.shots.shot, { n: shots.indexOf(s) + 1 });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={other ? 'max-w-5xl' : 'max-w-3xl'}
        closeLabel={t.common.close}
        title={
          <>
            {T.title} <span className="ml-1 rounded-sm bg-surface-sunken px-1.5 py-0.5 text-[11px] font-medium text-fg-muted">{t.common.beta}</span>
          </>
        }
        description={T.hint}
      >
        <div className="flex flex-col gap-5 md:flex-row">
          <div className="flex min-w-0 flex-1 gap-4">
            <SwingVideo key={keyOf(shot)} shot={shot} name={nameOf(shot)} control={control} onPosition={setAt} onEnd={stop} onSwing={setSwing} />
            {other ? <SwingVideo key={keyOf(other)} shot={other} name={nameOf(other)} control={control} /> : null}
          </div>
          <div className="flex shrink-0 flex-col gap-4 md:w-60">
            <div className="flex gap-2 md:flex-col">
              <Button variant="primary" size="sm" disabled={!swing} onClick={() => set({ playing: !control.playing })}>
                {control.playing ? <Pause /> : <Play />}
                {control.playing ? T.pause : T.play}
              </Button>
              <Segmented
                label={T.speed}
                size="sm"
                value={control.speed}
                onChange={(speed) => set({ speed })}
                options={[
                  { value: '1', label: '1×' },
                  { value: '0.5', label: '½×' },
                  { value: '0.25', label: '¼×' },
                  { value: '0.1', label: '⅒×' },
                ]}
              />
            </div>
            <div className="grid grid-cols-4 gap-1 md:grid-cols-2" role="group" aria-label={T.positions}>
              {POSITIONS.map((p, i) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={at === i}
                  disabled={!swing}
                  onClick={() => goTo(i)}
                  className="flex items-center gap-1.5 rounded-sm border border-border px-2 py-1.5 text-left text-[12px] leading-tight enabled:hover:bg-surface-sunken disabled:opacity-50 aria-pressed:border-accent aria-pressed:bg-surface-sunken"
                >
                  <b className="tabular text-fg-muted">{i + 1}</b>
                  {T.position[p]}
                </button>
              ))}
            </div>
            <div className="flex flex-col gap-2.5 text-[13px]">
              <label className="flex items-center justify-between gap-2">
                {T.body}
                <Switch checked={control.body} onChange={(body) => show({ body })} label={T.body} />
              </label>
              <label className="flex items-center justify-between gap-2">
                {T.path}
                <Switch checked={control.path} onChange={(path) => show({ path })} label={T.path} />
              </label>
              <label className="flex items-center justify-between gap-2" title={T.inVideoHint}>
                {T.inVideo}
                <Switch checked={!!shot.swing} disabled={!swing || !(control.body || control.path)} onChange={(on) => inVideo(on)} label={T.inVideo} />
              </label>
            </div>
            {others.length ? (
              <Select
                label={T.compare}
                size="sm"
                value={otherId || 'none'}
                onChange={(v) => {
                  setOtherId(v === 'none' ? '' : v);
                  goTo(0);
                }}
                options={[{ value: 'none', label: T.compareNone }, ...others.map((s) => ({ value: s.id, label: nameOf(s) }))]}
              />
            ) : null}
          </div>
        </div>
        <p className="mt-4 text-[12px] text-fg-muted">{T.note}</p>
      </DialogContent>
    </Dialog>
  );
}
