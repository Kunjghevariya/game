#!/usr/bin/env python3
"""Compile reviewed map attributes to revision-bound sector sidecars. Never alter V5 terrain/physics data."""
import argparse, collections, hashlib, json, pathlib, re, shutil, tempfile
from shapely.geometry import shape, mapping
from shapely.ops import unary_union
import enrich_buildings as matcher
ROOT=pathlib.Path(__file__).resolve().parents[2]
BASE=ROOT/'public/data/city.json'
NAMED={"white":"#ffffff","beige":"#f5f5dc","lightgrey":"#d3d3d3","lightgray":"#d3d3d3","grey":"#808080","gray":"#808080","darkgrey":"#a9a9a9","darkgray":"#a9a9a9","red":"#ff0000","blue":"#0000ff","brown":"#a52a2a","green":"#008000","lightgreen":"#90ee90","lightyellow":"#ffffe0","yellow":"#ffff00","black":"#000000","pink":"#ffc0cb","orange":"#ffa500","cream":"#fffdd0","silver":"#c0c0c0"}
MATERIALS={"plaster","brick","concrete","stone","metal","metal_plates","glass","wood","asphalt","roof_tiles","tile","tiles","slate","gravel","tar_paper","eternit","copper","aluminium","steel"}
SHAPES={"flat","gabled","hipped","half_hipped","skillion","pyramidal","mansard","gambrel","dome","round","sawtooth","saltbox","onion","spherical"}
FIELD_NAMES={"facade_color":"facadeColor","facade_material":"facadeMaterial","roof_color":"roofColor","roof_material":"roofMaterial","roof_shape":"roofShape","num_floors":"floors"}
def normalized(k,v):
    if k=="num_floors":
        return int(v) if isinstance(v,(int,float)) and not isinstance(v,bool) and 1<=v<=150 and int(v)==v else None
    if not isinstance(v,str): return None
    s=v.strip().lower()
    if k.endswith("_color"):
        if re.fullmatch(r"#[0-9a-f]{3}",s): return "#"+"".join(x*2 for x in s[1:])
        if re.fullmatch(r"#[0-9a-f]{6}",s): return s
        return NAMED.get(s)
    if k.endswith("_material"): return s if s in MATERIALS else None
    if k=="roof_shape": return s if s in SHAPES else None
    return None
def adjudicate(observations):
    fields={}; conflict=[]; unsupported=[]
    for src,field in FIELD_NAMES.items():
        raw=[o["attributes"][src] for o in observations if src in o["attributes"]]
        possible={normalized(src,v) for v in raw}
        if not raw: continue
        if None in possible:
            unsupported.append(field)
            # Compound/unknown source claims are not replaced with a guessed single value.
            continue
        if len(possible)==1: fields[field]=possible.pop()
        else: conflict.append(field)
    return fields,conflict,unsupported

def merge_tiles(path,city_bbox):
    data=json.loads(path.read_text())
    # A feature can cross tile boundaries. Group all clips by source ID,
    # dissolve valid pieces in WGS84, and preserve unanimous properties only.
    groups=collections.defaultdict(list)
    west,south,east,north=city_bbox
    for f in data["features"]:
        try:g=shape(f["geometry"])
        except Exception:continue
        if g.is_empty or not g.is_valid:continue
        a,b,c,d=g.bounds
        if c<west or a>east or d<south or b>north: continue
        p=f.get("properties") or {}; layer=p.get("layer")
        if layer not in ("building","building_part"):continue
        groups[(layer,str(f["id"]))].append((g,p))
    building=[]; parts=[]; rejects=0
    for (layer,identifier),items in groups.items():
        try:g=unary_union([i[0] for i in items])
        except Exception:rejects+=1;continue
        if g.is_empty or not g.is_valid or g.geom_type not in ("Polygon","MultiPolygon"):
            rejects+=1;continue
        props={}
        for k in set().union(*(p.keys() for _,p in items)):
            if k in ("tile","layer"):continue
            values={json.dumps(p.get(k),sort_keys=True) for _,p in items}
            if len(values)==1:props[k]=json.loads(values.pop())
        feature={"type":"Feature","id":identifier,"properties":props,"geometry":mapping(g)}
        (building if layer=="building" else parts).append(feature)
    return building,parts,rejects

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--baseline",type=pathlib.Path,default=ROOT/".gis/v6/base.geojson")
    p.add_argument("--osm",type=pathlib.Path,default=ROOT/"scripts/v6/pilot/nanpura-osm-buildings.geojson")
    p.add_argument("--overture-tiles",type=pathlib.Path)
    p.add_argument("--output",type=pathlib.Path,default=ROOT/"public/v6")
    p.add_argument("--review",type=pathlib.Path,default=ROOT/".gis/v6/review.json")
    args=p.parse_args()
    city=json.loads(BASE.read_text()); base=matcher.load(args.baseline)
    assert len(base)==city["stats"]["buildings"],"full baseline required"
    sources={"osm":matcher.load(args.osm)}
    osm_prov=json.loads((args.osm.parent/"source-inventory.json").read_text())
    osm_prov["integrationStatus"]="Matched against the full bundled V5 footprint export in this build."
    provenance={"osm":osm_prov,"osmExportSha256":hashlib.sha256(args.osm.read_bytes()).hexdigest()}
    parts=None
    if args.overture_tiles:
        overture,parts,rejects=merge_tiles(args.overture_tiles,city["bbox"])
        sources["overture"]=overture
        provenance["overture"]=json.loads(pathlib.Path(str(args.overture_tiles)+".provenance.json").read_text())
        provenance["overture"]["mergedGeometryRejects"]=rejects
        provenance["overture"]["tileExportSha256"]=hashlib.sha256(args.overture_tiles.read_bytes()).hexdigest()
    records,report=matcher.run(base,sources,parts)
    base_by_id={matcher.get_id(f):f for f in base}
    counts=collections.Counter(); sectors=collections.defaultdict(dict); part_review=[]; height_review=[]
    for r in records:
        if not r["observations"]:continue
        b=base_by_id[r["footprint"]]
        for part in r["partsForReview"]:part_review.append({"parentFootprint":r["footprint"],**part})
        for o in r["observations"]:
            if "height" in o["attributes"]:height_review.append({"footprint":r["footprint"],"existingHeight":b["properties"]["height"],
                "existingHeightSource":b["properties"]["heightSource"],"observation":o,"policy":"review-only-no-height-change"})
        fields,conflicts,unsupported=adjudicate(r["observations"])
        counts["matchedFootprints"]+=1
        counts["withConflict"]+=bool(conflicts)
        counts["withUnsupported"]+=bool(unsupported)
        for f in fields: counts[f]+=1
        if not fields:continue
        counts["withArchitecturalAttributes"]+=1
        counts["renderable"]+=any(k in fields for k in ("facadeColor","facadeMaterial","roofColor","roofMaterial","floors"))
        sectors[b["properties"]["sector"]][r["footprint"]]={**fields,
            "references":[{"source":o["source"],"id":o["sourceId"],"iou":o["iou"],"attributes":o["attributes"],**({"upstreamSources":o["sourceReferences"]} if o.get("sourceReferences") else {})} for o in r["observations"]],
            **({"conflicts":conflicts} if conflicts else {}),
            **({"unsupported":unsupported} if unsupported else {})}
    for field in ["matchedFootprints","withArchitecturalAttributes","renderable","withConflict","withUnsupported",*FIELD_NAMES.values()]:counts.setdefault(field,0)
    manifest={"schema":1,"cityRevision":city["revision"],"baselineCount":len(base),
        "classification":"source-backed-map-attributes-not-surveyed",
        "coverage":dict(counts),"sourceMatchReport":report["sources"],"partsForReview":len(part_review),"heightClaimsForReview":len(height_review),"sectors":sorted(sectors),
        "provenance":provenance,"surveyedBuildings":0,"photoVerifiedFacades":0,
        "disclaimer":"All geometry/heights/colliders unchanged; unsupported/compound/conflicting appearance claims not applied. Roof shape is evidence only unless existing roof geometry already supports it."}
    output=args.output
    output.mkdir(parents=True,exist_ok=True)
    # Stage the complete directory; publish the manifest last.
    with tempfile.TemporaryDirectory(dir=output) as t:
        tmp=pathlib.Path(t)/"architecture";tmp.mkdir()
        for k,v in sorted(sectors.items()):
            (tmp/f"{k}.json").write_text(json.dumps({"schema":1,"cityRevision":city["revision"],"sector":k,"buildings":v},separators=(",",":"),sort_keys=True))
        dest=output/"architecture"
        old=output/"architecture.previous"
        if old.exists():shutil.rmtree(old)
        if dest.exists():dest.rename(old)
        tmp.rename(dest)
        (output/"manifest.json.tmp").write_text(json.dumps(manifest,indent=2,sort_keys=True)+"\n")
        (output/"manifest.json.tmp").replace(output/"manifest.json")
        if old.exists():shutil.rmtree(old)
    (output/"parts-review.json").write_text(json.dumps({"schema":1,"cityRevision":city["revision"],"classification":"mapped-building-part-review-only-not-rendered","parts":part_review},separators=(",",":"))+"\n")
    (output/"height-review.json").write_text(json.dumps({"schema":1,"cityRevision":city["revision"],"classification":"recorded-height-review-only-no-geometry-change","observations":height_review},separators=(",",":"))+"\n")
    args.review.parent.mkdir(parents=True,exist_ok=True)
    args.review.write_text(json.dumps(report,indent=2))
    print(json.dumps(manifest,indent=2))
if __name__=="__main__":main()
