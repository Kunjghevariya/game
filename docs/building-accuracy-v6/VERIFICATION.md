# Surat Open World V6 — building accuracy verification

## Baseline and current scope

Prepared from the public V5 branch snapshot `c0a74e6fae342d772824cc2f007163642c79b60a`.
Public main `787485e` merges that tree (comparison found no differing files).
The upgrade does not change the original city, V5 data, pilot, vehicle assets,
audio assets, navigation graph, or collision meshes. The installed application
version is 6.0.0. This is a local patch, not a remote commit or deployment.

## Real-data acquisition and matching

On 16 Dec 2026, retrieved all 25 z14 vector tiles from the original pinned
Overture Maps Buildings PMTiles archive `2026-11-18.0`. One transient 503
was resolved with a bounded retry; final inventory contains zero failed tiles.
The response inventory included 134,230 tile feature records before geographic
filtering and the merge of clipped source IDs. Upstream records identify
OpenStreetMap, Microsoft ML Buildings and Google Open Buildings; the observed
licenses are ODbL-1.0. The separate OSM pilot source is the uploaded 2026-12-16
Nanpura extraction. Input hashes and the pinned ETag are in the public manifest.

| Measure | Count |
|---|---:|
| Original checked footprints | 86,849 |
| Stable runtime key duplicates | 0 |
| Invalid footprint polygons | 0 |
| Overture building features after clip-overlap filter and ID merge | 87,673 |
| Mutual unique matches across the existing city | 86,768 |
| Unmatched existing footprints | 81 |
| With supported architectural attributes | 9,434 |
| Recorded single facade colours | 1,926 |
| Recorded supported facade materials | 9,184 |
| Recorded floor counts | 9,424 |
| Recorded single roof colours | 74 |
| Recorded supported roof materials | 9,373 |
| Recorded roof shape metadata | 9,377 |
| Records with conflicting supported attributes | 6 |
| Records with unsupported or compound attributes | 11 |
| Building part candidates for review | 55 |
| Recorded height observations for review | 15 |
| Photo-verified facades / surveyed reconstructions added | 0 |
| Existing sectors receiving architecture sidecars | 426 |

Strict match thresholds: polygon IoU ≥ 0.72, coverage in each direction ≥ 0.80,
centroid distance ≤ 6m, nearest runner-up margin ≥ 0.12, and a reciprocal
unique match. Two Overture parts lacked a matched parent. The matching procedure
does not claim independent corroboration: Overture may contain the same OSM
observations as the direct OSM export. Unsupported compound colour/material
claims and differing normalized values are retained for review and not rendered.

The sidecars are fetched only for listed sectors in the matching city revision.
A missing, stale, invalid, or timed-out sidecar falls back to the original
building appearance. Geometry and collision are kept intact. A recorded colour
is the diffuse tint on a neutral procedural atlas; lighting and estimated
windows still affect appearance. The atlas supports neutral plaster, brick,
concrete, metal, and glass patterns. Roof material informs approximate colour
where no recorded roof colour is available. Floor count controls the visual
window row spacing when compatible with the retained height (9,422 of 9,424
counts satisfy the 1.8–6.5m height/floor plausibility range using full building
height; existing gable eaves can differ). The other two are evidence only.
Roof shape is metadata; original geometry is preserved, including existing
gable rendering. No new building parts are inserted into the renderer or
collider automatically. These are map attributes, not field measurements.

## Geometry review

The separate report lists five footprint pairs with at least 72% actual
polygon IoU, and 834 distinct nominally at-grade road segments whose
centerlines overlap building interiors by more than one metre (848 pairwise
intersections involving 574 buildings). This is a review queue, not a verified
defect list. Passage/elevation/mapping evidence is necessary before changing
a road or collision boundary. All original `public/data` files are unchanged.

## Checks in the packaging environment

- Production Next.js build: passed, including static /, /capture, /coverage.
- TypeScript: passed.
- Node unit suite via `node --import tsx --test tests/*.test.ts`: 82 passed,
  including 78 existing checks and four new V6 checks. The regular `tsx` CLI
  tries to bind an IPC socket denied in this executor; direct Node import
  runs the same TS tests without that IPC socket.
- Python data suite: 12 passed (8 matching and 4 attribute-adjudication checks).
- Production HTTP smoke: /coverage served expected V6 counts; manifest and
  sector sidecar matched the packaged files. The home page served successfully.
- The new browser tests were added. The installed Chromium launcher had no
  actual executable at /usr/lib/chromium/chromium; Playwright's download
  returned HTTP 403. The Chrome results below come from a separate local run.
- No repository push or public deployment was performed.

## Local verification

Verified commit `0e8ee54` on `feature/building-accuracy-v6` using an Apple M3
Mac. Playwright ran against the production server at `http://127.0.0.1:3154`
using Google Chrome 159.0.8154.59.

| Check | Local result |
|---|---|
| `npm ci` | Passed with the V6 lockfile |
| `npm run build` | Passed with Next.js 16.5.1 and Turbopack. Generated `/`, `/capture` and `/coverage` as static routes. |
| `npm run typecheck` | Passed |
| `npm test` | 82 passed, 0 failed, 0 skipped |
| `python -m unittest discover -s scripts/v6 -v` | 12 passed in the Python 3.13.5 virtual environment |
| Production HTTP smoke | HTTP 200 for `/`, `/capture`, `/coverage`, `/v6/manifest.json` and `/v6/architecture/-10_-1.json`. The manifest and sidecar responses matched the bundled files. |
| `npm audit --audit-level=high` | Reported 0 vulnerabilities |
| Playwright gameplay in Chrome | 27 passed in 1.8 minutes |

The V6 check confirmed the coverage panel and manifest, observed successful
architecture sidecar requests, saved a Nanpura screenshot and verified that
the car exceeded 5 km/h. The simulated outage check returned HTTP 503 for
requests matching `**/v6/architecture/*.json` and confirmed that at least one
request encountered the outage. The simulator reached its ready state, and
holding `W` brought the car above 5 km/h. Both tests recorded zero uncaught
page errors. [V6 browser tests](../../tests/building-accuracy-v6.e2e.ts)

```sh
PLAYWRIGHT_BASE_URL=http://127.0.0.1:3154 PLAYWRIGHT_CHANNEL=chrome \
  npm run test:e2e -- --output .captures/v6-verification/browser
```

The local run saved logs under `.captures/v6-verification/` and the Nanpura
screenshot under its `browser/` directory. Vehicle and touch checks ran in
desktop Chrome, with a mobile-sized viewport for the touch check. Physical
Android testing and sustained driving performance remain unverified for V6.

### Chrome gameplay checks

1. V6 serves real architectural coverage, streams the source records, and still drives
2. missing optional architecture never blocks the original city's collision-safe startup
3. fresh V4 sessions open in Real Life and remember field of view
4. capture workspace maps footprints and exports a local reviewed image and draft
5. invalid reconstruction collider leaves its footprint and simulator available
6. a complete optical replacement publishes only after its independent collider is ready
7. the road overlay shows numerical clearance and toggles live collision geometry
8. the public coverage dashboard reports reviewed imagery, real terrain and denominators
9. a real recording pack loads and plays via the horn and sedan controls
10. drive both prototype vehicle classes, switch cameras, walk and take off
11. load real PMTiles, route from search, and start and stop mission activity
12. pause resumes play and applies weather, time and quality controls
13. touch viewport › uses a compact layout, low default graphics and touch vehicle input
14. finish a landmark hunt by flying to Dutch Garden and keep the discovery after reload
15. Gujarati and Hindi settings survive reload and photo mode downloads a PNG
16. fuel service charges credits and restores the correct vehicle at the station
17. walk into Nanpura Motor Works, move in the room and return outside
18. optional weather applies a requested monsoon snapshot and standard gamepad throttle moves the car
19. all eight vehicle assets load and move under their own power
20. independent mixer levels persist, mute stays muted, and reset restores defaults
21. Real Life mode has a cockpit and lets players route to a source-backed business
22. Real Life preview mounts a nearby licensed GLB fixture
23. the audio graph produces a signal and the master mute silences its output
24. Real Life streams a local points fixture
25. Real Life streams a local tiles fixture
26. Real Life streams a local splat fixture
27. quiet exploration turns off simulated traffic and persists the choice

## Rebuild the source evidence

The compiled `public/v6` files ship with this patch; the user does not need
Python or new downloads to run the game. To recreate the evidence:

```sh
python3 -m venv .gis/v6-env
source .gis/v6-env/bin/activate
python -m pip install -r scripts/v6/requirements.txt
node scripts/v6/export-footprints.mjs
node scripts/v6/fetch-overture.mjs --release=2026-11-18.0
python scripts/v6/compile-architecture.py --overture-tiles .gis/v6/overture-2026-11-18.0/tiles.geojson
python scripts/v6/audit-geometry.py
python -m unittest discover -s scripts/v6 -v
npm run typecheck
node --import tsx --test tests/*.test.ts
npm run build
npm run test:e2e
```

The pinned tile provider may retire a release. Use another release explicitly
and record its date and changed counts rather than silently claiming that
regenerated artifacts are identical. If a bounded download is incomplete, the
inventory records failed tiles and the process returns nonzero. Review that
inventory before compiling; the compiler retains incomplete coverage status.
The complete tiles export is approximately 86 MB; cached ranges and build
tools are additional disk use. The shipped sidecar payload is approximately
6 MB across 426 sectors, loaded only near the player. Source release date,
upstream licences, feature provenance, conflicts and unknowns are retained.

## Next steps

Inspect the V6 Nanpura, Gopipura, Adajan and commercial street views in system
Chrome. Profile normal traffic-enabled endurance and real Android performance.
Validate the 55 mapped part candidates and 15 height claims against imagery
and surveyed control measurements before modifying visual or physical geometry.
Apply actual photographed storefronts through the existing capture importer.
Map records do not contain actual textured street-level facades for every
building; 1:1 reconstruction still requires approved local imagery and surveys.
