# Surat V4 asset import guide

The first corridor follows 180 m of mapped Nanpura street. The capture workspace is at [localhost:3140/capture](http://localhost:3140/capture). It ships the street reference and surrounding footprint IDs. The corridor is awaiting approved overlapping imagery and measured controls. [Corridor data](../../public/v4/corridor.json)

## Inventory permitted imagery

Run the inventory from the repository. Import the generated JSON into the coverage dashboard when a newer survey is available. The credential is read by the local Node process. `--bbox=west,south,east,north` limits the study to a smaller rectangle. `--mapillary-only` exits with failure on an incomplete scan. Page failures and count caps remain visible in the export. [Mapillary API](https://help.mapillary.com/hc/en-us/articles/360010234680-Accessing-imagery-and-data-through-the-Mapillary-API)

```sh
node --env-file=.env.local scripts/imagery-coverage.mjs --mapillary-only
node scripts/imagery-coverage.mjs --kartaview-only
```

The Mapillary inventory reports unique image IDs, acquisition dates, cells and sequences. A continuous sampled segment allows at most 12 m or eight seconds between consecutive metadata records. Mapillary geo-coordinates indicate camera positions. Inspect original provider views to classify facade visibility. Use `--reviews=path.json` with a dictionary indexed by image ID containing `facadeVisible` and a nonempty `evidence` reference. `--include-positions` includes local-use image metadata in the export. Capture, derivative and redistribution rights must cover the exact selected photographs and deliverable. Credit the photographer and the original image for applicable share-alike terms. [Mapillary licence](https://help.mapillary.com/hc/en-us/articles/115001770409-CC-BY-SA-license-for-open-data) · [KartaView terms](https://kartaview.org/terms)

## Manage the originals and renderable copies

1. Keep phone, 360° and drone originals under `.captures/` or in a private original-image directory. Work from a copy with approved capture permissions. For proprietary or HEIC inputs, export compatible JPEG, PNG or WebP copies. Preserve the original camera intrinsics and acquisition metadata in your private notes.
2. Create a draft in **Capture workspace**. Set the area, capture date, photographer, licence, permission reference and datum. Select only footprints present in the capture. The viewer reads supported EXIF dates and validates decoded dimensions. Add dates manually for source files without usable EXIF.
3. Inspect faces and plates at each viewpoint. Drag masks with the default opaque cover for irreversible redaction. Strong blur is available for permitted cases. The reviewed JPEG export re-encodes the pixels and omits the original EXIF. Keep original and reviewed files in separate directories, and visually inspect reviewed exports. Retain masks and file hashes in the capture manifest, which contains no image bytes.
4. Record at least three well-spaced, non-collinear fit controls and two independent checkpoints, with measured longitude, latitude, local-datum height, and the same point in the exported model's Y-up frame. The observation evidence should identify the benchmark or survey reference. Export the JSON manifest for the capture and retain the raw observations privately.

## Build the visual and physical meshes

```sh
bash scripts/colmap-pilot.sh .captures/nanpura/reviewed .captures/nanpura/work
bash scripts/colmap-pilot.sh .captures/nanpura/reviewed .captures/nanpura/work --texture
```

The first command aligns images and generates a sparse cloud. `--dense` adds undistortion, multi-view stereo, fusion and Poisson meshing. `--texture` also bakes a texture atlas with a COLMAP build that includes `mesh_texturer`. Dense stereo needs a supported GPU and driver. Use a pinned build and check its CLI help. Evaluate independent survey checks after cleaning holes, cropping moving objects, and inspecting occluded building surfaces. Unordered images can use `SURAT_COLMAP_MATCHER=exhaustive`. [COLMAP CLI](https://colmap.github.io/cli.html)

In Blender, create `VISUAL` and `COLLISION` collections. Pack textures into the visual model. Author a separate low-poly collision shell in the same scene frame with real entrances, road and underpass clearance. COLLISION should contain only the surfaces that cars, pedestrians, and the camera should contact. Add controls in the exported glTF frame before preparing the import. [Blender glTF exporter](https://docs.blender.org/manual/en/latest/addons/import_export/scene_gltf2.html)

```sh
blender .captures/nanpura/asset.blend -b -P scripts/export-capture-glb.py -- .captures/nanpura/package
node scripts/prepare-capture-import.mjs .captures/nanpura/package/nanpura-957735761-capture.json 'Survey reviewer'
node scripts/import-reconstruction.mjs .captures/nanpura/package/nanpura-957735761-import.json --dry-run
```

After validating accuracy and rights, run the import without `--dry-run` to package the optimized assets. Set `SURAT_RECONSTRUCTION_OUT` to review a package elsewhere first. The active catalogue is written last and the import project represents the complete catalogue for that output. Preserve earlier asset entries when adding a new package. Fit checks allow 0.85 m 3D RMS and 1.45 m maximum residual. Independent checkpoints must satisfy 0.85 m horizontal RMS, 0.65 m vertical RMS and 1.45 m maximum. The importer checks footprint coverage, collision and visual extents, budget, and duplicate or intersecting optical claims. Review on site before asserting survey accuracy. Imported and synthetic assets carry their evidence classification separately.

## Other capture formats

For local Explicit 3D Tiles, use box or sphere bounds in the aligned local frame and self-contained GLB contents. The importer verifies paths and cache budgets. PLY point clouds are evidence overlays. Use volumetric samples for visual detail only. Review the existing scene and place overlays outside fallback surfaces unless authoring an explicit, complete GLB replacement. The V3 import format remains supported for local test and legacy captures. [V3 import schema](../real-life-v3/CAPTURE.md)

For Nerfstudio, run `ns-process-data images` on the reviewed set, train `ns-train splatfacto`, and export a `.ply` with `ns-export gaussian-splat --load-config PATH/config.yml --output-dir PATH`. In SuperSplat, crop to the facade, remove recorded vehicles and people and export supported `.ply`, `.splat` or `.spz`. Give the asset `evidence.scope` of `facade-only` after checking all road and footpath views. Use `evidence.worldBounds` in `[minX,minY,minZ,maxX,maxY,maxZ]` metres for non-GLB captures with measured optical limits. Splats use depth-tested rendering so opaque scene geometry can occlude them. Footprint replacements use independently modeled physical meshes attached before fallback coverage is withdrawn. Synthetic browser fixtures remain separate from the shipped capture catalogue. [Nerfstudio Splatfacto](https://docs.nerf.studio/nerfology/methods/splat.html) · [SuperSplat import and export](https://developer.playcanvas.com/user-manual/supersplat/editor/import-export/)

## Approved recordings

Keep original recordings under `.captures/`. Use normalized loop takes at several RPM values plus separate ambience or horn clips, with rights evidence per recording. Prepare a local `recordings.json` with a `recordings` array. Each entry accepts `id`, `file`, `slot`, `author`, `licence`, `reference`, `capturedAt`, `permissionConfirmed`, and optional `level`. Engine slots such as `engine:sedan` also require normalized `rpm` from 0 to 1. Ambient slots are `ambience:street` and `ambience:river`. Horn takes use `effect:horn`.

```sh
node scripts/import-recordings.mjs .captures/audio/recordings.json --dry-run
node scripts/import-recordings.mjs .captures/audio/recordings.json
```

The importer checks codec metadata, duration, sample rate, and measured peaks with FFmpeg. Editable levels, RPM interpolation, cabin and exterior profiles, and resource bounds are handled by the game. The provided catalogue has zero licensed recordings until an approved pack is imported. Synthesized audio is available in the default game.

## Verified storefront signs

Use a privacy-reviewed photograph of the actual sign. Keep the crop in its source capture directory. The `storefronts.json` project lists each `placeId`, `footprint`, measured `coordinate` as `[longitude, latitude]`, sign center height above local datum, `width`, `signHeight`, and relative image `file`. Include `source.author`, `source.licence`, `source.reference`, `source.capturedAt`, `source.reviewedBy`, `source.permissionConfirmed` and `source.privacyReviewed`. The importer verifies the named directory listing and facade alignment, strips EXIF from the WebP derivative, and records provenance. It preserves the lettering visible in the crop. New shop entrances require separate source evidence.

```sh
node scripts/import-storefronts.mjs .captures/nanpura/storefronts.json --dry-run
node scripts/import-storefronts.mjs .captures/nanpura/storefronts.json
```

The renderer places reviewed signs near the player. If a surveyed model replaces that footprint, its own textures supply the facade details. In the default catalogue, real business identities appear in the searchable map and the street-level facade rendering remains neutral.
