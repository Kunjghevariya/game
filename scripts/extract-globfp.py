#!/usr/bin/env python3
"""Read the official GloBFP ZIP from a file or stdin and clip height records to Surat."""

import argparse
import hashlib
import io
import json
import math
import struct
import sys
import zipfile
from pathlib import Path

SURAT = (72.774, 21.153, 72.869, 21.232)
SURAT_GRID_MD5 = "208913cde2dfd899e620e75bb391a630"


def fields_of(dbf):
    header = dbf.read(32)
    count, header_length, record_length = struct.unpack_from("<IHH", header, 4)
    metadata = dbf.read(header_length - 32)
    fields = {}
    offset = 1
    for i in range(0, (len(metadata) // 32) * 32, 32):
        name = metadata[i:i + 11].split(b"\0")[0].decode("ascii").lower()
        width = metadata[i + 16]
        fields[name] = slice(offset, offset + width)
        offset += width
    return count, record_length, fields


def polygons(payload):
    part_count, point_count = struct.unpack_from("<II", payload, 36)
    if part_count < 1 or point_count < 4:
        return
    position = 44 + part_count * 4
    parts = (*struct.unpack_from(f"<{part_count}I", payload, 44), point_count)
    exterior = None
    for start, end in zip(parts, parts[1:]):
        vertices = list(struct.iter_unpack("<dd", payload[position + start * 16:position + end * 16]))
        if len(vertices) < 4:
            continue
        winding = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(vertices, vertices[1:]))
        ring = [(round(x, 7), round(y, 7)) for x, y in vertices]
        if ring[0] != ring[-1]:
            ring.append(ring[0])
        if winding < 0 or exterior is None:
            if exterior is not None:
                yield exterior
            exterior = [ring]
        else:
            exterior.append(ring)
    if exterior:
        yield exterior


def features(archive, field):
    shp_name = next(name for name in archive.namelist() if name.lower().endswith(".shp"))
    dbf_name = next(name for name in archive.namelist() if name.lower() == shp_name[:-3].lower() + "dbf")
    with archive.open(shp_name) as shp, archive.open(dbf_name) as dbf:
        count, size, fields = fields_of(dbf)
        print("GloBFP DBF fields:", ", ".join(fields), file=sys.stderr)
        candidates = [field.lower()] if field else ["height", "height_m", "b_height", "ghslheight", "ghsl_h"]
        height_slice = next((fields[k] for k in candidates if k in fields), None)
        if height_slice is None:
            raise ValueError("Specify the metre-height column using --height-field.")
        shp.read(100)
        west, south, east, north = SURAT
        for _ in range(count):
            record_header = shp.read(8)
            if len(record_header) != 8:
                raise ValueError("GloBFP geometry and attribute counts differ")
            _, words = struct.unpack(">II", record_header)
            payload = shp.read(words * 2)
            record = dbf.read(size)
            if len(payload) < 44 or record[:1] == b"*":
                continue
            if struct.unpack_from("<I", payload)[0] not in (5, 15, 25):
                continue
            left, bottom, right, top = struct.unpack_from("<dddd", payload, 4)
            if right < west or left > east or top < south or bottom > north:
                continue
            try:
                height = float(record[height_slice])
            except ValueError:
                continue
            if not math.isfinite(height) or height < 2:
                continue
            for polygon in polygons(payload):
                yield {"type": "Feature", "geometry": {"type": "Polygon", "coordinates": polygon},
                       "properties": {"height": round(height, 2)}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", help="GloBFP shapefile ZIP or - for stdin")
    parser.add_argument("output", type=Path)
    parser.add_argument("--height-field")
    parser.add_argument("--verify-grid-1813", action="store_true")
    args = parser.parse_args()
    if args.input == "-" or args.verify_grid_1813:
        data = sys.stdin.buffer.read() if args.input == "-" else Path(args.input).read_bytes()
        if args.verify_grid_1813 and hashlib.md5(data, usedforsecurity=False).hexdigest() != SURAT_GRID_MD5:
            raise ValueError("Grid 1813 archive does not match the published file checksum")
        source = io.BytesIO(data)
    else:
        source = args.input
    args.output.parent.mkdir(parents=True, exist_ok=True)
    temporary = args.output.with_suffix(".tmp")
    try:
        with zipfile.ZipFile(source) as archive, temporary.open("w") as out:
            out.write('{"type":"FeatureCollection","features":[')
            count = 0
            for feature in features(archive, args.height_field):
                if count:
                    out.write(",")
                json.dump(feature, out, separators=(",", ":"))
                count += 1
            out.write("]}")
        if count == 0:
            raise ValueError("No GloBFP height records intersect the Surat bbox")
        temporary.replace(args.output)
        print(f"Wrote {count:,} Surat GloBFP height footprints")
    finally:
        temporary.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
