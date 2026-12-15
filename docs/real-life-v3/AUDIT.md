# Real Life baseline audit

Baseline `d8cc30e` ran at http://localhost:3140 in Chrome with Apple M3 Metal. The working tree was clean before branching. The mapped extract contains 86,849 footprints, 63,918 matched 3D-GloBFP heights, 99,824 road graph segments, 2,663 elevated segments and 1,373 sectors. There were 7,954 buildings with procedural height estimates. Street and building coordinates use the existing Surat origin and scale.

The browser captured daylight, night, motorcycle, walking, drone and GPS scenes in Nanpura. In the desktop Medium run the first five seconds transferred 1.994 MB, the scene reached ready state in 1.602 s and Chrome reported 67.9 MiB of JavaScript heap. Median frame time was 16.7 ms at 60 FPS, with 382 median game-canvas WebGL draw calls and 20.4 / 40.0 ms median / p95 sector HTTP timings across 25 requests. These timings came from a local sample. Browser heap excludes WebGL video memory.

- Buildings were mapped outlines with repeated procedural facade materials. Road paint, lamps, signs, shop locations and bridge elevations were partly synthetic. The map generator excluded tagged tunnel geometry.
- Street physics used render-wall and render-roof meshes in visual-near sectors. Trees, poles, dividers and bridge rails had no physical collision. Road streaming published readiness after JSON arrival, with no coverage check for the vehicle hull. Manual reset and vehicle changes trusted projected road centers.
- The chase camera cast a center ray to the intended destination and eased the camera afterward. The view volume and its actual interpolated position could intersect a wall even when that ray was clear. Ordinary low-speed contact with buildings already worked. Unconstrained high-speed head-on checks are recorded against the V3 regression harness.
- Audio used global Howler loops and an overall volume. Traffic had no individual acoustic position, and channel volumes, obstruction and interior reverberation were absent.
