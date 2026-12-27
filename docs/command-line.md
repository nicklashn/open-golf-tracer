# The engine on its own (without the web app)

The original command line still works. Drag one or more videos onto **`Tracer.bat`**, or:

```
.venv\Scripts\python -m shottracer VIDEO [VIDEO ...] [--carry M] [--club CLUB] [--stats] [--color #ffcc00] [--debug]
.venv\Scripts\python -m shottracer.analyze_video VIDEO --out shots.json   # analysis only, as JSON
```

| Option | Meaning |
|---|---|
| `-o PATH` | output file (one video) or output folder |
| `--carry M` | known carry in metres – scales the 3D flight so apex/ball speed fit |
| `--club CLUB` | `driver`, `wood`, `longIron`, `midIron`, `shortIron` or `wedge` – keeps the estimate realistic |
| `--stats` | shows carry / apex / ball speed / launch after landing |
| `--open` | shows the finished video in Explorer |
| `--color #ffcc00` | tracer colour |
| `--ball X,Y` | the ball's position at address, if it isn't found automatically |
| `--impact SEC` | time of impact, if it isn't found automatically |
| `--slowmo F` | the video is F times slower than real time |
| `--no-hold` | don't extend the video so the ball has time to land |
| `--debug` | saves `_debug.png` and `_debug.json` |

Filming tip: put the camera behind the ball (down-the-line) and keep it as still as possible.

The ball detector is RF-DETR Large, exported to ONNX and run with ONNX Runtime (DirectML on Windows,
CPU elsewhere). Setup downloads it to `models/rf-detr-large.onnx` (`python scripts/fetch_model.py`;
the Windows certificate store is used, so antivirus that intercepts HTTPS doesn't block the download).
On the reference clip it gives the same shots and numbers as RF-DETR in PyTorch, which is still
available as `GOLF_DETECTOR=rfdetr-torch` after `pip install -r requirements-torch.txt`
(`scripts/export_onnx.py` makes the ONNX file from it).
The YOLO detector can still be chosen with `GOLF_DETECTOR=yolo` or `--model yolo26x.pt` after
`pip install -r requirements-yolo.txt` (AGPL-3.0, see [docs/licensing.md](licensing.md)).
