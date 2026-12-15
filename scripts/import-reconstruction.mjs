import { NodeIO } from "@gltf-transform/core";
import { readFile, mkdir, writeFile, copyFile, realpath, stat } from "node:fs/promises";
import { dirname, extname, resolve, join, sep } from "node:path";
import { fitControls, transformVertex, validateReplacements, validAssetPath } from "../game/reconstruction.mjs";

const input=process.argv[2];
const dry=process.argv.includes("--dry-run");
if(!input)throw new Error("Usage: node scripts/import-reconstruction.mjs project.json [--dry-run]");
const destination=process.env.SURAT_RECONSTRUCTION_OUT||"public/pilot/reconstruction";
const root=await realpath(dirname(input));
const city=JSON.parse(await readFile("public/data/city.json","utf8"));
const survey=JSON.parse(await readFile("public/pilot/survey.json","utf8"));
const {assets}=JSON.parse(await readFile(input,"utf8"));
if(!Array.isArray(assets)||assets.length>36)throw new Error("Provide up to 36 captured assets");
const valid=new Map();
const points=[[survey.bbox[0],survey.bbox[1]],[survey.bbox[2],survey.bbox[3]]].map(([x,z])=>[(x-city.origin[0])*city.scale[0],(city.origin[1]-z)*city.scale[1]]);
for(const id of city.chunks){
  const [x,z]=id.split("_").map(Number), L=city.chunkSize;
  if((x+1)*L<points[0][0]-30||x*L>points[1][0]+30||(z+1)*L<points[1][1]-30||z*L>points[0][1]+30)continue;
  const sector=JSON.parse(await readFile(`public/data/chunks/${id}.json`,"utf8"));
  for(const item of sector.b)valid.set(`${item[1]}:${item[2][0][0].join(",")}`,item);
}
validateReplacements(assets,new Set(valid.keys()));
const allowed=new Set(["CC0-1.0","CC-BY-4.0","CC-BY-SA-4.0","owned-with-permission"]);
const io=new NodeIO();
const budget={glb:34_000_000,points:24_000_000,tiles:125_000_000,splat:28_000_000};
const extensions={glb:[".glb"],points:[".ply"],tiles:[".json"],splat:[".splat",".ply",".spz",".ksplat"]};
const ids=new Set(), ready=[];

async function checked(path){
  if(!validAssetPath(path))throw new Error(`Unsafe asset path ${path}`);
  const absolute=await realpath(resolve(root,path));
  if(!absolute.startsWith(root+sep))throw new Error("Asset escapes the capture directory");
  const file=await stat(absolute);
  if(!file.isFile())throw new Error("Asset path must name a file");
  return {absolute,bytes:file.size};
}

async function independentCollider(path,transform){
  const source=await checked(path);
  if(extname(path)!==".glb"||source.bytes>4_000_000)throw new Error("Collision source must be a local simplified GLB of at most 4 MB");
  const doc=await io.read(source.absolute), vertices=[],indices=[];
  for(const node of doc.getRoot().listNodes()){
    const mesh=node.getMesh();
    if(!mesh)continue;
    const matrix=node.getWorldMatrix();
    for(const primitive of mesh.listPrimitives()){
      const position=primitive.getAttribute("POSITION")?.getArray();
      if(!position||primitive.getMode()!==4)throw new Error("Collision GLB needs nonempty triangle primitives");
      const offset=vertices.length/3;
      for(let i=0;i<position.length;i+=3){
        const [x,y,z]=position.slice(i,i+3);
        const local=[0,1,2].map(j=>matrix[j]*x+matrix[j+4]*y+matrix[j+8]*z+matrix[j+12]);
        vertices.push(...transformVertex(local,transform).map(v=>Math.round(v*1000)/1000));
      }
      const triangle=primitive.getIndices()?.getArray()??Array.from({length:position.length/3},(_,i)=>i);
      if(triangle.length%3!==0)throw new Error("Collision indices need complete triangles");
      for(const i of triangle)indices.push(offset+i);
    }
  }
  if(!indices.length||indices.length>36_000||vertices.some(v=>!Number.isFinite(v)))throw new Error("Collision mesh has invalid or excessive triangles");
  return {vertices,indices};
}

async function tilesetFiles(asset){
  const relative=new Set();
  async function include(path){
    if(relative.has(path))return;
    if(relative.size>=500)throw new Error("Too many tiles in a single pilot block");
    const file=await checked(path);
    relative.add(path);
    if(extname(path)!==".json")return;
    const json=JSON.parse(await readFile(file.absolute,"utf8"));
    if(!json.root||!json.asset?.version)throw new Error("3D Tiles require a versioned tileset.json");
    const walk=async tile=>{
      // Geographic regions use ECEF and cannot be silently interpreted as local controls.
      if(tile.boundingVolume?.region||tile.viewerRequestVolume?.region)throw new Error("Export 3D Tiles to the local Y-up frame with box or sphere volumes");
      for(const content of [tile.content,...(tile.contents??[])].filter(Boolean)){
        const name=content.uri??content.url;
        if(!validAssetPath(name))throw new Error("3D Tiles content must be local to the capture package");
        await include(join(dirname(path),name));
      }
      if(tile.implicitTiling)throw new Error("Export explicit tiles for the bounded pilot importer");
      for(const child of tile.children??[])await walk(child);
    };
    await walk(json.root);
  }
  await include(asset.file);
  return [...relative];
}

for(const asset of assets){
  if(!/^[a-z0-9][a-z0-9-]{1,48}$/.test(asset.id)||ids.has(asset.id)||!extensions[asset.type]?.includes(extname(asset.file??"")))throw new Error("Invalid model ID or format");
  ids.add(asset.id);
  if(!allowed.has(asset.source?.license)||!asset.source?.author?.trim()||!asset.source?.reference?.trim()||
    !/^\d{4}-\d{2}-\d{2}$/.test(asset.source?.capturedAt??"")||asset.source.permissionConfirmed!==true)throw new Error("Each asset needs dated author, source and redistribution permission");
  if(asset.type==="points"&&asset.footprints?.length)throw new Error("Point clouds can overlay the map and cannot replace footprints");
  const transform=fitControls(asset.controls,city);
  if(!transform.translation.every(Number.isFinite))throw new Error("Invalid aligned position");
  const files=asset.type==="tiles"?await tilesetFiles(asset):[asset.file];
  const copies=await Promise.all(files.map(async path=>[path,await checked(path)]));
  const bytes=copies.reduce((sum,[,{bytes}])=>sum+bytes,0);
  if(bytes>budget[asset.type])throw new Error(`Asset exceeds its streaming budget: ${asset.id}`);
  if(asset.footprints?.length&&!asset.collision)throw new Error("A replacement needs separate simplified physical geometry");
  const collision=asset.collision?await independentCollider(asset.collision,transform):null;
  const localCenter=asset.controls.reduce((mean,item)=>mean.map((x,i)=>x+item.local[i]/asset.controls.length),[0,0,0]);
  const aligned=transformVertex(localCenter,transform);
  const footprintKeys=asset.footprints??[];
  if(collision){
    for(let i=0;i<collision.vertices.length;i+=3){
      if(Math.hypot(collision.vertices[i]-aligned[0],collision.vertices[i+2]-aligned[2])>120)throw new Error("Collision mesh lies outside the pilot asset radius");
    }
  }
  for(const id of footprintKeys){
    const corner=valid.get(id)[2][0][0];
    if(Math.hypot(corner[0]-aligned[0],corner[1]-aligned[2])>130)throw new Error("Replacement footprint is too far from the surveyed controls");
  }
  if(!dry){
    for(const [path,{absolute}] of copies){
      const output=join(destination,asset.id,path);
      await mkdir(dirname(output),{recursive:true});await copyFile(absolute,output);
    }
    if(collision)await writeFile(join(destination,asset.id,"collision.json"),JSON.stringify(collision));
  }
  ready.push({id:asset.id,type:asset.type,url:`${asset.id}/${asset.file}`,center:[aligned[0],aligned[2]],transform,
    source:asset.source,footprints:footprintKeys,bytes,collision:collision?`${asset.id}/collision.json`:null});
}
if(!dry){
  await mkdir(destination,{recursive:true});
  await writeFile(join(destination,"manifest.json"),JSON.stringify({schema:1,assets:ready},null,2)+"\n");
}
console.log(JSON.stringify({dryRun:dry,assets:ready.map(({id,type,bytes,transform})=>({id,type,bytes,residual:transform.residual}))},null,2));
