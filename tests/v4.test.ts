import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {boundedAudioCache,recordingRate,rpmCrossfade,type Recording} from "../game/audio-model";
import {imageryGrid,mapillaryImage,summarizeImagery} from "../game/imagery-coverage.mjs";
import {validCollider,verifyCheckpoints,fitControls,transformVertex,collidersAligned,opticalOverlap} from "../game/reconstruction.mjs";
import {medianClear} from "../game/road-detail";
import {captureGaps,captureLicences,captureMedia,readCaptureProject,validDate,type CaptureProject} from "../game/capture-project";
import {toLonLat,toWorld,type City,type Road} from "../game/geo";

const city=JSON.parse(readFileSync("public/data/city.json","utf8")) as City;

test("imagery inventory distinguishes sequence gaps, dates and human visibility review",()=>{
  const cells=imageryGrid(city.bbox);
  assert.equal(cells[0][0],city.bbox[0]);
  assert.equal(cells.at(-1)?.[3],city.bbox[3]);
  assert.ok(cells.every(box=>box[2]-box[0]<.01&&box[3]-box[1]<.01));
  const photos=[0,1,2,3].map((i)=>mapillaryImage({id:String(i),sequence:"survey-example",captured_at:1700000000000+([0,1,2,25][i])*1000,
    computed_geometry:{coordinates:[72.812+i*.000045,21.189]}})!);
  const report=summarizeImagery(photos,{0:{facadeVisible:true,evidence:"Checked source image"},1:{facadeVisible:false,evidence:"Road only"}});
  assert.equal(report.sequenceCount,1);
  assert.equal(report.continuity[0].runs,2);
  assert.equal(report.continuity[0].longestFrames,3);
  assert.deepEqual(report.facadeVisibility,{reviewed:2,visible:1,unknown:2});
  assert.equal(mapillaryImage({id:"no-location"}),null);
});

test("verified accuracy uses measured observations that the geometry fit did not see",()=>{
  const expected={translation:[-215,1.1,-42],yaw:.73,scale:1.35};
  const observation=(local:[number,number,number])=>{
    const [x,y,z]=transformVertex(local,expected);
    return {local,geo:[...toLonLat([x,z],city),y],evidence:"Independent fixture annotation"};
  };
  const fit=[observation([0,0,0]),observation([10,1,0]),observation([0,1,13])];
  const checks=[observation([7,3,13]),observation([12,0,8])];
  const transform=fitControls(fit,city);
  assert.ok(verifyCheckpoints(checks,fit,transform,city).maximum<1e-6);
  assert.throws(()=>verifyCheckpoints([fit[0],checks[1]],fit,transform,city),/independent/);
  checks[1].geo[2]+=2;
  assert.throws(()=>verifyCheckpoints(checks,fit,transform,city),/tolerance/);
});

test("optical replacement guards reject overlapping assets and misaligned physics",()=>{
  assert.ok(opticalOverlap([1,0,1,6,5,7],[3,2,4,9,8,11]));
  assert.equal(opticalOverlap([1,0,1,6,5,7],[6,0,1,9,5,7]),false);
  assert.ok(collidersAligned([0,0,0,12,9,8],[.3,0,.4,11.9,8.8,7.7]));
  assert.equal(collidersAligned([0,0,0,12,9,8],[.3,0,-3,11.9,8.8,7.7]),false);
  assert.ok(validCollider({vertices:[0,0,0,1,0,0,0,1,0],indices:[0,1,2]}));
  for(const indices of [[0,1,3],[0,0,2],[0,1,2.5]])assert.equal(validCollider({vertices:[0,0,0,1,0,0,0,1,0],indices}),false);
});

test("generated median leaves a crossing lane open at its own elevation",()=>{
  const median:Road=[-24,0,24,0,16,0,0,4,0];
  const atGrade:Road=[0,-15,0,15,7,0,0,2,0];
  const elevated:Road=[0,-15,0,15,7,5.8,5.8,2,0];
  assert.equal(medianClear(median,[median,atGrade]),false);
  assert.equal(medianClear(median,[median,elevated]),true);
});

test("recorded RPM voices crossfade with constant power and the decode cache stays bounded",()=>{
  const take=(rpm:number)=>({rpm,id:`voice-${rpm}`} as Recording);
  const voices=[take(.2),take(.8)];
  const cross=rpmCrossfade(voices,.5);
  assert.equal(cross.length,2);
  assert.ok(Math.abs(cross.reduce((n,voice)=>n+voice.mix**2,0)-1)<1e-8);
  assert.equal(rpmCrossfade(voices,1)[0].take.rpm,.8);
  assert.equal(recordingRate(.8,.1),.66);
  const cache=boundedAudioCache<number>(2);
  assert.equal(cache.get("idle",()=>1),1);
  assert.equal(cache.get("high",()=>2),2);
  assert.equal(cache.get("idle",()=>99),1);
  cache.get("street",()=>3);
  assert.equal(cache.get("high",()=>4),4);
  cache.clear();
  assert.equal(cache.get("idle",()=>5),5);
});

test("capture project drafts round trip while missing source and survey evidence remains visible",()=>{
  const draft:CaptureProject={schema:1,id:"nanpura-pilot",title:"Nanpura",bbox:[72.812,21.188,72.814,21.19],medium:captureMedia[0],
    author:"",capturedAt:"2026-02-30",licence:captureLicences[0],reference:"",permissionConfirmed:false,datum:"",footprints:[],controls:[],checkpoints:[],photos:[]};
  assert.deepEqual(readCaptureProject(JSON.parse(JSON.stringify(draft)),city.bbox),draft);
  assert.equal(validDate(draft.capturedAt),false);
  assert.ok(captureGaps(draft,city.bbox).some(gap=>gap.includes("independent checkpoints")));
  assert.throws(()=>readCaptureProject({...draft,bbox:[0,0,1,1]},city.bbox),/project fields/);
});

test("expanded directory preserves package coordinates and never asserts a verified entrance",()=>{
  const directory=JSON.parse(readFileSync("public/v4/businesses.json","utf8"));
  const entries=directory.places as {id:string;point:[number,number];coordinate:[number,number];sources:{license:string}[];entrance?:never}[];
  assert.ok(entries.length>156);
  assert.equal(new Set(entries.map(entry=>entry.id)).size,entries.length);
  for(const entry of entries){
    const point=toWorld(entry.coordinate,city);
    assert.ok(Math.hypot(point[0]-entry.point[0],point[1]-entry.point[1])<.003);
    assert.ok(entry.sources.every(source=>source.license==="CDLA-Permissive-2.0"));
    assert.equal(entry.entrance,undefined);
  }
});

test("the mapped tour keeps the approach around Nanpura's intersecting footprint drivable",async()=>{
  const {tourNetwork,tourPath,tourClearance}=await import("../scripts/drive-tour.mjs");
  const lanes=tourNetwork(JSON.parse(readFileSync("public/data/roads.json","utf8")));
  const clear=tourClearance(city,(id:string)=>JSON.parse(readFileSync(`public/data/chunks/${id}.json`,"utf8")));
  assert.ok(clear(-160.5,9.3,0)<.4);
  const [x,z,yaw]=city.spawn;
  const path=tourPath(lanes,{x,z,yaw},{x:313,z:295},undefined,clear);
  assert.ok(path?.points);
  const bypass=path.points.filter((point:{x:number;z:number})=>Math.abs(point.x+160)<5&&Math.abs(point.z-11)<6);
  assert.ok(bypass.length>1);
  assert.ok(bypass.every((point:{x:number;z:number})=>clear(point.x,point.z,0)>1.05));
});

test("indexed route clearance finds buildings across a bucket and decks across a sector",async()=>{
  const {tourClearance}=await import("../scripts/drive-tour.mjs");
  const footprint=[[16.4,6],[20,6],[20,11],[16.4,11]];
  const clear=tourClearance({chunks:["0_0","1_0"],chunkSize:256},(id:string)=>id==="0_0"
    ?{b:[[8,0,[footprint]]],r:[]}
    :{b:[],r:[[256,27,279,27,4,1.3,1.3,2,0]]});
  assert.ok(Math.abs(clear(15.9,8,0)-.5)<1e-9);
  assert.ok(clear(17,8,0)<0);
  assert.equal(clear(17,8,9),3);
  assert.equal(clear(255,27,0),3);
  assert.ok(clear(255,27,0,true)<0);
});

for(const {name,rank,waypoints} of [
  {name:"residential",rank:0,waypoints:[[180,135],[-503,184],[-20,120],[370,-250]]},
  {name:"arterial",rank:2,waypoints:[[-37,-214],[214,-268],[-245,370],[278,-155],[-94,746.1]]},
]){
  test(`the ${name} endurance itinerary has a checked return across streamed sectors`,async()=>{
    const {tourNetwork,tourPath,tourClearance}=await import("../scripts/drive-tour.mjs");
    const lanes=tourNetwork(JSON.parse(readFileSync("public/data/roads.json","utf8")));
    const clearance=tourClearance(city,(id:string)=>JSON.parse(readFileSync(`public/data/chunks/${id}.json`,"utf8")));
    const [x,z,yaw]=city.spawn;
    const sectors=new Set<string>();
    let pose={x,z,yaw,y:0};
    for(const [goalX,goalZ] of [...waypoints,waypoints[0]]){
      const route=tourPath(lanes,pose,{x:goalX,z:goalZ},undefined,clearance,rank,true);
      const points=route?.points;
      assert.ok(points&&points.length>3,`no route to ${goalX}, ${goalZ}`);
      for(const point of points)sectors.add(`${Math.floor(point.x/city.chunkSize)}_${Math.floor(point.z/city.chunkSize)}`);
      const last=points.at(-1)!,prior=points.at(-3)!;
      pose={x:last.x,z:last.z,y:last.y,yaw:Math.atan2(last.x-prior.x,last.z-prior.z)};
    }
    assert.ok(sectors.size>=12);
  });
}
