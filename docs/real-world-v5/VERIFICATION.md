# Surat Open World V5 verification

## Production and gameplay

The updated production build generated `/`, `/capture` and `/coverage`. TypeScript completed without errors. The unit suite passed 78 checks, including the building sweep for all eight vehicles, level-separated routing, traffic yielding and merges, streamed route boundaries, roadside placement, terrain encoding and both endurance itineraries. All 25 Playwright checks passed on the final through-traffic build in installed Chrome on the Apple M3. The suite exercised all eight vehicle models under power, a mission, walking, drone flight, camera modes, weather, the map and GPS, the diagnostics overlay, audio and 390-pixel touch controls.

An earlier browser run overlapped two endurance sessions and timed out waiting for gameplay readiness. The full suite passed in isolation. A later concurrent check encountered `ENOSPC` while writing its result. The three V5-specific checks passed after the endurance browsers closed and disposable builds were removed.

The physical Vivo I2012 running Android 14 opened the production build in Chrome 159 over USB forwarding. The Adreno 650 rendered the scene on Low. In a two-second touch-accelerator sample, the sports car moved 16.4 m and reached 49 km/h. The sample averaged 56.8 FPS with a 33.4 ms p95. The speed and gear remained visible above the touch controls after the layout fix. The 392 px viewport had no horizontal overflow. This sample covers Android startup, rendering and acceleration. [Device screenshot](evidence/physical-android.png) · [Device telemetry](evidence/physical-android.json)

See [the audit](AUDIT.md) for the preserved baseline, [the inventory](IMAGERY-COVERAGE.md) for verified counts and [the road audit](ROAD-GEOMETRY.md) for the V4 incident review.

## Matched captures

Both spawn views use Real Life cockpit, High graphics, clear weather at 13:00 and the same starting pose at 1440 × 900 on the M3 Metal renderer. The data overlay is shown independently because it changes the rendered content.

The isolated daylight sample measured 60 FPS at 16.7 ms p95 and 188 median scene draws in both builds. V5 loaded 25 sectors in the initial window, with a median response time of 5.8 ms and p95 of 18.5 ms. Initial transfer was 2.07 MB versus 2.05 MB for V4. These are local browser observations from short sampling windows.

- [V4 spawn](evidence/v4-spawn.png) · [V5 spawn](evidence/v5-spawn.png)
- [V5 live road diagnostics](evidence/roads.png) · [V5 coverage dashboard](evidence/coverage.png)
- [V4 short benchmark](evidence/v4-benchmark.json) · [V5 short benchmark](evidence/v5-benchmark.json)

## Traffic-enabled endurance

The controller sends normal gamepad input to the production app. It records active time, recoveries, explicit game resets, FPS samples, resource use, sector request times and idle or interrupt periods. Traffic and pedestrians remain enabled in the trials below.

| Open-city trial | Active run | Distance | Sectors | Recoveries | Resets | Median sampled FPS | Median sampled p95 | After-GC heap, initial → last |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Residential smoke | 100.1 s | 0.792 km | 5 | 0 | 0 | See trace | See trace | See trace |
| Arterial tour, interrupted | 870.0 s | 3.416 km | 11 | 24 | 0 | 59.1 | 16.8 ms | 46.3 → 68.0 MiB |
| Gopipura residential tour, interrupted | 420.1 s | 1.163 km | 7 | 34 | 0 | 59.0 | 16.7 ms | 46.2 → 64.3 MiB |
| Residential rejoin trial, interrupted | 450.1 s | 0.826 km | 5 | 24 | 0 | 56.8 | 16.8 ms | 46.4 → 64.6 MiB |
| Reviewed arterial approach, interrupted | 481.7 s | 1.452 km | 5 | 16 | 0 | 58.0 | 16.8 ms | 46.2 → 57.3 MiB |
| Direct arterial route, interrupted | 204.6 s | 0.617 km | 2 | 7 | 0 | 56.4 | 16.8 ms | 46.8 → 55.8 MiB |
| Metro H residential tour, interrupted | 1,164.6 s | 5.027 km | 8 | 15 | 0 | 56.2 | 16.8 ms | 47.0 → 60.5 MiB |

The Gopipura tour followed a road component with no validated forward route to its next waypoint. The arterial and revised residential attempts ended near building footprints after entering positions from which the automated driver could not rejoin a lane. The road survey values and collision meshes are retained. The harness now checks whether a waypoint has room for onward travel and samples both ends of the vehicle across heading changes. The interrupted trials do not satisfy the open-city endurance target.

[Residential smoke](evidence/residential-smoke.json) · [Arterial trace](evidence/arterial-30m-interrupted.json) · [Gopipura trace](evidence/residential-stalled-interrupted.json) · [Residential rejoin trace](evidence/residential-connected-30m-interrupted.json)

The bounded bridge and residential courses also ended on unresolved progress failures while reversing. The bridge run covered 292 m in 98.5 active seconds. The residential run covered 742 m in 201.3 active seconds, including a forward leg through 108 m of narrow mapped road. The production traffic model now treats reversing vehicles as approaching obstructions and keeps co-located endpoints at different heights on separate traffic nodes. [Bridge course](evidence/bridge-bounded-interrupted.json) · [Residential course](evidence/residential-bounded-interrupted.json)

The longest residential attempt in that set reached all three area waypoints and spent 626.1 active seconds above 5 km/h. At the final stall, the log placed a stopped actor 2.58 m ahead and another stopped actor behind the player's hatchback. No Rapier contact trace established the original collision. The direct arterial retry reached its first waypoint, then stopped making progress on the rejoin. Both retries triggered the harness timeout after 120 active seconds without sustained progress.

The longest residential run requested 52 sectors and recorded a 136 ms median and 873 ms p95 response latency for those requests. These endurance samples include contention between two Chrome sessions on the M3. The logged gaps are delays between telemetry samples. They can include route planning, host scheduling and browser pressure. The short isolated benchmark above measures a different workload.

[Reviewed arterial approach](evidence/arterial-reviewed-interrupted.json) · [Direct arterial retry](evidence/arterial-direct-interrupted.json) · [Metro H residential retry](evidence/residential-reviewed-interrupted.json)

### Traffic clearance and controller continuation

Simulated traffic can yield within the mapped road width. Its movement uses a Rapier sweep sized to the actual traffic collider. The controller now expires stale gamepad commands by applying the handbrake, records those expirations and distinguishes scripted manoeuvres, explicit resets and automatic vehicle recoveries. A spatial index returned the same clearance values as the earlier scan in a local comparison of 15,000 city coordinates. That comparison took 25 ms with the index and 80 ms with the earlier scan, including the first cache loads.

| Earlier arterial retry | Active run | Distance | Travelled sectors | Scripted manoeuvres | Game resets | Automatic recoveries | Median sampled FPS | Median sampled p95 | After-GC heap, initial → last |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Before input expiry, interrupted | 148.9 s | 0.260 km | 1 | 12 | 0 | 0 | 48.7 | 33.3 ms | 46.8 → 51.4 MiB |
| With input expiry, interrupted | 162.5 s | 0.424 km | 2 | 2 | 0 | 0 | 52.9 | 33.4 ms | 46.1 → 59.6 MiB |

The first retry overlapped Homebrew activity and logged 94.4 seconds of host pauses. The second got past that position and stalled beside a stationary oncoming queue on a 6.8 m mapped street. The screenshot and traffic telemetry document the queue. They leave the exact cause of the failed reverse manoeuvre unverified. The runs used the Apple M3 Metal renderer and retained normal traffic and pedestrians. [Initial retry](evidence/arterial-v5-initial-interrupted.json) · [Input-expiry retry](evidence/arterial-v5-watchdog-interrupted.json) · [Queue screenshot](evidence/arterial-v5-queue.png)

An arterial reroute reached two area waypoints and covered 1.318 km over 272.6 active seconds. It stopped at the same point after repeated reverses. The deterministic scenery calculation located a generated tree 2.20 m ahead of the stopped car, 2.43 m from the middle of a 9 m carriageway. Procedural trees now check adjacent roads at their level before generating a trunk. The road extract and surveyed tree locations retain their original coordinates. [Arterial obstruction trace](evidence/arterial-v5-roadside-tree-interrupted.json)

The residential retry reached three distinct area waypoints across eight visited sectors. The first logged mode change was at 973.6 active seconds, when the HUD showed drone altitude and the gear indicator was absent. The trace includes movement after the mode change. Driving telemetry before and after that point cannot be treated as a single lap. The runner now stops as soon as the driving gear disappears. [Residential mode-exit trace](evidence/residential-v5-mode-exit-interrupted.json)

After the tree-placement fix, the arterial retry passed the affected carriageway and reached three waypoints, then stalled near Gandhi Bag. The residential retry stopped in a queue south of the Nanpura waypoint. A junction can now reserve the crossing only for an eligible approach, while vehicles already entering can clear on a changing signal. The final arterial itinerary keeps its checkpoints on the main-road corridor.

| Traffic-enabled trial after the tree fix | Active run | Distance | Travelled sectors | Scripted manoeuvres | Resets | Automatic recoveries | Median sampled FPS | Median sampled p95 | After-GC heap, initial → last |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Arterial to Gandhi Bag, interrupted | 535.4 s | 3.721 km | 11 | 4 | 0 | 0 | 59.8 | 16.8 ms | 46.1 → 67.7 MiB |
| Residential queue, interrupted | 357.2 s | 1.924 km | 8 | 3 | 0 | 0 | 59.7 | 16.8 ms | 46.8 → 61.2 MiB |

The arterial retry fetched 63 sectors with 41.9 ms p95 request latency on the local server. The residential retry fetched 52 with 11.9 ms p95. Both used the Apple M3 Metal renderer. [Gandhi Bag stall](evidence/arterial-v5-gandhi-bag-interrupted.json) · [Residential queue trace](evidence/residential-v5-queue-interrupted.json)

The eastern residential checkpoint now joins a clearance-checked return. The arterial itinerary includes a southern through-route. The route tests validate the complete planned sequence back to the first waypoint and cover at least 12 sectors in each case. The endurance runner records live results separately and replaces each report atomically. Put the output under `.captures` to preserve the latest checkpoint through a restart.

The next residential trial reached four distinct waypoints and 12 sectors before a perpendicular queue stopped it at 591.5 active seconds and 3.989 km. It logged three scripted manoeuvres, zero explicit resets and zero automatic recoveries. Close to a crossing, a stopped simulated vehicle can now reverse slowly along its current lane to give a vehicle already entering more room. It checks the retreat against the same scenery and traffic colliders. [Crossing queue trace](evidence/residential-v5-crossing-interrupted.json)

The retry with crossing retreat reached 5.507 km and 12 sectors in 802.1 active seconds. It passed the earlier crossing, then stopped where two one-way roads join a single exit at world position (−449.4 m, 437.1 m). The old reservation rule missed this junction because it counted only outgoing lanes. The simulator now counts incoming lanes and reserves merges. That trial recorded three scripted manoeuvres, zero resets, 59.6 median sampled FPS and 16.7 ms median sampled p95. Its after-GC JavaScript heap went from 47.1 to 62.1 MiB, and 64 sector requests recorded 308.0 ms p95 latency. [One-way merge trace](evidence/residential-v5-merge-interrupted.json)

During the merge-build residential trial, a simulated car reached a dead-end side street beside an unconnected carriageway. The only graph exit required a U-turn. The trial stopped after 427.5 active seconds and 2.658 km. Through traffic now chooses connected lanes that can continue forward. Lanes that reach a known sector beyond the loaded area remain eligible until that sector loads. The mapped roads stay available to players. [Dead-end queue trace](evidence/residential-v5-dead-end-interrupted.json)

### Completed arterial drive

The arterial itinerary passed on the junction reservation build (`e7d0e31`) with the persisted itinerary runner. Installed Chrome used the Apple M3 Metal renderer, Medium graphics and normal simulated traffic and pedestrians. The car covered 14.021 km over 1,800.1 active seconds, reached five distinct waypoints and visited 13 sectors. It spent 91.5% of active time above 5 km/h. The driver made six recovery manoeuvres and the input watchdog fired 18 times. The game recorded zero explicit resets, zero automatic recoveries, zero browser errors and zero host pauses. The test ended with no unresolved stall.

Across 30-second samples the median window averaged 59.9 FPS with 16.7 ms p95 frame time. After-GC JavaScript heap went from 46.2 to 63.5 MiB. The 69 sector requests had a 31.8 ms median and a 207.8 ms p95 on the local server. [Completed arterial trace](evidence/arterial-v5-30m-junction.json)

The arterial repeat on the merge build (`ec691a2`) covered 13.395 km across 13 sectors in 1,671.9 active seconds. The automated driver deviated from the mapped lane near world position (−165 m, 6 m) and exhausted its progress timeout. It made 14 scripted manoeuvres with zero explicit resets and zero automatic recoveries. The median sampled window averaged 59.9 FPS with a 16.8 ms p95. The 69 sector requests had a 28.4 ms p95. [Interrupted arterial repeat](evidence/arterial-v5-merge-repeat-interrupted.json)

### Completed residential drive

The residential itinerary passed on the final through-traffic build (`3211407`) in a separate Chrome session with Medium graphics, the Apple M3 Metal renderer, normal simulated traffic and pedestrians, and the Metro H hatchback. It covered 13.795 km over 1,800.1 active seconds, reached four distinct waypoints and visited 12 sectors. It spent 93.1% of active time above 5 km/h. The driver made two scripted recovery manoeuvres. The game recorded zero explicit resets, zero automatic recoveries, zero browser errors and zero host pauses. The input watchdog never fired, and the test ended with no unresolved stall.

Across 30-second samples the median window averaged 59.8 FPS with 16.7 ms p95 frame time. After-GC JavaScript heap went from 47.0 to 72.9 MiB. The 64 sector requests had a 10.0 ms median and a 21.0 ms p95 on the local server. Nearby simulated vehicles appeared in 35 of the 60 samples. [Completed residential trace](evidence/residential-v5-30m-final.json)

The final build also passed a 240.1-second arterial smoke test with normal traffic. It travelled 2.005 km across five sectors, with zero scripted manoeuvres or game recoveries. This extends arterial coverage to the final build alongside the earlier 30-minute arterial pass. [Final-build arterial smoke](evidence/arterial-v5-final-smoke.json)

```sh
SOAK_REPORT=.captures/endurance/arterial.json SOAK_URL=http://localhost:3153 SOAK_SECONDS=1800 SOAK_TOUR=1 SOAK_ARTERIAL=1 node scripts/drive-soak.mjs
SOAK_REPORT=.captures/endurance/residential.json SOAK_URL=http://localhost:3153 SOAK_SECONDS=1800 SOAK_TOUR=1 SOAK_VEHICLE='Metro H' node scripts/drive-soak.mjs
```

## Asset evidence

Five CC0 reference recordings passed the existing FFmpeg importer and appear in the licensed manifest. The top decoded peak among the imported assets was −2.9 dBFS. The browser checks covered the sound graph, output signal, independent mixer levels, master mute, decoded playback of the recorded horn and loaded sedan engine, and retirement of the recorded engine source during a vehicle change. [Recordings and measured peaks](../../public/v4/audio/manifest.json)

Blender 5.3.1 successfully ran the existing GLB exporter in background mode. The procedural smoke-test scene produced independent, valid visual and collision GLB envelopes. [Blender export evidence](evidence/blender-export.json)

The COLMAP 4.2.1 CPU smoke test registered seven procedural images and exported a PLY cloud of 5,661 points with 0.276 px mean reprojection error. [COLMAP sparse reconstruction evidence](evidence/colmap-cpu-sparse.json)

The source city data, pilot survey and source business directory match `62fbda5` byte-for-byte. The imported Copernicus layer is contextual elevation only. The coverage inventory has four provider frames, zero usable overlapping facade frames, zero approved capture sets, zero surveyed buildings and zero verified storefronts. Independent survey or local field capture evidence remains necessary for those assets.
