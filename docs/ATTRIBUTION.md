# Data and asset attribution

## Bundled Surat extract

The playable rectangle spans 72.774–72.869° E and 21.153–21.232° N (about 86 km²). It includes 86,849 building footprints, 99,824 graph segments, and 2,663 elevated sections, counted after clipping and splitting. The map uses an OpenStreetMap-derived OpenFreeMap snapshot pinned to `20261214_190122_pt`. Overture Maps supplies additional footprints from its `2026-11-18.0` Buildings release. See the exact packaged snapshot in [city.json](../public/data/city.json).

| Source | Usage | Licence |
| --- | --- | --- |
| [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) | Road centre lines, waterways, parks, places, building outlines, and tagged heights | [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/) |
| [OpenFreeMap](https://openfreemap.org/) and [OpenMapTiles](https://openmaptiles.org/) | OSM vector tiles and layer schema used for GIS extraction and the packaged map | See [OpenFreeMap attribution](https://openfreemap.org/#attribution) and [OpenMapTiles licensing](https://openmaptiles.org/license/) |
| [Overture Maps Foundation Buildings](https://docs.overturemaps.org/guides/buildings/) | Supplemental building geometry and available height tags from a bounded, pinned build-time PMTiles extract | ODbL 1.0 for the Buildings theme. See [Overture attribution](https://docs.overturemaps.org/attribution/) |
| [3D-GloBFP, Che et al.](https://essd.copernicus.org/articles/16/5357/2024/) | 63,918 building height estimates from [published tile 1813](https://doi.org/10.6084/m9.figshare.28903454.v1), spatially matched to the map footprints | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Versioned source and grid index](https://zenodo.org/records/15487037) |

The packaged map extract, derived sectors, and road graph in `public/data/` are available under ODbL 1.0. The files and the [GIS generator](../scripts/build-city.mjs) are included so the extract can be inspected, rebuilt, and redistributed with attribution. PMTiles is used as the storage format. The shader-rendered scenery and car art are rendered game assets.

The coordinate origin is 72.815° E, 21.190° N, with separate metres-per-degree scales for longitude and latitude. Building heights use the tagged OpenStreetMap or Overture height where available, otherwise a spatially matched 3D-GloBFP estimate. The remaining 7,954 footprints use an estimate based on footprint size and a deterministic seed. Individual heights, bridge grades and widths, sidewalks, facades, props, traffic signals, and weather should be treated as simulation approximations. Grade is inferred from mapped bridge information and scene terrain is a local flat datum. Landmark names and geolocations reflect the datasets. Landmark architecture is a procedural approximation.

## Original project assets

The seven street vehicles, the driver, street furniture, skies, water, building facades, synthesized engine and horn sounds, and garage previews were created for this project. Models were created by [build-assets.mjs](../scripts/build-assets.mjs) and previewed by [render-garage.mjs](../scripts/render-garage.mjs). The Rajkot reference informed the concept of exploring a real city in 3D.

- [Inter](https://github.com/rsms/inter) and [Barlow Condensed](https://github.com/jpt/barlow) are distributed under the SIL Open Font License 1.1 through Fontsource.
- [Lucide](https://lucide.dev/license) provides interface icons under the ISC licence, with Feather-derived icons covered by the MIT licence.
- [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js/blob/main/LICENSE.txt) is BSD-3-Clause. Its browser worker is served locally from the installed distribution.

### Cinematic v2 assets and references

The facade and sign atlases, PBR surface textures, HDR sky reflection maps, vehicle clearcoat materials, rider, shops, vendor stand, service rooms, and additional sound loops were produced for the project. The optional enhanced renderer derives ambient occlusion from scene depth and picks bright pixels for bloom. No photographic textures or models from the references are bundled.

| Reference | Attribution and use |
| --- | --- |
| [Surat Fort, front View](https://commons.wikimedia.org/wiki/File:Surat_Fort,_front_View.jpg) | H.G. Rawlinson, public-domain historic photograph used as a visual reference for the parapets and bastions |
| [Historic plan of the Castle of Surat](https://commons.wikimedia.org/wiki/File:Plan_of_the_Castle_of_Surat_-_btv1b8593140k.jpg) | Bibliothèque nationale de France, public-domain plan used as spatial inspiration |
| [Gopi Talav photograph](https://commons.wikimedia.org/wiki/File:GOPI_TALAV.jpg) | Nikunjbohra, CC BY-SA 4.0, reference for railings and lakeside colours |
| [Cable Bridge Surat India](https://commons.wikimedia.org/wiki/File:Cable_Bridge_Surat_India.jpg) | Pravega, CC0 1.0, reference for the cable fans and pylons |
| [Surat heritage and visitor sites](https://surat.nic.in/places-of-interest/) | District Surat. Descriptive context for garden and lakeside scenery |
| [Open-Meteo](https://open-meteo.com/en/docs) | Optional current weather snapshot, CC BY 4.0 data. The free service is subject to its non-commercial terms |

Gujarati and Hindi text use [Noto Sans Gujarati](https://fonts.google.com/noto/specimen/Noto+Sans+Gujarati) and [Noto Sans Devanagari](https://fonts.google.com/noto/specimen/Noto+Sans+Devanagari) under SIL Open Font License 1.1. Other font attributions appear above.

Landmark structures and landscape are original interpretive models at mapped locations. The gameplay locations and prices for fuel, repairs, and indoor visits are fictional. Traffic volume, pedestrian movement, signal timing, and simulated environmental conditions are generated during play. The simulator uses no live traffic feed.
