# Arkitektur

Overblik over, hvordan delene hænger sammen. Datamodellen står i `apps/api/golf_api/models.py`,
projekt-skemaet i `packages/schema` og API-listen på <http://127.0.0.1:8000/api/docs>. Det hele kører
lokalt på din egen PC: SQLite-database og filer i `data/`.

## Monorepo

```
apps/
  web/        Next.js 15 (App Router) + TypeScript + Tailwind 4 + Radix. Projektliste, indstillinger, editor.
  api/        FastAPI + SQLAlchemy 2 + Alembic. Projekter, uploads, jobs, SSE.
  worker/     Python. Ingest (probe, proxy, poster, thumbnails, waveform) og analyse (shottracer).
  exporter/   Node. Eksport: tegner overlay med packages/render og compositerer med ffmpeg.
packages/
  schema/     zod-skema for projektdokumentet + tidslinje-hjælpere; genererer JSON Schema til API'et.
  physics/    Ballistisk model og constrained fit i TypeScript (port af shottracer/physics.py).
  render/     Deterministisk software-renderer: tracer, vektorgrafik, tekst (opentype), lag, skabeloner.
  compose/    Videogeneratorer uden UI: YouTube-video, highlight-short, short pr. slag, lag-standarder.
              Rene funktioner (projekt ind, nyt projekt ud), så både editoren og jobs/CLI kan bruge dem.
shottracer/   Den oprindelige motor (Python): slag-, bold- og flugtsporing + fysik. CLI og Tracer.bat virker stadig.
assets/       Skrifttyper (OFL) og demo-videoen med færdig analyse.
scripts/      dev/start, demo-/brand-/font-generatorer.
tests/        Python-tests, paritetstests og Playwright e2e.
```

## Ét projektdokument

Hele redigeringen er ét JSON-dokument (`packages/schema/src/project.ts`): medier, klip på
tidslinjen, slag (kamera, anker, spor, fysikparametre, bindinger, stil, timing, slow-mo),
grafiklag med keyframes og animationer, lydspor, format/reframing og eksportindstillinger.

- Browseren redigerer dokumentet med immer-patches (fortryd/gentag) og autosaver det med
  optimistisk versionering (`doc_version`); konflikter afvises af API'et.
- API'et validerer hvert gemt dokument mod det genererede JSON Schema – samme kontrakt som
  browser og exporter bruger.
- Analyseresultater gemmes separat (`projects.analysis`) og flettes ind i dokumentet, når
  editoren åbner det, så en ny analyse aldrig overskriver brugerens rettelser.

## Fysik: samme tal i Python og TypeScript

Banen er en 3D-boldbane (tyngde, luftmodstand, løft fra backspin, sidespin) set gennem et
kamera med ukendt hældning, højde og brændvidde. Python fitter den til det sporede bold-spor
under analysen. I editoren fitter TypeScript-porten igen live i en Web Worker, når brugeren
trækker i start/top/landing, angiver carry eller kurve:

- Levenberg–Marquardt med aktive grænser, varm λ og et tidsbudget pr. opdatering.
- Robust tab (soft-L1) kun på det sporede spor; brugerens håndtag er hårde bindinger (0,5 px).
- Landingspunktet interpoleres mellem simulationsskridt, så afledte er glatte under træk.
- Paritet: `packages/physics/test/parity.test.ts` sammenligner med fixtures genereret af Python (≤ 0,5 px).

## Rendering: preview = eksport

`packages/render` tegner alt overlay (tracer, tekst, statistik-kort, figurer, billeder,
vandmærke) i ren TypeScript til en RGBA-buffer – ingen Canvas-tekst eller -skygger, som
varierer mellem browsere og Node. Tekst er glyf-konturer fra statiske fonte, så
browser og exporter giver bit-identiske pixels (`tests/parity`, maks. afvigelse 0).

- **Preview:** `<video>` pr. medie (proxy) placeres med CSS-transform for beskæring/reframing;
  overlayet tegnes oven på i et canvas med dirty-rects – i en Web Worker med OffscreenCanvas,
  hvor browseren kan (`editor/overlay.ts`), så rasteriseringen aldrig blokerer tidslinje og træk.
  Tidslinjens ur håndterer klip, hastighed, freeze frames og slow-mo.
- **Editoren er let at arbejde i:** kun playhead og tidskode følger uret (playhead via
  CSS-transform fra et store-abonnement, ikke React-renders); spor og elementer er memoiserede,
  og filmstrips, bølgeformer og tidsmarkeringer tegnes kun for det synlige stykke. Hovedsporet er
  sekventielt: trim, slet, flyt og hastighed ripples, og grafik, musik og beskærings-keyframes
  følger det billede, de hører til (`editor/ripple.ts`). Hver ændring er ét undo-trin (immer-patches).
  `apps/web/test/editor-perf.test.tsx` holder øje med render-antal og DOM-størrelse i en lang runde.
- **Eksport:** exporteren bygger en ffmpeg-filtergraf ud fra samme tidslinje (trim, setpts,
  tpad, crop-keyframes, skalering, lyd-mix, HDR/tonemap), renderer kun det område, overlayet
  faktisk bruger, og pipe'r det ind i ffmpeg, som lægger det på originalen. HDR bevares som
  HEVC 10-bit, ellers H.264; hardware-encodere bruges når de findes.

## Jobs

Jobs ligger i databasen (`jobs`-tabellen). Workers claimer atomisk med en betinget UPDATE,
sender heartbeats og får automatisk genforsøg med backoff. Jobs, hvis worker forsvinder,
sættes i kø igen (`maintenance.py`). Fremskridt sendes til browseren med Server-Sent Events
(`/api/events`).

| Bane | Hvem | Jobs |
|---|---|---|
| `media` | Python-worker (efter ydelsesprofilen, standard 2 ad gangen; 1 ved ≤ 4 CPU-kerner; `INGEST_PARALLEL` vinder) | `ingest`: probe, poster, proxy (kort GOP), thumbnail-sprite, waveform |
| `analysis` | Python-worker (efter ydelsesprofilen, standard 1 ad gangen) | `analyze`, `retrack` (shottracer.analyze), `tune` (Optimér) |
| `export` | Node-exporter | `export` via `/api/internal` (beskyttet af `INTERNAL_TOKEN`) |
| `compose` | Node-exporter (egen bane, så en lang eksport ikke blokerer) | `compose`: "Lav video for mig" (se nedenfor) |

`ingest` afkoder originalen én gang: samme ffmpeg-kørsel laver proxyen (1280 px, fuld billedrate,
GOP 4) og thumbnail-spriten (`split`), mens poster og waveform kører ved siden af. Med NVIDIA bliver
afkodning og skalering på GPU'en (`-hwaccel cuda` + `scale_cuda` → NVENC); fejler det, laves proxyen
igen på CPU'en (x264 `ultrafast`). HDR, roterede og 10-bit-videoer går altid CPU-vejen (tone mapping).
`analyze` venter ikke på `ingest`; den læser originalen.

Et job kan også parkeres med status `awaiting_answers` (ingen worker holder det imens) og
sendes tilbage i køen med `POST /api/jobs/{id}/answers`; `defer` sætter et job i kø igen
senere uden at tælle det som et forsøg (bruges, mens en video venter på analysen).

## Lav video for mig

Brugeren vælger klip og skriver en præference. Jobbet `compose` kører i exporteren
(`apps/exporter/src/compose-job.ts`) og bruger `packages/compose`:

1. Venter, til projektets `ingest`/`analyze`-jobs er færdige (`defer`).
2. `summarize(doc)` → `RoundSummary`: én linje pr. klip og pr. slag (id, klip, optagetid, hul/par,
   kølle, carry, confidence, advarsler). Det er det eneste, en AI-model nogensinde ser.
3. `planFromRules(summary, preference)` → `VideoPlan` (zod): format, skabelon-look, hvilke slag,
   rækkefølge, titel, tekster, beskrivelse og spørgsmål med standardsvar. Tvivl findes af faste regler.
4. Er der spørgsmål, parkeres jobbet med dem (`awaiting_answers`). Svarene sendes tilbage sammen
   med samme plan, så den ikke laves igen.
5. `compose(doc, plan, answers)` skjuler fravalgte slag, sætter rækkefølge og huller og kalder de
   samme generatorer som "Lav video". Hver video gemmes som et nyt projekt (`/internal/jobs/{id}/derive`);
   originalen røres ikke.

Webappen viser det i vinduet "Lav video for mig" (fremskridt via SSE); `npm run autovideo` gør det
samme fra kommandolinjen via det offentlige API (upload, jobs, eksport).

### Valgfri AI-model

`packages/compose/src/ai.ts`: AI'en tænker, koden arbejder.

- Modellen får kun `summaryText(summary)`, brugerens tekst, regel-planen og (andet kald) svarene.
  Aldrig video eller projektdokumentet, og aldrig klippenes filnavne (de hedder "clip n" – også i
  regel-planens spørgsmål, se `withoutFileNames`).
- Resuméet har golf-highlights fra fakta (`tagHighlights` i `summary.ts`): birdie/eagle (kun huller med
  fuld score), længste målte carry, tæt indspil og langt holet putt. Reglerne bruger dem til "de bedste
  slag" (`bestShots`) og korte tekster til slagene – også uden AI.
- Faktavagt (`facts.ts`): tal i titel, slagtekster og beskrivelse skal være fakta fra resuméet (ikke
  `~`-gæt); ellers fjernes teksten (titlen falder tilbage til regel-planens).
- Valgfrit (`AI_VISION` / Indstillinger → AI, slået fra som standard): er analysen i tvivl om antallet af
  putts på et hul (spørgsmålet `putts:<hul>`), tager exporteren op til 8 JPEG-stillbilleder (maks. 768 px)
  ved de fundne putts – hvert slag, hvor bolden stoppede og 1 s efter det sidste – beskåret omkring bold,
  hul og spiller, med ffmpeg direkte til hukommelsen (`frames.ts`). `resolvePuttsWithVision` (`vision.ts`)
  stiller modellen enkle spørgsmål pr. billede (slag? bold i hullet?), og koden tæller (`countFromFrames`).
  Ét kald pr. hul, maks. 6 pr. video, fra en egen pulje (`DEFAULT_VISION_TOKENS`) oven i `AI_MAX_TOKENS`.
  Ved confidence ≥ 0,7 udfyldes svaret og spørgsmålet fjernes (med en note); ellers – eller ved fejl,
  f.eks. en model uden billeder – spørges brugeren som før.
- Fast systemprompt først i hvert kald (prompt caching; Anthropic får `cache_control`), uden dynamisk indhold.
- Svaret er en lille JSON-plan (structured output, hvor udbyderen kan), som `mergeAiPlan` lægger oven på
  regel-planen inden for rammerne: kun slag fra regel-planen, samme spørgsmål og valgmuligheder (kun
  ny ordlyd/standard), kun tilladte skabeloner. Valideres med zod.
- Højst 2 kald pr. video: planen, og ét mere efter svarene, hvis der var spørgsmål. Ugyldigt svar → ét
  nyt forsøg med valideringsfejlen; fejler det igen, bruges regel-planen med en note.
- Tokens tælles pr. job (også hen over ventetiden på svar) og logges. Ville et plankald gå over
  `AI_MAX_TOKENS`, sendes det ikke: planen laves af reglerne (eller den første AI-plan bruges med
  svarene), og en note siger hvorfor – AI'en får aldrig videoen til at fejle. Stillbilleder har deres
  egen pulje (`DEFAULT_VISION_TOKENS`) oven i loftet.
- Adaptere på ren `fetch`: OpenAI-kompatibel (`/chat/completions`, JSON-schema med fald tilbage til
  JSON-mode) og Anthropic Messages API (`/v1/messages`, effort `low`). Timeout, ét retry ved netværksfejl,
  tydelige fejl (afvist nøgle, ukendt model, Ollama kører ikke).
- Konfigurationen (`.env` eller brugerens egne indstillinger i tabellen `ai_settings`) hentes af exporteren
  via `/internal/jobs/{id}/ai`. Nøglen vises kun maskeret og er ikke med i `public_user` eller dataeksporten.
- "Test forbindelse" er et lille `ai_test`-job i compose-banen.
- `chatgpt` (Log ind med ChatGPT, brugerens ChatGPT-plan): OAuth med PKCE mod auth.openai.com, hvor API'et selv
  er loopback-callback (`http://127.0.0.1:8000/api/ai/chatgpt/callback`); tokens i `chatgpt_accounts` (`chatgpt.py`),
  fornyes af `/internal/jobs/{id}/ai`; adapteren streamer Responses API (`store: false`, `stream: true`).

## Upload

Chunked og genoptagelig: klienten sender bidder (8 MB) med indeks; serveren fører en bitmap
over modtagne bidder, så en afbrudt upload fortsætter, hvor den slap. Når filen er samlet,
valideres den med ffprobe (format, varighed, størrelse mod serverens grænser) og flyttes til lageret.

## Ingen login

- Appen er et enkeltbruger-værktøj uden konti, login, e-mail eller admin. Alle forespørgsler
  handler som én intern "lokal bruger" (`golf_api/deps.py: local_user`), så `user_id`-nøglerne på
  projekter, medier og eksporter stadig virker. Det er den tidligst oprettede bruger i databasen
  (en ældre database beholder dermed sine projekter); findes ingen, oprettes den ved første kald.
- Adgangskontrol er netværket: web og API lytter kun på 127.0.0.1, medmindre `LISTEN_HOST`
  åbner web-appen (se install.md, "Use it from another device"). API'et afviser skrivende forespørgsler fra
  andre websider (`Sec-Fetch-Site`/`Origin`, `main.py`). `/api/internal` kræver `INTERNAL_TOKEN`.
- Alle funktioner er med. De eneste grænser er største upload og længste video
  (`MAX_UPLOAD_BYTES`, `MAX_VIDEO_SECONDS` i `.env`); de håndhæves af API'et.

## Motoren (shottracer)

1. Slaglyd giver kandidater; RF-DETR (eller YOLO/blob-detektoren) bekræfter bolden før og fravær efter.
   Uden lyd skannes videoen efter bolde ved opstilling.
2. Tre-billeds-differens finder små objekter i bevægelse; en kæde-tracker (numba) finder den
   glatteste kæde fra bolden.
3. Fysikken fittes til sporet og giver banen helt til landing samt carry/apex/boldfart.
   Et fit, hvis top eller landing ligger mere end ét billede uden for billedet, som ikke lander inden
   for 11 s, flyver over 360 m eller topper inden 0,25 s (`physics.py: off_frame_reason`, samme regel
   i `packages/physics/src/view.ts`), erstattes af et gæt inde i billedet fra samme startpunkt og
   markeres `off_frame` ("Banen er gættet – tjek den"). I editoren vises håndtag uden for billedet
   som markører ved kanten; "Hent banen ind i billedet" og "Tegn banen" (tre klik) retter altid banen.
4. `analyze()` returnerer alle slag som projekt-JSON; `process()` renderer stadig en video direkte
   (CLI og `Tracer.bat`).

## Hul, bane og runder

- **GPS → sted:** upload læser telefonens position og optagetid fra filen (`probe.py`). Analyse-jobbet
  slår stedet op (`routes/geo.py`: Overpass/OpenStreetMap, cache i `data/cache/osm`) og matcher hele
  hullets linje (tee → green); ved en green vinder et teested, der ligger næsten lige så tæt.
  Afstanden til green sendes som `max_carry` til motoren, der lægger banen efter hullet, hvis
  estimatet er længere, og behandler slag tæt ved green som kortspil.
- **Runder:** en video uploadet til et eksisterende projekt skrives ikke ind i dokumentet (en åben
  editor ville få en versionskonflikt). Den gemmes som `attach` i `project.analysis` og flettes ind i
  optagerækkefølge ved indlæsning (`merged_document`); en åben editor tilføjer den live via job-events.
- **Lav video** (`apps/web/src/editor/generate.ts`) bygger et nyt projekt ud fra slagene: YouTube-klip
  (16:9, `format.fill = 'blur'` for lodrette klip) eller én highlight-short, med lag fra editorens
  standarder. Den originale tidslinje røres ikke.

## Ydelse

Budgetterne: analyse ≤ videoens længde på GPU, live-refit < 16 ms, overlay-render < 16,7 ms pr.
1080p-frame og eksport ≈ realtid.

### Ydelsesprofiler og Optimér

Indstillinger → Ydelse vælger en profil, gemt i `DATA_DIR/performance.json` (`golf_api/performance.py`).
Workeren læser den før hvert claim og hvert job, så et nyt valg gælder fra næste job uden genstart: hver
bane starter op til 4 tråde, og profilen bestemmer, hvor mange der tager jobs. Analysejobbet giver den
videre til motoren som `shottracer.runtime.Runtime` (detektor-sessioner, billeder pr. kald, CPU-tråde
til ONNX Runtime, OpenCV og ffmpeg-afkodning).

| Profil | Analyser / videoer ad gangen | Detektor | CPU |
|---|---|---|---|
| Skånsom | 1 / 1 | 1 session | halvdelen af kernerne |
| Balanceret (standard) | 1 / 2 (1 ved ≤ 4 kerner) | 1 session | alle |
| Maks | GPU: 3 ved ≥ 10 GB VRAM, 2 ved ≥ 6 GB, ellers 1; CPU: 2 ved ≥ 12 kerner / op til 4 | CUDA: lige så mange sessioner som analyser; DirectML: 1 delt | alle |
| Tilpasset denne pc | målt af Optimér | målt | målt |

RAM begrænser altid: ≈ 3 GB pr. analyse (sekunder af full-HD-billeder), 1 GB pr. ingest.

**Optimér** er jobbet `tune` (`golf_worker/tuner.py`, 30–60 s): finder CPU-kerner, RAM
(`GlobalMemoryStatusEx` / `/proc/meminfo`), GPU og VRAM (`nvidia-smi`) og ONNX Runtimes providers, og kører
så detektoren på billeder fra demo-klippet – først flere billeder pr. kald (kun hvis modellen har en dynamisk
batch-dimension; den udgivne er fast 1), så flere sessioner side om side (kun CUDA; på CPU deler de bare
kernerne), så flere kaldere på samme session (som analyser side om side). Hver dimension stopper ved: fejl
(fx fuld VRAM), VRAM over 80 % (også *før* et trin, der ud fra sidste trins forbrug ikke ville passe) eller
under 5 % gevinst – og den næste prøves stadig; tidsgrænsen stopper det hele. På en GPU måles til sidst
afkodning af 1, 2, … videoer side om side, for når detektoren kører på GPU'en, er den en lille del af en
analyse (3 min 1080p60 med 18 slag: ~100 detektorkald, ~10.000 afkodede billeder); det bestemmer antal
analyser ad gangen. Bedste sikre trin gemmes som "Tilpasset denne pc" med målt hastighed i forhold til
Balanceret; hvert trin (med fejltekst) vises under "Detaljer om testen".

Optimér har analysebanen for sig selv: venter den, startes ingen nye analyser, og den starter først, når de
kørende er færdige (`golf_worker/main.claimable`). Den kan stoppes fra siden.

**DirectML:** to sessioner, der kører samtidig, fejlede på et RTX 5070 (`DmlFusedNode … DmlGraphFusionHelper`),
selvom ORT's dokumentation tillader det. Derfor én session og ét `Run`-kald ad gangen i processen (en lås i
`shottracer/detect.py`), mens næste billede forberedes på CPU'en (`parallel` = sessioner + 1 på en GPU).

**Nødbremse:** fejler en analyse med out-of-memory eller en mistet GPU (DirectML `887A0005` m.fl.,
`performance.is_device_error`), sænkes den gemte profil ét trin (Tilpasset/Maks → Balanceret → Skånsom →
kun CPU), detektoren lukkes, og analysen prøves én gang til. Det logges og vises under Indstillinger → Ydelse.

Detektoren (RF-DETR ONNX) kører ét billede pr. kald med den udgivne model; `people()` og `ball()` på samme
billede deler ét netværkskald, personer i sporingsvinduet findes ved siden af afkodningen, og "kig efter
bolden"-scanningen læser næste billede, mens netværket kører. Resultaterne er de samme som før.
