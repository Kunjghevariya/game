#!/usr/bin/env python3
"""Conservative, read-only building evidence matcher for Surat V5 exports.

Input: WGS84 GeoJSON FeatureCollections. Output: separate review bundle;
no source geometry, game collider or building height is overwritten.
"""
import argparse
import collections
import hashlib
import json
import math
import pathlib
import re
from shapely.geometry import shape
from shapely.ops import transform
from shapely.strtree import STRtree
from pyproj import Transformer

PROJECT = Transformer.from_crs("EPSG:4326", "EPSG:32643", always_xy=True).transform
OSM_FIELDS = {
    "height": "height", "min_height": "min_height", "num_floors": "building:levels",
    "min_floor": "building:min_level", "facade_color": "building:colour",
    "facade_material": "building:material", "roof_material": "roof:material",
    "roof_shape": "roof:shape", "roof_direction": "roof:direction",
    "roof_orientation": "roof:orientation", "roof_color": "roof:colour",
    "roof_height": "roof:height", "name": "name",
}
FIELDS = tuple(OSM_FIELDS) + ("class", "subtype", "has_parts", "is_underground")
MIN_IOU = 0.72
MIN_COVERAGE = 0.80
MIN_MARGIN = 0.12
MAX_CENTER_SHIFT = 6.0

def get_id(f):
    p = f.get("properties") or {}
    v = f.get("id")
    if v is None:
        v = next((p[k] for k in ("id", "key", "footprint", "osm_id") if p.get(k) is not None), None)
    if v is None or not str(v).strip():
        raise ValueError("Feature lacks stable ID. Export the original runtime footprint key.")
    return str(v)

def load(path):
    path = pathlib.Path(path)
    data = json.loads(path.read_text(encoding="utf8"))
    if data.get("type") != "FeatureCollection":
        raise ValueError(f"{path}: expected a GeoJSON FeatureCollection")
    if "crs" in data:
        raise ValueError(f"{path}: convert explicitly to RFC 7946 WGS84 and remove legacy CRS member")
    fs = data["features"]
    ids = [get_id(f) for f in fs]
    if len(set(ids)) != len(ids):
        raise ValueError(f"{path}: duplicate IDs")
    return fs

def geometry(f):
    g = shape(f["geometry"])
    if g.geom_type not in ("Polygon", "MultiPolygon") or not g.is_valid or g.is_empty:
        return None
    x0, y0, x1, y1 = g.bounds
    if not (71 < x0 <= x1 < 75 and 19 < y0 <= y1 < 23):
        raise ValueError(f"{get_id(f)}: geometry outside Surat region; verify longitude/latitude")
    p = transform(PROJECT, g)
    return p if p.area > 1 else None

def numeric(v):
    if isinstance(v, bool):
        return None
    try:
        v = float(str(v).strip().removesuffix(" m"))
        return v if math.isfinite(v) else None
    except (TypeError, ValueError):
        return None

def observations(f, source):
    p = f.get("properties") or {}
    tags = p.get("tags") if isinstance(p.get("tags"), dict) else p
    result = {}
    for k in FIELDS:
        raw = tags.get(OSM_FIELDS.get(k, k)) if source == "osm" else p.get(k)
        if raw is None or raw == "":
            continue
        if k in ("height", "min_height", "roof_height", "num_floors", "min_floor", "roof_direction"):
            raw = numeric(raw)
            if raw is None:
                continue
            if k == "height" and not 0 < raw <= 400:
                continue
            if k in ("min_height", "roof_height") and not 0 <= raw <= 400:
                continue
            if k in ("num_floors", "min_floor") and not (0 <= raw <= 150 and raw.is_integer()):
                continue
            if k == "roof_direction" and not 0 <= raw < 360:
                continue
        if k in ("facade_color", "roof_color") and not isinstance(raw, str):
            continue
        result[k] = raw
    if source == "overture" and p.get("names"):
        result["names"] = p["names"]
    # These are claims, never photo/survey verification.
    return result

def candidates(a, b, tree, idx):
    found = []
    for local_index in tree.query(a, predicate="intersects"):
        j = idx[int(local_index)]
        g = b[j]
        intersection = a.intersection(g).area
        if intersection <= 0:
            continue
        union = a.area + g.area - intersection
        iou = intersection / union
        coverage = min(intersection / a.area, intersection / g.area)
        shift = a.centroid.distance(g.centroid)
        if iou >= 0.20:
            found.append((iou, j, coverage, shift))
    return sorted(found, key=lambda t: (-t[0], t[1]))

def index(geoms):
    indices = [i for i, g in enumerate(geoms) if g is not None]
    return STRtree([geoms[i] for i in indices]), indices

def clear(c):
    return bool(c and c[0][0] >= MIN_IOU and c[0][2] >= MIN_COVERAGE
        and c[0][3] <= MAX_CENTER_SHIFT and
        (len(c) == 1 or c[0][0] - c[1][0] >= MIN_MARGIN))

def match(base, source):
    a, b = list(map(geometry, base)), list(map(geometry, source))
    bt, bi = index(b)
    at, ai = index(a)
    out, rejects = {}, collections.Counter()
    for i, g in enumerate(a):
        if g is None:
            rejects["invalid_baseline_geometry"] += 1
            continue
        c = candidates(g, b, bt, bi)
        if not clear(c):
            rejects["ambiguous_or_low_overlap" if c else "no_overlap"] += 1
            continue
        score, j, cover, shift = c[0]
        reverse = candidates(b[j], a, at, ai)
        if not clear(reverse) or reverse[0][1] != i:
            rejects["not_mutual_unique_match"] += 1
            continue
        out[i] = (j, round(score, 4), round(cover, 4), round(shift, 2))
    return out, dict(rejects), a, b

def source_meta(path, source, release):
    p = pathlib.Path(path)
    with p.open("rb") as f:
        h = hashlib.file_digest(f, "sha256").hexdigest()
    return {"source": source, "file": p.name, "sha256": h,
            "release_or_retrieval": release,
            "license": "ODbL 1.0; OpenStreetMap contributors" if source == "osm"
            else "Check per-feature sources and applicable Overture release attribution/licenses"}

def run(base, sources, parts=None):
    records = {get_id(f): {"footprint": get_id(f), "observations": [], "partsForReview": [],
                            "geometryPolicy": "keep-existing"} for f in base}
    report = {"baseline": len(base), "sources": {}, "counts": {},
              "surveyedBuildings": 0, "photoVerifiedFacades": 0,
              "scope": "Evidence candidates only; no geometry replaced."}
    over_to_base = {}
    source_geoms = {}
    for kind, features in sources.items():
        m, rejects, a, b = match(base, features)
        source_geoms[kind] = (a,b)
        report["sources"][kind] = {"features": len(features),
            "uniqueGeometryMatches": len(m), "rejected": rejects}
        for i, (j, iou, cover, shift) in m.items():
            f = features[j]
            p = f.get("properties") or {}
            key = get_id(base[i])
            records[key]["observations"].append({
                "source": kind, "sourceId": get_id(f), "iou": iou,
                "mutualCoverage": cover, "centroidShiftM": shift,
                "attributes": observations(f, kind), "sourceReferences": p.get("sources"),
                "classification": "map-source-claim-not-field-verified"
            })
            if kind == "overture":
                over_to_base[get_id(f)] = (key, a[i])
    rejected_parts = collections.Counter()
    if parts is not None:
        for f in parts:
            p = f.get("properties") or {}
            parent = str(p.get("building_id"))
            if parent not in over_to_base:
                rejected_parts["no_matched_parent"] += 1
                continue
            key, baseline_geom = over_to_base[parent]
            g = geometry(f)
            if g is None or g.intersection(baseline_geom.buffer(0.5)).area / g.area < .98:
                rejected_parts["invalid_or_protruding_geometry"] += 1
                continue
            records[key]["partsForReview"].append({"sourceId": get_id(f),
                "parentSourceId": parent, "geometry": f["geometry"],
                "attributes": observations(f,"overture"),
                "sourceReferences": p.get("sources"),
                "classification": "mapped-part-review-required"})
        report["sources"]["overtureParts"] = {"features": len(parts), "rejected": dict(rejected_parts)}
    counts = collections.Counter()
    for r in records.values():
        attrs = [o["attributes"] for o in r["observations"]]
        counts["matched"] += bool(attrs)
        for k in FIELDS:
            vs = {json.dumps(a[k],sort_keys=True) for a in attrs if k in a}
            counts[k] += bool(vs)
            if len(vs) > 1:
                r.setdefault("conflicts", []).append(k)
        counts["with_conflicts"] += bool(r.get("conflicts"))
        counts["with_parts_to_review"] += bool(r["partsForReview"])
        counts["parts_to_review"] += len(r["partsForReview"])
    report["counts"] = dict(counts)
    report["unmatched"] = len(base) - counts["matched"]
    return list(records.values()), report

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--baseline", required=True, help="WGS84 GeoJSON export; stable original runtime IDs")
    p.add_argument("--overture", required=True)
    p.add_argument("--overture-parts")
    p.add_argument("--osm", help="optional OSM source-backed polygon GeoJSON")
    p.add_argument("--snapshot", required=True, help="actual release/retrieval date(s), not guessed")
    p.add_argument("--out", required=True, help="new review directory (must not exist)")
    args = p.parse_args()
    out = pathlib.Path(args.out)
    if out.exists():
        p.error("output already exists; use a new review directory")
    base = load(args.baseline)
    sources = {"overture": load(args.overture)}
    meta = [source_meta(args.overture,"overture",args.snapshot)]
    if args.osm:
        sources["osm"] = load(args.osm)
        meta.append(source_meta(args.osm,"osm",args.snapshot))
    parts = load(args.overture_parts) if args.overture_parts else None
    if args.overture_parts:
        meta.append(source_meta(args.overture_parts,"overture-parts",args.snapshot))
    records, report = run(base, sources, parts)
    report["provenance"] = meta
    report["baselineSHA256"] = source_meta(args.baseline,"baseline",args.snapshot)["sha256"]
    out.mkdir(parents=True)
    (out/"building-evidence.json").write_text(json.dumps(records, ensure_ascii=False,separators=(",",":")))
    (out/"coverage.json").write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n")
    print(json.dumps(report,indent=2))
if __name__=="__main__":
    main()
