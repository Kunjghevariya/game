#!/usr/bin/env python3
"""Crop the Surat Copernicus DSM and convert EGM2008 heights to the WGS84 ellipsoid."""
import argparse
import base64
import hashlib
import json
import math
from pathlib import Path
import struct

from PIL import Image

DEM_SOURCE = "https://registry.opendata.aws/copernicus-dem/"
GEOID_SOURCE = "https://cdn.proj.org/us_nga_egm08_25.tif"
MISSING = -32768


class PointGrid:
    def __init__(self, image):
        tags = image.tag_v2
        keys = tags.get(34735, ())
        inline = {
            key: value for key, location, count, value in
            zip(keys[4::4], keys[5::4], keys[6::4], keys[7::4])
            if location == 0 and count == 1
        }
        if inline.get(1025) != 2 or inline.get(2048) != 4326 or tags.get(34264):
            raise ValueError("Expected an unrotated WGS84 geographic PixelIsPoint GeoTIFF")
        self.sx, self.sy, _ = tags[33550]
        i, j, _, x, y, _ = tags[33922]
        if min(self.sx, self.sy) <= 0 or image.mode != "F":
            raise ValueError("Expected a single-band float grid with positive pixel spacing")
        self.lon = x - i * self.sx
        self.lat = y + j * self.sy
        self.image = image
        self.pixels = image.load()
        nodata = tags.get(42113)
        self.nodata = float(str(nodata).strip("\x00")) if nodata is not None else None

    def pixel(self, lon, lat):
        return (lon - self.lon) / self.sx, (self.lat - lat) / self.sy

    def value(self, x, y):
        if not (0 <= x < self.image.width and 0 <= y < self.image.height):
            return None
        sample = self.pixels[x, y]
        return sample if math.isfinite(sample) and sample != self.nodata else None

    def bilinear(self, lon, lat):
        x, y = self.pixel(lon, lat)
        i, j = math.floor(x), math.floor(y)
        u, v = x - i, y - j
        samples = [(i,j,(1-u)*(1-v)), (i+1,j,u*(1-v)), (i,j+1,(1-u)*v), (i+1,j+1,u*v)]
        result = 0.0
        for ix, iy, weight in samples:
            if weight < 1e-12:
                continue
            sample = self.value(ix, iy)
            if sample is None:
                return None
            result += sample * weight
        return result


def sha256(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def crop(dem, geoid, bounds):
    west, south, east, north = bounds
    left, top = dem.pixel(west, north)
    right, bottom = dem.pixel(east, south)
    i0, j0 = math.floor(left), math.floor(top)
    i1, j1 = math.ceil(right), math.ceil(bottom)
    if not (0 <= i0 < i1 < dem.image.width and 0 <= j0 < j1 < dem.image.height):
        raise ValueError("DEM tile must contain the entire extract and its interpolation border")
    encoded, orthometric, offsets, ellipsoidal = bytearray(), [], [], []
    for j in range(j0, j1 + 1):
        for i in range(i0, i1 + 1):
            lon = dem.lon + i * dem.sx
            lat = dem.lat - j * dem.sy
            height, undulation = dem.value(i, j), geoid.bilinear(lon, lat)
            value = MISSING
            if height is not None and undulation is not None:
                output = height + undulation
                value = round(output * 10)
                if not MISSING < value <= 32767:
                    raise ValueError("Ellipsoidal height exceeds the encoding range")
                orthometric.append(height)
                offsets.append(undulation)
                ellipsoidal.append(output)
            encoded.extend(struct.pack("<h", value))
    if not ellipsoidal:
        raise ValueError("No valid heights landed within the requested extract")
    return {
        "origin": [dem.lon + i0 * dem.sx, dem.lat - j0 * dem.sy],
        "step": [dem.sx, -dem.sy], "columns": i1-i0+1, "rows": j1-j0+1,
        "validSamples": len(ellipsoidal), "orthometricRangeM": [min(orthometric), max(orthometric)],
        "geoidUndulationRangeM": [min(offsets), max(offsets)],
        "ellipsoidalRangeM": [min(ellipsoidal), max(ellipsoidal)],
        "encoding": "base64-int16le-decimeters-north-to-south", "noData": MISSING,
        "samples": base64.b64encode(encoded).decode("ascii"),
    }


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("dem", type=Path, help="Copernicus DSM GLO-30 EGM2008 orthometric tile")
    cli.add_argument("geoid", type=Path, help="PROJ-data us_nga_egm08_25.tif undulation grid")
    cli.add_argument("--out", type=Path, default=Path("public/v5/terrain.json"))
    args = cli.parse_args()
    city = json.loads(Path("public/data/city.json").read_text())
    with Image.open(args.dem) as source, Image.open(args.geoid) as offsets:
        if "<Item name=\"target_crs_epsg_code\">3855</Item>" not in offsets.tag_v2.get(42112, ""):
            raise ValueError("Expected PROJ-data EGM2008 geoid undulations")
        dem = PointGrid(source)
        if abs(dem.sx-1/3600)>1e-8 or abs(dem.sy-1/3600)>1e-8:
            raise ValueError("Expected a one arc-second GLO-30 tile for Surat")
        grid = crop(dem, PointGrid(offsets), city["bbox"])
    report = {
        "schema": 1, "classification": "contextual-surface", "cityRevision": city["revision"],
        "surface": {"name": "Copernicus DSM GLO-30", "source": DEM_SOURCE, "sha256": sha256(args.dem),
                    "license": "COP-DEM-GLO-30-F", "horizontalCRS": "EPSG:4326", "verticalCRS": "EPSG:3855",
                    "attribution": "Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.",
                    "liability": "The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30."},
        "conversion": {"outputCRS": "EPSG:4979", "formula": "h = H + N", "geoidSource": GEOID_SOURCE,
                       "geoidSha256": sha256(args.geoid), "interpolation": "bilinear"},
        "uncertainty": {"providerVerticalLE90M": 4, "providerHorizontalCE90M": 6,
                        "pixelSpacingArcSeconds": 1, "quantizationM": 0.1,
                        "localAccuracyMeasured": False, "simulatorDatumOffsetM": None,
                        "roadDeckApproved": False},
        "bounds": city["bbox"], **grid,
    }
    args.out.parent.mkdir(exist_ok=True, parents=True)
    temporary = args.out.with_suffix(".tmp")
    temporary.write_text(json.dumps(report, separators=(",", ":"), allow_nan=False) + "\n")
    temporary.replace(args.out)
    print(f"Imported {grid['validSamples']} contextual heights in a {grid['columns']} × {grid['rows']} grid.")


if __name__ == "__main__":
    main()
