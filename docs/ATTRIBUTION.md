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

## Real Life pilot snapshot

The pilot's [survey file](../public/pilot/survey.json) keeps source provider, revision or record date, and licence on individual records. OpenStreetMap data came from the public map API for 72.80925–72.81525° E and 21.18705–21.19245° N, retrieved on 15 December 2026. It is available under ODbL 1.0. The added layer includes named amenities, road tags, trees and building metadata. The source export's SHA-256 is embedded in the compiled survey. [OpenStreetMap data licence](https://www.openstreetmap.org/copyright)

Overture Places records are from release `2026-11-18.0`, with record-level source metadata for entries accepted under CDLA-Permissive-2.0. Overture Transportation and Building Part records from the same release retain their ODbL source information. Geographic joins to the original footprint are local inferences. Dataset confidence provides a source score, and places in the pilot await field confirmation. [Overture attribution](https://docs.overturemaps.org/attribution/) · [CDLA-Permissive-2.0](https://cdla.dev/permissive-2-0/)

The new cockpit components, mirror shaders, spatial effects, radio loop, synthesized steps and river or market ambience are original simulator assets. The traffic and radio sounds represent the simulation.

Independently licensed photographs were used for comparison. The river panorama by Ravi Kukadia is CC BY-SA 3.0, the Nanpura skyline photo by Rahul Bhadane is CC BY-SA 4.0, and Nikunjbohra's Gopi Talav image is CC BY-SA 4.0. These references remain externally linked. The pilot includes no reconstructed street facades or photographic facade textures. [Tapi panorama](https://commons.wikimedia.org/wiki/File:Tapi_paramoma_3.jpg) · [Nanpura skyline](https://commons.wikimedia.org/wiki/File:Skyline_of_Surat_,Nanpura_area.jpg) · [Gopi Talav](https://commons.wikimedia.org/wiki/File:GOPI_TALAV.jpg)

The optional renderer adapters use [3D Tiles Renderer](https://github.com/NASA-AMMOS/3DTilesRendererJS) under Apache-2.0 and [Spark](https://github.com/sparkjsdev/spark) under MIT. Each capture imported separately retains its own rights and attribution in the reconstruction catalogue. See [the capture workflow](real-life-v3/CAPTURE.md).

## V4 licensed source inventory

The expanded directory contains 10,519 additional public place records from the Overture `2026-11-18.0` Places theme. The build keeps provider attribution and filters records with source licences other than CDLA-Permissive-2.0. It retains source names, names in English, Gujarati and Hindi when supplied, and tile coordinates. Existing pilot records have priority when a same-name result is near one of them. Field-confirmed shop entrances and photo-verified signs remain at zero. [Overture attribution](https://docs.overturemaps.org/attribution/) · [CDLA-Permissive-2.0](https://cdla.dev/permissive-2-0/)

The capture corridor comes from OpenStreetMap way 957735761 under ODbL 1.0. It contains locally projected footprint records from the bundled city. The KartaView inventory stores counts and sample areas only. Mapillary coverage requires the user's API credential. The checked-in runtime catalogue has zero licensed capture assets and zero approved recorded audio takes. [Corridor source](https://www.openstreetmap.org/way/957735761) · [KartaView terms](https://kartaview.org/terms) · [Mapillary imagery licence](https://help.mapillary.com/hc/en-us/articles/115001770409-CC-BY-SA-license-for-open-data)

The revised compact sedan, step-through scooter, auto-rickshaw, city bus, SUV, sport car and motorcycle are original procedural assets. Manufacturer material informed general vehicle class dimensions and gear counts. The models use fictional branding and game-calibrated braking, suspension and power. [Maruti Suzuki sedan specification](https://www.marutisuzuki.com/content/dam/msil/arena/in/en/assets/cars/dzire/documents/Arena-Dzire-Brochure.pdf#page=5) · [Maruti Suzuki six-speed SUV transmission](https://www.marutisuzuki.com/corporate/technology/automatic/brezza) · [Bajaj three-wheeler transmission](https://www.bajajauto.com/three-wheelers/re)

The Capture workspace uses [exifr](https://github.com/MikeKovarik/exifr) under MIT for local EXIF date reads. No original photos are required to start the simulator.


## V6 architectural attributes

V6 uses the bundled V5 footprint geometry plus the ODbL-licensed, pinned
Overture Buildings release `2026-11-18.0` and an OpenStreetMap Nanpura extract
retrieved 2026-12-16. The 25 bounded z14 tile requests include the `building`
and `building_part` layers; no city geometry or physical heights were replaced.
© OpenStreetMap contributors; Overture Maps Foundation; Microsoft ML Buildings;
Google Open Buildings (sources as enumerated in the Overture distribution).
All observed provider records in this extract specify ODbL-1.0.
[OpenStreetMap attribution](https://www.openstreetmap.org/copyright) ·
[Overture attribution](https://docs.overturemaps.org/attribution/) ·
[Revision-bound source inventory](../public/v6/manifest.json).
The derived architectural sidecars and geometry review are distributed under ODbL 1.0.
The enriched appearance is not a surveyed reconstruction or a photographic facade.
