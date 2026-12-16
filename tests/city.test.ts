import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { FileSource, PMTiles } from "pmtiles";
import { chunkAt, insidePolygon, toLonLat, toWorld, type City, type Chunk, type Road } from "../game/geo";
import { createMission, distance, landmarksFor, RoadNetwork } from "../game/navigation";
import { vehicles } from "../game/store";

const city = JSON.parse(await readFile("public/data/city.json","utf8")) as City;

test("Surat local coordinates round-trip and retain metre scale",()=>{
  const position=toWorld([72.824,21.195],city);
  assert.ok(position[0]>900&&position[0]<970);
  assert.ok(position[1]<-540&&position[1]>-570);
  assert.deepEqual(toLonLat(position,city),[72.824,21.195]);
  assert.deepEqual(toLonLat([0,0],city),city.origin);
});

test("water containment handles polygon holes and negative chunk coordinates",()=>{
  const polygon:[number,number][][]=[[[0,0],[20,0],[20,20],[0,20],[0,0]],[[5,5],[6,5],[6,6],[5,6],[5,5]]];
  assert.ok(insidePolygon(3,4,polygon));
  assert.equal(insidePolygon(5.5,5.5,polygon),false);
  assert.equal(insidePolygon(25,4,polygon),false);
  assert.equal(chunkAt(-.1,-256.1,256),"-1_-2");
});

test("starter sector has buildings and streets, with bridge and landmark coverage in the manifest",async()=>{
  const chunk=chunkAt(city.spawn[0],city.spawn[1],city.chunkSize);
  assert.ok(city.chunks.includes(chunk));
  const data=JSON.parse(await readFile(`public/data/chunks/${chunk}.json`,"utf8")) as Chunk;
  assert.ok(data.r.length>=10);
  assert.ok(data.b.length>=10);
  assert.ok(city.stats.buildings>5_000);
  assert.ok(city.stats.elevated>0);
  assert.ok(city.stats.mappedHeights>0);
  const knownHeights=city.stats.mappedHeights+city.stats.overtureHeights+city.stats.gloBfpHeights;
  assert.ok(knownHeights<=city.stats.buildings);
  if(city.stats.gloBfpHeights>0)assert.ok(data.b.some(entry=>entry[3]===3));
  assert.ok(landmarksFor(city.landmarks).some(p=>p.name==="Surat Castle"));
});

test("the vendored PMTiles archive reads a Surat map vector tile",async()=>{
  const file=new File([await readFile("public/data/surat.pmtiles")],"surat.pmtiles");
  const archive=new PMTiles(new FileSource(file));
  const header=await archive.getHeader();
  assert.equal(header.minZoom,11);
  assert.equal(header.maxZoom,14);
  assert.ok((await archive.getZxy(14,11506,7204))?.data.byteLength);
});

test("routing obeys one-way segments and rejects isolated roads",()=>{
  const roads:Road[]=[
    [0,0,180,0,7,0,0,2,1],
    [180,0,350,0,7,0,0,2,1],
    [350,0,540,0,7,0,0,2,1],
    [0,300,140,300,7,0,0,2,0],
  ];
  const network=new RoadNetwork(roads);
  assert.ok((network.route([0,0],[540,0])?.length??0)>=5);
  assert.equal(network.route([540,0],[0,0]),null);
  assert.equal(network.route([0,0],[0,300]),null);
});

test("starter district can route to the real Surat Castle waypoint",async()=>{
  const roads=JSON.parse(await readFile("public/data/roads.json","utf8")) as Road[];
  const destination=landmarksFor(city.landmarks).find(p=>p.name==="Surat Castle")!;
  const start:[number,number]=[city.spawn[0],city.spawn[1]];
  const route=new RoadNetwork(roads).route(start,destination.point);
  assert.ok(route&&route.length>6);
  assert.deepEqual(route[0],start);
  assert.deepEqual(route.at(-1),destination.point);
  const length=route.slice(1).reduce((sum,p,i)=>sum+distance(p,route[i]),0);
  assert.ok(length>900&&length<3500);
});

test("all mission types generate distinct attainable stops with the correct timer rules",()=>{
  const places=landmarksFor(city.landmarks), start:[number,number]=[city.spawn[0],city.spawn[1]];
  for(const [kind,stops] of [["landmark",1],["taxi",2],["delivery",2],["checkpoint",3]] as const){
    const m=createMission(kind,places,start,10_000);
    assert.ok(m);
    assert.equal(m.stops.length,stops);
    assert.equal(new Set(m.stops.map(p=>p.id)).size,stops);
    assert.equal(m.deadline,kind==="checkpoint"?250_000:null);
    assert.equal(m.step,0);
  }
  assert.equal(createMission("taxi",[],start,10_000),null);
});

test("eight vehicle classes have compressed GLB assets and matching garage previews",async()=>{
  assert.equal(vehicles.length,8);
  for(const vehicle of vehicles){
    const glb=await readFile(`public/models/${vehicle.id}.glb`);
    assert.equal(glb.subarray(0,4).toString(),"glTF");
    assert.ok(glb.includes("EXT_meshopt_compression"));
    const preview=await readFile(`public/garage/${vehicle.id}.webp`);
    assert.equal(preview.subarray(8,12).toString(),"WEBP");
  }
});
