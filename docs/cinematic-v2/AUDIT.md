# Cinematic v2 baseline audit

Baseline commit `05d9bf9`, production build, Chrome on Apple M3 with 8 GB unified memory. Chrome reported ANGLE Metal hardware rendering. The benchmark loaded a fresh browser context with its HTTP cache disabled and sampled an idle/coasting Nanpura scene after a short acceleration. Frame and draw statistics are from a 2.4 s window. Draw counts include the scene canvas shadow passes and exclude the MapLibre canvas. Memory is the browser's reported JavaScript heap and excludes GPU memory and process RSS. Sector latency is HTTP resource duration and excludes geometry construction.

| Profile | Ready | First 5 s transfer | FPS | Median / p95 frame | Median draw calls | JS heap | Sector HTTP median / p95 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1440×900 desktop, Medium | 1.57 s | 1.93 MB | 60.0 | 16.7 / 16.7 ms | 315 | 48.7 MiB | 7.3 / 9.6 ms |

Baseline captures cover midday driving, nighttime driving, motorcycle riding, walking, drone flight, and a GPS route to Surat Castle. Reproduce them with `BENCH_URL=http://localhost:3140 BENCH_DIR=/tmp/surat-v2/before node scripts/benchmark.mjs`. Set `BENCH_MOBILE=1` for touch emulation. The range requests and game interactions ran against the production server.

## Findings

- The dashboard clock and direct light changed after sunset while the sky retained its afternoon gradient. Road glare and window lighting gave limited night depth.
- The motorcycle had no rider. The vehicle telemetry inferred gear from speed buckets. Brake lamps also came on during reverse throttle, and the same engine loop covered all seven vehicles.
- The visual setting had one repeated facade tile, sparse street dressing, flat road surfaces and almost uniform geometry at the surveyed camera angles.
- Updating a sector set briefly removed its outer ring, and recreating the traffic graph invalidated every actor's lane reference. The first GPS route also parsed and built the full road graph on the main thread.
- Progress merging used read then upsert, which could lose newer remote progress under concurrent writes. Anonymous cloud backup depended on a configured Supabase project.
- The bundled city dataset, PMTiles and mission routes already worked. The upgrade retains their data format and coverage.

## Checks

The production baseline supported all six capture sequences. Live service verification needs configured targets. Keep the public map origin and any Supabase installation separate from application credentials.
