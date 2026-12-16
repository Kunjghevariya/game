// Retrieve bounded vector tile ranges only. No full archive download.
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {mkdir,readFile,writeFile,rm} from "node:fs/promises";
import {join} from "node:path";
import {PMTiles} from "pmtiles";
import {VectorTile} from "@mapbox/vector-tile";
import {PbfReader} from "pbf";
const exec=promisify(execFile);
const args=Object.fromEntries(process.argv.slice(2).map(v=>{const i=v.indexOf("=");return [v.slice(2,i),v.slice(i+1)]}));
const release=args.release||"2026-11-18.0";
if(!/^\d{4}-\d{2}-\d{2}\.\d+$/.test(release))throw Error("Invalid pinned Overture release");
const city=JSON.parse(await readFile("public/data/city.json","utf8"));
const bbox=args.bbox?args.bbox.split(",").map(Number):city.bbox;
if(bbox.length!==4||!bbox.every(Number.isFinite)||bbox[0]<city.bbox[0]||bbox[1]<city.bbox[1]||bbox[2]>city.bbox[2]||bbox[3]>city.bbox[3]||bbox[0]>=bbox[2]||bbox[1]>=bbox[3])throw Error("Bounding box must be within bundled city");
const url=`https://overturemaps-extras-us-west-2.s3.amazonaws.com/tiles/${release}/buildings.pmtiles`;
const cache=`.gis/v6/overture-${release}`;
await mkdir(cache,{recursive:true});
let etag; const inflight=new Map();
class CurlSource {
 getKey(){return url}
 async getBytes(offset,length){
  const key=`${offset}-${length}`;
  if(inflight.has(key))return inflight.get(key);
  const promise=(async()=>{
   const file=join(cache,key),meta=file+".headers";
   let data,headers;
   try{[data,headers]=await Promise.all([readFile(file),readFile(meta,"utf8")]);}catch{
    const tmp=file+".tmp",tm=meta+".tmp";
    try{
     await exec("curl",["--fail","--silent","--show-error","--location","--max-time","35","--retry","2","--retry-delay","2","--retry-max-time","60","--range",`${offset}-${offset+length-1}`,"--dump-header",tm,"--output",tmp,url]);
     [data,headers]=await Promise.all([readFile(tmp),readFile(tm,"utf8")]);
    }finally{await Promise.all([rm(tmp,{force:true}),rm(tm,{force:true})]);}
   }
   const range=[...headers.matchAll(/^content-range:\s*bytes (\d+)-(\d+)\/(\d+)/gim)].at(-1);
   const actualEtag=[...headers.matchAll(/^etag:\s*(.+?)\r?$/gim)].at(-1)?.[1]?.trim();
   if(!range||Number(range[1])!==offset||Number(range[2])-offset+1!==data.length||data.length!==length)throw Error("Unexpected PMTiles byte range "+key);
   if(etag&&actualEtag!==etag)throw Error("PMTiles ETag changed");
   etag=actualEtag;
   await Promise.all([writeFile(file,data),writeFile(meta,headers)]);
   return {data:data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),etag:actualEtag};
  })();
  inflight.set(key,promise);
  try{return await promise;}finally{inflight.delete(key);}
 }
}
const archive=new PMTiles(new CurlSource());
const z=14;
const x=lon=>Math.floor((lon+180)/360*2**z);
const y=lat=>Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*2**z);
const tiles=[];
for(let i=x(bbox[0]);i<=x(bbox[2]);i++)for(let j=y(bbox[3]);j<=y(bbox[1]);j++)tiles.push([i,j]);
const fields=["id","sources","height","min_height","num_floors","min_floor","has_parts","is_underground","facade_color","facade_material","roof_material","roof_shape","roof_direction","roof_orientation","roof_color","roof_height","building_id","class","subtype"];
let count=0;const failed=[];
const features=[];
for(let base=0;base<tiles.length;base+=2){
 await Promise.all(tiles.slice(base,base+2).map(async([i,j])=>{
 try{
  const data=await archive.getZxy(z,i,j);
  if(!data){console.log("Empty tile",i,j);count++;return;}
  const tile=new VectorTile(new PbfReader(new Uint8Array(data.data)));
  for(const layer of ["building","building_part"]){
   const l=tile.layers[layer];if(!l)continue;
   for(let k=0;k<l.length;k++){
    const f=l.feature(k).toGeoJSON(i,j,z),p=f.properties;
    if(typeof p.id!=="string"||p.is_underground||!["Polygon","MultiPolygon"].includes(f.geometry.type))continue;
    const selected=Object.fromEntries(fields.filter(key=>p[key]!=null).map(key=>[key,p[key]]));
    if(typeof selected.sources==="string"){try{selected.sources=JSON.parse(selected.sources)}catch{/* retain exact data */}}
    features.push({...f,id:p.id,properties:{...selected,layer,tile:[i,j]}});
   }
  }
  count++;console.log("Tile",i,j,"done",count,"of",tiles.length,"features",features.length);
 }catch(error){failed.push([i,j,String(error).slice(0,500)]);console.warn("Tile failed",i,j,String(error).slice(0,180));}
 }));
}
const out=args.out||`${cache}/tiles.geojson`;
await writeFile(out,JSON.stringify({type:"FeatureCollection",features}));
await writeFile(out+".provenance.json",JSON.stringify({release,url,etag,bbox,z,tiles:tiles.length,successfulTiles:count,failedTiles:failed,features:features.length,retrievedOn:new Date().toISOString().slice(0,10)},null,2));
console.log("Wrote",out,features.length,"failed tiles",failed.length);
if(failed.length)process.exitCode=2;
