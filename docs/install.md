# Run from source, and use it from another device

On Windows the [installer](https://github.com/nicklashn/open-golf-tracer/releases/latest) is easier. These steps are for macOS, Linux and running
from the source code.

## Requirements

- **Python 3.11+**
- **Node.js 20.11+**
- **FFmpeg** on your `PATH` (Windows: `winget install Gyan.FFmpeg`, macOS: `brew install ffmpeg`,
  Linux: `apt install ffmpeg`)
- A graphics card makes analysis and export faster, but is not required. On Windows the ball
  detector uses any GPU through DirectML (NVIDIA, AMD, Intel); no PyTorch or CUDA needed.

## Getting started

### Windows

1. Double-click **`setup.bat`**. It creates the Python environment, installs packages, downloads the
   ball detector (RF-DETR as ONNX, 120 MB), prepares the database and copies `.env.example` to `.env`.
2. Double-click **`start.bat`**. The first time (and after a `git pull`), the web app is built – about
   a minute. The browser then opens at <http://localhost:3000>.
3. Click **"Try a sample video"** or upload your own.

Close the window to stop the app. When another program already uses port 3000 or 8000, `start.bat`
(and the installed app) pick free ports and say so in the window; starting it a second time only
opens the browser on the running copy.

### macOS / Linux

```
./setup.sh
npm run build && node scripts/dev.mjs --prod --open
```

Stop it with Ctrl+C. Run `npm run build` again after pulling new code.

Your data (database, videos, exports) lives in `data/`.

## No login – it only listens on this PC

Open Golf Tracer is for the person at the PC it runs on: there are no accounts, no sign-up and no
login. Open it and start. Because anyone who can reach the app can see and change every project,
it only listens on `127.0.0.1` by default, so other devices cannot reach it.

### Use it from another device on your network / a GPU PC

Want to edit from your laptop while a desktop with a big GPU does the work? Run the app on the
GPU PC and open it to your network in its `.env`:

```
LISTEN_HOST=0.0.0.0
```

Then open `http://<ip-of-that-pc>:3000` on the other device. Opening it by a name instead of an IP
(e.g. `http://mypc.local:3000`)? Add the name: `ALLOWED_HOSTS=mypc.local` (comma separated for
several). Other names are refused.

> **Warning:** there is still no login. Everyone on the network can see, change and delete all
> projects. Only do this on a network you trust (your home network) – never on public Wi-Fi or
> directly on the internet. The API itself always stays on `127.0.0.1`; the web app proxies to it.

## Backup and restore

Everything the app keeps is in its data folder: `%LOCALAPPDATA%\Programs\Open Golf Tracer\data`
for the Windows installer, `data/` in a source checkout. **Settings → About** shows the path and
opens it.

- **Back up:** stop the app (close the black window, or Ctrl+C), then copy the whole `data` folder
  to another disk or a cloud folder. It holds the database (projects, settings), the uploaded
  videos, exports and logs. Keep the copy private: the AI key and the ChatGPT sign-in, if you set
  them up, are stored in the database too.
- **Restore:** stop the app, put the copied `data` folder back in place of the current one, and start
  the app. Use the same or a newer app version than the one that made the copy; a newer version
  updates the database by itself when it starts.
- **Settings → Your data → Download my data** is a JSON export of your projects and settings for
  reading or moving to another tool. It is not a backup: it has no videos and cannot be imported
  back into the app.

## Logs, bug reports and updates

- The launcher writes everything the app prints to `data/logs/app-YYYYMMDD.log` (the last 7 days are
  kept), so the messages are still there after the window is closed. Keys and tokens are masked.
- Found a bug? **Settings → About → Save diagnostics** saves a zip with the version, your PC
  (OS, GPU, FFmpeg), the performance settings, recent log lines and job summaries, with keys and
  tokens removed. Attach it to a [bug report](https://github.com/nicklashn/open-golf-tracer/issues/new?template=bug.yml).
  Security problems: see [SECURITY.md](../SECURITY.md).
- Once a day the app asks GitHub whether a newer version exists and shows a small banner if so.
  Turn it off under **Settings → About**. What is sent: [docs/privacy.md](privacy.md).

## The Windows installer

Nothing else has to be installed and nothing is downloaded: Node.js, Python, FFmpeg and the ball
detector come with it. Your projects and
videos are kept in `%LOCALAPPDATA%\Programs\Open Golf Tracer\data`, also when you update.
Uninstall it under *Settings → Apps*; you are asked whether your projects should be deleted too.

To build the installer yourself: `powershell -ExecutionPolicy Bypass -File installer\build.ps1`
(needs Git and [Inno Setup 6](https://jrsoftware.org/isinfo.php): `winget install JRSoftware.InnoSetup`).
Everything it bundles is pinned to an exact version and SHA-256 in `installer/versions.psd1`, and the
Python packages come from `requirements-lock.txt` (with hashes). Releases are made by GitHub Actions,
see [CONTRIBUTING.md](../CONTRIBUTING.md#releasing).
The installer owns the program folder except `data\` and `.env`: an update replaces everything else,
`models\` included, so keep a detector model of your own elsewhere (`GOLF_ONNX_MODEL` in `.env`).
