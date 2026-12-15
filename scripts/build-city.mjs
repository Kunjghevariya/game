import { readFile, writeFile, mkdir, rename, rm, stat } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { PMTiles, zxyToTileId } from "pmtiles";
import polygonClipping from "polygon-clipping";
import { resolve } from "node:path";
import { resolveRegion } from "./city-regions.mjs";

const plan=resolveRegion(process.argv.slice(2));
const {bbox,prototype}=plan;
const origin = [72.815, 21.190];
const scale = [103823.1, 110722.6];
const size = 256;
const revision = process.env.OPENFREEMAP_REVISION || "20261214_190122_pt";
const om = `https://tiles.openfreemap.org/planet/${revision}`;
const overtureRelease = process.env.OVERTURE_RELEASE || "2026-11-18.0";
const overtureURL = `https://overturemaps-extras-us-west-2.s3.amazonaws.com/tiles/${overtureRelease}/buildings.pmtiles`;
const useOverture = !process.argv.includes("--osm-only");
const gloBfpFile=process.env.GLOBFP_GEOJSON||(process.argv.includes("--globfp")?".gis/globfp-surat.geojson":undefined);
const overture = new PMTiles(overtureURL);
const cache = ".gis";
const output=resolve(plan.output);
const dir=`${output}.next-${process.pid}`;
const precision = n => Math.round(n * 10) / 10;
const world = ([lon,lat]) => [precision((lon-origin[0])*scale[0]), precision((origin[1]-lat)*scale[1])];
const bounds = [...world([bbox[0],bbox[3]]), ...world([bbox[2],bbox[1]])];
const key = (x,z) => `${Math.floor(x/size)}_${Math.floor(z/size)}`;
const chunks = new Map();
const chunk = k => {
  if (!chunks.has(k)) chunks.set(k,{r: [], b: [], w: [], p: []});
  return chunks.get(k);
};
const inBounds = ([x,z]) => x >= bounds[0] && x <= bounds[2] && z >= bounds[1] && z <= bounds[3];
const rect = (a,b,c,d) => [[[a,b],[c,b],[c,d],[a,d],[a,b]]];
const tileRect = (x,y,z) => {
  const n = 2**z;
  const lat = v => Math.atan(Math.sinh(Math.PI*(1-2*v/n)))*180/Math.PI;
  return [x/n*360-180, lat(y+1), (x+1)/n*360-180, lat(y)];
};
function tiles(z, box=bbox) {
  const n=2**z, x=l=>Math.floor((l+180)/360*n);
  const y=l=>Math.floor((1-Math.asinh(Math.tan(l*Math.PI/180))/Math.PI)/2*n);
  const result=[];
  for(let i=x(box[0]);i<=x(box[2]);i++) for(let j=y(box[3]);j<=y(box[1]);j++) result.push([z,i,j]);
  return result;
}
async function cached(name,load) {
  const path=`${cache}/${name}.pbf`;
  try { const bytes=await readFile(path); if(bytes.length)return bytes; } catch (error) { if(error.code!=="ENOENT") throw error; }
  const buffer=await load();
  if(buffer.length){
    const temporary=path+".partial";
    try {await writeFile(temporary,buffer);await rename(temporary,path);}
    catch(error){await rm(temporary,{force:true});throw error;}
  }
  return buffer;
}
async function getOsm(z,x,y) {
  return cached(`osm-${revision}-${z}-${x}-${y}`,async()=>{
    const response=await fetch(`${om}/${z}/${x}/${y}.pbf`,{signal:AbortSignal.timeout(25000)});
    if(!response.ok) throw Error(`OSM tile ${z}/${x}/${y} returned ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  });
}
async function getOvt(z,x,y) {
  return cached(`overture-${overtureRelease}-${z}-${x}-${y}`, async()=>{
    const result=await overture.getZxy(z,x,y);
    return result ? Buffer.from(result.data) : Buffer.alloc(0);
  });
}
function* features(bytes,z,x,y,names) {
  if(!bytes.length) return;
  const map=new VectorTile(new PbfReader(bytes));
  for(const name of names) {
    const layer=map.layers[name];
    if (!layer) continue;
    for(let i=0;i<layer.length;i++) {
      const f=layer.feature(i).toGeoJSON(x,y,z);
      yield [name,f.geometry,f.properties];
    }
  }
}
function clipLine(a,b,box) {
  let lo=0,hi=1;
  const dx=b[0]-a[0], dz=b[1]-a[1];
  for(const [p,q] of [[-dx,a[0]-box[0]],[dx,box[2]-a[0]],[-dz,a[1]-box[1]],[dz,box[3]-a[1]]]) {
    if(p===0) { if(q<0) return; continue; }
    const t=q/p;
    if(p<0) lo=Math.max(lo,t); else hi=Math.min(hi,t);
    if (lo>=hi) return;
  }
  return [lo,hi];
}
function polygons(g) {
  return g.type==="Polygon" ? [g.coordinates] : g.type==="MultiPolygon" ? g.coordinates : [];
}
function centroid(ring) {
  const open=ring.slice(0,-1);
  return [open.reduce((s,p)=>s+p[0],0)/open.length,open.reduce((s,p)=>s+p[1],0)/open.length];
}
function extent(ring) {
  const x=ring.map(p=>p[0]), z=ring.map(p=>p[1]);
  return [Math.min(...x),Math.min(...z),Math.max(...x),Math.max(...z)];
}
function area(ring) {
  let sum=0;
  for(let i=1;i<ring.length;i++) sum+=ring[i-1][0]*ring[i][1]-ring[i][0]*ring[i-1][1];
  return Math.abs(sum)/2;
}
function seedAt(x,z) {
  return (Math.imul(Math.round(x*11),73856093)^Math.imul(Math.round(z*11),19349663))>>>0;
}
function intersects(a,b) {
  return a[0]<b[2] && a[2]>b[0] && a[1]<b[3] && a[3]>b[1];
}
const osmBuildingGrid=new Map(), buildingKeys=new Set(), roads=[], footprints=[], placeByName=new Map();
const heightInputs=new Map();
const roadClass={motorway:[21,5],trunk:[17,5],primary:[14,4],secondary:[12,3],tertiary:[9,2],minor:[6.8,1],service:[4.4,0],track:[3.3,0],path:[1.8,-1],pedestrian:[3,-1]};
function addRoad(line,p,box) {
  const spec=roadClass[p.class];
  if(!spec || p.brunnel==="tunnel") return;
  const projected=line.map(world);
  let total=0;
  const segments=projected.slice(1).map((to,i)=>{
    const from=projected[i], start=total;
    total+=Math.hypot(to[0]-from[0],to[1]-from[1]);
    return {from,to,start,length:total-start};
  });
  const bridge=p.brunnel==="bridge";
  const elevation=t=>bridge?Math.min(5.8,Math.min(t,total-t)*0.16):0;
  for (const {from,to,start,length} of segments) {
    const clipped=clipLine(from,to,box);
    if(!clipped || length*(clipped[1]-clipped[0])<0.35) continue;
    const [lo,hi]=clipped, count=Math.ceil(length*(hi-lo)/30);
    const point=t=>[precision(from[0]+(to[0]-from[0])*t),precision(from[1]+(to[1]-from[1])*t)];
    for(let i=0;i<count;i++) {
      const t0=lo+(hi-lo)*i/count, t1=lo+(hi-lo)*(i+1)/count;
      const a=point(t0), b=point(t1);
      const direction=p.oneway===1 || p.oneway===true ? 1 : 0;
      const road=[...a,...b,spec[0]*(p.ramp?0.62:1),precision(elevation(start+t0*length)),precision(elevation(start+t1*length)),spec[1],direction];
      chunk(key((a[0]+b[0])/2,(a[1]+b[1])/2)).r.push(road);
      if(spec[1]>=0)roads.push(road);
    }
  }
}
function storeArea(type, polygon, tile) {
  const clamped=polygonClipping.intersection(polygon,tile);
  for(const rings of clamped) {
    if(area(rings[0])<4)continue;
    const [x0,z0,x1,z1]=extent(rings[0]);
    for(let x=Math.floor(x0/size);x<=Math.floor(x1/size);x++)for(let z=Math.floor(z0/size);z<=Math.floor(z1/size);z++) {
      for(const piece of polygonClipping.intersection(rings,rect(x*size,z*size,(x+1)*size,(z+1)*size))) {
        if(area(piece[0])>3) chunk(`${x}_${z}`)[type].push(piece.map(r=>r.map(p=>p.map(precision))));
      }
    }
  }
}
function gridCells(box, spacing) {
  const cells=[];
  for(let x=Math.floor(box[0]/spacing);x<=Math.floor(box[2]/spacing);x++)for(let z=Math.floor(box[1]/spacing);z<=Math.floor(box[3]/spacing);z++)cells.push(`${x}_${z}`);
  return cells;
}
function addBuilding(polygon,p,source,tileBounds) {
  const rings=polygon.map(r=>r.map(world));
  const center=centroid(rings[0]);
  if(!inBounds(center) || rings[0].length<4 || area(rings[0])<10) return;
  if(center[0]<tileBounds[0] || center[0]>=tileBounds[2] || center[1]<tileBounds[1] || center[1]>=tileBounds[3]) return;
  const box=extent(rings[0]), cells=gridCells(box,24);
  const mapped=Number(p.render_height || p.height || (Number(p.num_floors)*3.1) || 0);
  if (source===2) {
    const overlaps=new Set(cells.flatMap(k=>osmBuildingGrid.get(k)??[]));
    for(const other of overlaps) {
      const old=other.box;
      if(!intersects(box,old))continue;
      const intersection=(Math.min(box[2],old[2])-Math.max(box[0],old[0]))*(Math.min(box[3],old[3])-Math.max(box[1],old[1]));
      if(intersection/Math.min((box[2]-box[0])*(box[3]-box[1]),(old[2]-old[0])*(old[3]-old[1]))>0.55) {
        if (mapped>2 && other.entry[3]===0) {other.entry[0]=Math.min(140,precision(mapped));other.entry[3]=2;}
        return;
      }
    }
  }
  const seed=seedAt(...center);
  const id=`${Math.round(center[0])}:${Math.round(center[1])}:${Math.round(area(rings[0])/10)}`;
  if(buildingKeys.has(id))return;
  buildingKeys.add(id);
  const floorArea=area(rings[0]);
  const estimated = floorArea>900 ? 10+seed%11*2.6 : floorArea>110 ? 6+seed%8*2.8 : 3.3+seed%4*2.9;
  const entry=[precision(mapped>2 ? Math.min(140,mapped) : estimated),seed,rings,mapped>2?source:0];
  footprints.push({center,box,entry});
  chunk(key(...center)).b.push(entry);
  if(source===1) for(const k of cells) {
    if(!osmBuildingGrid.has(k)) osmBuildingGrid.set(k,[]);
    osmBuildingGrid.get(k).push({box,entry});
  }
}
function addPlace(p,coordinate) {
  const name=p.name_en || p.name_int || p.name;
  const point=world(coordinate);
  if(typeof name!=="string" || !name.trim() || !inBounds(point))return;
  const category=p.subclass||p.class||"place";
  const normalized=name.toLowerCase();
  if(placeByName.has(normalized))return;
  placeByName.set(normalized,{id:`osm-${seedAt(...point)}`,name,category,point});
}
function readOSM(tile) {
  const [z,x,y,bytes]=tile;
  const b=tileRect(x,y,z), tb=[...world([b[0],b[3]]),...world([b[2],b[1]])];
  const clip=[Math.max(tb[0],bounds[0]),Math.max(tb[1],bounds[1]),Math.min(tb[2],bounds[2]),Math.min(tb[3],bounds[3])];
  for(const [layer,g,p] of features(bytes,z,x,y,["transportation","building","water","park","landcover","poi","place","water_name"])) {
    if(layer==="transportation") {
      const lines=g.type==="LineString"?[g.coordinates]:g.type==="MultiLineString"?g.coordinates:[];
      for(const line of lines) addRoad(line,p,clip);
    } else if(layer==="building") {
      for(const polygon of polygons(g)) addBuilding(polygon,p,1,tb);
    } else if(layer==="water"||layer==="park"||layer==="landcover") {
      if(layer==="landcover" && !["garden","grass","wood","park"].includes(p.subclass||p.class)) continue;
      for(const polygon of polygons(g)) storeArea(layer==="water"?"w":"p",polygon.map(r=>r.map(world)),rect(...clip));
    } else if(g.type==="Point") addPlace(p,g.coordinates);
  }
}

function vint(n) {
  const bytes=[];
  while(n>=128) { bytes.push(n%128+128); n=Math.floor(n/128); }
  bytes.push(n);
  return Buffer.from(bytes);
}
function archive(mapTiles) {
  const rows=mapTiles.map(([z,x,y,bytes])=>({id:zxyToTileId(z,x,y),data:gzipSync(bytes)})).sort((a,b)=>a.id-b.id);
  let lastId=0,offset=0;
  const ids=rows.map(row=>{ const d=row.id-lastId; lastId=row.id; return vint(d); });
  const offsets=rows.map((row,i)=>{const v=i?0:offset+1;offset+=row.data.length;return vint(v);});
  const directory=gzipSync(Buffer.concat([vint(rows.length),...ids,...rows.map(()=>vint(1)),...rows.map(r=>vint(r.data.length)),...offsets]));
  const attribution='OpenFreeMap © OpenMapTiles · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>';
  const metadata=gzipSync(JSON.stringify({name:"Surat Open World",attribution,vector_layers:["transportation","building","park","landcover","water"].map(id=>({id,fields:{}}))}));
  const header=Buffer.alloc(127);
  header.write("PMTiles");
  header[7]=3;
  const u=(p,x)=>header.writeBigUInt64LE(BigInt(x),p);
  u(8,127);u(16,directory.length);u(24,127+directory.length);u(32,metadata.length);
  const dataStart=127+directory.length+metadata.length;
  u(40,dataStart);u(56,dataStart);u(64,offset);u(72,rows.length);u(80,rows.length);u(88,rows.length);
  header.set([1,2,2,1,11,14],96);
  bbox.forEach((value,i)=>header.writeInt32LE(Math.round(value*1e7),102+i*4));
  header[118]=14;
  origin.forEach((value,i)=>header.writeInt32LE(Math.round(value*1e7),119+i*4));
  return Buffer.concat([header,directory,metadata,...rows.map(row=>row.data)]);
}
async function inBatches(items,fn) {
  const result=[];
  for(let i=0;i<items.length;i+=6) result.push(...await Promise.all(items.slice(i,i+6).map(fn)));
  return result;
}

if(plan.dryRun){
  console.log(JSON.stringify({...plan,openFreeMapTiles:[11,12,13,14].reduce((sum,z)=>sum+tiles(z).length,0),overtureTiles:useOverture?tiles(14).length:0},null,2));
  process.exit(0);
}
const destination=await stat(output).catch(error=>{if(error.code==="ENOENT")return null;throw error;});
if(destination){
  if(!destination.isDirectory())throw Error("Output must be a city data directory");
  const previous=JSON.parse(await readFile(`${output}/city.json`,"utf8"));
  if(!Array.isArray(previous.chunks)||!Array.isArray(previous.origin))throw Error("Existing output is not a generated city extract");
}
await mkdir(cache,{recursive:true});
await mkdir(`${dir}/chunks`,{recursive:true});
const mapTiles=await inBatches([11,12,13,14].flatMap(z=>tiles(z)),async([z,x,y])=>[z,x,y,await getOsm(z,x,y)]);
console.log(`Downloaded ${mapTiles.length} OpenStreetMap-derived vector tiles`);
for(const tile of mapTiles) if(tile[0]===14) readOSM(tile);
if(useOverture) {
  const ovt=await inBatches(tiles(14),async([z,x,y])=>[z,x,y,await getOvt(z,x,y)]);
  for(const [z,x,y,bytes] of ovt) {
    const b=tileRect(x,y,z),tb=[...world([b[0],b[3]]),...world([b[2],b[1]])];
    for(const [,g,p] of features(bytes,z,x,y,["building"])) {
      if(p.is_underground)continue;
      for(const polygon of polygons(g))addBuilding(polygon,p,2,tb);
    }
  }
}
if(gloBfpFile) {
  const input=JSON.parse(await readFile(gloBfpFile,"utf8"));
  for(const f of input.features) for(const polygon of polygons(f.geometry)) {
    const raw=f.properties;
    const h=Number(raw[Object.keys(raw).find(k=>k.toLowerCase()===(process.env.GLOBFP_HEIGHT_FIELD||"height").toLowerCase())]);
    if(!Number.isFinite(h)||h<2)continue;
    const center=centroid(polygon[0].map(world));
    const k=key(...center);
    if(!heightInputs.has(k))heightInputs.set(k,[]);
    heightInputs.get(k).push({center,h,box:extent(polygon[0].map(world))});
  }
  for(const {center,box,entry} of footprints) {
    if(entry[3]!==0)continue;
    const candidates=gridCells([box[0]-8,box[1]-8,box[2]+8,box[3]+8],size)
      .flatMap(k=>heightInputs.get(k)??[]);
    const match=candidates.reduce((best,candidate)=>{
      const ext=candidate.box;
      if(!intersects(box,ext))return best;
      const overlap=(Math.min(box[2],ext[2])-Math.max(box[0],ext[0]))*(Math.min(box[3],ext[3])-Math.max(box[1],ext[1]));
      const base=(box[2]-box[0])*(box[3]-box[1]);
      const other=(ext[2]-ext[0])*(ext[3]-ext[1]);
      const score=overlap/(base+other-overlap);
      const d=Math.hypot(center[0]-candidate.center[0],center[1]-candidate.center[1]);
      if(score<.23 || d>15 || score<= (best?.score??0))return best;
      return { height:candidate.h, score };
    },null);
    if(match){entry[0]=precision(Math.min(140,match.height));entry[3]=3;}
  }
}
const spawnNear=world(plan.spawn);
const safe=roads.filter(r=>r[7]>=2 && !r[5] && !r[6] && Math.hypot(r[2]-r[0],r[3]-r[1])>12);
safe.sort((a,b)=>Math.hypot((a[0]+a[2])/2-spawnNear[0],(a[1]+a[3])/2-spawnNear[1])-Math.hypot((b[0]+b[2])/2-spawnNear[0],(b[1]+b[3])/2-spawnNear[1]));
if(!safe.length)throw Error("No suitable Surat spawn road");
const r=safe[0];
const yaw=Math.atan2(r[2]-r[0],r[3]-r[1])+(r[2]<r[0]&&r[8]===0?Math.PI:0);
const spawn=[precision((r[0]+r[2])/2+Math.cos(yaw)*r[4]*0.23),precision((r[1]+r[3])/2-Math.sin(yaw)*r[4]*0.23),yaw];
const priorities=/castle|dutch garden|gopi talav|aquarium|nehru|gandhi|lake|railway station|bridge|museum|temple|garden|park|library|chowk|tapi/i;
const landmarks=[...placeByName.values()].filter(p=>priorities.test(p.name)||["suburb","neighbourhood","town","city"].includes(p.category)).sort((a,b)=>Number(priorities.test(b.name))-Number(priorities.test(a.name))).slice(0,160);
const stats={buildings:footprints.length,roads:roads.length,elevated:roads.filter(r=>r[5]||r[6]).length,mappedHeights:footprints.filter(f=>f.entry[3]===1).length,overtureHeights:footprints.filter(f=>f.entry[3]===2).length,gloBfpHeights:footprints.filter(f=>f.entry[3]===3).length};
const manifest={origin,scale,chunkSize:size,bounds,bbox,chunks:[...chunks.keys()].sort(),spawn,landmarks,stats,revision,overtureRelease:useOverture?overtureRelease:null,prototype,region:plan.region};
await inBatches([...chunks],([k,data])=>writeFile(`${dir}/chunks/${k}.json`,JSON.stringify(data)));
await Promise.all([writeFile(`${dir}/city.json`,JSON.stringify(manifest)),writeFile(`${dir}/roads.json`,JSON.stringify(roads)),writeFile(`${dir}/surat.pmtiles`,archive(mapTiles))]);
const backup=`${output}.previous-${process.pid}`;
if(destination)await rename(output,backup);
try{
  await rename(dir,output);
}catch(error){
  if(destination)await rename(backup,output);
  throw error;
}
if(destination)await rm(backup,{recursive:true,force:true});
console.log(JSON.stringify({bounds,spawn,chunks:chunks.size,...stats},null,2));
