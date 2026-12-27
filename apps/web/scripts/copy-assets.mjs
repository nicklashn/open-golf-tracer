// Puts what the web app serves itself into public/ before dev/build: the renderer's fonts, and
// MediaPipe's pose model with its runtime for "Look at the swing" (nothing is fetched by the browser).
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const pub = resolve(here, '../public');
mkdirSync(resolve(pub, 'fonts'), { recursive: true });
cpSync(resolve(root, 'assets/fonts/static'), resolve(pub, 'fonts'), { recursive: true });

mkdirSync(resolve(pub, 'pose'), { recursive: true });
const runtime = resolve(dirname(createRequire(import.meta.url).resolve('@mediapipe/tasks-vision')), 'wasm');
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) cpSync(resolve(runtime, f), resolve(pub, 'pose', f));

// Google's published file (Apache 2.0), pinned by its checksum (float16/1 is an
// older file of the same size). Kept in models/ between builds.
const MODEL = {
  name: 'pose_landmarker_full.task',
  url: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task',
  sha256: '4eaa5eb7a98365221087693fcc286334cf0858e2eb6e15b506aa4a7ecdcec4ad',
};
const sha = (data) => createHash('sha256').update(data).digest('hex');
const kept = resolve(root, 'models', MODEL.name);
if (!existsSync(kept) || sha(readFileSync(kept)) !== MODEL.sha256) {
  try {
    const r = await fetch(MODEL.url, { signal: AbortSignal.timeout(60_000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const data = Buffer.from(await r.arrayBuffer());
    if (sha(data) !== MODEL.sha256) throw new Error('its checksum is wrong');
    mkdirSync(dirname(kept), { recursive: true });
    writeFileSync(kept, data);
  } catch (e) {
    // Everything else works without it, so an offline build goes on; a release must have it.
    const text = `Could not get the pose model for "Look at the swing" (${MODEL.url}): ${e instanceof Error ? e.message : e}`;
    if (process.env.CI) throw new Error(text, { cause: e });
    console.warn(text);
  }
}
if (existsSync(kept)) cpSync(kept, resolve(pub, 'pose', MODEL.name));
