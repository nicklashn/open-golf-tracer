# Privacy and security

## What leaves your PC

Videos, projects and exports stay on your PC. These are the only things sent elsewhere:

| What | To | When |
|---|---|---|
| A video's GPS position | OpenStreetMap's public Overpass servers (`overpass-api.de`, `overpass.kumi.systems`) | During each analysis of a video with GPS, to find the course, hole and distance to the green. Turn it off under **Settings → Privacy** ("Look courses up on OpenStreetMap") or with `GEO_LOOKUP=0` |
| The map position / your search text | Overpass and Nominatim (`nominatim.openstreetmap.org`) | When you open "Measure on the map" or search in it |
| Map tiles for the area shown | `tile.openstreetmap.org`, satellite tiles from Esri (`server.arcgisonline.com`) | Loaded by your browser while the map is open |
| A text summary of the round (project and course name, date, hole, club and distances per shot – never videos or file names) and your wish for the video | The AI provider you chose (OpenAI-compatible, Anthropic, ChatGPT; nothing with Ollama on your own PC) | Only with "Make a video for me" and an AI provider chosen. With still frames (`AI_VISION` / Settings → AI) a few frames from the green are sent too |
| Sign-in and token refresh | OpenAI (`auth.openai.com`, `api.openai.com`) | Only with "ChatGPT (your plan)". The tokens stay on the server |
| A download of the pose model for "Look at the swing" | Google (`storage.googleapis.com`) | Once, when you build from source. The Windows installer includes it |
| A download of the ball-detection model | GitHub (this repository's releases) | Once, if `models/` doesn't have it yet |
| The app's version (in the `User-Agent`) when asking for the newest release | GitHub (`api.github.com`) | At most once a day, from the API (not your browser). Turn it off under **Settings → About** ("Check for new versions"), see below |

There is no telemetry (Next.js and Hugging Face telemetry are switched off). The MediaPipe package behind
*Look at the swing* tries to send Google usage figures (never video) and has no switch for it; the app's
Content Security Policy (`connect-src 'self'`) stops the browser from sending them.

## Details

- **Update check (on by default, can be turned off).** At most once a day the app's API (not your
  browser) asks GitHub for the newest release:
  `GET https://api.github.com/repos/nicklashn/open-golf-tracer/releases/latest`. The request carries
  the app's version in its `User-Agent` (`open-golf-tracer/<version>`) and, like any web request, your
  IP address; nothing about your PC, projects or videos. When a newer version exists, a small banner
  links to the release page. Turn it off under **Settings → About → Check for new versions**; the
  choice is kept in `data/update-check.json`.
- **Log files stay local.** The launcher writes what the app prints to `data/logs/app-YYYYMMDD.log`
  (7 days are kept). Keys, tokens and anything shaped like them are replaced by `[redacted]` before
  a line is written.
- **The diagnostics file only leaves your PC if you send it.** *Settings → About → Save diagnostics*
  saves a zip (version, OS, GPU, FFmpeg version, performance settings, recent log lines, job
  summaries) to your Downloads folder. Keys and tokens are removed and no videos or project
  documents are included, but log lines can contain file names and paths, so look through it
  before attaching it to a public bug report.

## On your own PC

- **Other programs and users on this PC can reach it.** `127.0.0.1` keeps other devices out, but
  any program or Windows/macOS/Linux user account on the same PC can open the app and its API
  (`127.0.0.1:8000`) – there is no login. Don't run it on a PC shared with people you don't
  trust. Web sites in your browser can't: writes from other sites are refused, and so are host
  names other than localhost, IP addresses and `ALLOWED_HOSTS` (DNS rebinding).
- **Secrets on disk.** The AI key and the ChatGPT sign-in tokens are kept in the database in
  `data/`. On Windows they are encrypted with DPAPI for your Windows user (a copied database or
  backup can't be read elsewhere, and after moving to another PC you enter the key or sign in
  again). On macOS/Linux they are stored as plain text, as are `AI_API_KEY` in `.env` and the
  app's own keys in `data/.secret` and `data/.internal-token` on every OS: they are protected
  only by the permissions of your user folder. Keys never reach the browser, logs, projects or
  the data export.
