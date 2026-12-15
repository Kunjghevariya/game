# Pilot imagery and reconstruction

The Nanpura and Dutch Garden pilot covers 72.80925–72.81525° E and 21.18705–21.19245° N. The checked-in survey contains map records. The capture catalogue has zero surveyed reconstructions.

## Rebuild the survey

```sh
mkdir -p .gis/pilot
curl --fail --location \
  'https://api.openstreetmap.org/api/0.6/map?bbox=72.80925,21.18705,72.81525,21.19245' \
  --output .gis/pilot/osm-map.xml
node scripts/build-pilot.mjs --captured=YYYY-MM-DD
```

Use the actual retrieval date. The Node script uses Python 3 for the XML parser, records the XML SHA-256, and range-reads the pinned Overture Places, Transportation, and Buildings PMTiles. An OSM-only run accepts `--osm-only`. Use `--osm=PATH` for an archived OSM export and `--out=PATH` to review a proposed update outside the live data directory. Association requires the source point to fall within a bundled polygon, including its holes. Same-name nearby records retain both sources. Business floor is populated only from explicit source information. The reference export excludes contributor profiles and individual contact fields.

## Acquire and process a captured block

1. Collect overlapping streetside and oblique views from permitted positions. Record capture date, photographer, redistribute/use permission, datum and instrument or measurement source. Use continuous coverage of the facade and independent surveyed points. Blur contributions where needed before packaging. Record which facade surfaces, entrances or roof elevations each capture actually verifies.
2. Run `bash scripts/colmap-pilot.sh APPROVED_IMAGES CAPTURE_WORK` with a current COLMAP installation. Ordered image sequences produce a sparse reconstruction in the capture's local frame. Align exported assets with the control-point registration step below. Review camera alignment and holes before using dense reconstruction, mesh cleanup or texturing. Use the COLMAP dense workflow on supported hardware or an equivalent OpenDroneMap or mesh tool. [COLMAP CLI guide](https://colmap.github.io/cli.html)
3. Export a Y-up local model with a right-handed horizontal X/Z plane. Keep independent low-polygon collision geometry in a self-contained triangle GLB in the same local frame. Model walkable spaces, actual entrances and underside gaps explicitly in that mesh. Keep the original footprint if entrance evidence is missing. Normalize Explicit 3D Tiles packages to the local frame with box or sphere bounds, versioned JSON and local tile contents. The importer accepts self-contained textured `.glb`, modest `.ply` point clouds, local Explicit 3D Tiles, and compatible Spark splats. Points are reference overlays. Splats are optical data.
4. Put the model, textures packaged in the model, and provenance next to a local project JSON. Supply at least three non-collinear control points tying local X/Y/Z to longitude, latitude and height above the simulator's ground datum. Distribute controls around the block. Check reprojection and horizontal/vertical alignment at independent points that were excluded from the fit.
5. Dry-run `node scripts/import-reconstruction.mjs PATH/project.json --dry-run`. Use `SURAT_RECONSTRUCTION_OUT` for a separate review directory. A successful import emits the fitted transform, geometry files, low-polygon collision data and a catalogue with source and footprint identifiers. Fit tolerances are 0.85 m RMS and 1.45 m maximum residual across the supplied controls. Independent checkpoints remain necessary. A replacement requires both its visual asset and its separate collision mesh. Low graphics keeps the footprint fallback. High and Ultra can activate Gaussian rendering.

Project entries use the following fields.

| Field | Value |
| --- | --- |
| `id` | Unique lowercase capture identifier |
| `type` | `glb`, `points`, `tiles`, or `splat` |
| `file` | Local path relative to the project JSON |
| `collision` | Independent simplified `.glb` path for a footprint replacement |
| `footprints` | Existing `seed:firstX,firstZ` keys verified as represented by this capture |
| `controls` | Array of `{local:[east,up,south],geo:[longitude,latitude,localDatumHeight]}` |
| `source` | `author`, `reference`, `capturedAt` in YYYY-MM-DD, `permissionConfirmed`, and a supported licence |

The importer checks duplicate footprint replacements, local paths, bounded package sizes and georeferencing. Collect approvals and keep third-party licences with the asset. Current browser verification covers original GLB, PLY, Meshopt 3D Tiles and Gaussian fixtures. The importer also emitted an independent collision mesh for a synthetic surveyed test package. Each format still needs pilot capture validation against actual local imagery.

## Provider coverage

The public KartaView photo metadata query around 21.18975° N, 72.81225° E at a 350 m radius returned zero records on 15 December 2026. On 16 December the same point at 500 m and two 300 m samples near the southwest and northeast portions of the pilot also returned zero records. A known high-coverage location returned records with the same API parameters. The public terms license KartaView imagery and spatial data under CC BY-SA 4.0 and specify attribution to Grab and KartaView contributors. Recheck the current account and permitted API paths for larger areas. [KartaView photo API](https://kartaview.org/doc/photos) · [KartaView terms](https://kartaview.org/terms)

Mapillary provides imagery and a developer API. Its contributor imagery uses CC BY-SA with photographer attribution. The local project has no configured API credentials for a pilot coverage inventory. Consecutive usable views, facade visibility, capture dates and redistribution suitability remain unverified. [Mapillary API access](https://help.mapillary.com/hc/en-us/articles/360010234680-Accessing-imagery-and-data-through-the-Mapillary-API) · [Mapillary imagery licence](https://help.mapillary.com/hc/en-us/articles/115001770409-CC-BY-SA-license-for-open-data)
