import {readFile, writeFile} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import {distanceMeters} from "../game/imagery-coverage.mjs";

const source = process.argv[2] ?? ".gis/pilot/osm-map.xml";
const city = JSON.parse(await readFile("public/data/city.json","utf8"));
const features = JSON.parse(execFileSync("python3",["scripts/pilot-osm.py",source],{maxBuffer:8_000_000}));
const way = features.find(item => item.id === "osm:way/957735761" && item.type === "LineString");
if (!way || way.tags.tunnel || way.tags.bridge) throw new Error("The mapped at-grade Nanpura corridor was not found in the snapshot.");
const line = way.coordinates;
const bbox = [Math.min(...line.map(p => p[0]))-.00032,Math.min(...line.map(p => p[1]))-.00032,
  Math.max(...line.map(p => p[0]))+.00032,Math.max(...line.map(p => p[1]))+.00032].map(n => Number(n.toFixed(7)));
const toWorld = ([lon,lat]) => [(lon-city.origin[0])*city.scale[0],(city.origin[1]-lat)*city.scale[1]];
const toGeo = ([x,z]) => [city.origin[0]+x/city.scale[0],city.origin[1]-z/city.scale[1]].map(v => Number(v.toFixed(7)));
const [left,bottom] = toWorld(bbox.slice(0,2)), [right,top] = toWorld(bbox.slice(2));
const nearby = [];
for (const id of city.chunks) {
  const [x,z] = id.split("_").map(Number), side = city.chunkSize;
  if ((x+1)*side<left-40||x*side>right+40||(z+1)*side<top-40||z*side>bottom+40) continue;
  const sector = JSON.parse(await readFile(`public/data/chunks/${id}.json`,"utf8"));
  for (const [height,seed,rings,heightSource] of sector.b) {
    const ring = rings[0];
    const ranges = [Math.min(...ring.map(p=>p[0])),Math.min(...ring.map(p=>p[1])),Math.max(...ring.map(p=>p[0])),Math.max(...ring.map(p=>p[1]))];
    if (ranges[0]>right||ranges[2]<left||ranges[1]>bottom||ranges[3]<top) continue;
    nearby.push({key:`${seed}:${ring[0].join(",")}`, center:toGeo([(ranges[0]+ranges[2])/2,(ranges[1]+ranges[3])/2]),
      outline:ring.map(toGeo), height, heightSource});
  }
}
const byKey = new Map(nearby.map(footprint => [footprint.key,footprint]));
const metres = Math.round(line.slice(1).reduce((sum,p,i) => sum+distanceMeters(line[i],p),0));
await writeFile("public/v4/corridor.json", JSON.stringify({schema:1,id:"nanpura-957735761",name:"Nanpura pilot",bbox,line,metres,
  source:{record:"https://www.openstreetmap.org/way/957735761",date:way.updatedAt,licence:"ODbL-1.0"},
  footprints:[...byKey.values()], status:"Awaiting approved captures and independent checkpoints"})+"\n");
console.log(`Nanpura corridor: ${metres} m; ${byKey.size} intersecting footprint bounds`);
