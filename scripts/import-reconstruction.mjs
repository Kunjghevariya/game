import { createHash } from "node:crypto";
import { MeshoptDecoder } from "meshoptimizer";
import { EXTMeshoptCompression, KHRMeshQuantization, KHRMaterialsUnlit, KHRTextureTransform } from "@gltf-transform/extensions";
import { NodeIO } from "@gltf-transform/core";
import { readFile, mkdir, writeFile, copyFile, realpath, stat, rename } from "node:fs/promises";
import { dirname, extname, resolve, join, sep } from "node:path";
import { fitControls, transformVertex, validateReplacements, validAssetPath, verifyCheckpoints, bounds3, collidersAligned, opticalOverlap, validCollider } from "../game/reconstruction.mjs";

const input=process.argv[2];
const dry=process.argv.includes("--dry-run");
if(!input)throw new Error("Usage: node scripts/import-reconstruction.mjs project.json [--dry-run]");
const destination=process.env.SURAT_RECONSTRUCTION_OUT||"public/pilot/reconstruction";
const root=await realpath(dirname(input));
const city=JSON.parse(await readFile("public/data/city.json","utf8"));
const {assets}=JSON.parse(await readFile(input,"utf8"));
if(!Array.isArray(assets)||assets.length>36)throw new Error("Provide up to 36 captured assets");
const valid=new Map();
const locations=assets.flatMap(asset=>(Array.isArray(asset.controls)?asset.controls:[]).flatMap(item=>{
  if(!Array.isArray(item?.geo)||item.geo.length!==3||!item.geo.every(Number.isFinite))return [];
  return [[(item.geo[0]-city.origin[0])*city.scale[0],(city.origin[1]-item.geo[1])*city.scale[1]]];
}));
for(const id of city.chunks){
  const [x,z]=id.split("_").map(Number), L=city.chunkSize;
  if(!locations.some(([px,pz])=>px>=(x*L-170)&&px<=((x+1)*L+170)&&pz>=(z*L-170)&&pz<=((z+1)*L+170)))continue;
  const sector=JSON.parse(await readFile(`public/data/chunks/${id}.json`,"utf8"));
  for(const item of sector.b)valid.set(`${item[1]}:${item[2][0][0].join(",")}`,item);
}
validateReplacements(assets,new Set(valid.keys()));
const allowed=new Set(["CC0-1.0","CC-BY-4.0","CC-BY-SA-4.0","owned-with-permission"]);
const io=new NodeIO().registerExtensions([EXTMeshoptCompression,KHRMeshQuantization,KHRMaterialsUnlit,KHRTextureTransform])
  .registerDependencies({"meshopt.decoder":MeshoptDecoder});
await MeshoptDecoder.ready;
const budget={glb:34_000_000,points:24_000_000,tiles:125_000_000,splat:28_000_000};
const extensions={glb:[".glb"],points:[".ply"],tiles:[".json"],splat:[".splat",".ply",".spz",".ksplat"]};
const ids=new Set(), ready=[], pending=[];

async function checked(path){
  if(!validAssetPath(path))throw new Error(`Unsafe asset path ${path}`);
  const absolute=await realpath(resolve(root,path));
  if(!absolute.startsWith(root+sep))throw new Error("Asset escapes the capture directory");
  const file=await stat(absolute);
  if(!file.isFile())throw new Error("Asset path must name a file");
  return {absolute,bytes:file.size,modified:file.mtimeMs};
}

async function binaryModel(path,limit){
  const source=await checked(path);
  if(extname(path)!==".glb"||source.bytes>limit)throw new Error("Use a self-contained GLB inside its streaming budget");
  const bytes=await readFile(source.absolute);
  if(bytes.length<20||bytes.readUInt32LE(0)!==0x46546c67||bytes.readUInt32LE(4)!==2||bytes.readUInt32LE(8)!==bytes.length||bytes.readUInt32LE(16)!==0x4e4f534a||bytes.readUInt32LE(12)>bytes.length-20)throw new Error("Invalid binary glTF");
  const json=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
  if([...(json.buffers??[]),...(json.images??[])].some(item=>item.uri&&!item.uri.startsWith("data:")))throw new Error("GLB dependencies must be embedded");
  return io.readBinary(bytes);
}

async function modelMesh(path,transform,physical){
  const doc=await binaryModel(path,physical?4_000_000:budget.glb),vertices=[],indices=[];
  if(!physical&&!doc.getRoot().listMaterials().some(material=>material.getBaseColorTexture()))throw new Error("Surveyed GLB must include a facade texture");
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
      if(!physical)continue;
      const triangle=primitive.getIndices()?.getArray()??Array.from({length:position.length/3},(_,i)=>i);
      if(triangle.length%3!==0)throw new Error("Collision indices need complete triangles");
      for(const i of triangle)indices.push(offset+i);
    }
  }
  if((physical&&!validCollider({vertices,indices}))||!vertices.length||vertices.some(v=>!Number.isFinite(v)))throw new Error("Geometry has invalid or excessive triangles");
  return {vertices,indices};
}

async function tilesetFiles(asset){
  const relative=new Set();
  async function include(path){
    if(relative.has(path))return;
    if(relative.size>=500)throw new Error("Too many tiles in a single pilot block");
    const file=await checked(path);
    relative.add(path);
    if(extname(path)===".glb"){await binaryModel(path,budget.tiles);return;}
    if(extname(path)!==".json")throw new Error("Use local self-contained GLB tile content");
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
  const evidence=asset.evidence??{class:"unverified"};
  if(!["unverified","synthetic","surveyed-reconstruction","photo-verified-facade"].includes(evidence.class))throw new Error("Invalid capture evidence classification");
  const surveyed=evidence.class==="surveyed-reconstruction",photo=evidence.class==="photo-verified-facade";
  if((surveyed||photo)&&(!evidence.captureReference?.trim()||!evidence.reviewedBy?.trim()||!evidence.datum?.trim()||asset.controls.some(point=>!point.evidence?.trim())))throw new Error("Verified assets require capture, reviewer, datum and control evidence");
  const checkpoint=surveyed?verifyCheckpoints(asset.checkpoints,asset.controls,transform,city):null;
  if(photo&&asset.footprints?.length)throw new Error("A photo-verified facade can overlay the footprint without replacing its physical coverage");
  if(surveyed&&asset.footprints?.length&&asset.type!=="glb")throw new Error("Only complete surveyed GLBs replace existing footprint volumes");
  if((surveyed||photo)&&asset.type==="splat"&&evidence.scope!=="facade-only")throw new Error("Reviewed splats must be cropped to facades outside roads and dynamic traffic");
  if(!transform.translation.every(Number.isFinite))throw new Error("Invalid aligned position");
  const files=asset.type==="tiles"?await tilesetFiles(asset):[asset.file];
  const copies=await Promise.all(files.map(async path=>[path,await checked(path)]));
  const bytes=copies.reduce((sum,[,{bytes}])=>sum+bytes,0);
  if(bytes>budget[asset.type])throw new Error(`Asset exceeds its streaming budget: ${asset.id}`);
  if(asset.footprints?.length&&!asset.collision)throw new Error("A replacement needs separate simplified physical geometry");
  const collision=asset.collision?await modelMesh(asset.collision,transform,true):null;
  const visualBounds=asset.type==="glb"&&(surveyed||photo)?bounds3((await modelMesh(asset.file,transform,false)).vertices):null;
  if(asset.type==="glb"&&!visualBounds)await binaryModel(asset.file,budget.glb);
  const opticalBounds=visualBounds??evidence.worldBounds??null;
  if(opticalBounds&&(!Array.isArray(opticalBounds)||opticalBounds.length!==6||!opticalBounds.every(Number.isFinite)||[0,1,2].some(axis=>opticalBounds[axis]>opticalBounds[axis+3])))throw new Error("Invalid surveyed optical bounds");
  if(surveyed&&collision&&opticalBounds&&!collidersAligned(opticalBounds,bounds3(collision.vertices)))throw new Error("Collision and complete optical meshes exceed footprint alignment tolerance");
  if((surveyed||photo)&&!opticalBounds)throw new Error("Review and provide measured world bounds for the optical asset");
  if(opticalBounds&&ready.some(other=>other.opticalBounds&&opticalOverlap(opticalBounds,other.opticalBounds)))throw new Error("Overlapping optical capture volumes");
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
  if(opticalBounds&&[0,3].some(axis=>Math.abs(opticalBounds[axis]-aligned[0])>130)||opticalBounds&&[2,5].some(axis=>Math.abs(opticalBounds[axis]-aligned[2])>130))throw new Error("Optical bounds lie outside the local capture radius");
  if(visualBounds)for(const key of footprintKeys){
    const ring=valid.get(key)[2][0];
    const xs=ring.map(p=>p[0]),zs=ring.map(p=>p[1]);
    if(visualBounds[0]>Math.min(...xs)+2||visualBounds[3]<Math.max(...xs)-2||visualBounds[2]>Math.min(...zs)+2||visualBounds[5]<Math.max(...zs)-2)throw new Error("Replacement mesh does not cover its mapped footprint envelope");
  }
  const prefix=surveyed||photo?`${asset.id}-${createHash("sha256").update(JSON.stringify({asset,copies:copies.map(([path,file])=>[path,file.bytes,file.modified])})).digest("hex").slice(0,12)}`:asset.id;
  pending.push({prefix,copies,collision});
  ready.push({id:asset.id,type:asset.type,url:`${prefix}/${asset.file}`,center:[aligned[0],aligned[2]],transform,
    source:asset.source,footprints:footprintKeys,bytes,collision:collision?`${prefix}/collision.json`:null,evidence:{...evidence,checkpoint},opticalBounds});
}
if(!dry){
  await mkdir(destination,{recursive:true});
  for(const {prefix,copies,collision} of pending){
    for(const [path,{absolute}] of copies){
      const output=join(destination,prefix,path);
      await mkdir(dirname(output),{recursive:true});
      await copyFile(absolute,output);
    }
    if(collision)await writeFile(join(destination,prefix,"collision.json"),JSON.stringify(collision));
  }
  const next=join(destination,`.manifest-${process.pid}.json`);
  await writeFile(next,JSON.stringify({schema:1,assets:ready},null,2)+"\n");
  await rename(next,join(destination,"manifest.json"));
}
console.log(JSON.stringify({dryRun:dry,assets:ready.map(({id,type,bytes,transform})=>({id,type,bytes,residual:transform.residual}))},null,2));
