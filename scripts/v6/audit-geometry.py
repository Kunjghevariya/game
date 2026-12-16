#!/usr/bin/env python3
"""Report footprint and at-grade centreline intersection candidates, never auto-edit."""
import collections,json,pathlib
import numpy as np
import shapely
from shapely.geometry import Polygon,LineString
from shapely.strtree import STRtree
root=pathlib.Path(__file__).resolve().parents[2]
data=root/"public/data"; city=json.loads((data/"city.json").read_text())
keys=[];footprints=[];invalid=[];sources=collections.Counter();with_holes=0
for sector in city["chunks"]:
    for h,seed,rings,source in json.loads((data/"chunks"/f"{sector}.json").read_text())["b"]:
        key=f"{seed}:{rings[0][0][0]},{rings[0][0][1]}"
        sources[source]+=1
        with_holes+=len(rings)>1
        poly=Polygon(rings[0],rings[1:])
        if not poly.is_valid:
            invalid.append(key);continue
        keys.append(key);footprints.append(poly)
g=np.asarray(footprints,dtype=object); tree=STRtree(g)
pairs=tree.query(g,predicate="intersects"); a,b=pairs[:,pairs[0]<pairs[1]]
areas=shapely.area(g); inter=shapely.area(shapely.intersection(g[a],g[b]))
iou=inter/(areas[a]+areas[b]-inter)
duplicates=[{"footprints":[keys[int(i)],keys[int(j)]],"iou":round(float(v),4)} for i,j,v in zip(a,b,iou) if v>=.72]
roads=json.loads((data/"roads.json").read_text())
flat=[(i,r) for i,r in enumerate(roads) if abs(r[5])<.03 and abs(r[6])<.03 and r[7]>=0 and r[:2]!=r[2:4]]
lines=np.asarray([LineString([r[:2],r[2:4]]) for _,r in flat],dtype=object)
a,b=tree.query(lines,predicate="intersects")
lengths=shapely.length(shapely.intersection(lines[a],g[b]))
candidates=[]
for i,j,length in zip(a,b,lengths):
    if length<=1:continue
    index,road=flat[int(i)]
    overlap=lines[int(i)].intersection(g[int(j)])
    center=overlap.centroid
    candidates.append({"roadIndex":index,"footprint":keys[int(j)],"overlapM":round(float(length),2),
        "point":[round(city["origin"][0]+center.x/city["scale"][0],7),round(city["origin"][1]-center.y/city["scale"][1],7)],
        "classification":"review-required-possible-passage-or-mapping-conflict"})
candidates.sort(key=lambda row:-row["overlapM"])
report={"schema":1,"cityRevision":city["revision"],"buildingCount":len(keys)+len(invalid),
    "invalidCount":len(invalid),"duplicateRuntimeKeys":len(keys)-len(set(keys)),
    "buildingsWithHoles":with_holes,"heightSources":dict(sources),
    "footprintPairsWithIoUAtLeast72Percent":duplicates,"atGradeRoadsExamined":len(flat),
    "roadBuildingOverlapPairsOver1M":len(candidates),"distinctRoadsOver1M":len({c["roadIndex"] for c in candidates}),
    "distinctBuildingsOver1M":len({c["footprint"] for c in candidates}),
    "roadBuildingOverlapCandidates":candidates,
    "note":"Review candidates only. Covered passages, mapping age and elevation detail can explain overlaps. No collision, road or building was changed."}
(root/"public/v6/geometry-review.json").write_text(json.dumps(report,indent=2)+"\n")
print({k:v for k,v in report.items() if k!="roadBuildingOverlapCandidates"})
