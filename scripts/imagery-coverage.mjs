import {mkdir, readFile, writeFile} from "node:fs/promises";
import {dirname} from "node:path";
import {imageryGrid, mapillaryImage, summarizeImagery} from "../game/imagery-coverage.mjs";

const city = JSON.parse(await readFile("public/data/city.json", "utf8"));
const option = name => process.argv.find(item => item.startsWith(`--${name}=`))?.slice(name.length + 3);
const bounds = option("bbox")?.split(",").map(Number) ?? city.bbox;
if (bounds.length !== 4 || !bounds.every(Number.isFinite) || bounds[0] < city.bbox[0] || bounds[1] < city.bbox[1] || bounds[2] > city.bbox[2] || bounds[3] > city.bbox[3]) throw new Error("Inventory bounds must be inside the bundled Surat extract.");
const cells = imageryGrid(bounds);
const token = process.env.MAPILLARY_ACCESS_TOKEN?.trim();
const reviews = option("reviews") ? JSON.parse(await readFile(option("reviews"), "utf8")) : {};
const output = option("out") ?? ".captures/imagery-coverage.json";
const includePositions = process.argv.includes("--include-positions");
const controls = [[21.18975,72.81225],[21.18820,72.81040],[21.19172,72.81450],[21.19830,72.80845],
  [21.20530,72.83370],[21.17438,72.81430],[21.18225,72.79425],[21.16190,72.78654],[21.16915,72.86180]];

async function request(url, credential) {
  const headers = credential ? {Authorization:`OAuth ${credential}`} : {};
  let response;
  for (let attempt = 0; attempt < 3; attempt++) {
    try { response = await fetch(url, {headers, redirect:"error", signal:AbortSignal.timeout(12000)}); }
    catch { if (attempt === 2) throw new Error("Request timed out or could not connect"); }
    if (response && response.status !== 429 && response.status < 500) break;
    if (attempt < 2) await new Promise(resolve => setTimeout(resolve, (attempt+1)*1000));
  }
  if (!response?.ok) throw new Error(`Provider HTTP ${response?.status ?? 0}`);
  const data = await response.json().catch(() => null);
  if (!data) throw new Error("Provider returned malformed JSON");
  return data;
}

async function mapillaryCell(bbox) {
  const origin = "https://graph.mapillary.com";
  const parameters = new URLSearchParams({bbox:bbox.join(","), limit:"1000",
    fields:"id,sequence,captured_at,geometry,computed_geometry,computed_compass_angle,is_pano"});
  let url = new URL(`/images?${parameters}`, origin);
  const images = new Map(), cursors = new Set();
  let status = "complete", issue = null;
  try {
    for (let page = 0; url && page < 8; page++) {
      const data = await request(url, token);
      if (!Array.isArray(data.data)) throw new Error("Image collection was missing");
      for (const item of data.data) {
        const image = mapillaryImage(item);
        if (image) images.set(image.id, image);
      }
      const paging = data.paging;
      url = null;
      if (paging?.next) {
        const next = new URL(paging.next, origin);
        if (next.origin !== origin || next.pathname !== "/images") throw new Error("Unexpected pagination endpoint");
        next.searchParams.delete("access_token");
        const key = next.search;
        if (cursors.has(key)) throw new Error("Repeated pagination cursor");
        cursors.add(key);
        url = next;
      } else if (data.data.length >= 1000) {
        status = "partial";
        issue = "Provider page was full without a continuation cursor";
      }
    }
    if (url) {status = "partial"; issue = "Page budget reached";}
  } catch (error) {
    status = images.size ? "partial" : "error";
    issue = error instanceof Error && /^(Provider|Request|Image collection|Unexpected|Repeated)/.test(error.message) ? error.message : "Inventory request failed";
  }
  return {bbox, status, issue, images:[...images.values()]};
}

async function sampleKarta([lat,lng], radius) {
  const url = new URL("https://api.kartaview.org/2.0/photo/");
  url.search = new URLSearchParams({lat,lng,radius,itemsPerPage:150,page:1}).toString();
  try {
    const data = await request(url);
    if (!Array.isArray(data.result?.data)) throw new Error("Provider photo collection was missing");
    return {lat,lng,radius, status:"sampled", pageCount:data.result.data.length};
  } catch (error) { return {lat,lng,radius,status:"error",issue:error.message,pageCount:null}; }
}

const providerCells = [];
if (token && !process.argv.includes("--kartaview-only")) {
  for (const bbox of cells) {
    const cell = await mapillaryCell(bbox);
    providerCells.push(cell);
    if (cell.issue?.match(/HTTP (401|403|429)/)) break;
  }
}
const unique = [...new Map(providerCells.flatMap(cell => cell.images.map(image => [image.id, image]))).values()];
const sampled = [];
if (!process.argv.includes("--mapillary-only")) {
  for (const point of controls) if (point[1] >= bounds[0] && point[1] <= bounds[2] && point[0] >= bounds[1] && point[0] <= bounds[3]) sampled.push(await sampleKarta(point, 500));
}
const complete = providerCells.length === cells.length && providerCells.every(cell => cell.status === "complete");
const mapillary = {status:complete ? "complete" : providerCells.length ? "partial" : token ? "not-requested" : "credential-required",
  licence:"CC-BY-SA", requestedCells:cells.length, cells:providerCells.map(({images,...cell}) => ({...cell,count:images.length})),
  summary:providerCells.length && (complete || unique.length) ? summarizeImagery(unique, reviews) : null,
  ...(includePositions && unique.length ? {positions:unique} : {})};
const positiveControl = sampled.length ? await sampleKarta([40.758,-73.9855],500) : null;
const catalogue = JSON.parse(await readFile("public/pilot/reconstruction/manifest.json", "utf8"));
const surveyed = catalogue.assets.filter(asset => asset.evidence?.class === "surveyed-reconstruction" && asset.evidence.checkpoint);
const photographed = catalogue.assets.filter(asset => asset.evidence?.class === "photo-verified-facade");
const signage=JSON.parse(await readFile("public/v4/storefronts/manifest.json","utf8"));
const evidenceCount = new Set([...surveyed,...photographed].map(asset => asset.evidence.captureReference)).size;
const report = {schema:1, observedAt:new Date().toISOString(), bounds, mapillary,
  kartaview:{status:sampled.length ? "sampled" : "not-requested", licence:"CC-BY-SA-4.0", samples:sampled, positiveControl},
  approvedCaptureSets:evidenceCount, surveyedReconstructions:new Set(surveyed.flatMap(asset=>asset.footprints)).size, photoVerifiedFacades:photographed.length, verifiedStorefronts:signage.storefronts.length,
  corridor:{id:"nanpura-957735761",status:surveyed.some(asset=>asset.id==="nanpura-957735761")?"surveyed":"blocked",requires:["Approved overlapping images", "Measured controls", "Independent checkpoints"]}};
await mkdir(dirname(output),{recursive:true});
await writeFile(output,JSON.stringify(report,null,2)+"\n");
console.log(`Mapillary ${mapillary.status}. ${sampled.length} KartaView samples. Wrote ${output}.`);
if (process.argv.includes("--mapillary-only") && !complete) process.exitCode = 1;
