# Surat Open World V4 verification

`feature/photorealistic-v4` starts at V3 commit `8d3b4a6`. The original city and V3 pilot snapshot are byte-for-byte identical. The local production server is at [localhost:3140](http://localhost:3140). Local capture management is at [localhost:3140/capture](http://localhost:3140/capture). [Baseline audit](AUDIT.md)

## Geographic and visual evidence

| Measure | Verified inventory |
| --- | ---: |
| Original building footprints | 86,849 |
| Matched 3D-GloBFP height estimates | 63,918 |
| Road segments | 99,824 |
| Streamable sectors | 1,373 |
| Preserved pilot listings | 156 |
| Additional source-backed directory listings | 10,519 |
| Nanpura capture corridor length | 180 m |
| Building bounds intersecting the corridor capture envelope | 69 |
| Approved original capture sets | 0 |
| Surveyed reconstructed buildings | 0 |
| Photo-verified facades and storefront signs | 0 |
| Approved recorded engine, horn and ambient takes | 0 |

The corridor needs approved overlapping photos, a local-datum survey, and independent check measurements. Mapillary inventory is supported but no access token was supplied. KartaView first-page counts were zero at nine sampled locations. A positive control returned 36 results. Corridor coverage and the visible qualities of possible Mapillary imagery remain unknown. Synthetic importer fixtures and comparison screenshots are excluded from the real capture totals. [Machine-readable coverage](../../public/v4/imagery-coverage.json) · [Capture workflow and asset import](CAPTURE-GUIDE.md)

The expanded directory preserves source names and coordinates. It adds no entrance or floor claims. Real Life street signage only uses separately reviewed photo crops. Geographic footprints are the fallback for missing visual records. Procedural facades, heights without source matches, foliage and road fixtures remain approximations.

The bundled OpenStreetMap-derived archive contains eight transportation tile features tagged as tunnels across 25 surveyed z14 tiles. The count is of clipped tile features and can contain several clips of one route. These features identify two local-road types, service connections and a path. Their portal and elevation data are absent from the simulation. Layer and surface evidence is insufficient to render drivable tunnel interiors. V4 retains the shipped topology and flyover underpasses. It suppresses fabricated medians where parallel or crossing geometry shares the surface level and keeps grade-separated overlap available. [Tunnel tag audit](tunnel-tags.json)

## Gameplay and local imports

Real Life Mode opens in an adjustable cockpit view. The garage retains all seven vehicles, plus walking and drone access. Missions remain accessible through the navigation bar. Simulated traffic remains labelled in the viewport. Cycling requires a separate vehicle and animation set and is unavailable in this build.

The compact sedan, step-through scooter, open-cabin auto-rickshaw and bus carry original geometry. Vehicle measurements inform model classes and transmission counts. Suspension, tyre behaviour, power and braking are simulator calibrations. The renderer falls back to prior geometry while loading or after a failed import. A GLB replacement needs a valid independent collision asset. The browser suite also loads local PLY, Meshopt 3D Tiles, and Gaussian fixtures. Imported splats are depth-tested facade overlays, with separate colliders when appropriate.

The capture workspace browser check exported an actual masked test image and a JSON manifest. The approved recording importer produced a one-second synthesized fixture at a measured peak of −13.7 dBFS in an isolated output folder. A synthetic storefront crop passed geometric and image preprocessing in dry-run mode. Neither fixture is bundled in a real-world catalogue. COLMAP and Blender were unavailable on the test machine. Dense reconstruction, texture baking and Nerfstudio training depend on approved imagery and compatible reconstruction hardware.

## Matched screenshots and performance

V3 `8d3b4a6` was rebuilt from an isolated archive and remeasured back-to-back with V4 on AC power using installed Chrome, Apple M3 Metal, High graphics and Real Life cockpit mode. The browser viewport was 1440 × 900 with a 1041 × 566 game drawing buffer. Both runs used fresh browser contexts, the same time settings and the same controls. The stationary starting view is the position-locked comparison. Brief driving inputs can produce different travel distances as the simulation advances.

| Capture | V3 | V4 |
| --- | --- | --- |
| Stationary Nanpura cockpit | [Before](captures/before-spawn.webp) | [After](captures/after-spawn.webp) |
| Daylight driving at 13:00 | [Before](captures/before-day.webp) | [After](captures/after-day.webp) |
| Monsoon driving | [Before](captures/before-monsoon.webp) | [After](captures/after-monsoon.webp) |

| Sample | FPS | Median / p95 frame | Median game draws | Sampled JS heap | Initial 5 s transfer | Sector p50 / p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| V3.0 daylight | 60.0 | 16.7 / 16.7 ms | 189 | 86.1 MiB | 2.041 MB | 5.4 / 17.0 ms |
| V4.0 daylight | 60.0 | 16.7 / 16.7 ms | 188 | 86.5 MiB | 2.050 MB | 6.5 / 14.8 ms |
| V3.0 Monsoon | 60.0 | 16.7 / 16.7 ms | 168 | 88.9 MiB | Same context | Same requests |
| V4.0 Monsoon | 60.0 | 16.7 / 16.7 ms | 168 | 79.6 MiB | Same context | Same requests |

The daylight game canvas reported 23 textures, 84 framebuffers, 1 renderbuffer, 1,265 buffers, 28 programs and 551 vertex arrays on V3. V4 reported 21 textures, 84 framebuffers, 1 renderbuffer, 1,276 buffers, 25 programs and 365 vertex arrays. These are instrumented allocation handles, reported separately from JavaScript heap and resident GPU memory. The city package remains 19,956,684 bytes. The seven compressed vehicle GLBs total 1,031,076 bytes in V4, up from 962,100 bytes in V3. The optional directory download loads on search. [Matched V3 metrics](before-ac.json) · [V4 metrics](after.json)

## Platform coverage

Tests ran in installed Chrome on Apple M3 Metal. Browser touch emulation was exercised. Android Debug Bridge found no attached device, and Xcode's device CLI was unavailable. Physical mobile performance remains unverified. Hosting and deployment are outside this local verification.

## Browser and unit checks

The production build and TypeScript checks passed. All 61 unit tests passed, including the 53 V3 cases. All 18 original browser gameplay checks and four new V4 checks passed in installed Chrome. The dependency audit reported zero known vulnerabilities. The V4 checks exercised a fresh Real Life session and persisted view settings, local image masking and export, render fallback when a replacement collider is invalid, and the publication gate while a valid collider is still loading. The closed-lid host audio route returned no analyser signal in one attempt. The final Chrome test used a silent audio sink and verified the mixer signal and the in-app mute. [Chrome Web Audio output devices](https://developer.chrome.com/blog/audiocontext-setsinkid)

A browser search for the newly indexed New Civil Hospital returned a 3.4 km road route. The listing showed Overture provenance and the lack of verified entrance data. [Expanded directory](captures/expanded-directory.webp) · [Capture workspace](captures/capture-workspace.webp)

## Endurance preparation

The first traffic-enabled attempt ended after 164 seconds and 407 m when the automated driver could no longer find a route. A separate trace captured an unrendered kinematic vehicle ahead at approximately world X −430 m and Z 123 m, with the static sweep clear. The simulation now attaches a size-matched collider only while its corresponding vehicle is visible and within the physical simulation area. The first follow-up also found a narrow Nanpura road where the planner's nominal lane touched an unchanged footprint. The final tour evaluates the loaded building outlines and chooses a clear wheel path before driving. The speed-breaker approach also blends into the ground slab and the suspension reads support near both axles. [Interrupted attempt](soak-interrupted.json) · [Traffic contact trace](contact-diagnosis.json)

A mixed-street test reached 1.1 km and six sectors after choosing a clear route around the flagged Nanpura footprint. It later stalled on a separate tight residential turn. The first arterial alternative covered about 3.3 km through 14 sectors and passed the west-bank bridge approach. It repeatedly stopped at an overlapping inferred ramp near 21.194° N, 72.799° E. The endurance runner's later north-bank route accounts for low overhead clearance and detours around that merge. The simulator retains the original road graph and inferred ramp geometry. Field measurements are still needed at that merge. [Interrupted arterial attempt](soak-ramp-interrupted.json)

```sh
caffeinate -is env SOAK_TOUR=1 SOAK_ARTERIAL=1 SOAK_RESTART_STALLED=1 \
  SOAK_URL=http://localhost:3140 SOAK_SECONDS=1800 \
  SOAK_REPORT=/tmp/surat-v4-driving.json node scripts/drive-soak.mjs
```

The next north-bank run covered 6.49 km over 21 sectors with normal simulated traffic and pedestrians. It reached three area waypoints in 13 minutes 58 seconds and ended after a route calculation failed at the transition out of the third waypoint. It recorded five recovery attempts and zero driver resets. This trial does not satisfy the 30-minute requirement. The route and recovery procedure were revised again. [North-bank trial](soak-north-bank-interrupted.json)

An additional attempt was suspended by macOS clamshell sleep for 901 seconds. Its wall-clock expiry was rejected as a driving endurance result. The runner now records gaps in its host clock and excludes them from active test time. The keep-awake assertion is scoped to the test process. [Host-suspended attempt](soak-host-suspended.json)

## Completed traffic-enabled endurance run

The High cockpit benchmarks above are short comparison captures. The sustained drive used Medium graphics, the Real Life cockpit and normal simulated traffic and pedestrians at 1440 × 900 in installed Chrome on the Apple M3. The driver used virtual gamepad controls and the game's reset command. The test ran for 30 active minutes in one browser session and covered 13.42 km through 21 streamed sectors. It reached 3 area waypoints (West-bank bridge approach, North Tapi corridor, North-west Surat corridor). Telemetry measured 25 minutes 13 seconds above 5 km/h (84.1% of active time). It recorded 2 in-game resets, 14 recovery manoeuvres, 0 page errors and 0 host sleep gaps. Setup and recovery used the shipped game controls. [Raw endurance results](soak-active.json)

The median 30-second window averaged 59.9 FPS with a 16.7 ms window p95. The median window recorded 97 game draw calls per frame. Post-collection JavaScript heap measured 46.1 MiB at setup and 66.9 MiB in the last full sample, with a 52.6–66.9 MiB range during the last ten minutes. 121 sampled sector requests measured 4.5 ms p50 and 21.6 ms p95. Other browser checks overlapped the early minutes. Later frame statistics cover the active simulator session on the same machine.
