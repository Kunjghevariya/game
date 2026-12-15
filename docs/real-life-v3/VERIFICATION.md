# Surat Open World 3.0 verification

V3 runs locally at [localhost:3140](http://localhost:3140). The original `public/data` extract is byte-for-byte identical to cinematic baseline `d8cc30e`. It still contains 86,849 footprints, 63,918 3D-GloBFP height matches, 99,824 road segments and 1,373 sectors. The Nanpura and Dutch Garden enrichment ships separately. See the [baseline audit](AUDIT.md) for limitations observed before the upgrade.

## Matched captures

Both builds were captured from the same starting point, using the same presets, camera modes, lighting times and recorded input sequences. Brief driving input can produce different travel distances across revisions, so the stationary noon chase pair is the fixed-position comparison. Browser motion and live simulated traffic are visible in the active captures.

| Scene | V2 | V3 |
| --- | --- | --- |
| Stationary Nanpura street, 13:00 | [Before](captures/before-spawn.webp) | [After](captures/after-spawn.webp) |
| Driving, 13:00 | [Before](captures/before-day.webp) | [After](captures/after-day.webp) |
| Driving, 21:00 | [Before](captures/before-night.webp) | [After](captures/after-night.webp) |
| Motorcycle | [Before](captures/before-motorcycle.webp) | [After](captures/after-motorcycle.webp) |
| Walking | [Before](captures/before-walking.webp) | [After](captures/after-walking.webp) |
| Drone | [Before](captures/before-drone.webp) | [After](captures/after-drone.webp) |
| GPS route | [Before](captures/before-gps.webp) | [After](captures/after-gps.webp) |

The final build also captured [the new cockpit and rear-view render](captures/after-cockpit.webp), [the cockpit in Monsoon](captures/after-monsoon.webp), and [a source-backed business with a 0.6 km road route](captures/after-business.webp).

## Geographic and architectural coverage

| Pilot inventory | Count |
| --- | ---: |
| Existing footprint bounds intersecting the pilot | 347 |
| Buildings with procedural height estimates | 40 |
| Buildings with source-matched heights or tags | 307 |
| Buildings with matched OSM material, level or roof tags | 65 |
| Rectangular gables rendered from usable angle and footprint records | 1 |
| Buildings with licensed facade imagery | 0 |
| Reconstructed buildings | 0 |
| Buildings missing facade imagery | 347 |
| Named businesses or public amenities from OSM | 10 |
| Named Overture directory listings | 146 |
| Field-verified business listings | 0 |
| Listing coordinates within an existing footprint | 64 |
| Listings missing an associated entrance | 156 |
| Additional georeferenced street records | 205 |
| Mapped tree points rendered in the pilot | 24 |
| Mapped or Overture Building Part geometries in the clipped result | 0 |

The real-sourced business snapshot was retrieved on 15 December 2026. Directory scores and source dates appear in the packaged records. Building associations come from point-in-polygon checks. Real Life Mode renders a gable where a rectangular outline, usable OSM slope and height support that geometry. The shared physical mesh uses the same ridge and eaves. Its ridge follows the tagged orientation when supplied and the conventional long-edge direction otherwise. Where architectural evidence is missing, the app retains the footprint, approximate facade and local flat datum. [OpenStreetMap roof tags](https://wiki.openstreetmap.org/wiki/Key:roof:shape)

A mapped name plaque indicates a source record and its approximate facade position. It does not reproduce the shop's sign, floor, entrance or interior. The Dutch Garden, bridge and fort models from V2 remain stylized scenery in standard mode. Real Life Mode omits those stylized landmarks and retains the mapped locations and routes.

Licensed reference comparisons addressed broad physical characteristics. The Tapi panorama shows a broad low river channel and continuous skyline, consistent with the mapped river placement. The real bridge decks, embankments and building elevations cannot be checked against a surveyed camera pose in that panorama. The Nanpura skyline is a historical context image. Gopi Talav's photograph documents localized railing and shoreline appearance. This is limited visual comparison, with no measured facade, lane-width or elevation accuracy. [Tapi panorama](https://commons.wikimedia.org/wiki/File:Tapi_paramoma_3.jpg) · [Nanpura skyline](https://commons.wikimedia.org/wiki/File:Skyline_of_Surat_,Nanpura_area.jpg) · [Gopi Talav reference](https://commons.wikimedia.org/wiki/File:GOPI_TALAV.jpg)

## Physical interaction and gameplay

- Fixed physics runs at 60 steps per second with four CCD substeps and six solver iterations. Independent indexed triangle meshes close concave building volumes and keep courtyard holes. Meshes cover physical road decks, speed breakers, bridge edges and collidable street props. Compound player hulls use Rapier CCD plus a swept check against static obstacles. Spawn and reset validate the larger hull and the streamed area. Driving refuses a sector transition until physical coverage is present for the projected hull. Walking and flight also honor loaded boundaries.
- The endurance setup found a flyover obstruction at approximately 21.1932° N, 72.8008° E. With traffic disabled, the car stopped at the generated railing from the neighboring carriageway. After clearing the same-height overlap, a contact trace found a second rail projecting from the lower ramp into the higher deck at world height 6.05 m. The barrier generator now checks the vehicle-height envelope on the adjacent deck. Generated columns end below the deck and stay clear of mapped roads underneath. Lamps and trees respect overhead deck clearance. The original roads and footprints were preserved. [Observed flyover stall](captures/bridge-barrier-stall.webp) · [Drive through the repaired section](captures/bridge-barrier-clear.webp)
- Camera obstruction uses a sphere cast on the desired position and the eased position. The regression fixture demonstrates a corner the V2 center ray missed. The original renderer blocked ordinary low-speed building contact. The new top-speed harness tests all seven hulls, and tests mapped Nanpura walls, roof closure and bridge underpass clearance separately.
- The landmark drone regression now climbs above the built-up section before crossing it. The original test's lower straight-line path encountered collision geometry after V3 introduced drone sweeps. The revised test still completes Dutch Garden through public controls and preserves the discovery after reload.
- All seven classes retain manual and automatic transmission. The Real Life calibration uses lower steering response and a lower brake-deceleration ceiling. The dry 60 km/h stopping-distance regression verifies a plausible range. Handling and damage are simulator models rather than calibrated reproductions of real vehicles. Service buildings and interiors remain fictional gameplay locations.
- The Web Audio mixer has independent engine, traffic, ambience, weather, effects, pedestrian and radio buses. It uses bounded positional traffic voices, distance rolloff, relative-velocity pitch, wall filtering and indoor/covered-space reverb. Radio and environmental effects are synthesized game audio. Camera-relative positioning and mute output were tested in Chrome.

## Desktop performance

Short comparison runs used Apple M3 Metal in system Chrome, a 1440×900 viewport, fresh uncached browser contexts and the same Nanpura script. The draw and frame-time statistics cover a 2.4-second sample after a short acceleration. Sector timings are HTTP resource durations for the initial sector requests. The WebGL resource counters count instrumented allocations minus explicit deletes on the game canvas. They do not measure resident GPU memory or MapLibre.

| Run | FPS | Median / p95 frame | Median game draws | JS heap | First 5 seconds | Sector p50 / p95 |
| --- | ---: | --- | ---: | ---: | ---: | --- |
| V2 Medium chase | 60.0 | 16.7 / 16.7 ms | 382 | 67.4 MiB | 1.99 MB | 8.7 / 18.4 ms |
| V3 Medium chase | 60.0 | 16.7 / 16.7 ms | 385 | 93.6 MiB | 2.04 MB | 5.3 / 13.8 ms |
| V3 High Real Life cockpit | 60.0 | 16.7 / 16.7 ms | 189 | 109.2 MiB | 2.04 MB | 6.1 / 12.0 ms |
| V3 High Real Life cockpit, Monsoon | 60.0 | 16.7 / 16.8 ms | 168 | 113.0 MiB | Shared High session | Shared High session |

Medium resource snapshots were 18 textures, 82 framebuffers, 1,167 buffers, 27 programs and 528 vertex arrays on V2, and 18 textures, 82 framebuffers, 1,241 buffers, 34 programs and 574 vertex arrays on V3. The cockpit draws cover a different camera view and include periodic mirror renders. The frame rate stayed at the display's 60 Hz ceiling in these short windows. Touch controls were exercised in browser emulation. Physical mobile power, thermal behavior and frame rates remain unmeasured.

[First baseline metrics](before.json) · [Instrumented baseline](before-gpu.json) · [V3 Medium metrics](after.json) · [V3 High cockpit metrics](after-real-life.json)

## Runtime checks

Node 24 completed type checking, the production build and 53 unit tests. The dependency audit reported zero vulnerabilities. All 18 Playwright checks passed in both installed Chrome and bundled Chromium on the build with the source-tagged pilot gable. The browser checks include the original gameplay flows, business search and corrections, quiet exploration, an observed Web Audio signal and mute, and native rendering of locally intercepted GLB, PLY, 3D Tiles with Meshopt content, and Gaussian splat fixtures. The fixture images, meshes and points are synthetic test assets.

### Sustained driving

The initial 30-minute shuttle stayed responsive without browser errors after travelling 487 m through three streamed sectors. Its driver overshot a turnaround and spent most of the session stationary. This run measures idle stability after streaming and does not meet the continuous-driving requirement. Post-collection JavaScript heap was about 59.2 MiB initially and 61.2 MiB in the last full sample. The revised test uses signed progress, an explicit stop at each endpoint, and an early failure when motion stalls. [Initial shuttle data](soak-interrupted-driving.json)

The revised shuttle passed on `0218a71`, the build with the final flyover clearance fix. Installed Chrome used an Apple M3 at 1440×900 with Medium graphics, the standard chase camera and simulated traffic and pedestrians disabled. A virtual gamepad drove the Pulse GT forward and in reverse on a mapped 292 m bridge section. It covered 10.58 km across three 256 m sectors in 30 minutes, completed 36 legs and spent 94.8% of the session above 5 km/h. It recorded zero resets, recovery manoeuvres and page errors. The subsequent pilot gable is outside the course and was verified in the later browser suite. [Completed shuttle data](soak-ramp-clearance.json)

Across the 59 driving telemetry windows, the median window averaged 59.8 FPS and had a 16.7 ms p95 frame time. The highest window p95 was 16.8 ms. Post-collection JavaScript heap was 60.8 MiB at setup and 65.7 MiB in the last full sample. It stayed between 63.3 and 66.3 MiB in the final ten minutes. The 62 sector requests measured 6.3 ms p50 and 15.2 ms p95. Other browser tests overlapped the early part of the run. These measurements cover this bridge corridor and graphics configuration.

```sh
SOAK_BRIDGE=1 SOAK_SHUTTLE=1 SOAK_QUIET=1 SOAK_URL=http://localhost:3140 \
  SOAK_SECONDS=1800 SOAK_REPORT=/tmp/surat-v3-soak.json node scripts/drive-soak.mjs
```

## Known gaps

- A real reconstructed pilot requires a permitted, overlapping photo sequence and surveyed controls. Source imagery and control evidence have not been acquired for the pilot. KartaView's sample query returned no photos and Mapillary pilot coverage remains unverified. The current capture catalogue is empty. The [capture guide](CAPTURE.md) describes the import path used by the test fixtures.
- Realistic building parts, height tags, roof metadata, road classifications and lane/surface flags can appear in source records. Typical building rendering remains footprint-based with procedural facades. No municipal terrain, scanned interiors, verified private entrances, surveyed bridge grades, lane-level marking survey, or full sidewalk and drainage inventory was available. The original road generator omitted tagged tunnels. V3 preserves under-deck clearance in the existing elevated-road geometry.
- Traffic and pedestrians remain simulated, with procedural signal timing. The traffic graph is limited by the supplied street geometry and inferred widths. Weather remains simulated by default and can be copied once from the optional Open-Meteo integration.
- High and Ultra show a periodically updated rear-view render. Medium and Low use material reflections. The original seven body shells remain stylized. Their cockpit controls and dashboard were added without licensed vehicle manuals, engine recordings or suspension measurements.
- The hosted service and asset deployment were outside this local verification. [Data and asset attribution](../ATTRIBUTION.md)
