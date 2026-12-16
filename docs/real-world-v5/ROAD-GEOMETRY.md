# Surat road geometry and terrain

Enable **Data quality overlay** from the viewport toolbar. Teal marks mapped road centerlines, gold marks modeled widths, orange marks inferred elevated centerlines and estimated building heights, violet marks footprint boundaries with a source-backed height, and pink marks junctions and the ramp review location. Select **Live collision geometry** to draw the physical colliders currently loaded in Rapier. The road display renders the nearest streamed sectors, and it releases graphics resources when hidden.

The readout selects the nearest drivable road using position and elevation. It reports the segment's modeled width and deck relative to the simulator datum. Open width is the contiguous cross-section from the centerline clipped by modelled building footprints. Centered margin subtracts half the selected vehicle width on the more constrained side. Treat both as diagnostics for a straight cross-section. The live collision geometry also shows rails, parked and moving actors and other objects omitted from that measurement. [Coverage snapshot](../../public/v5/coverage.json)

## Ramp and tunnels

Within 38 m of 21.194° N, 72.799° E there are 16 mapped drivable segments. The ramp audit found two overlaps with inferred road index `29341`. At 21.1939986° N, 72.7987253° E the smallest sampled difference to the lower geometry is 0.462 m. The centerlines are 2.917 m and 5.622 m apart at that location. The upper segment models a 10.54 m width. These are model outputs sampled at roughly metre intervals. There is no independent elevation or deck-width measurement at the crossing. The source geometry was retained. [Ramp samples and V4 recovery evidence](road-geometry-audit.json)

The GPS and tour graph now keep co-located endpoints more than 0.42 m apart vertically on separate nodes. GPS preferentially snaps to the player's current level, with a cost for narrow roads. The tour planner tests curved junction approaches for footprint and overhead clearance before sending controls. Static checks did not require edits to any mapped footprint. The GIS builder excludes tunnel-tagged segments from the shipped drivable graph, as in V4. Designing a playable tunnel requires measured portal and grade geometry with a cutout in the ground collider. [V4 tunnel-tag audit](../photorealistic-v4/tunnel-tags.json)

## V4 incident review

| Event | Evidence and classification |
| --- | --- |
| Recoveries 1, 10, 11, 12 and 13 | Repeated edge `51197`, with a full 12 m building cross-section at inspected projections. Some episodes have nearby moving traffic and others have none in the record. Cause unresolved. |
| Recoveries 2 and 14 | Edge `50856`, with 7.56 m and 7.11 m distances to a recorded stationary actor. Modelled building cross-sections are 9.88 m and 9.69 m across the 14 m road. Both traffic and constrained geometry are candidates. No contact sample confirms either. |
| Recovery 3 | Edge `50904`, on a 12 m cross-section with no nearby recorded traffic. Cause unresolved. |
| Recovery 4 | Edge `49277`, on a 9 m cross-section with moving traffic 17.79 m away. Cause unresolved. |
| Recovery 5 | Edge `49571`, on a 9 m cross-section with no nearby recorded traffic. An unsuccessful rejoin follows this recovery. The original obstruction remains unresolved. |
| Recoveries 6–9 | The automated controller could not plan a connected departure. Diagnostic positions sit 9.28–10.69 m from the nearest modeled centerline. Classify as route rejoin failures. The preceding physical trigger remains unknown. |
| Reset 1, 890 seconds | The V4 driver issued a reset after repeatedly failing to find a connected route. |
| Reset 2, 1,103 seconds | The driver issued a reset after repeated obstruction and lack of progress near edge `51197`. The initiating contact is unrecorded. |

The V4 invisible-traffic contact was captured separately before its collider lifecycle fix. The final V4 report did not record Rapier contacts or sweep fractions for the 16 incidents reviewed above. V5 retains the active-visible collider lifecycle and the swept hull tests for every vehicle. [Earlier measured contact](../photorealistic-v4/contact-diagnosis.json)

## Terrain import

Copernicus GLO-30 was selected for contextual height coverage because its public Surat tile is available and includes a documented EGM2008 vertical datum. SRTM 1 arc-second is an alternative with the older EGM96 vertical datum and requires a separate geoid grid. The Surat Municipal Corporation publishes elevation drawings for selected bridge projects. The drawings reviewed did not establish a licensed elevation surface, measured lane widths, or a datum tie for this particular ramp. Request project drawings and benchmark references for site-specific engineering. [Copernicus product](https://registry.opendata.aws/copernicus-dem/) · [SRTM datum](https://pubs.usgs.gov/fs/2005/3068/report.pdf) · [Surat bridge drawing example](https://www.suratmunicipal.gov.in/Content/Documents/Departments/BridgeCell/RiverBridge/11T.pdf)

The committed grid contains 98,728 valid samples. The importer validates WGS84 PixelIsPoint geography, samples the EGM2008 geoid bilinearly and computes WGS84 ellipsoidal height with `h = H + N`. It preserves nodata, stores source hashes and records provider absolute vertical LE90 under 4 m along with `localAccuracyMeasured: false` and the missing simulation-datum tie. The 30 m surface contains trees, buildings and other above-ground returns. It provides context in the dashboard. Heights are in ellipsoidal metres and are unsuitable for setting road-deck colliders. [Imported grid with attribution and uncertainty](../../public/v5/terrain.json) · [NGA geoid via PROJ](https://cdn.proj.org/) · [Product licence](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf)

With Python 3.11 or newer and Pillow available, download the named public Copernicus tile and PROJ-data geoid into the ignored `.gis/v5` directory. Reproduce the crop and geometry audit with the following commands.

```sh
mkdir -p .gis/v5
curl -fL 'https://copernicus-dem-30m.s3.eu-central-1.amazonaws.com/Copernicus_DSM_COG_10_N21_00_E072_00_DEM/Copernicus_DSM_COG_10_N21_00_E072_00_DEM.tif' -o .gis/v5/glo30-surat.tif
curl -fL 'https://cdn.proj.org/us_nga_egm08_25.tif' -o .gis/v5/egm08.tif
python3 scripts/import-terrain.py .gis/v5/glo30-surat.tif .gis/v5/egm08.tif
npx tsx scripts/audit-road-geometry.ts
```
