# Surat Open World V5 audit

`feature/real-world-v5` was created from the clean V4 HEAD `62fbda5`. The baseline has 86,849 mapped building footprints, 63,918 3D-GloBFP height matches, 99,824 drivable road segments, 1,373 sectors and seven playable vehicle classes. The source city, pilot survey, business directory and existing procedural vehicle asset files remain byte-identical to the V4 baseline. [V4 audit](../photorealistic-v4/AUDIT.md) · [V4 verification](../photorealistic-v4/VERIFICATION.md)

| V4 path | V5 result |
| --- | --- |
| Capture workspace and coverage CLI | Authenticated 99-cell inventory, four reviewed frames and a public coverage dashboard, connected to `/capture` |
| Reconstruction and storefront importer | Zero qualified capture sets and zero verified storefronts. The existing importers remain the path for a qualifying local capture. |
| Road geometry and tunnel sampling | Two low clearances in inferred ramp geometry, live Rapier debug view, building cross-section measurements and an unchanged source extract |
| V4 endurance | Reviewed all 14 recoveries and 2 resets. Candidate defects were tested against the baseline geometry and logged traffic. |
| Audio recorder pipeline | Five actual CC0 reference clips imported with publication dates, provenance, measured peaks and runtime audio verification |
| Vehicle and city assets | Seven original dimensioned vehicles retain their source models and collision envelopes. Metro H adds an eighth vehicle. Parking uses a holding brake at rest. Medium cockpit graphics renders the rear view during reverse. |

## Workstation and reconstruction

The local host is an Apple M3 with 8 GiB of unified memory on macOS 27.2.1. Homebrew confirmed FFmpeg 9.1 was already current. Blender 5.3.1 installed successfully, launched from the terminal and exported separate visual and collision GLBs from a procedural smoke-test scene through the existing exporter. The fixture counts as zero field reconstructions. The QGIS download alone is 1.82 GB before extraction, and Homebrew reported more than 40 missing COLMAP dependencies. Free space was about 1.3 GiB after the Blender install and removal of its downloaded installer. COLMAP and QGIS remain pending on the local volume. No account or paid compute is required for the inventory or terrain import.

Install the remaining tools once sufficient capacity is available.

```sh
brew install colmap
brew install --cask qgis
colmap -h
ffmpeg -version
/Applications/Blender.app/Contents/MacOS/Blender --version
command -v colmap ffprobe
```

Use the local M3 for capture review, image masking, GIS extraction and Blender cleanup. The FFmpeg path, Python Pillow terrain import and Blender GLB export ran here. CPU feature extraction, matching and sparse alignment are available with an appropriate COLMAP build. The local COLMAP and QGIS stages remain untested. Use an NVIDIA CUDA worker with a CUDA-enabled COLMAP build for dense stereo and fusion. Copy the privacy-reviewed images and survey manifest to the worker and run `SURAT_COLMAP_GPU=1 bash scripts/colmap-pilot.sh /path/to/images /path/to/reconstruction --texture`. Confirm `patch_match_stereo` and `mesh_texturer` are present in the selected build. A CUDA Nerfstudio build can train splats from aligned cameras separately. Export the visual and collider objects to the same local model frame, register them against measured controls and use independent checkpoints before committing a runtime asset. [COLMAP FAQ](https://colmap.github.io/faq.html) · [Nerfstudio installation](https://docs.nerf.studio/quickstart/installation.html) · [V4 capture guide](../photorealistic-v4/CAPTURE-GUIDE.md)

## Asset provenance

The vehicle meshes and textures are original procedural assets. Metro H is a fictional 3.79 × 1.71 × 1.52 m compact hatchback with an original external mesh, garage preview, extended cabin hull and shorter chassis. The dimensions draw on the size range of Indian compact hatchbacks. The remaining V4 vehicles retain their original models. Model-specific cabin and body survey geometry remains pending. The simulator ships no manufacturer marks. [Maruti Suzuki compact hatchback dimensions](https://www.marutisuzuki.com/arena/swift) · [Tata Motors compact hatchback dimensions](https://www.tatamotors.com/wp-content/uploads/2024/09/product-note-tiago-22jan20.pdf#page=2)

The five newly imported clips are reference recordings. The Peugeot 107 idle and driving takes are assigned to the fictional Metro S sedan and use normalized tuning positions instead of measured RPM. The horn, tyre and street clips are generic recordings. Their locations are unverified for Surat. The busiest in-game routes and surrounding vehicles remain simulated. Capture field recordings with actual location, capture date and documented publication rights to replace the reference ambience. [Recording sources and licences](recordings.json) · [Shipped manifest and peak levels](../../public/v4/audio/manifest.json)

```sh
bash scripts/prepare-reference-audio.sh
node scripts/import-recordings.mjs .captures/v5-audio/recordings.json
```

The preparation script trims the five sources, applies a high-pass filter and a peak limiter, and crossfades loop seams before Opus encoding. The mixer interpolates engine RPM and load anchors, applies adjustable cabin/exterior filtering, and uses the existing independent channels and spatial horn path. For a field recording, provide the original capture date in `capturedAt`. The supplied archive references use the source publication date in `publishedOn`.
