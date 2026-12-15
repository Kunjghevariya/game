import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {Document,NodeIO} from "@gltf-transform/core";
import {readFileSync,mkdtempSync,writeFileSync,rmSync,existsSync} from "node:fs";
import test from "node:test";
import {insidePolygon,toLonLat,toWorld,type City,type Chunk,type Point} from "../game/geo";
import {matchingBusinesses,validCorrection,type PilotSurvey} from "../game/pilot";
import {fitControls,transformVertex,validateReplacements,validAssetPath} from "../game/reconstruction.mjs";

const city=JSON.parse(readFileSync("public/data/city.json","utf8")) as City;
const pilot=JSON.parse(readFileSync("public/pilot/survey.json","utf8")) as PilotSurvey;

test("pilot listings retain source coordinates, field-evidence labels, and footprint associations",()=>{
  assert.equal(city.stats.buildings,86849);
  assert.equal(city.stats.gloBfpHeights,63918);
  assert.ok(pilot.places.length>100&&pilot.entrances.length===pilot.counts.entrances);
  const unique=new Set<string>();
  for(const item of pilot.places){
    assert.ok(!unique.has(item.id));
    unique.add(item.id);
    assert.ok(validCorrection(pilot.bbox,item.coordinate));
    const [x,z]=toWorld(item.coordinate,city);
    assert.ok(Math.hypot(x-item.point[0],z-item.point[1])<.015);
    assert.ok(item.sources.every(source=>source.provider&&source.license&&source.date));
    if(item.evidence==="directory")assert.ok(item.confidence!==null&&item.confidence>=.65);
  }
  const footprints=new Map<string,Point[][]>(city.chunks.filter(id=>/^-?[0-3]_[012-]+$/.test(id)).flatMap(id=>{
    const chunk=JSON.parse(readFileSync(`public/data/chunks/${id}.json`,"utf8")) as Chunk;
    return chunk.b.map(([,seed,rings])=>[`${seed}:${rings[0][0].join(",")}`,rings] as const);
  }));
  const tagged=pilot.places.filter(item=>item.building!==null);
  assert.ok(tagged.length>20&&tagged.every(item=>insidePolygon(...item.point,footprints.get(item.building!)??[])));
  assert.ok(matchingBusinesses(pilot.places,"Anand Hospital").some(place=>place.name==="Anand Hospital - Surat"));
  assert.equal(validCorrection(pilot.bbox,[0,0]),false);
});

test("surveyed controls recover a Y-up transform and reject bad location anchors",()=>{
  const expected={translation:[-215,1.1,-42],yaw:.73,scale:1.35};
  const fixtures:[number,number,number][]=[[0,0,0],[10,0,0],[0,5,11],[17,2,7]];
  const controls=fixtures.map(local=>{
    const [x,y,z]=transformVertex(local,expected);
    return {local,geo:[...toLonLat([x,z],city),y]};
  });
  const fitted=fitControls(controls,city);
  assert.ok(fitted.residual<1e-6);
  assert.ok(Math.abs(fitted.yaw-expected.yaw)<1e-6);
  assert.ok(Math.abs(fitted.scale-expected.scale)<1e-6);
  const outlier=structuredClone(controls);
  outlier[0].geo[2]+=5;
  assert.throws(()=>fitControls(outlier,city),/tolerance/);
  assert.throws(()=>fitControls(controls.slice(0,2),city),/three surveyed/);
  assert.throws(()=>fitControls(controls.map(p=>({...p,local:[p.local[0],0,0]})),city),/collinear/);
});

test("reconstruction rejects duplicate replacements and nonlocal dependencies",()=>{
  const tagged=new Set(["building-1"]);
  assert.doesNotThrow(()=>validateReplacements([{footprints:["building-1"]},{footprints:[]}],tagged));
  assert.throws(()=>validateReplacements([{footprints:["building-1"]},{footprints:["building-1"]}],tagged),/Duplicate/);
  assert.throws(()=>validateReplacements([{footprints:["building-2"]}],tagged),/Unknown/);
  assert.equal(validAssetPath("tiles/lod-01.glb"),true);
  for(const filename of ["../visual.glb","/export/visual.glb","https://example.com/tiles.json","%2e%2e/test.ply"]){
    assert.equal(validAssetPath(filename),false);
  }
});

test("a permitted surveyed fixture imports its separate mesh and retains raw controls in the source project",async()=>{
  const directory=mkdtempSync(join(tmpdir(),"surat-import-test-"));
  try{
    const doc=new Document(),buffer=doc.createBuffer();
    const positions=doc.createAccessor().setType("VEC3").setArray(new Float32Array([0,0,0,6,0,0,0,5,0])).setBuffer(buffer);
    const triangle=doc.createPrimitive().setAttribute("POSITION",positions);
    doc.createScene().addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(triangle)));
    const io=new NodeIO();
    await io.write(join(directory,"visual.glb"),doc);
    await io.write(join(directory,"collision.glb"),doc);
    const [match]=pilot.places.filter(place=>place.building&&place.point[0]>-435&&place.point[0]<-250);
    assert.ok(match);
    const transform={translation:[match.point[0],0,match.point[1]],yaw:0,scale:1};
    const fixtures:[number,number,number][]=[[0,0,0],[10,1,0],[0,0,10]];
    const controls=fixtures.map(local=>{
      const [x,y,z]=transformVertex(local,transform);
      return {local,geo:[...toLonLat([x,z],city),y]};
    });
    const project={assets:[{id:"licensed-fixture",type:"glb",file:"visual.glb",collision:"collision.glb",
      footprints:[match.building],source:{license:"CC0-1.0",author:"Fixture authors",reference:"Synthetic test geometry",
      capturedAt:"2026-12-15",permissionConfirmed:true},controls}]};
    writeFileSync(join(directory,"project.json"),JSON.stringify(project));
    const output=join(directory,"out");
    execFileSync(process.execPath,["scripts/import-reconstruction.mjs",join(directory,"project.json")],{
      cwd:process.cwd(),env:{...process.env,SURAT_RECONSTRUCTION_OUT:output},
    });
    const manifest=JSON.parse(readFileSync(join(output,"manifest.json"),"utf8"));
    assert.equal(manifest.assets[0].footprints[0],match.building);
    assert.equal(manifest.assets[0].source.license,"CC0-1.0");
    assert.ok(existsSync(join(output,"licensed-fixture/visual.glb")));
    const mesh=JSON.parse(readFileSync(join(output,"licensed-fixture/collision.json"),"utf8"));
    assert.deepEqual(mesh.indices,[0,1,2]);
    assert.ok(Math.abs(mesh.vertices[0]-match.point[0])<.0011);
  }finally{rmSync(directory,{recursive:true,force:true});}
});
