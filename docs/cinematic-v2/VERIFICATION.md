# Surat Open World 2.0 verification

The shipped extract is byte-for-byte unchanged from `main`. It contains 86,849 building footprints, 63,918 3D-GloBFP height matches and 1,373 sectors. The optional region pipeline produced an isolated OpenStreetMap extract for Diamond Bourse with 242 sectors, 66 mapped buildings and 3,724 routed road segments. The packaged map still uses the original extract. Vesu, Dumas Road and the municipal planning envelope passed offline plan validation.

## Before and after

| Scene | Baseline | Cinematic 2.0 |
| --- | --- | --- |
| Daytime driving | [Before](captures/before-day.webp) | [After](captures/after-day.webp) |
| Nighttime driving | [Before](captures/before-night.webp) | [After](captures/after-night.webp) |
| Motorcycle riding | [Before](captures/before-motorcycle.webp) | [After](captures/after-motorcycle.webp) |
| Walking | [Before](captures/before-walking.webp) | [After](captures/after-walking.webp) |
| Drone flight | [Before](captures/before-drone.webp) | [After](captures/after-drone.webp) |
| GPS navigation | [Before](captures/before-gps.webp) | [After](captures/after-gps.webp) |
| Monsoon, High | | [After](captures/after-monsoon.webp) |

## Performance

Runs used Chrome with the Apple M3 Metal backend and an 8 GB Mac. Each group uses a separate browser context with the HTTP cache disabled. First-5-second transfer is the CDP network total. Timing is a 2.4-second idle/coasting slice after a short acceleration in Nanpura. The draw-call counter covers WebGL calls on the game canvas, including shadow passes and the enabled post-process. The map canvas is excluded. Heap is renderer JavaScript heap. Sector HTTP latency excludes tessellation and buffer upload.

| Profile | Ready | First 5 s transfer | FPS | Median / p95 frame | Draws median | JS heap | Sector HTTP median / p95 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| v1 desktop, Medium | 1.57 s | 1.93 MB | 60.0 | 16.7 / 16.7 ms | 315 | 48.7 MiB | 7.3 / 9.6 ms |
| v2 desktop, Medium | 1.53 s | 1.99 MB | 60.0 | 16.7 / 16.8 ms | 382 | 70.1 MiB | 6.5 / 13.1 ms |
| v2 desktop, High | 1.40 s | 1.99 MB | 60.0 | 16.7 / 16.8 ms | 389 | 82.9 MiB | 6.2 / 12.6 ms |
| v2 desktop, High Monsoon | — | — | 60.0 | 16.7 / 16.8 ms | 360 | 98.8 MiB | — |
| v1 touch emulation, Low | 1.47 s | 1.87 MB | 60.0 | 16.7 / 16.7 ms | 137 | 40.1 MiB | 5.4 / 6.6 ms |
| v2 touch emulation, Low | 1.50 s | 1.94 MB | 60.0 | 16.7 / 16.8 ms | 183 | 42.9 MiB | 5.4 / 6.4 ms |

Draw calls and heap usage rose with the additional scenery and vehicle details. The desktop frame rate held at the display's 60 Hz ceiling in these samples. Touch emulation shares the Mac's GPU. The High Monsoon row measures a later pass in the same High session after switching weather and advancing farther down the road. Physical mobile performance and long-session peak heap remain unmeasured.

Run `BENCH_URL=http://localhost:3140 BENCH_DIR=/tmp/surat-v2/after node scripts/benchmark.mjs` against a production server. Set `BENCH_MOBILE=1` for the touch profile. Set `BENCH_QUALITY=High BENCH_MONSOON=1` for the High and Monsoon samples. The raw JSON files alongside this report preserve the browser renderer, draw counts, transfer size and units.

## Runtime and infrastructure

- The production project completed `npm ci`, type checking, 27 unit tests, a dependency audit with zero reported advisories, and the Next.js build. All 10 gameplay checks passed against the Node 24 production server in both system Chrome and Playwright's bundled Chromium. The bundled browser ran the default test command and started its own production server, as the GitHub Actions workflow does.
- The browser suite fetches all seven GLBs and drives and brakes each vehicle in the same game session. It also exercises player control, streamed exploration, cockpit and cinematic cameras, garage selection, a worker-computed GPS route, landmark completion, touch input, an emulated standard gamepad, language persistence, photo download, refueling, and workshop entry and exit. The weather browser test intercepts the forecast for deterministic monsoon input. A separate live Open-Meteo request returned a valid Surat observation. Repeated garage changes exposed a reset overlap between the bus and simulated traffic. The recovery zone clears the spawn footprint, and traffic leaves additional braking distance behind longer player vehicles.
- Local `next start` served the PMTiles header with HTTP 206, `Content-Range: bytes 0-126/1462786`, an ETag, and a public cache TTL. A fixture served the same archive across origins to exercise preflight, range and cache checks. A cloud R2 URL was unavailable, so CDN cache hits and the actual bucket's CORS settings remain unverified.
- The save schema and migration ran in local PostgreSQL WebAssembly. Tests exercised the anonymous database role, two authenticated user IDs, row isolation and atomic progress merging. Live Supabase Auth and configuration remain unverified. The build rejects service-role and secret keys in the public Supabase setting.
- The GitHub Actions workflow and Vercel configuration are ready for the repository. No GitHub deployment is connected to the repository in this workspace, so the checks above used the local production server. Hosted Vercel and CI runs remain pending.

## Changed areas and known limits

| Area | Where to review |
| --- | --- |
| Rendering, sky, facade and street materials, scenery | `components/Cinematic.tsx`, `components/World.tsx`, `components/WorldArt.ts`, `components/Landmarks.tsx`, `game/road-detail.ts` |
| Vehicle models, drivetrain, rider, cameras and audio | `game/drive.ts`, `components/Player.tsx`, `components/Rider.tsx`, `game/session.ts`, `scripts/build-assets.mjs`, `public/models/`, `public/audio/` |
| Traffic, pedestrians, GPS and streaming | `components/Traffic.tsx`, `game/traffic-rules.ts`, `game/route.worker.ts`, `game/routing-client.ts`, `game/chunks.ts` |
| Services, photo, settings, inputs and local saves | `components/Simulator.tsx`, `components/Extras.tsx`, `components/ServiceScenery.tsx`, `game/services.ts`, `game/input.ts`, `game/gamepad.ts`, `game/locale.ts`, `game/weather.ts`, `app/globals.css` |
| CI, GIS and hosting | `.github/workflows/verify.yml`, `scripts/city-regions.mjs`, `scripts/build-city.mjs`, `scripts/verify-assets.mjs`, `supabase/merge_progress.sql`, `tests/` |

Self-shadowing and reflections use locally generated environment lighting and screen-space approximations. Buildings, bridge geometry and indoor locations are stylized approximations over mapped footprints and roads. The current GIS snapshot keeps its original terrain and boundary. Traffic and its signal timings are simulated. Regional translations cover the main interface and controls, while free-text place names and some simulation notices retain source wording. Wallet and vehicle wear are local to the browser. The cloud save covers mission counts and discoveries.
