# Surat Open World 6.0

Drive, walk, or fly through an original browser-based recreation of Surat, Gujarat. The world starts in Nanpura and uses metre-scale geography for the Tapi River, mapped roads, flyovers, buildings, and parks. Traffic and pedestrians are simulated. The game uses simulated weather by default, with a settings action to copy current Surat conditions from Open-Meteo.

## V6 source-backed building architecture

Real Life Mode uses a revision-bound, per-sector architecture layer for recorded facade
colour and material, floor count, and roof colour/material. Existing building footprints,
height values, collision meshes, road network and vehicles are retained. Roof-shape,
recorded-height and building-part reviews do not automatically modify the geometry.
The [coverage dashboard](http://localhost:3000/coverage) distinguishes source observations
from surveyed reconstructions. See [V6 verification and update workflow](docs/building-accuracy-v6/VERIFICATION.md).

## Play locally

Use Node.js 22 or newer and a browser with WebGL 2. The checked-in Surat extract, vehicles, and sounds run locally without API keys or a hosted account.

```sh
./scripts/install.sh
npm run dev
```

Open [the local simulator](http://localhost:3000). The game starts in a Pulse GT. Select a motorcycle or another vehicle in the garage, open the map for a GPS route, or choose a city activity. Progress is saved in this browser.

| Control | Action |
| --- | --- |
| W A S D or arrows | Drive, walk, or fly |
| Space | Handbrake, jump, or ascend in the drone |
| E | Exit at low speed or enter a nearby vehicle |
| C | Cycle chase, cockpit, and cinematic cameras |
| Mouse or touch drag | Look around |
| H | Horn |
| L | Headlights |
| Z / X | Left / right indicator |
| M | City map |
| Shift | Sprint or boost the drone |
| F / Q | Toggle drone / descend |
| R | Return to the starting point |
| G | Fuel and repair services |
| P | Photo mode |
| Comma / period | Shift down / up in Manual transmission |
| Esc | Pause or close the active menu |

On a touch screen, use the directional and action buttons below the scene. Settings provides four graphics presets, English, ગુજરાતી, हिन्दी, audio, weather, time, and automatic or manual transmission. High and Ultra enable configurable contact shading and bloom on WebGL devices with floating-point render targets.

With a standard-mapped gamepad, use the left stick to steer or move, the right stick to look, the right and left triggers to accelerate and brake, A to handbrake or jump, B to enter or exit, X to switch cameras, and Y to fly. Start pauses, Back opens the map, the bumpers toggle headlights and horn, and the directional pad controls shifts, services and photo mode.

Mission rewards pay virtual credits. Stop near a fuel or repair station to spend them, or walk to Nanpura Motor Works or Dutch Garden Pavilion and press **E** at the entrance. Photo mode freezes the simulation and downloads the unadorned 3D view as a PNG.

- **Free roam** includes driving, motorcycling, walking, and drone flight.
- **Taxi shift** asks you to pick up a passenger and stop at the drop-off.
- **City courier** asks you to collect a parcel and stop at the delivery address.
- **Landmark hunt** marks a place to reach. Free roaming can also discover nearby places.
- **Checkpoint run** asks you to reach three destinations in sequence before the timer ends.

### Real Life Mode

Real Life Mode opens by default with cockpit driving, a compact instrument display, adjustable field of view and natural walking. The **Real Life Mode** toggle keeps the earlier free-roam presentation available. **Missions** opens the optional activities. The city map searches the original pilot and the expanded Overture directory. Listing provenance and browser-local corrections appear with the selected result.

The **Capture workspace** organizes approved imagery, local privacy review, footprint association and survey observations. It displays measured provider coverage and the Nanpura capture corridor. Real reconstructions require approved source material and independent checkpoints. The playable city uses its mapped footprints and procedural facades while that evidence is collected. [V4 audit](docs/photorealistic-v4/AUDIT.md) · [Capture and import guide](docs/photorealistic-v4/CAPTURE-GUIDE.md) · [Verification](docs/photorealistic-v4/VERIFICATION.md)

V5 adds `/coverage` for published imagery, terrain and field-evidence coverage. Enable **Data quality overlay** during play to compare mapped road geometry with live collision geometry. Five licensed reference recordings provide a sedan engine, horn, tyre and generic crossroads ambience. [V5 audit](docs/real-world-v5/AUDIT.md) · [Imagery inventory](docs/real-world-v5/IMAGERY-COVERAGE.md) · [Road and terrain diagnostics](docs/real-world-v5/ROAD-GEOMETRY.md) · [V5 verification](docs/real-world-v5/VERIFICATION.md)

## Repository

| Path | Contents |
| --- | --- |
| `app/` | Next.js entry points and interface styling |
| `components/` | Simulator UI, Three.js and Rapier scene, city map, traffic, and cloud backup |
| `game/` | Zustand state, keyboard input, audio, missions, GIS types, and GPS routing |
| `scripts/` | Setup, GIS extraction, procedural asset and preview generation |
| `public/data/` | City metadata, 256 m sectors, local road graph, and the Surat PMTiles archive |
| `public/models/`, `public/garage/`, `public/audio/` | Meshopt GLBs, WebP previews, and synthesized audio |
| `supabase/` | Optional save table and row-level access policies |
| `tests/` | Unit, data, and browser gameplay tests |
| `docs/` | Data attribution and R2 configuration |

The renderer streams sectors around the active player, keeps a bounded CPU cache, detaches distant Rapier colliders, and uses simplified materials and fewer props at distance. Nearby atmosphere, traffic, pedestrians, and street furniture reuse object pools and instanced meshes. Navigation loads and solves the compact road graph in a worker on the first route request, with a main-thread fallback. The minimap and city map range-read the separate PMTiles archive.

## GIS and assets

```sh
npm run gis -- --prototype  # small starter area
npm run gis                  # rebuild the expanded extract
npm run assets               # regenerate GLB models and audio
npx playwright install chromium
npm run assets:preview       # render WebP previews from the GLBs
```

The GIS build reads pinned OpenFreeMap and Overture releases. It combines OpenStreetMap-derived street, park and water geometry with Overture footprints, deduplicates overlapping buildings, and uses published heights before inferring any remaining heights. It writes a chunk manifest, independently streamed sectors, a routable road graph, and a PMTiles archive. `--osm-only` is available for an OpenStreetMap-only rebuild. Install scripts use the assets that ship with the repository.

The checked-in extract also uses 63,918 height estimates from 3D-GloBFP grid 1813. To reproduce that enrichment, stream the official grid ZIP through the Python extractor. The extractor checks the published archive checksum and keeps only records intersecting Surat.

```sh
mkdir -p .gis
curl --fail --location https://ndownloader.figshare.com/files/54094565 \
  | python3 scripts/extract-globfp.py - .gis/globfp-surat.geojson --verify-grid-1813
npm run gis -- --globfp
```

For another clipped height extract, pass `GLOBFP_GEOJSON` and set `GLOBFP_HEIGHT_FIELD` to its metre-valued height column when the column differs from `height`. The city manifest tracks each building height source. See [data and asset attribution](docs/ATTRIBUTION.md) for coverage, releases, licensing, and model limitations.

### Expansion extracts

```sh
npm run gis -- --region=vesu --dry-run
npm run gis -- --region=dumas-road --dry-run
npm run gis -- --region=diamond-bourse --osm-only
npm run gis -- --region=municipal-envelope --dry-run
```

Each region writes a separate manifest, sector directory, road graph and PMTiles archive under `.gis/regions/`. A named extract uses the same projection and sector size as the packaged city. Use `--out=PATH` to change the destination and `--bbox=west,south,east,north` for a custom rectangle. The municipal envelope is a planning rectangle and extends beyond administrative boundaries. The playable app still ships the original Surat extract. [Surat Municipal Corporation zone map](https://www.suratmunicipal.gov.in/Content/Documents/Downloads/SMC_VIKASYATRA_2026.pdf#page=169)

## Test and build

```sh
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

If Chrome is already installed, run `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`. Playwright starts the production app on port 3141. To test an already-running instance, set `PLAYWRIGHT_BASE_URL`. Start the production app interactively with `npm start`.

[Baseline audit](docs/cinematic-v2/AUDIT.md) · [Verification and performance report](docs/cinematic-v2/VERIFICATION.md)

## Hosting

Import the repository as a Next.js project in Vercel. The supplied [Vercel configuration](vercel.json) installs and builds the app, then serves the bundled map and assets.

Cloudflare R2 and Supabase are optional. When offloading V4 assets, also copy `public/pilot/` and `public/v4/` to the corresponding `pilot/` and `v4/` prefixes. Copy [.env.example](.env.example) to `.env.local` to configure them.

- **Cloudflare R2.** Upload `public/data/` to a `data/` prefix and upload `public/models/`, `public/garage/`, and `public/audio/` under the corresponding prefixes. Set `NEXT_PUBLIC_CITY_DATA_URL` to the public data-prefix URL and `NEXT_PUBLIC_ASSET_URL` to the origin or prefix containing the other three folders. Apply the [example CORS policy](docs/r2-cors.json) after setting the allowed origins. Run `node scripts/verify-assets.mjs DATA_URL ASSET_URL APP_ORIGIN` to check browser preflight, a PMTiles byte range, the ETag and public cache TTLs. [Cloudflare R2 CORS documentation](https://developers.cloudflare.com/r2/buckets/cors/)
- **Supabase.** Apply [the database schema](supabase/schema.sql) followed by [the atomic save migration](supabase/merge_progress.sql), enable anonymous Auth, and set the project URL and publishable key. Existing deployments can apply just the migration. Settings then offers **Sync progress**. The anonymous save is tied to its browser session. The wallet and individual vehicle status stay in the local save. [Supabase anonymous Auth](https://supabase.com/docs/guides/auth/auth-anonymous)

Vercel, R2, and Supabase configuration ships in the repository. The default local installation requires none of those services.

Open-Meteo uses fixed Surat coordinates and makes a request only when selected. Set `NEXT_PUBLIC_OPEN_METEO_ENABLED=false` if using a distribution that does not meet the free service terms. [Open-Meteo terms](https://open-meteo.com/en/terms)
