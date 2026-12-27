# Configuration

Everything has sensible defaults, and nothing has to be set. To change something, edit `.env`
(setup copies it from [`.env.example`](../.env.example), which explains every option):

| Variable | What it does |
|---|---|
| `DATA_DIR` | Where the database, videos and exports are stored (default `./data`) |
| `MAX_UPLOAD_BYTES`, `MAX_VIDEO_SECONDS` | Largest upload (default 20 GB) and longest video (default 2 hours) |
| `GOLF_DETECTOR` | Ball detector: `rfdetr` (default, ONNX), `rfdetr-torch`, `yolo` or `blob` |
| `GOLF_HDR_TONEMAP` | `1` tone-maps HDR videos to SDR before analysis |
| `PROXY_CODEC` | Editor preview codec: `h264` (default) or `vp9` |
| `INGEST_PARALLEL` | Videos prepared at once (preview, thumbnails, waveform); overrides **Settings → Performance**, whose default is 2, or 1 on PCs with 4 CPU cores or fewer |
| `EXPORT_CPU` | `1` forces CPU encoding even when a GPU encoder exists |
| `NEXT_PUBLIC_MAP_SATELLITE` | Satellite map in "Measure on map": empty = auto, `1` = always, `0` = never |
| `LISTEN_HOST`, `ALLOWED_HOSTS` | Network access, see [install.md](install.md#use-it-from-another-device-on-your-network--a-gpu-pc) |
| `GEO_LOOKUP` | `0` never looks courses up on OpenStreetMap from a video's GPS, see [What leaves your PC](privacy.md#what-leaves-your-pc) |
| `LOG_LEVEL` | `INFO` by default |
| `AI_PROVIDER`, `AI_MODEL`, `AI_BASE_URL`, `AI_API_KEY`, `AI_MAX_TOKENS`, `AI_VISION` | Optional AI model for "Make video for me", see [ai.md](ai.md) |

Restart the app after changing `.env` (rebuild with `npm run build` after changing a
`NEXT_PUBLIC_` variable).

## Performance

**Settings → Performance** chooses how much of the PC the analysis may use – no restart, it applies
from the next job:

- **Gentle** – half the CPU cores, one analysis and one video at a time: the PC stays usable.
- **Balanced** (default) – all cores for one analysis at a time.
- **Max** – several analyses and videos at once (on a GPU: 3 with ≥ 10 GB graphics memory, 2 with ≥ 6 GB).
- **Tuned for this PC** – made by **Optimise**, a 30–60 s benchmark of the ball detector (frames per call,
  sessions on CUDA, analyses sharing it) and, on a GPU, of decoding videos side by side – most of an
  analysis once the detector runs on the GPU. Each step stops at an error, at 80 % of the graphics memory,
  or when it gets no faster. It shows the result, e.g. "≈ 1.6× faster ball finding than Balanced; GPU:
  RTX 5070 – use up to 3 analyses at once", and every step it tried under "Details". It waits for running
  analyses and can be stopped.

If an analysis runs out of memory or loses the GPU, it is retried once with the next lower profile, which
is then kept (shown in the same place). Stored in `data/performance.json`.
