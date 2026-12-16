import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {engineCrossfade, type Recording} from "../game/audio-model";
import {advanceDrive, drivetrain} from "../game/drive";
import type {Building, Road} from "../game/geo";
import {RoadNetwork} from "../game/navigation";
import {nearestInspectionRoad, roadCrossSection} from "../game/road-inspection";
import {vehicles} from "../game/store";
import {followTour} from "../scripts/drive-tour.mjs";

const lower:Road=[-8,0,8,0,10,0,0,1,0];
const upper:Road=[-8,0,8,0,10,4,4,1,0];
const wall:Building=[3,42,[[[-4,-6],[4,-6],[4,-2],[-4,-2]]],1];

test("inspection reports a footprint-constrained cross-section at the selected deck",()=>{
  assert.equal(nearestInspectionRoad([upper,lower],[0,0],.6)?.road,lower);
  assert.equal(nearestInspectionRoad([lower,upper],[0,0],4.6)?.road,upper);
  assert.equal(roadCrossSection(lower,.5,[wall],1.9)?.clearWidth,7);
  assert.equal(roadCrossSection(lower,.5,[wall],1.9)?.centeredMargin,1.05);
  assert.equal(roadCrossSection(upper,.5,[wall],1.9)?.clearWidth,10);
});

test("GPS keeps colocated ramp endpoints on separate levels",()=>{
  const first:Road=[0,0,180,0,8,0,0,2,0];
  const elevated:Road=[180,0,360,0,8,1.05,1.05,2,0];
  const east:Road=[360,0,560,0,8,1.05,1.05,2,0];
  assert.equal(new RoadNetwork([first,elevated,east]).route([0,0],[560,0],0),null);
  first[6]=1.05;
  assert.ok(new RoadNetwork([first,elevated,east]).route([0,0],[560,0],0));
});

test("every Real Life vehicle holds its parking brake at rest against throttle",()=>{
  for(const vehicle of vehicles){
    const input={dt:1/60,forward:0,lateral:0,throttle:1,brake:0,steer:0,handbrake:true,
      grip:1,grounded:true,transmission:"Automatic" as const,shift:0,condition:100,fuel:100,realistic:true};
    assert.equal(advanceDrive(drivetrain(),vehicle,input).speed,0,vehicle.id);
    assert.ok(advanceDrive(drivetrain(),vehicle,{...input,handbrake:false}).speed>0,vehicle.id);
  }
});

test("recorded engine voices preserve equal power across engine load banks",()=>{
  const idle:Recording={id:"idle",file:"idle.ogg",slot:"engine:sedan",rpm:.2,level:.7,
    loadBand:"light",author:"Fixture",licence:"CC0-1.0",reference:"fixture"};
  const loaded:Recording={...idle,id:"loaded",loadBand:"loaded",rpm:.55};
  assert.deepEqual(engineCrossfade([idle,loaded],.31,0).map(voice=>voice.take.id),["idle"]);
  assert.deepEqual(engineCrossfade([idle,loaded],.31,1).map(voice=>voice.take.id),["loaded"]);
  const mid=engineCrossfade([idle,loaded],.31,.5);
  assert.equal(mid.length,2);
  assert.ok(Math.abs(mid.reduce((sum,{mix})=>sum+mix*mix,0)-1)<1e-10);
});

test("terrain snapshot decodes to the exact grid count and keeps its unmeasured datum",()=>{
  const data=JSON.parse(readFileSync("public/v5/terrain.json","utf8"));
  const bytes=Buffer.from(data.samples,"base64");
  assert.equal(bytes.length,data.columns*data.rows*2);
  const first=bytes.readInt16LE(0)/10;
  assert.ok(first>=data.ellipsoidalRangeM[0]-.1&&first<=data.ellipsoidalRangeM[1]+.1);
  assert.equal(data.uncertainty.simulatorDatumOffsetM,null);
  assert.equal(data.uncertainty.roadDeckApproved,false);
});

test("the endurance driver does not pass stopped traffic through a blocked lane",()=>{
  const points=Array.from({length:30},(_,index)=>({x:0,y:0,z:index*2,d:index*2,id:1,rank:3,width:10,oneway:0}));
  const course={points,length:58};
  const player={x:0,z:10,y:0,yaw:0,speed:0,traffic:[{x:0,z:18,y:0,speed:0}]};
  const open=followTour(course,player,{index:5},()=>3);
  const occluded=followTour(course,player,{index:5},(x:number)=>x<-.5?0:3);
  assert.equal(open.passing,true);
  assert.equal(occluded.passing,false);
  assert.ok(Math.abs(occluded.control[0])<1e-6);
});
