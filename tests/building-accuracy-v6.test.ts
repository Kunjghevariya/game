import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {buildingKey,facadeFloorSpan,facadeTile,hasArchitecture,recordedRoofTint,sanitizeArchitecture} from "../game/architecture";
import manifest from "../public/v6/manifest.json";
import type {Building,Chunk} from "../game/geo";

test("V6 sidecars reference exactly existing V5 building keys and preserve original data",()=>{
  const city=JSON.parse(readFileSync("public/data/city.json","utf8"));
  assert.equal(manifest.cityRevision,city.revision);
  assert.equal(manifest.baselineCount,86849);
  assert.equal(city.stats.buildings,86849);
  assert.equal(city.stats.gloBfpHeights,63918);
  assert.equal(city.stats.roads,99824);
  let observed=0;
  const counts:Record<string,number>={};
  for(const id of manifest.sectors){
    const chunk=JSON.parse(readFileSync(`public/data/chunks/${id}.json`,"utf8")) as Chunk;
    const data=JSON.parse(readFileSync(`public/v6/architecture/${id}.json`,"utf8"));
    const normalized=sanitizeArchitecture(data,new Set(chunk.b.map(buildingKey)),city.revision,id);
    assert.equal(Object.keys(normalized).length,Object.keys(data.buildings).length);
    assert.ok(hasArchitecture(city.revision,id));
    assert.ok(!hasArchitecture("another-revision",id));
    observed+=Object.keys(normalized).length;
    for(const row of Object.values(normalized))for(const k of Object.keys(row))counts[k]=(counts[k]??0)+1;
    for(const row of Object.values(data.buildings) as {references:{source:string;id:string;iou:number}[]}[]){
      assert.ok(row.references.length>0);
      assert.ok(row.references.every(ref=>ref.id&&ref.iou>=.72&&["osm","overture"].includes(ref.source)));
    }
  }
  assert.equal(observed,manifest.coverage.withArchitecturalAttributes);
  for(const [k,v] of Object.entries(counts))assert.equal(v,(manifest.coverage as Record<string,number>)[k]);
  assert.ok(counts.facadeColor>=64);
  assert.ok(counts.floors>=68);
  assert.equal(manifest.surveyedBuildings,0);
  assert.equal(manifest.photoVerifiedFacades,0);
});
test("architecture rejects stale, missing, mismatched and malformed sidecar records",()=>{
  const b:Building=[12,123,[[[1,2],[3,2],[3,4],[1,2]]],0];
  const key=buildingKey(b),allowed=new Set([key]), data={schema:1,cityRevision:"rev",sector:"0_0",buildings:{
    [key]:{facadeColor:"#11aaff",facadeMaterial:"plaster",roofColor:"url(malicious)",roofMaterial:"metal",floors:4,roofShape:"flat"},
    unknown:{floors:4},
  }};
  assert.deepEqual({...sanitizeArchitecture(data,allowed,"rev","0_0")},{[key]:{facadeColor:"#11aaff",facadeMaterial:"plaster",roofMaterial:"metal",floors:4,roofShape:"flat"}});
  assert.deepEqual(sanitizeArchitecture(data,allowed,"other","0_0"),{});
  assert.deepEqual(sanitizeArchitecture(data,allowed,"rev","1_0"),{});
  assert.deepEqual(sanitizeArchitecture(null,allowed,"rev","0_0"),{});
});
test("render plans prioritize source fields without changing physical heights",()=>{
  assert.equal(facadeTile({facadeColor:"#eeeeee",facadeMaterial:"metal_plates"},3),11);
  assert.equal(facadeTile({floors:4},5),8);
  assert.equal(facadeTile({facadeMaterial:"glass"},5),12);
  assert.equal(facadeTile(undefined,5),5);
  assert.equal(facadeFloorSpan(12,4),3);
  assert.equal(facadeFloorSpan(3,20),3.15);
  assert.equal(recordedRoofTint({roofColor:"#123456",roofMaterial:"metal"}),"#123456");
});

test("ChunkLoader applies optional architecture only to valid keys and falls back transparently",async()=>{
  const {ChunkLoader}=await import("../game/chunks");
  const city=JSON.parse(readFileSync("public/data/city.json","utf8"));
  const id=manifest.sectors[0];
  const baseline=JSON.parse(readFileSync(`public/data/chunks/${id}.json`,"utf8")) as Chunk;
  const sidecar=JSON.parse(readFileSync(`public/v6/architecture/${id}.json`,"utf8"));
  const originalFetch=globalThis.fetch;
  try{
    globalThis.fetch=async input=>{
      const url=String(input);
      if(url.includes("/v6/architecture/"))return Response.json(sidecar);
      return Response.json(baseline);
    };
    const loaded=await new ChunkLoader(city).load(id);
    assert.deepEqual(loaded.b,baseline.b);
    assert.deepEqual(loaded.r,baseline.r);
    assert.equal(Object.keys(loaded.architecture??{}).length,Object.keys(sidecar.buildings).length);
    globalThis.fetch=async input=>String(input).includes("/v6/architecture/")?new Response(null,{status:503}):Response.json(baseline);
    const fallback=await new ChunkLoader(city).load(id);
    assert.deepEqual(fallback,baseline);
  }finally{globalThis.fetch=originalFetch;}
});
