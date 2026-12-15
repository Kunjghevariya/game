#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 2 ]]; then
  echo "Usage: $0 /path/to/approved-photos /path/to/capture-work" >&2
  exit 2
fi
command -v colmap >/dev/null || { echo "COLMAP is required for this optional reconstruction step" >&2; exit 1; }
[[ -d "$1" ]] || { echo "Image directory is missing" >&2; exit 1; }
mkdir -p "$2/sparse"
colmap feature_extractor --database_path "$2/capture.db" --image_path "$1" --FeatureExtraction.use_gpu 0
colmap sequential_matcher --database_path "$2/capture.db" --FeatureMatching.use_gpu 0
colmap mapper --database_path "$2/capture.db" --image_path "$1" --output_path "$2/sparse"
colmap model_converter --input_path "$2/sparse/0" --output_path "$2/sparse-cloud.ply" --output_type PLY
