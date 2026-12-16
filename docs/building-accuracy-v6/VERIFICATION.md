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

## Independent checks executed here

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
  returned HTTP 403. Browser rendering, screenshots and gameplay were not
  independently verified in this environment. Do not interpret build/unit
  success as validation of visual realism, browser FPS or physical mobile.
- No repository push or public deployment was performed.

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
Chrome. Run all existing and new browser checks, including the sidecar outage
fallback. Profile normal traffic-enabled endurance and real Android performance.
Validate the 55 mapped part candidates and 15 height claims against imagery
and surveyed control measurements before modifying visual or physical geometry.
Apply actual photographed storefronts through the existing capture importer.
Map records do not contain actual textured street-level facades for every
building; 1:1 reconstruction still requires approved local imagery and surveys.
