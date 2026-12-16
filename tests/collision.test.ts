import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {before,test} from "node:test";
import Rapier from "@dimforge/rapier3d-compat";
import {cameraRadius,CollisionGeometry,collisionEpsilon,fixedStep,nearPlaneRadius,sweepHull,sweptSectors,vehicleHull} from "../game/collision";
import type {Building,Chunk} from "../game/geo";
import {rideHeight} from "../game/drive";
import {vehicles} from "../game/store";

const shapeRotation={x:0,y:0,z:0,w:1};
const v=(x:number,y:number,z:number)=>({x,y,z});
const rectangle=(x:number,z:number,w:number,d:number):Building=>[7,1,[[[x,z],[x+w,z],[x+w,z+d],[x,z+d],[x,z]]],1];
before(async()=>{await Rapier.init();});

function scene(geometry:CollisionGeometry){
  const world=new Rapier.World(v(0,0,0));
  world.timestep=fixedStep;
  world.maxCcdSubsteps=4;
  world.numSolverIterations=6;
  const mesh=geometry.mesh()!;
  world.createCollider(Rapier.ColliderDesc.trimesh(mesh.vertices,mesh.indices,Rapier.TriMeshFlags.FIX_INTERNAL_EDGES).setContactSkin(.012));
  world.step();
  return world;
}

for(const spec of vehicles)test(`${spec.name} stops at a footprint wall at its maximum speed`,()=>{
  const geography=new CollisionGeometry();
  geography.building(rectangle(-12,0,24,9));
  const world=scene(geography);
  try{
    const body=world.createRigidBody(Rapier.RigidBodyDesc.dynamic().setCcdEnabled(true).setTranslation(0,rideHeight(spec.wheel),-15));
    body.setEnabledRotations(false,false,false,true);
    const hull=vehicleHull(spec), shapes=hull.map(({half})=>new Rapier.Cuboid(...half));
    for(const {half,offset} of hull)world.createCollider(Rapier.ColliderDesc.cuboid(...half).setTranslation(...offset),body);
    for(let tick=0;tick<145;tick++){
      const speed=spec.max/3.6;
      const fraction=sweepHull(world,body.translation(),shapeRotation,v(0,0,speed*fixedStep),hull,shapes,c=>c.parent()===null);
      body.setLinvel(v(0,0,speed*fraction),true);
      world.step();
      assert.ok(body.translation().z<-.45*spec.length,`tunnelled on physics step ${tick}`);
    }
    assert.ok(body.translation().z>-.6*spec.length);
  }finally{world.free();}
});

test("a mapped Nanpura building is closed with solid walls and a roof",()=>{
  const chunk=JSON.parse(readFileSync("public/data/chunks/-2_0.json","utf8")) as Chunk;
  const footprint=chunk.b.find(([h,,rings])=>h>=8&&rings[0].length>5)!;
  assert.ok(footprint);
  const geometry=new CollisionGeometry();
  geometry.building(footprint);
  const world=scene(geometry);
  try{
    const ring=footprint[2][0];
    const xs=ring.map(point=>point[0]),zs=ring.map(point=>point[1]);
    const min=Math.min(...xs), high=Math.max(...xs);
    const seen=Array.from({length:9},(_,i)=>world.castRay(new Rapier.Ray(
      v(min-1,1,Math.min(...zs)+(Math.max(...zs)-Math.min(...zs))*(i+1)/10),v(1,0,0)),high-min+2,true));
    assert.ok(seen.some(Boolean));
    let roof=false;
    for(let x=min;x<=high;x+=1)for(let z=Math.min(...zs);z<=Math.max(...zs);z+=1){
      if(world.castRay(new Rapier.Ray(v(x,footprint[0]+4,z),v(0,-1,0)),5,true))roof=true;
    }
    assert.ok(roof);
  }finally{world.free();}
});

test("courtyard openings and a concave setback remain free",()=>{
  const geometry=new CollisionGeometry();
  geometry.building([8,7,[[[0,0],[12,0],[12,8],[6,8],[6,13],[0,13],[0,0]],[[2,2],[4,2],[4,5],[2,5],[2,2]]],1]);
  const world=scene(geometry);
  try{
    const over=(x:number,z:number)=>world.castRay(new Rapier.Ray(v(x,15,z),v(0,-1,0)),10,true);
    assert.ok(over(5,4));
    assert.equal(over(3,3),null);
    assert.equal(over(9,10),null);
    assert.ok(world.castRay(new Rapier.Ray(v(3,1,3),v(1,0,0)),4,true));
  }finally{world.free();}
});

test("the bridge deck is supported while an underpass remains open",()=>{
  const geometry=new CollisionGeometry();
  geometry.road([-10,0,10,0,8,5,5,3,0],8);
  geometry.road([-10,0,10,0,8,5,5,3,0],.16,4,.82,.77);
  const world=scene(geometry);
  try{
    const across=(y:number)=>world.castRay(new Rapier.Ray(v(0,y,-9),v(0,0,1)),18,true);
    assert.equal(across(1.4),null);
    assert.ok(across(5.48));
    assert.ok(world.castRay(new Rapier.Ray(v(0,7,0),v(0,-1,0)),4,true));
  }finally{world.free();}
});

test("a camera sphere catches a wall corner that a center ray misses",()=>{
  const geometry=new CollisionGeometry();
  geometry.building(rectangle(.10,0,3,5));
  const world=scene(geometry);
  try{
    const start=v(0,1,-2), motion=v(0,0,5);
    assert.equal(world.castRay(new Rapier.Ray(start,v(0,0,1)),5,true),null);
    const hit=world.castShape(start,shapeRotation,motion,new Rapier.Ball(cameraRadius),collisionEpsilon,1,false);
    assert.ok(hit&&hit.time_of_impact<.4);
  }finally{world.free();}
});

test("sector gate includes both sides before the outer edge of a bus reaches a boundary",()=>{
  assert.deepEqual(sweptSectors([-9,20],[-6,20],4.5,256),["-1_0"]);
  assert.deepEqual(sweptSectors([-7,20],[-3,20],4.5,256),["-1_0","0_0"]);
  assert.deepEqual(sweptSectors([-260,-256],[-255,-254],4.5,256),["-2_-2","-2_-1","-1_-2","-1_-1"]);
});

test("downloaded sector JSON alone does not authorize a vehicle to cross the seam",async()=>{
  const {ChunkLoader}=await import("../game/chunks");
  const city=JSON.parse(readFileSync("public/data/city.json","utf8"));
  const loader=new ChunkLoader(city);
  const start:[number,number]=[-8,20],end:[number,number]=[-2,20];
  loader.setPhysical("-1_0",true);
  assert.equal(loader.canTravel(start,end,4.5),false);
  loader.setPhysical("0_0",true);
  assert.equal(loader.canTravel(start,end,4.5),true);
  loader.setPhysical("0_0",false);
  assert.equal(loader.canTravel(start,end,4.5),false);
});

test("camera clearance grows to cover a wide cockpit near plane",()=>{
  assert.equal(nearPlaneRadius(.16,54,1.6),cameraRadius);
  assert.ok(nearPlaneRadius(.16,70,3.5)>.39);
});

test("guardrails leave the adjoining carriageway and lower underpass clear",async()=>{
  const {exposedBridgeEdge,overheadRoadAt}=await import("../game/road-detail");
  const carriageway:[number,number,number,number,number,number,number,number,number]=[0,0,0,28,17,5.8,5.8,5,1];
  const opposite:typeof carriageway=[9.4,28,9.4,0,17,5.8,5.8,5,1];
  const lower:typeof carriageway=[9.4,28,9.4,0,17,0,0,2,0];
  const network=[carriageway,opposite,lower];
  assert.equal(exposedBridgeEdge(carriageway,10,network).length,0);
  assert.deepEqual(exposedBridgeEdge(carriageway,-10,network),[carriageway]);
  assert.deepEqual(exposedBridgeEdge(carriageway,10,[carriageway,lower]),[carriageway]);
  assert.equal(overheadRoadAt(6,12,0,network),5.8);
  assert.equal(overheadRoadAt(10,12,5.8,network),Infinity);
});

test("a lamp's procedural tree offset can enter the opposite Surat carriageway",async()=>{
  const {sameLevelRoadAt}=await import("../game/road-detail");
  const {r:roads}=JSON.parse(readFileSync("public/data/chunks/0_-1.json","utf8")) as Chunk;
  const eastbound=roads.find(road=>road[0]===40.3&&road[1]===-233.8&&road[2]===64.7);
  const westbound=roads.find(road=>road[0]===66.4&&road[1]===-228.6&&road[2]===40.7);
  assert.ok(eastbound&&westbound);
  const x=54.55651178473595,z=-228.24510380549873;
  assert.equal(sameLevelRoadAt(x,z,0,[eastbound]),false);
  assert.equal(sameLevelRoadAt(x,z,0,[eastbound,westbound]),true);
  assert.equal(sameLevelRoadAt(x,z,5,[eastbound,westbound]),false);
});

test("the mapped flyover section that stopped the shuttle keeps its inner lane open",async()=>{
  const {exposedBridgeEdge}=await import("../game/road-detail");
  const network=[];
  for(const x of [-7,-6,-5])for(const z of [-3,-2,-1]){
    const chunk=JSON.parse(readFileSync(`public/data/chunks/${x}_${z}.json`,"utf8")) as Chunk;
    network.push(...chunk.r);
  }
  const blocked=network.find(road=>road[0]===-1493.1&&road[1]===-350.2&&road[2]===-1472.5);
  assert.ok(blocked);
  const edge=blocked[4]/2+1.55-.13;
  assert.deepEqual(exposedBridgeEdge(blocked,-edge,network),[]);
  assert.deepEqual(exposedBridgeEdge(blocked,edge,network),[blocked]);
  const lowerRamp=network.find(road=>road[0]===-1513.7&&road[1]===-334.6&&road[5]===4.1);
  assert.ok(lowerRamp);
  const inner=exposedBridgeEdge(lowerRamp,-edge,network);
  assert.ok(inner.length>0&&inner.every(road=>road[6]+.82<5.8));
  assert.deepEqual(exposedBridgeEdge(lowerRamp,edge,network),[lowerRamp]);
});

test("tagged gable faces collide at the ridge and lower eaves",async()=>{
  const {mappedGable}=await import("../game/mapped-roof");
  const building=rectangle(0,0,12,6);
  const roof=mappedGable(building,{roof:"gabled",roofAngle:"20",roofHeight:null});
  assert.ok(roof&&roof.eaves<6.1);
  assert.equal(mappedGable(building,{roof:"gabled",roofAngle:null,roofHeight:null}),null);
  const geometry=new CollisionGeometry();
  geometry.building(building,roof);
  const world=scene(geometry);
  try{
    const ray=(z:number)=>world.castRay(new Rapier.Ray(v(6,15,z),v(0,-1,0)),12,true);
    assert.ok(Math.abs(15-ray(3)!.timeOfImpact-building[0])<.05);
    assert.ok(15-ray(.4)!.timeOfImpact<6.2);
  }finally{world.free();}
});
