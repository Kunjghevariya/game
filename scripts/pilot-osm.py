#!/usr/bin/env python3
"""Read the official OSM bbox export without storing contributor profiles."""
import json
import sys
import xml.etree.ElementTree as ET

root = ET.parse(sys.argv[1]).getroot()
nodes = {n.attrib["id"]: [float(n.attrib["lon"]), float(n.attrib["lat"])] for n in root.findall("node")}
allowed = {
    "amenity", "shop", "office", "tourism", "healthcare", "leisure", "public_transport",
    "name", "name:en", "name:gu", "name:hi", "brand", "building", "building:part", "building:material",
    "building:colour", "building:levels", "height", "min_height", "roof:shape", "roof:height",
    "roof:material", "roof:orientation", "roof:angle", "roof:colour", "entrance", "level", "highway", "crossing",
    "lanes", "surface", "sidewalk", "sidewalk:left", "sidewalk:right", "barrier", "natural",
    "bridge", "layer", "tunnel", "maxspeed", "parking", "access", "oneway", "power",
}
features = []
for item in root:
    if item.tag not in ("node", "way"):
        continue
    tags = {tag.attrib["k"]: tag.attrib["v"] for tag in item.findall("tag") if tag.attrib["k"] in allowed}
    if not tags:
        continue
    identity = item.attrib["id"]
    if item.tag == "node":
        coordinates = nodes[identity]
        kind = "Point"
    else:
        refs = [ref.attrib["ref"] for ref in item.findall("nd")]
        if len(refs) < 2 or any(ref not in nodes for ref in refs):
            continue
        coordinates = [nodes[ref] for ref in refs]
        polygon = refs[0] == refs[-1] and "highway" not in tags and "barrier" not in tags
        kind = "Polygon" if polygon else "LineString"
        if polygon:
            coordinates = [coordinates]
    features.append({"id": f"osm:{item.tag}/{identity}", "tags": tags, "type": kind, "coordinates": coordinates,
                     "updatedAt": item.attrib["timestamp"]})
json.dump(features, sys.stdout, separators=(",", ":"), ensure_ascii=False)
