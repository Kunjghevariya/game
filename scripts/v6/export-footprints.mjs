import {readFile,writeFile,mkdir} from "node:fs/promises";
import {dirname} from "node:path";
const output=process.argv[2]||".gis/v6/base.geojson";
const city=JSON.parse(await readFile("public/data/city.json","utf8"));
const features=[],keys=new Set();
for(const sector of city.chunks){
 const chunk=JSON.parse(await readFile(`public/data/chunks/${sector}.json`,"utf8"));
 for(const [height,seed,rings,heightSource] of chunk.b){
  const id=seed+":"+rings[0][0].join(",");
  if(keys.has(id))throw Error("Duplicate runtime building key "+id);
  keys.add(id);
  features.push({type:"Feature",id,properties:{height,heightSource,sector},geometry:{type:"Polygon",coordinates:rings.map(ring=>ring.map(([x,z])=>[city.origin[0]+x/city.scale[0],city.origin[1]-z/city.scale[1]]))}});
 }
}
if(features.length!==city.stats.buildings)throw Error("City count does not match manifest");
await mkdir(dirname(output),{recursive:true});
await writeFile(output,JSON.stringify({type:"FeatureCollection",features}));
console.log("Exported",features.length,"original building keys to",output);
