#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 2 || $# -gt 3 || ( $# == 3 && "$3" != --dense && "$3" != --texture ) ]]; then
  echo "Usage: $0 /path/to/approved-photos /path/to/capture-work [--dense|--texture]" >&2
  exit 2
fi
command -v colmap >/dev/null || { echo "COLMAP is required for this optional reconstruction step" >&2; exit 1; }
[[ -d "$1" ]] || { echo "Image directory is missing" >&2; exit 1; }
if [[ ${3:-} == --texture ]]; then colmap mesh_texturer -h >/dev/null 2>&1 || { echo "This COLMAP build lacks mesh_texturer" >&2; exit 1; }; fi
gpu=${SURAT_COLMAP_GPU:-0}
matcher=sequential_matcher
if [[ ${SURAT_COLMAP_MATCHER:-sequential} == exhaustive ]]; then matcher=exhaustive_matcher; fi
matching_args=(--FeatureMatching.use_gpu "$gpu")
if [[ $gpu == 0 && ${SURAT_COLMAP_CPU_BRUTE_FORCE:-0} == 1 ]]; then
  matching_args+=(--SiftMatching.cpu_brute_force_matcher 1)
fi
mkdir -p "$2/sparse"
colmap feature_extractor --database_path "$2/capture.db" --image_path "$1" --FeatureExtraction.use_gpu "$gpu"
colmap "$matcher" --database_path "$2/capture.db" "${matching_args[@]}"
colmap mapper --database_path "$2/capture.db" --image_path "$1" --output_path "$2/sparse"
model="$2/sparse/${SURAT_COLMAP_MODEL:-0}"
[[ -f "$model/images.bin" ]] || { echo "No mapped image model at $model" >&2; exit 1; }
colmap model_converter --input_path "$model" --output_path "$2/sparse-cloud.ply" --output_type PLY
if [[ $# == 2 ]]; then exit 0; fi
mkdir -p "$2/dense"
colmap image_undistorter --image_path "$1" --input_path "$model" --output_path "$2/dense" --output_type COLMAP --max_image_size "${SURAT_COLMAP_MAX_IMAGE:-2200}"
colmap patch_match_stereo --workspace_path "$2/dense" --workspace_format COLMAP --PatchMatchStereo.geom_consistency true
colmap stereo_fusion --workspace_path "$2/dense" --workspace_format COLMAP --input_type geometric --output_path "$2/dense/fused.ply"
colmap poisson_mesher --input_path "$2/dense/fused.ply" --output_path "$2/dense/surface.ply"
if [[ $3 == --texture ]]; then
  colmap mesh_texturer --workspace_path "$2/dense" --input_path "$2/dense/surface.ply" --output_path "$2/dense/textured"
fi
