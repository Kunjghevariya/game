# Surat Open World

Drive, walk, or fly through an original browser-based recreation of Surat, Gujarat. The world starts in Nanpura and uses metre-scale geography for the Tapi River, mapped roads, flyovers, buildings, and parks. Traffic, pedestrians, and weather are simulated.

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
| Esc | Pause |

On a touch screen, use the directional and action buttons below the scene. Settings provides Low, Medium, High, and Ultra graphics presets, audio volume, weather, time, and the automatic day and night cycle.

- **Free roam** includes driving, motorcycling, walking, and drone flight.
- **Taxi shift** asks you to pick up a passenger and stop at the drop-off.
- **City courier** asks you to collect a parcel and stop at the delivery address.
- **Landmark hunt** marks a place to reach. Free roaming can also discover nearby places.
- **Checkpoint run** asks you to reach three destinations in sequence before the timer ends.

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

The renderer streams sectors around the active player, keeps a bounded CPU cache, detaches distant Rapier colliders, and uses simplified materials and fewer props at distance. Nearby atmosphere, traffic, pedestrians, and street furniture reuse object pools and instanced meshes. Navigation loads the compact road graph on the first route request. The minimap and city map range-read the separate PMTiles archive.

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

## Test and build

```sh
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

If Chrome is already installed, run `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`. Playwright starts the production app on port 3141. To test an already-running instance, set `PLAYWRIGHT_BASE_URL`. Start the production app interactively with `npm start`.

## Hosting

Import the repository as a Next.js project in Vercel. The supplied [Vercel configuration](vercel.json) installs and builds the app, then serves the bundled map and assets.

Cloudflare R2 and Supabase are optional. Copy [.env.example](.env.example) to `.env.local` to configure them.

- **Cloudflare R2.** Upload `public/data/` to a `data/` prefix and upload `public/models/`, `public/garage/`, and `public/audio/` under the corresponding prefixes. Set `NEXT_PUBLIC_CITY_DATA_URL` to the public data-prefix URL and `NEXT_PUBLIC_ASSET_URL` to the origin or prefix containing the other three folders. Apply the [example CORS policy](docs/r2-cors.json) after setting the allowed origins. Confirm that a browser-origin request with `Range: bytes=0-126` receives HTTP 206 and a usable `Content-Range` header. [Cloudflare R2 CORS documentation](https://developers.cloudflare.com/r2/buckets/cors/)
- **Supabase.** Apply [the database schema](supabase/schema.sql), enable anonymous Auth, and set the project URL and publishable key. Settings then offers **Sync progress**. The anonymous save is tied to its browser session. [Supabase anonymous Auth](https://supabase.com/docs/guides/auth/auth-anonymous)

Vercel, R2, and Supabase configuration ships in the repository. The default local installation requires none of those services.
