"use client";

import { useFrame } from "@react-three/fiber";
import { useBeforePhysicsStep, useRapier, type RapierCollider, type RapierRigidBody } from "@react-three/rapier";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import * as T from "three";
import type { ChunkLoader } from "@/game/chunks";
import type { Chunk, City, Road } from "@/game/geo";
import { audioWorld } from "@/game/audio-model";
import { presets, useGame, vehicles } from "@/game/store";
import { canCross, canEnterJunction, followingSpeed, junctionAspect, needsJunctionReservation, oncomingYieldOffset, overlapsRecovery, shouldBackUpAtCrossing, throughTrafficLanes, trafficDiagnostics, trafficLaneOffset, trafficVehicleScale } from "@/game/traffic-rules";

type Lane = {id:string;road:Road; from:Node; to:Node; angle:number; length:number; reverse:boolean; through:boolean};
type Node = {id:string;x:number; z:number; y:number; lanes:Lane[]; incoming:number; signal:boolean};
type Actor = {lane:Lane|null; t:number; speed:number; seed:number; x:number;y:number;z:number;angle:number;braking:boolean;side:number;lastCross:string;stride:number;crossing:{x:number;z:number;toX:number;toZ:number;t:number}|null;blocked:number;laneOffset:number};
const carCount=32, walkingCount=16, junctionCount=20;
const carScales=Array.from({length:carCount},(_,i)=>trafficVehicleScale(i));
const quiet={traffic:0,people:0};
const palettes=["#c1bbc8","#d29c88","#b3aebf","#a4aa83","#cfb9af","#9679b8","#677c98","#cbb763"].map(v=>new T.Color(v));
const colors=["#ff4961","#ffc265","#77dc9f"].map(v=>new T.Color(v));
const paintRickshaw=new T.Color("#578556"),paintScooter=new T.Color("#b0976a");
const glassRickshaw=new T.Color("#c4a956"),glassScooter=new T.Color("#8d9c9a"),glassCar=new T.Color("#56626b");
const brakeOn=new T.Color("#ff4b3c"),brakeOff=new T.Color("#ab3e3b");
const makeActor=(i:number):Actor=>({lane:null,t:0,speed:0,seed:7141+i*17329,x:0,y:0,z:0,angle:0,braking:false,side:1,lastCross:"",stride:0,crossing:null,blocked:0,laneOffset:0});
const random=(a:Actor)=>{a.seed=(Math.imul(a.seed,1664525)+1013904223)>>>0;return a.seed/4294967296;};

function graph(chunks:[string,Chunk][],city:City) {
  const nodes:Node[]=[], lanes:Lane[]=[];
  const locations=new Map<string,Node[]>();
  const index=new Map<string,Lane>();
  const loaded=new Set(chunks.map(([id])=>id)),known=new Set(city.chunks);
  function leavesLoadedArea({to:{x,z}}:Lane){
    const margin=24,size=city.chunkSize;
    for(let col=Math.floor((x-margin)/size);col<=Math.floor((x+margin)/size);col++){
      for(let row=Math.floor((z-margin)/size);row<=Math.floor((z+margin)/size);row++){
        const id=`${col}_${row}`;
        if(known.has(id)&&!loaded.has(id))return true;
      }
    }
    return false;
  }
  function node(x:number,z:number,y:number){
    const location=`${Math.round(x*.72)},${Math.round(z*.72)}`;
    const levels=locations.get(location)??[];
    const existing=levels.find(candidate=>Math.abs(candidate.y-y)<=.42);
    if(existing)return existing;
    const id=`${location},${Math.round(y*100)}`;
    const n={id,x,z,y,lanes:[],incoming:0,signal:false};
    levels.push(n);locations.set(location,levels);nodes.push(n);
    return n;
  }
  for(const [,chunk] of chunks)for(const road of chunk.r){
    if(road[7]<0)continue;
    const a=node(road[0],road[1],road[5]),b=node(road[2],road[3],road[6]);
    const length=Math.hypot(b.x-a.x,b.z-a.z);
    if(length<1.1)continue;
    function lane(from:Node,to:Node,reverse:boolean){
      if(from.lanes.some(l=>l.to===to))return;
      const id=from.id+">"+to.id;
      const l={id,road,from,to,length,reverse,angle:Math.atan2(to.x-from.x,to.z-from.z),through:false};
      from.lanes.push(l);to.incoming++;lanes.push(l);index.set(id,l);
    }
    lane(a,b,false);if(!road[8])lane(b,a,true);
  }
  for(const lane of throughTrafficLanes(lanes,leavesLoadedArea))lane.through=true;
  const junctions=nodes.filter(node=>{
    node.signal=node.y<.28&&node.lanes.length>=3&&node.lanes.filter(lane=>lane.road[7]>=2).length>=2;
    return node.signal;
  });
  return {lanes,junctions,index};
}
function stateAt(j:Node,yaw:number,t:number){
  return j.signal?junctionAspect(j.x,j.z,yaw,t):"green";
}
function place(a:Actor,offset:number) {
  const l=a.lane!;
  a.angle=l.angle;
  a.x=T.MathUtils.lerp(l.from.x,l.to.x,a.t)+Math.cos(l.angle)*offset;
  a.z=T.MathUtils.lerp(l.from.z,l.to.z,a.t)-Math.sin(l.angle)*offset;
  a.y=T.MathUtils.lerp(l.from.y,l.to.y,a.t);
}
function advance(a:Actor,delta:number,person:boolean,halfWidth=.81){
  const l=a.lane!;
  a.t+=a.speed*delta/l.length;
  if(a.t>=1){
    const options=l.to.lanes.filter(next=>next.to!==l.from&&(person?next.road[7]<4:next.through));
    const straight=options.filter(next=>Math.cos(next.angle-l.angle)>.68);
    const choices=straight.length&&random(a)<.66?straight:options;
    a.lane=choices[Math.floor(random(a)*choices.length)]??l.to.lanes.find(next=>next.to===l.from)??null;
    a.t=Math.max(0,(a.t-1)*l.length/Math.max(1,a.lane?.length??1));
  }
  if(a.lane){
    if(!person&&a.lane!==l)a.laneOffset=trafficLaneOffset(a.lane.road[4],Boolean(a.lane.road[8]),halfWidth);
    place(a,person?(a.lane.road[4]*.5+.83)*a.side:a.laneOffset);
  }
}
const dummy=new T.Object3D();
const wheelShape=new T.CylinderGeometry(.32,.32,.19,12).rotateZ(Math.PI/2);
function draw(m:T.InstancedMesh,i:number,x:number,y:number,z:number,yaw:number,visible=true,sx=1,sy=1,sz=1,tilt=0){
  dummy.position.set(x,visible?y:-150,z);dummy.rotation.set(tilt,yaw,0,"YXZ");dummy.scale.set(sx,sy,sz);dummy.updateMatrix();m.setMatrixAt(i,dummy.matrix);
}
function mesh(ref:RefObject<T.InstancedMesh|null>,count:number,geometry:React.ReactNode,material:React.ReactNode) {
  return <instancedMesh ref={ref} args={[undefined,undefined,count]} frustumCulled={false} count={0}>{geometry}{material}</instancedMesh>;
}

export function Traffic({chunks,city,loader}:{chunks:[string,Chunk][];city:City;loader:ChunkLoader}){
  const cars=useRef<T.InstancedMesh>(null),glass=useRef<T.InstancedMesh>(null),front=useRef<T.InstancedMesh>(null),rear=useRef<T.InstancedMesh>(null);
  const peds=useRef<T.InstancedMesh>(null),heads=useRef<T.InstancedMesh>(null), poles=useRef<T.InstancedMesh>(null),bulbs=useRef<T.InstancedMesh>(null),stripes=useRef<T.InstancedMesh>(null);
  const carPool=useRef(Array.from({length:carCount},(_,i)=>makeActor(i))),pedPool=useRef(Array.from({length:walkingCount},(_,i)=>makeActor(i+90)));
  const active=useRef({cars:[] as Lane[],walking:[] as Lane[],junctions:[] as Node[], onRoad:[] as Lane[], refresh:100, sim:0});
  const roadMap=useMemo(()=>graph(chunks,city),[chunks,city]);
  const limbs=useRef<T.InstancedMesh>(null), tyres=useRef<T.InstancedMesh>(null);
  const link=(actor:Actor)=>{
    if(actor.lane)actor.lane=roadMap.index.get(actor.lane.id)??null;
  };
  const {world,rapier}=useRapier();
  const carClearance=useMemo(()=>carScales.map(([x,y,z])=>new rapier.Cuboid(.81*x,.44*y,1.84*z)),[rapier]);
  const pedClearance=useMemo(()=>new rapier.Capsule(.48,.22),[rapier]);
  const moving=rapier.QueryFilterFlags.EXCLUDE_FIXED|rapier.QueryFilterFlags.EXCLUDE_SENSORS;
  const obstacle=useMemo(()=>(collider:RapierCollider)=>loader.isSolid(collider.handle),[loader]);
  const visiblePath=(actor:Actor,from:{x:number;y:number;z:number},shape:(typeof carClearance)[number]|typeof pedClearance,
    height:number,body?:RapierRigidBody)=>{
    const x=actor.x-from.x,z=actor.z-from.z;
    const movingStep=Math.hypot(x,z)>.001;
    const rotation={x:0,y:Math.sin(actor.angle*.5),z:0,w:Math.cos(actor.angle*.5)};
    const start={x:from.x,y:from.y+height,z:from.z};
    const motion={x,y:actor.y-from.y,z};
    if(!movingStep)return "clear";
    if(world.castShape(start,rotation,motion,shape,.025,1,false,rapier.QueryFilterFlags.ONLY_FIXED,undefined,undefined,undefined,obstacle))return "static";
    if(body&&world.castShape(start,rotation,motion,shape,.015,1,false,moving,undefined,undefined,body))return "traffic";
    return "clear";
  };
  const heardAt=useRef(0);
  const bodies=useRef<(RapierRigidBody|null)[]>([]);
  const shapes=useRef<(RapierCollider|null)[]>([]);
  useEffect(()=>{active.current.refresh=100;},[roadMap]);
  useEffect(()=>{
    bodies.current=carScales.map(()=>world.createRigidBody(rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(0,-150,0)));
    return ()=>{
      for(const body of bodies.current)if(body?.isValid())world.removeRigidBody(body);
      bodies.current=[];
      shapes.current=[];
      trafficDiagnostics.nearby="";
    };
  },[world,rapier]);
  function detachCollider(index:number){
    const collider=shapes.current[index];
    if(collider?.isValid())world.removeCollider(collider,true);
    shapes.current[index]=null;
  }

  // A reset can happen inside the same fixed step, before the render callback moves actors away.
  useBeforePhysicsStep(()=>{
    const now=Date.now();
    for(let i=0;i<carCount;i++){
      const shape=shapes.current[i];
      if(!shape?.isValid())continue;
      const {x,z}=shape.translation();
      if(overlapsRecovery(x,z,now))detachCollider(i);
    }
  });

  useFrame((_,raw)=>{
    const car=cars.current, cabin=glass.current, headlight=front.current, tail=rear.current;
    const ped=peds.current,head=heads.current,pole=poles.current,bulb=bulbs.current,stripe=stripes.current,legs=limbs.current,wheels=tyres.current;
    if(!car||!cabin||!headlight||!tail||!ped||!head||!pole||!bulb||!stripe||!legs||!wheels)return;
    const state=useGame.getState();
    if(!state.ready||state.paused)return;
    const [px,pz]=state.point, cfg=state.trafficEnabled?presets[state.quality]:quiet,dt=Math.min(.045,raw), a=active.current, now=Date.now();
    const playerVehicle=vehicles.find(vehicle=>vehicle.id===state.vehicle);
    const playerBuffer=state.mode==="drive"?Math.max(0,((playerVehicle?.length??4.4)-4.4)*.5):0;
    a.sim+=dt;a.refresh+=dt;
    if(a.refresh>1.5){
      a.refresh=0;
      a.cars=[];a.walking=[];a.onRoad=[];
      const fx=Math.sin(state.yaw),fz=Math.cos(state.yaw);
      for(const lane of roadMap.lanes){
        const d=Math.hypot(lane.from.x-px,lane.from.z-pz);
        if(d>19&&d<136&&lane.road[7]>=1&&lane.through)a.cars.push(lane);
        const dx=lane.from.x-px, dz=lane.from.z-pz, ahead=dx*fx+dz*fz;
        if(ahead>30&&ahead<108&&Math.abs(dx*fz-dz*fx)<14&&lane.road[7]>=2&&lane.through)a.onRoad.push(lane);
        if(d>12&&d<95&&lane.road[7]>=0&&lane.road[7]<=3)a.walking.push(lane);
      }
      a.onRoad.sort((l,r)=>Math.hypot(l.from.x-px,l.from.z-pz)-Math.hypot(r.from.x-px,r.from.z-pz));
      a.junctions=roadMap.junctions.filter(j=>Math.hypot(j.x-px,j.z-pz)<145).slice(0,junctionCount);
    }
    const reserved=new Map<string,Actor>();
    const nearby:string[]=[];
    for(const actor of carPool.current){
      const l=actor.lane;
      if(!l||!needsJunctionReservation(l.to.incoming,l.to.lanes.length))continue;
      const remaining=(1-actor.t)*l.length;
      if(remaining<6&&canEnterJunction(stateAt(l.to,l.angle,a.sim),remaining,actor.speed)){
        const other=reserved.get(l.to.id);
        if(!other||remaining<(1-other.t)*other.lane!.length)reserved.set(l.to.id,actor);
      }
    }
    for(let i=0;i<carCount;i++){
      const actor=carPool.current[i],body=bodies.current[i];
      const shape=carClearance[i], [sxBody,syBody,szBody]=carScales[i];
      const hullY=.49*syBody;
      link(actor);
      if(actor.lane&&(overlapsRecovery(actor.x,actor.z,now)||actor.blocked>5))actor.lane=null;
      if(i>=cfg.traffic)actor.lane=null;
      else if(!actor.lane||Math.hypot(actor.x-px,actor.z-pz)>225){
        const pick=i<3?a.onRoad[i*2]:undefined;
        actor.lane=pick??a.cars[Math.floor(random(actor)*a.cars.length)]??null;
        actor.t=random(actor)*.71;actor.speed=3+random(actor)*4;actor.blocked=0;
        if(actor.lane){
          actor.laneOffset=trafficLaneOffset(actor.lane.road[4],Boolean(actor.lane.road[8]),shape.halfExtents.x);
          place(actor,actor.laneOffset);
          const center={x:actor.x,y:actor.y+hullY,z:actor.z};
          const rotation={x:0,y:Math.sin(actor.angle*.5),z:0,w:Math.cos(actor.angle*.5)};
          if(Math.hypot(actor.x-px,actor.z-pz)<14||overlapsRecovery(actor.x,actor.z,now)||
            loader.solidAt(actor.x,actor.y+hullY,actor.z)||
            world.intersectionWithShape(center,rotation,shape,moving,undefined,undefined,body??undefined))actor.lane=null;
        }
      }
      if(actor.lane){
        const l=actor.lane,fx=Math.sin(l.angle),fz=Math.cos(l.angle);
        const halfWidth=shape.halfExtents.x;
        let offset=trafficLaneOffset(l.road[4],Boolean(l.road[8]),halfWidth);
        let speed=(l.road[7]>=3?12.5:l.road[7]>=2?9.5:6.6)*(state.weather==="Monsoon"?.73:1);
        const remaining=(1-actor.t)*l.length;
        const aspect=stateAt(l.to,l.angle,a.sim), priority=reserved.get(l.to.id);
        let backUp=false;
        if(!canEnterJunction(aspect,remaining,actor.speed)||priority&&priority!==actor&&priority.lane?.from!==l.from){
          speed=Math.min(speed,Math.max(0,(remaining-3.2)*1.35));
        }
        const avoid=(x:number,z:number,range:number,otherSpeed=0,buffer=0,headingDot=1)=>{
          const dx=x-actor.x,dz=z-actor.z, ahead=dx*fx+dz*fz;
          const side=dx*fz-dz*fx;
          const yieldOffset=l.road[8]?null:oncomingYieldOffset(l.road[4],halfWidth,ahead,side,headingDot);
          if(yieldOffset!==null)offset=Math.max(offset,yieldOffset);
          if(ahead>0&&ahead<15+buffer&&Math.abs(side)<range)speed=followingSpeed(speed,ahead-buffer,otherSpeed);
        };
        if(state.mode!=="drone"&&Math.abs(state.altitude-actor.y)<2.3){
          const reversing=state.mode==="drive"&&state.gear==="R";
          const headingDot=state.mode==="drive"?Math.cos(state.yaw-l.angle):1;
          const sameDirection=!reversing&&headingDot>.78;
          avoid(px,pz,state.mode==="walk"?1.2:2.1,sameDirection?state.speed/3.6:0,playerBuffer+(reversing?1:0),headingDot);
        }
        for(const other of carPool.current)if(other!==actor&&other.lane&&Math.abs(actor.y-other.y)<2){
          const difference=l.angle-other.angle;
          const headingDot=Math.cos(difference);
          if(actor.speed<.45&&other.speed<.45&&actor.t*l.length>.25){
            const dx=other.x-actor.x,dz=other.z-actor.z;
            if(shouldBackUpAtCrossing(dx*fx+dz*fz,dx*fz-dz*fx,difference))backUp=true;
          }
          // The reserved vehicle can approach the crossing queue at low speed.
          // The shape sweep still stops it when another body occupies its path.
          if(priority===actor&&other.lane.to===l.to&&Math.abs(headingDot)<.62){speed=Math.min(speed,3);continue;}
          avoid(other.x,other.z,1.6,headingDot>.6?other.speed:0,0,headingDot);
        }
        for(const other of pedPool.current)if(other.lane)avoid(other.x,other.z,1.12);
        actor.braking=backUp||speed<actor.speed-.66||speed<.48;
        actor.speed=T.MathUtils.damp(actor.speed,speed,actor.braking?5.3:1.65,dt);
        const before={x:actor.x,y:actor.y,z:actor.z,angle:actor.angle,lane:actor.lane,t:actor.t,laneOffset:actor.laneOffset,seed:actor.seed};
        if(backUp){
          actor.speed=0;
          actor.t=Math.max(.25/l.length,actor.t-dt*.8/l.length);
          place(actor,actor.laneOffset);
        }else{
          actor.laneOffset+=T.MathUtils.clamp(offset-actor.laneOffset,-dt*.65,dt*.65);
          advance(actor,dt,false,halfWidth);
        }
        const obstruction=actor.lane&&Math.hypot(actor.x-px,actor.z-pz)<110?
          visiblePath(actor,before,shape,hullY,body??undefined):"clear";
        if(obstruction!=="clear"){
          Object.assign(actor,before);actor.speed=0;actor.braking=true;
        }
        // Physical scenery can permanently close a spawned leg. A traffic queue
        // keeps its actors and collision bodies while the way ahead clears.
        actor.blocked=!backUp&&obstruction==="static"?actor.blocked+dt:0;
      }
      const {x,y,z,angle,lane}=actor, visible=Boolean(lane), sx=Math.sin(angle),sz=Math.cos(angle);
      const scooter=i%8===5, rickshaw=i%8===1;
      car.setColorAt(i,rickshaw?paintRickshaw:scooter?paintScooter:palettes[i%palettes.length]);
      cabin.setColorAt(i,rickshaw?glassRickshaw:scooter?glassScooter:glassCar);
      tail.setColorAt(i,actor.braking?brakeOn:brakeOff);
      draw(car,i,x,y+.43,z,angle,visible,sxBody,syBody,szBody);
      draw(cabin,i,x,y+(rickshaw?1.05:scooter?.84:.88),z,angle,visible,sxBody,rickshaw?1.55:scooter?.71:1,szBody);
      draw(headlight,i,x+sx*1.88*szBody,y+.55,z+sz*1.88*szBody,angle,visible,sxBody,1,1);
      draw(tail,i,x-sx*1.88*szBody,y+.55,z-sz*1.88*szBody,angle,visible,sxBody,1,1);
      for(let j=0;j<4;j++){
        const fore=(j<2?1:-1)*1.08*szBody, side=(scooter||rickshaw&&j<2?0:j%2===0?1:-1)*.77*sxBody;
        draw(wheels,i*4+j,x+sx*fore+sz*side,y+(scooter?.23:.31),z+sz*fore-sx*side,angle,visible&&(!scooter||j%2===0)&&(!rickshaw||j!==1),1,scooter?.72:1,scooter?.72:1);
      }
      if(body){
        const enabled=visible&&Math.hypot(x-px,z-pz)<95&&!overlapsRecovery(x,z,now);
        const position={x,y:y+hullY,z};
        const rotation={x:0,y:Math.sin(angle*.5),z:0,w:Math.cos(angle*.5)};
        if(enabled){
          if(!shapes.current[i]?.isValid()){
            body.setTranslation(position,true);
            body.setRotation(rotation,true);
            shapes.current[i]=world.createCollider(rapier.ColliderDesc.cuboid(.81*sxBody,.44*syBody,1.84*szBody),body);
          }
          body.setNextKinematicTranslation(position);
          body.setNextKinematicRotation(rotation);
          if(Math.hypot(x-px,z-pz)<32)nearby.push([x.toFixed(1),z.toFixed(1),(y+hullY).toFixed(1),actor.speed.toFixed(1),angle.toFixed(3)].join(","));
        }else if(shapes.current[i])detachCollider(i);
      }
    }
    trafficDiagnostics.nearby=nearby.join(";");
    for(let i=0;i<walkingCount;i++){
      const actor=pedPool.current[i];
      link(actor);
      if(i>=cfg.people){actor.lane=null;actor.crossing=null;}
      else if(!actor.lane||actor.blocked>4||Math.hypot(actor.x-px,actor.z-pz)>145){
        actor.lane=a.walking[Math.floor(random(actor)*a.walking.length)]??null;
        actor.t=random(actor)*.93;actor.speed=.93+random(actor)*.57;actor.crossing=null;actor.side=i%2?1:-1;actor.blocked=0;
        if(actor.lane){
          place(actor,(actor.lane.road[4]*.5+.83)*actor.side);
          if(loader.solidAt(actor.x,actor.y+.55,actor.z))actor.lane=null;
        }
      }
      const l=actor.lane, j=l?.to;
      const avoid=(range:number)=>carPool.current.some(other=>other.lane&&Math.hypot(actor.x-other.x,actor.z-other.z)<range);
      let stop=avoid(2.62);
      if(l&&j?.signal&&!actor.crossing&&actor.lastCross!==j.id&&i%3===0&&(1-actor.t)*l.length<=4.1){
        stop=true;
        if(canCross(stateAt(j,l.angle,a.sim),avoid(6.5))){
          const width=(l.road[4]+1.66)*actor.side;
          actor.crossing={x:actor.x,z:actor.z,toX:actor.x-Math.cos(l.angle)*width,toZ:actor.z+Math.sin(l.angle)*width,t:0};
        }
      }
      const prior={x:actor.x,y:actor.y,z:actor.z,angle:actor.angle,t:actor.t,lane:actor.lane};
      if(actor.crossing){
        const c=actor.crossing;
        c.t=Math.min(1,c.t+1.23*dt/Math.max(1,Math.hypot(c.toX-c.x,c.toZ-c.z)));
        actor.x=T.MathUtils.lerp(c.x,c.toX,c.t);actor.z=T.MathUtils.lerp(c.z,c.toZ,c.t);
        actor.angle=Math.atan2(c.toX-c.x,c.toZ-c.z);stop=false;
        if(c.t===1){actor.crossing=null;actor.lastCross=j?.id??"";actor.side*=-1;}
      }else if(l&&!stop)advance(actor,dt,true);
      if(actor.lane&&visiblePath(actor,prior,pedClearance,.77)!=="clear"){
        Object.assign(actor,prior);
        actor.crossing=null;actor.blocked+=dt;stop=true;
      }else actor.blocked=0;
      if(!stop)actor.stride+=dt*8.4;
      const {x,y,z,angle}=actor,bounce=stop?0:Math.sin(actor.stride*2)*.033;
      const visible=Boolean(actor.lane);
      ped.setColorAt(i,palettes[(i+3)%palettes.length]);
      draw(ped,i,x,y+.89+bounce,z,angle,visible);
      draw(head,i,x,y+1.40+bounce,z,angle,visible);
      for(let limb=0;limb<4;limb++){
        const arm=limb>=2, side=(limb%2===0?-1:1)*(arm?.242:.096), swing=Math.sin(actor.stride)*(limb%2===0?1:-1)*(arm?-.53:.74);
        const offset=Math.sin(swing)*(arm?-.109:.15), height=arm?.89:.29;
        legs.setColorAt(i*4+limb,arm?palettes[(i+3)%palettes.length]:palettes[6]);
        draw(legs,i*4+limb,x+Math.cos(angle)*side+Math.sin(angle)*offset,y+height+bounce,z-Math.sin(angle)*side+Math.cos(angle)*offset,angle,visible,arm?.72:1,arm?.75:1,1,stop?0:swing);
      }
    }
    if(a.sim-heardAt.current>.14){
      heardAt.current=a.sim;
      const ear=audioWorld.ear;
      const local=(actor:Actor)=>Math.hypot(actor.x-ear.x,actor.z-ear.z);
      audioWorld.traffic=carPool.current.filter(actor=>actor.lane&&local(actor)<102).sort((l,r)=>local(l)-local(r)).slice(0,5).map(actor=>{
        const rise=actor.y+.71;
        const x=actor.x-ear.x,y=rise-ear.y,z=actor.z-ear.z,distance=Math.hypot(x,y,z)||1;
        const blocked=Boolean(world.castRay(new rapier.Ray(ear,{x:x/distance,y:y/distance,z:z/distance}),distance,false,rapier.QueryFilterFlags.ONLY_FIXED));
        return {x:actor.x,y:rise,z:actor.z,vx:Math.sin(actor.angle)*actor.speed,vz:Math.cos(actor.angle)*actor.speed,
          level:.36+Math.min(1,actor.speed/17)*.64,blocked};
      });
      audioWorld.people=pedPool.current.filter(actor=>actor.lane&&local(actor)<36).slice(0,8).map(actor=>
        ({x:actor.x,y:actor.y+1.1,z:actor.z,vx:0,vz:0,level:.22}));
    }
    a.junctions.forEach((j,i)=>{
      const lane=j.lanes[0], angle=lane.angle, width=lane.road[4]*.57;
      const x=j.x+Math.cos(angle)*width,z=j.z-Math.sin(angle)*width;
      draw(pole,i,x,1.95,z,angle);
      draw(bulb,i,x,4.02,z,angle);
      const aspect=stateAt(j,angle,a.sim);bulb.setColorAt(i,colors[aspect==="green"?2:aspect==="amber"?1:0]);
      for(let bar=0;bar<5;bar++){
        const s=(bar-2)*.99;
        draw(stripe,i*5+bar,j.x+Math.cos(angle)*s-Math.sin(angle)*3.8,.092,j.z-Math.sin(angle)*s-Math.cos(angle)*3.8,angle);
      }
    });
    car.count=cabin.count=headlight.count=tail.count=cfg.traffic;
    ped.count=head.count=cfg.people;legs.count=cfg.people*4;wheels.count=cfg.traffic*4;
    pole.count=bulb.count=a.junctions.length;stripe.count=a.junctions.length*5;
    for(const item of [car,cabin,headlight,tail,ped,head,pole,bulb,stripe,legs,wheels]){
      item.instanceMatrix.needsUpdate=true;
      if(item.instanceColor)item.instanceColor.needsUpdate=true;
    }
  });
  return <>
    {mesh(cars,carCount,<boxGeometry args={[1.63,.62,3.74]}/>,<meshStandardMaterial metalness={.22} roughness={.55}/>)}
    {mesh(glass,carCount,<boxGeometry args={[1.31,.36,1.86]}/>,<meshStandardMaterial color="#55546a" metalness={.38} roughness={.46}/>)}
    {mesh(front,carCount,<boxGeometry args={[1.29,.078,.055]}/>,<meshBasicMaterial color="#f2dfb3"/>)}
    {mesh(rear,carCount,<boxGeometry args={[1.29,.076,.055]}/>,<meshBasicMaterial color="#e34d60"/>)}
    {mesh(peds,walkingCount,<capsuleGeometry args={[.20,.40,3,6]}/>,<meshStandardMaterial roughness={.87}/>)}
    {mesh(heads,walkingCount,<sphereGeometry args={[.14,8,6]}/>,<meshStandardMaterial color="#ac7e65"/>)}
    {mesh(limbs,walkingCount*4,<capsuleGeometry args={[.064,.39,3,5]}/>,<meshStandardMaterial roughness={.91}/>)}
    {mesh(tyres,carCount*4,<primitive object={wheelShape} attach="geometry"/>,<meshStandardMaterial color="#272b2b" roughness={.95}/>)}
    {mesh(poles,junctionCount,<cylinderGeometry args={[.064,.082,3.94,6]}/>,<meshStandardMaterial color="#433b4b"/>)}
    {mesh(bulbs,junctionCount,<boxGeometry args={[.23,.35,.14]}/>,<meshBasicMaterial toneMapped={false}/>)}
    {mesh(stripes,junctionCount*5,<boxGeometry args={[.59,.007,1.86]}/>,<meshStandardMaterial color="#d7ccc6"/>)}
  </>;
}
