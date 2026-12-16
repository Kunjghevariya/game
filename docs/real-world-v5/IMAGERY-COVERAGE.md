# Surat street imagery coverage

The authenticated Mapillary API completed all 99 cells in the bundled Surat rectangle from 72.774° E to 72.869° E and 21.153° N to 21.232° N on 16 December 2026. Four unique frames appeared in 2 cells (2.02%). The other 97 cells returned no frames (97.98%). This is a point-in-time API inventory for the extract. The capture dates range from 28 October 2016 to 30 July 2024. No panoramas appeared. [Published inventory](../../public/v5/coverage.json) · [Mapillary API](https://help.mapillary.com/hc/en-us/articles/360010234680-Accessing-imagery-and-data-through-the-Mapillary-API)

| Rank | Location | Frames and date | Sequence and visual review | Acquisition decision |
| --- | --- | --- | --- | --- |
| 1 | 21.20532° N, 72.84037° E | 3 on 30 July 2024 | Camera positions cover less than 5 cm in the available metadata. One frame shows a partially occluded exterior through a vehicle window. Two show the cabin. | Zero usable overlapping exterior views for geometry or signage |
| 2 | 21.20546° N, 72.78979° E | 1 on 28 October 2016 | The photograph shows a framed portrait. | Zero exterior or roadway evidence |
| — | Nanpura, OSM way `957735761` | 0 in the 180 m capture envelope | 69 footprint bounds intersect the existing capture envelope. | Retain the mapped pilot as the field-capture target |

Both ranked locations lack a reconstruction sequence. Thumbnail review covered all four provider frames. The provider image links and photographers appear in [the source review](mapillary-review.json) and [the published inventory](../../public/v5/coverage.json). Mapillary specifies CC BY-SA and attribution. The repository contains observations and attribution links. It contains zero image pixels from this review. [Rank 1 frame by maheshika](https://www.mapillary.com/app/?pKey=886019296888981) · [Rank 2 frame by anupam](https://www.mapillary.com/app/?pKey=479436733303026) · [Mapillary licensing](https://help.mapillary.com/hc/en-us/articles/115001770409-CC-BY-SA-license-for-open-data)

V4's sampled KartaView comparison is historical. It returned zero on the first page in nine 500 m circles and 36 on the positive control. Those samples do not cover the complete rectangle. [Historical provider report](../../public/v4/imagery-coverage.json)

## Run the source inventory

Set `MAPILLARY_ACCESS_TOKEN` in the Git-ignored `.env.local` with permissions `0600`. Use a Mapillary client access token. Keep the client secret in the provider account. The server, browser and public reports do not need it. The CLI sends authorization in the request header, strips authorization parameters from pagination, stops on authentication or rate-limit failures and records incomplete cells separately.

```sh
node --env-file=.env.local scripts/imagery-coverage.mjs --mapillary-only --include-positions --out=.captures/mapillary-v5-coverage.json
node scripts/publish-coverage.mjs .captures/mapillary-v5-coverage.json docs/real-world-v5/mapillary-review.json
```

The public dashboard uses measured cell counts only for a complete extract. It distinguishes mapped height sources from procedural height estimates, actual capture imports and physically verified road elevations. The storefront denominator uses the 10,519 published citywide directory records. It is a coverage count over that directory, not an estimate of all storefronts in Surat.

## Capture and storefront evidence

The active catalogues contain zero surveyed reconstructions, zero photo-verified facades and zero verified storefronts. A usable capture requires overlapping exterior views, measured fit controls and independent checkpoints. Collect the imagery with documented reuse rights and a privacy review. Export reviewed images and the evidence manifest from `/capture`, then use the existing alignment, collider and import steps. Verify business lettering and facade placement from photography. Measure the usable entrance separately before assigning a verified entrance. [Capture workflow](../photorealistic-v4/CAPTURE-GUIDE.md)

Search for a listing in the city map, open its source panel and use **Suggest a correction** for a location, entrance or facade. The browser stores the source link, coordinates and note locally. **Route to suggested point** uses a local location or entrance suggestion without changing the source directory. For a shared update, correct the original map or directory record through its provider and rebuild the directory after the update enters the upstream release. Use the existing storefront importer to publish independently verified photo-backed placement.
