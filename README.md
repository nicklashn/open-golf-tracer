# Open Golf Tracer

**Free, open-source shot tracer for your golf videos.** Upload a clip, and the app finds the shot by
itself and draws the ball flight on it, like on TV. No subscription, no account, no watermark – and
your videos never leave your PC.

<p align="center"><img src="docs/demo.gif" width="380" alt="A golfer hits an iron shot; the app draws the ball flight and shows it on a map of the hole"></p>

<p align="center"><em>A real clip from the course, traced and exported with the app.</em></p>

## Download

**[Download for Windows](https://github.com/nicklashn/open-golf-tracer/releases/latest)** – get
`OpenGolfTracer-Setup-<version>.exe` and double-click it. Everything it needs comes with it.

Windows may say *"Windows protected your PC"* because the installer is not signed yet: click
**More info → Run anyway**. Each installer is built from this code by
[GitHub Actions](.github/workflows/installer.yml).

On **macOS or Linux** you [run it from source](docs/install.md).

## How it works

1. Film from behind the ball, with the camera as still as possible.
2. Drop the video in. Every shot is found, and the ball is tracked in flight.
3. Not quite right? Drag the start, top or landing, and the flight follows along.
4. Export to Shorts, Reels, TikTok or YouTube.

## What you get

- **Automatic tracer** in six styles, or make your own.
- **Look at the swing** (beta): your body and the path of your hands, position by position, next to
  another of your own swings. It can be drawn in the video too.
- **Shot numbers:** carry, height, ball speed and launch. They are estimates; type in the carry you
  know, and the rest is fitted to it.
- **Hole map and distance** from the video's GPS.
- **A whole round in one go:** pick your clips and get one YouTube video, a highlight short or one
  short per shot.
- **A real editor:** cut, slow motion, text, stat cards, music, and formats from 16:9 to 9:16.
- HDR and sound are kept. English, with Danish as a choice.

[All features](docs/features.md) · [Command line](docs/command-line.md)

## Look at the swing

<p align="center"><img src="docs/swing.gif" width="340" alt="A slow-motion golf swing with the golfer's body drawn as lines, the path of the hands in blue going back and in orange coming down"></p>

Step through eight positions from address to finish, in slow motion, and put two of your own swings side
by side. It shows, it does not judge – and it runs on your PC.

## AI is optional, and it is your own

The tracer does not need AI. *Make a video for me* can use a model to plan the cut and write the
texts. The app comes with no key, and nothing passes through this project. You choose:

| | What you need |
|---|---|
| **No AI** (default) | Nothing |
| **ChatGPT** | Your own Plus or Pro plan – sign in, no key needed (preview) |
| **Ollama** | A model running on your own PC |
| **Claude, OpenAI, OpenRouter …** | Your own API key |

Set it up under **Settings → AI**. The model gets a short text summary of the round, never your
video (a few still frames from the green only if you turn that on). [More about AI](docs/ai.md)

## Private by default

There is no login and no telemetry, and other devices cannot reach the app unless you open it up.
Looking up the course sends the video's position to OpenStreetMap; you can turn that off.
[Everything that leaves your PC](docs/privacy.md#what-leaves-your-pc)

## Help

- **It missed a shot or got it wrong?** [Tell me](https://github.com/nicklashn/open-golf-tracer/issues/new?template=bug.yml)
  – that is the most useful thing you can do. *Settings → About → Save diagnostics* makes a file to attach.
- [Settings and performance](docs/configuration.md) · [Backup](docs/install.md#backup-and-restore) ·
  [Changelog](CHANGELOG.md) · [Security](SECURITY.md)
- Want to help build it? See [CONTRIBUTING.md](CONTRIBUTING.md).

If it saved you a subscription, a ⭐ helps other golfers find it.

## Licence

[MIT](LICENSE): use it, change it and share it, also commercially. The ball detector and other parts
have their own licences, see [docs/licensing.md](docs/licensing.md).
