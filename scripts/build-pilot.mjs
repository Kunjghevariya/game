import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {mkdir, readFile, writeFile} from "node:fs/promises";
import {dirname} from "node:path";
import {VectorTile} from "@mapbox/vector-tile";
import {PbfReader} from "pbf";
import {PMTiles} from "pmtiles";

const release="2026-11-18.0";
const box=[72.80925,21.18705,72.81525,21.19245];
const isInside=([x,y])=>x>=box[0]&&x<=box[2]&&y>=box[1]&&y<=box[3];
const get=name=>process.argv.find(value=>value.startsWith(`--${name}=`))?.slice(name.length+3);
const raw=get("osm")||".gis/pilot/osm-map.xml";
const output=get("out")||"public/pilot/survey.json";
const capturedAt=get("captured")||new Date().toISOString().slice(0,10);
if(!/^\d{4}-\d{2}-\d{2}$/.test(capturedAt))throw new Error("Use a YYYY-MM-DD capture date");
const sourceURL=`https://api.openstreetmap.org/api/0.6/map?bbox=${box.join(",")}`;
const base=`https://overturemaps-extras-us-west-2.s3.amazonaws.com/tiles/${release}`;
const city=JSON.parse(await readFile("public/data/city.json","utf8"));
const world=([lon,lat])=>[(lon-city.origin[0])*city.scale[0],(city.origin[1]-lat)*city.scale[1]];
const ringContains=([x,y],ring)=>{
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const [a,b]=ring[i],[c,d]=ring[j];
    if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside;
  }
  return inside;
};
const contains=(point,rings)=>ringContains(point,rings[0])&&!rings.slice(1).some(r=>ringContains(point,r));
const bounds=ring=>ring.reduce(([l,b,r,t],[x,y])=>[Math.min(l,x),Math.min(b,y),Math.max(r,x),Math.max(t,y)],[Infinity,Infinity,-Infinity,-Infinity]);
const overlaps=(a,b)=>a[0]<=b[2]&&a[2]>=b[0]&&a[1]<=b[3]&&a[3]>=b[1];
const boxWorld=bounds([world(box.slice(0,2)),world(box.slice(2))]);
const area=ring=>Math.abs(ring.reduce((sum,[x,z],i)=>sum+x*ring[(i+1)%ring.length][1]-z*ring[(i+1)%ring.length][0],0)/2);
const center=ring=>{
  const shape=ring.slice(0,-1);
  let x=0,z=0,scale=0;
  for(let i=0;i<shape.length;i++){
    const a=shape[i],b=shape[(i+1)%shape.length],d=a[0]*b[1]-b[0]*a[1];
    x+=(a[0]+b[0])*d;z+=(a[1]+b[1])*d;scale+=d;
  }
  return scale?[x/(3*scale),z/(3*scale)]:shape[0];
};
const chunks=await Promise.all(city.chunks.filter(id=>{
  const [x,z]=id.split("_").map(Number), size=city.chunkSize;
  return overlaps([x*size,z*size,(x+1)*size,(z+1)*size],boxWorld.map((v,i)=>v+(i<2?-25:25)));
}).map(async id=>JSON.parse(await readFile(`public/data/chunks/${id}.json`,"utf8"))));
const built=chunks.flatMap(chunk=>chunk.b).map(([height,seed,rings,source])=>({
  height,rings,source,box:bounds(rings[0]),area:area(rings[0]),key:`${seed}:${rings[0][0].join(",")}`,
})).filter(building=>overlaps(building.box,boxWorld));
const matched=point=>built.filter(b=>overlaps(b.box,[...point,...point])&&contains(point,b.rings))
  .sort((a,b)=>a.area-b.area)[0];
function frontage(point,building){
  let result, shortest=Infinity;
  for(let i=1;i<building.rings[0].length;i++){
    const a=building.rings[0][i-1], b=building.rings[0][i];
    const x=b[0]-a[0], z=b[1]-a[1], len=Math.hypot(x,z);
    if(len<1.4)continue;
    const t=Math.max(.2,Math.min(.8,((point[0]-a[0])*x+(point[1]-a[1])*z)/(len*len)));
    const at=[a[0]+x*t,a[1]+z*t], distance=Math.hypot(point[0]-at[0],point[1]-at[1]);
    if(distance>=shortest)continue;
    const normal=[z/len,-x/len];
    if(contains([at[0]+normal[0]*.24,at[1]+normal[1]*.24],building.rings)){normal[0]*=-1;normal[1]*=-1;}
    shortest=distance;result={point:at.map(x=>Number(x.toFixed(2))),yaw:Math.atan2(normal[0],normal[1]),width:Math.min(5.4,len*.53)};
  }
  return result;
}
const lower=name=>name.toLocaleLowerCase("en-IN").normalize("NFKC").replace(/[^\p{L}\p{N}]/gu,"");
const parse=(value,fallback)=>{try{return typeof value==="string"?JSON.parse(value):value??fallback;}catch{return fallback;}};
const sources=value=>parse(value,[]).filter(s=>s.license&&s.provider).map(s=>({
  provider:s.provider, license:s.license, date:s.update_time??s.version, record:s.record_id, confidence:s.confidence,
}));
const coord=(x,y)=>[Number(x.toFixed(7)),Number(y.toFixed(7))];
const toLocal=arr=>arr.map(world).map(([x,z])=>coord(x,z));
const osmSha256=createHash("sha256").update(await readFile(raw)).digest("hex");
const osm=JSON.parse(execFileSync("python3",["scripts/pilot-osm.py",raw],{maxBuffer:8_000_000}));
const places=[], details=[], roofs=new Map(), entrances=[];
function addPlace(entry){
  const location=world(entry.coordinate);
  const building=matched(location);
  const existing=places.find(p=>lower(p.name)===lower(entry.name)&&Math.hypot(p.point[0]-location[0],p.point[1]-location[1])<31);
  if(existing){
    existing.sources.push(...entry.sources);
    return;
  }
  const floor=entry.floor??null;
  places.push({...entry,point:coord(...location),building:building?.key??null,floor,facade:building&&(floor===null||floor==="0")?frontage(location,building):null});
}
const publicAmenity=/^(restaurant|cafe|fast_food|hospital|clinic|school|college|university|pharmacy|marketplace|bank|fuel|library|police|post_office|place_of_worship|ice_cream|pub|bar|cinema|townhall|dentist|parking)$/;
for(const item of osm){
  const tags=item.tags;
  const src=[{provider:"OpenStreetMap",license:"ODbL-1.0",date:item.updatedAt,record:item.id.slice(4)}];
  const coordinate=item.type==="Point"?item.coordinates:item.type==="Polygon"?center(item.coordinates[0]):item.coordinates[Math.floor(item.coordinates.length/2)];
  if(!isInside(coordinate))continue;
  const names={en:tags["name:en"],gu:tags["name:gu"],hi:tags["name:hi"]};
  const name=tags.name||names.en;
  const category=tags.shop||(publicAmenity.test(tags.amenity||"")?tags.amenity:null)||tags.healthcare||tags.office||(tags.tourism==="hotel"?"hotel":null);
  if(name&&category)addPlace({id:item.id,name,names,category,coordinate:coord(...coordinate),evidence:"mapped",floor:tags.level,confidence:null,sources:src});
  if(tags.entrance&&item.type==="Point")entrances.push({id:item.id,point:coord(...world(coordinate)),type:tags.entrance,level:tags.level??null,sources:src});
  const relevant=tags.highway||tags.barrier||tags.natural==="tree"||tags.power||tags["building:part"]||tags.amenity==="parking";
  if(relevant)details.push({id:item.id,type:item.type,geometry:item.type==="Point"?coord(...world(coordinate)):
    item.type==="Polygon"?item.coordinates.map(toLocal):toLocal(item.coordinates),tags,sources:src});
  if(tags.building&&item.type==="Polygon"){
    const rings=item.coordinates.map(toLocal), hit=matched(center(rings[0]));
    if(hit&&Math.abs(hit.area-area(rings[0]))<=hit.area*.28&&contains(center(hit.rings[0]),rings)){
      roofs.set(hit.key,{key:hit.key,roof:tags["roof:shape"]??null,roofHeight:tags["roof:height"]??null,
        roofAngle:tags["roof:angle"]??null,roofOrientation:tags["roof:orientation"]??null,material:tags["building:material"]??null,levels:tags["building:levels"]??null,sources:src});
    }
  }
}
const x=(lon,z)=>Math.floor((lon+180)/360*2**z);
const y=(lat,z)=>Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*2**z);
const zoom=14;
async function tiles(theme,layers){
  const archive=new PMTiles(`${base}/${theme}.pmtiles`);
  const result=[];
  for(let i=x(box[0],zoom);i<=x(box[2],zoom);i++)for(let j=y(box[3],zoom);j<=y(box[1],zoom);j++){
    const bytes=await archive.getZxy(zoom,i,j);
    if(!bytes)continue;
    const map=new VectorTile(new PbfReader(new Uint8Array(bytes.data)));
    for(const layer of layers){
      const tile=map.layers[layer];
      if(!tile)continue;
      for(let f=0;f<tile.length;f++)result.push([layer,tile.feature(f).toGeoJSON(i,j,zoom)]);
    }
  }
  return result;
}
if(!process.argv.includes("--osm-only")){
  for(const [,feature] of await tiles("places",["place"])){
    const props=feature.properties, coordinate=feature.geometry.coordinates;
    if(feature.geometry.type!=="Point"||!isInside(coordinate)||!props.id||!(props.confidence>=.65))continue;
    const name=parse(props.names,{}), taxonomy=parse(props.taxonomy,{}), categories=parse(props.categories,{});
    const category=taxonomy.primary?.id||taxonomy.primary||categories.primary;
    const label=name.primary??props["@name"];
    const src=sources(props.sources).filter(source=>source.provider!=="confidence_calculation");
    if(typeof label!=="string"||typeof category!=="string"||!src.length||src.some(s=>s.license!=="CDLA-Permissive-2.0")||props.operating_status==="closed")continue;
    const locale=name.common??{};
    if(new Set(places.map(p=>p.id)).has(`overture:${props.id}`))continue;
    addPlace({id:`overture:${props.id}`,name:label,names:{en:locale.en,gu:locale.gu,hi:locale.hi},category,
      coordinate:coord(...coordinate),evidence:"directory",confidence:Math.round(props.confidence*100)/100,sources:src,release});
  }
  const seen=new Set();
  for(const [layer,feature] of await tiles("buildings",["building_part"])){
    const props=feature.properties, geometry=feature.geometry, src=sources(props.sources);
    if(!props.id||!src.length||seen.has(props.id))continue;
    for(const polygon of geometry.type==="MultiPolygon"?geometry.coordinates:geometry.type==="Polygon"?[geometry.coordinates]:[]){
      if(!isInside(center(polygon[0])))continue;
      const local=polygon.map(toLocal), building=matched(center(local[0]));
      details.push({id:`overture:${props.id}`,type:"Polygon",geometry:local,building:building?.key??null,
        tags:{kind:layer,height:props.height??null,minHeight:props.min_height??null,roof:props.roof_shape??null},sources:src,release});
      seen.add(props.id);
    }
  }
  for(const [,feature] of await tiles("transportation",["segment"])){
    const props=feature.properties, geometry=feature.geometry, src=sources(props.sources);
    const tags={subtype:props.subtype,class:props.class,lanes:parse(props.lanes,null),flags:parse(props.road_flags,null),
      level:parse(props.level_rules,null),surface:parse(props.road_surface,null)};
    if(!props.id||!src.length||geometry.type!=="LineString"||!geometry.coordinates.some(isInside)||seen.has(props.id))continue;
    details.push({id:`overture:${props.id}`,type:"LineString",geometry:toLocal(geometry.coordinates),tags,sources:src,release});
    seen.add(props.id);
  }
}
for(const place of places){
  if(!place.building||place.floor===null)continue;
  place.entrance=entrances.filter(e=>e.level===place.floor&&Math.hypot(e.point[0]-place.point[0],e.point[1]-place.point[1])<=10).map(e=>e.id);
}
const counts={footprints:built.length,heightEstimates:built.filter(b=>b.source===0).length,sourceMatchedHeights:built.filter(b=>b.source!==0).length,
  taggedBuildingMetadata:roofs.size,buildingsWithFacadeImagery:0,reconstructedBuildings:0,missingImagery:built.length,
  mappedBusinesses:places.filter(p=>p.evidence==="mapped").length,directoryBusinesses:places.filter(p=>p.evidence==="directory").length,
  fieldVerifiedBusinesses:0,buildingLinkedBusinesses:places.filter(p=>p.building).length,
  missingBusinessEntranceData:places.filter(p=>!p.entrance?.length).length,entrances:entrances.length,streetFeatures:details.length};
const payload={schema:1,coverage:"Nanpura and Dutch Garden pilot",capturedAt,overtureRelease:process.argv.includes("--osm-only")?null:release,
  bbox:box,sourceURL,osmSha256,counts,places,details,entrances,buildings:[...roofs.values()]};
await mkdir(dirname(output),{recursive:true});
await writeFile(output,JSON.stringify(payload)+"\n");
console.log(JSON.stringify(counts,null,2));
