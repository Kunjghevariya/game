import {readFile, writeFile} from "node:fs/promises";
import {VectorTile} from "@mapbox/vector-tile";
import {PbfReader} from "pbf";
import {PMTiles} from "pmtiles";

const release = "2026-11-18.0";
const city = JSON.parse(await readFile("public/data/city.json", "utf8"));
const pilot = JSON.parse(await readFile("public/pilot/survey.json", "utf8"));
const zoom = 14;
const [west, south, east, north] = city.bbox;
const x = lon => Math.floor((lon + 180) / 360 * 2 ** zoom);
const y = lat => Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** zoom);
const archive = new PMTiles(`https://overturemaps-extras-us-west-2.s3.amazonaws.com/tiles/${release}/places.pmtiles`);
const seen = new Set(pilot.places.map(place => place.id));
const round = (value, places) => Number(value.toFixed(places));
const normalize = name => name.normalize("NFKC").toLocaleLowerCase("en-IN").replace(/[^\p{L}\p{N}]/gu, "");
const parse = (value, fallback) => typeof value === "string" ? JSON.parse(value) : value ?? fallback;
const duplicateIndex = new Map();
function hasNearbyName(candidate, save = false) {
  const key = normalize(candidate.name);
  const matches = duplicateIndex.get(key) ?? [];
  if (matches.some(place => Math.hypot(place.point[0] - candidate.point[0], place.point[1] - candidate.point[1]) < 18)) return true;
  if (save) duplicateIndex.set(key, [...matches, candidate]);
  return false;
}
for (const place of pilot.places) hasNearbyName(place, true);

const candidates = [];
for (let col = x(west); col <= x(east); col++) {
  for (let row = y(north); row <= y(south); row++) {
    const entry = await archive.getZxy(zoom, col, row);
    const layer = entry && new VectorTile(new PbfReader(new Uint8Array(entry.data))).layers.place;
    for (let i = 0; layer && i < layer.length; i++) {
      const {geometry, properties: p} = layer.feature(i).toGeoJSON(col, row, zoom);
      if (geometry.type !== "Point" || typeof p.id !== "string" || p.confidence < .65 || !Number.isFinite(p.confidence) || p.operating_status === "closed") continue;
      const id = `overture:${p.id}`;
      if (seen.has(id)) continue;
      const [lon, lat] = geometry.coordinates;
      if (lon < west || lon > east || lat < south || lat > north) continue;
      const names = parse(p.names, {}), taxonomy = parse(p.taxonomy, {}), categories = parse(p.categories, {});
      const name = names.primary ?? p["@name"], category = taxonomy.primary?.id ?? taxonomy.primary ?? categories.primary;
      const sources = parse(p.sources, []).filter(source => source.provider !== "confidence_calculation");
      if (typeof name !== "string" || !name.trim() || typeof category !== "string" || !sources.length || sources.some(source => source.license !== "CDLA-Permissive-2.0" || !source.provider)) continue;
      seen.add(id);
      const point = [round((lon - city.origin[0]) * city.scale[0], 3), round((city.origin[1] - lat) * city.scale[1], 3)];
      candidates.push({id, name, names:{en:names.common?.en, gu:names.common?.gu, hi:names.common?.hi}, category,
        coordinate:[round(lon, 8), round(lat, 8)], point, confidence:round(p.confidence, 2),
        sources:sources.map(source => ({provider:source.provider, license:source.license, date:source.update_time ?? source.version, record:source.record_id}))});
    }
  }
}
candidates.sort((a,b) => b.confidence - a.confidence || a.id.localeCompare(b.id));
const places = candidates.filter(place => !hasNearbyName(place, true));
places.sort((a,b) => a.name.localeCompare(b.name, "en-IN") || a.id.localeCompare(b.id));
const capturedAt = new Date().toLocaleDateString("sv-SE", {timeZone:"Asia/Kolkata"});
await writeFile("public/v4/businesses.json", JSON.stringify({schema:1, release, capturedAt, bbox:city.bbox, places}) + "\n");
console.log(`${places.length} additional source-backed place records, ${pilot.places.length} unchanged pilot records`);
