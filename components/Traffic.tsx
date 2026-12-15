"use client";

import { useFrame } from "@react-three/fiber";
import { CuboidCollider, RigidBody, type RapierCollider, type RapierRigidBody } from "@react-three/rapier";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import * as T from "three";
import type { Chunk, Road } from "@/game/geo";
import { presets, useGame } from "@/game/store";

type Lane = {road:Road; from:Node; to:Node; angle:number; length:number; reverse:boolean};
type Node = {x:number; z:number; y:number; lanes:Lane[]; signal:boolean};
type Actor = {lane:Lane|null; t:number; speed:number; seed:number; x:number;y:number;z:number;angle:number};
const carCount=32, walkingCount=16, junctionCount=20;
const palettes=["#c1bbc8","#d29c88","#b3aebf","#a4aa83","#cfb9af","#9679b8","#677c98","#cbb763"].map(v=>new T.Color(v));
const colors=["#ff4961","#ffc265","#77dc9f"].map(v=>new T.Color(v));
const makeActor=(i:number):Actor=>({lane:null,t:0,speed:0,seed:7141+i*17329,x:0,y:0,z:0,angle:0});
const random=(a:Actor)=>{a.seed=(Math.imul(a.seed,1664525)+1013904223)>>>0;return a.seed/4294967296;};

function graph(chunks:Chunk[]) {
  const nodes=new Map<string,Node>(), lanes:Lane[]=[];
  function node(x:number,z:number,y:number){
    const id=`${Math.round(x*.72)},${Math.round(z*.72)},${Math.round(y*.45)}`;
    let n=nodes.get(id);
    if(!n){n={x,z,y,lanes:[],signal:false};nodes.set(id,n);}
    return n;
  }
  for(const chunk of chunks)for(const road of chunk.r){
    if(road[7]<0)continue;
    const a=node(road[0],road[1],road[5]),b=node(road[2],road[3],road[6]);
    const length=Math.hypot(b.x-a.x,b.z-a.z);
    if(length<1.1)continue;
    function lane(from:Node,to:Node,reverse:boolean){
      if(from.lanes.some(l=>l.to===to))return;
      const l={road,from,to,length,reverse,angle:Math.atan2(to.x-from.x,to.z-from.z)};
      from.lanes.push(l);lanes.push(l);
    }
    lane(a,b,false);if(!road[8])lane(b,a,true);
  }
  const junctions=[...nodes.values()].filter(node=>{
    node.signal=node.y<.28&&node.lanes.length>=3&&node.lanes.filter(lane=>lane.road[7]>=2).length>=2;
    return node.signal;
  });
  return {lanes,junctions};
}
function stateAt(j:Node,yaw:number,t:number){
  if(!j.signal)return 2;
  const stage=(t+Math.abs(Math.floor(j.x+j.z))%23+(Math.abs(Math.sin(yaw))>.71?0:12))%24;
  return stage<9?2:stage<10.7?1:0;
}
function place(a:Actor,offset:number) {
  const l=a.lane!;
  a.angle=l.angle;
  a.x=T.MathUtils.lerp(l.from.x,l.to.x,a.t)+Math.cos(l.angle)*offset;
  a.z=T.MathUtils.lerp(l.from.z,l.to.z,a.t)-Math.sin(l.angle)*offset;
  a.y=T.MathUtils.lerp(l.from.y,l.to.y,a.t);
}
function advance(a:Actor,delta:number,person:boolean){
  const l=a.lane!;
  a.t+=a.speed*delta/l.length;
  if(a.t>=1){
    const options=l.to.lanes.filter(next=>next.to!==l.from&&(!person||next.road[7]<4));
    const straight=options.filter(next=>Math.cos(next.angle-l.angle)>.68);
    const choices=straight.length&&random(a)<.66?straight:options;
    a.lane=choices[Math.floor(random(a)*choices.length)]??l.to.lanes.find(next=>next.to===l.from)??null;
    a.t=0;
  }
  if(a.lane)place(a,person?a.lane.road[4]*.5+.83:a.lane.road[4]*.23);
}
const dummy=new T.Object3D();
function draw(m:T.InstancedMesh,i:number,x:number,y:number,z:number,yaw:number,visible=true){
  dummy.position.set(x,visible?y:-150,z);dummy.rotation.set(0,yaw,0);dummy.updateMatrix();m.setMatrixAt(i,dummy.matrix);
}
function mesh(ref:RefObject<T.InstancedMesh|null>,count:number,geometry:React.ReactNode,material:React.ReactNode) {
  return <instancedMesh ref={ref} args={[undefined,undefined,count]} frustumCulled={false} count={0}>{geometry}{material}</instancedMesh>;
}

export function Traffic({chunks}:{chunks:Chunk[]}){
  const cars=useRef<T.InstancedMesh>(null),glass=useRef<T.InstancedMesh>(null),front=useRef<T.InstancedMesh>(null),rear=useRef<T.InstancedMesh>(null);
  const peds=useRef<T.InstancedMesh>(null),heads=useRef<T.InstancedMesh>(null), poles=useRef<T.InstancedMesh>(null),bulbs=useRef<T.InstancedMesh>(null),stripes=useRef<T.InstancedMesh>(null);
  const carPool=useRef(Array.from({length:carCount},(_,i)=>makeActor(i))),pedPool=useRef(Array.from({length:walkingCount},(_,i)=>makeActor(i+90)));
  const active=useRef({cars:[] as Lane[],walking:[] as Lane[],junctions:[] as Node[], onRoad:[] as Lane[], refresh:100, sim:0});
  const roadMap=useMemo(()=>graph(chunks),[chunks]);
  const laneSet=useMemo(()=>new Set(roadMap.lanes),[roadMap]);
  const bodies=useRef<(RapierRigidBody|null)[]>([]);
  const shapes=useRef<(RapierCollider|null)[]>([]);
  useEffect(()=>{active.current.refresh=100;},[roadMap]);

  useFrame((_,raw)=>{
    const car=cars.current, cabin=glass.current, headlight=front.current, tail=rear.current;
    const ped=peds.current,head=heads.current,pole=poles.current,bulb=bulbs.current,stripe=stripes.current;
    if(!car||!cabin||!headlight||!tail||!ped||!head||!pole||!bulb||!stripe)return;
    const state=useGame.getState();
    if(!state.ready||state.paused)return;
    const [px,pz]=state.point, cfg=presets[state.quality],dt=Math.min(.045,raw), a=active.current;
    a.sim+=dt;a.refresh+=dt;
    if(a.refresh>1.5){
      a.refresh=0;
      a.cars=[];a.walking=[];a.onRoad=[];
      const fx=Math.sin(state.yaw),fz=Math.cos(state.yaw);
      for(const lane of roadMap.lanes){
        const d=Math.hypot(lane.from.x-px,lane.from.z-pz);
        if(d>19&&d<136&&lane.road[7]>=1)a.cars.push(lane);
        const dx=lane.from.x-px, dz=lane.from.z-pz, ahead=dx*fx+dz*fz;
        if(ahead>30&&ahead<108&&Math.abs(dx*fz-dz*fx)<14&&lane.road[7]>=2)a.onRoad.push(lane);
        if(d>12&&d<95&&lane.road[7]>=0&&lane.road[7]<=3)a.walking.push(lane);
      }
      a.onRoad.sort((l,r)=>Math.hypot(l.from.x-px,l.from.z-pz)-Math.hypot(r.from.x-px,r.from.z-pz));
      a.junctions=roadMap.junctions.filter(j=>Math.hypot(j.x-px,j.z-pz)<145).slice(0,junctionCount);
    }
    for(let i=0;i<carCount;i++){
      const actor=carPool.current[i],body=bodies.current[i],shape=shapes.current[i];
      if(i>=cfg.traffic)actor.lane=null;
      else if(!actor.lane||!laneSet.has(actor.lane)||Math.hypot(actor.x-px,actor.z-pz)>225){
        const pick=i<3?a.onRoad[i*2]:undefined;
        actor.lane=pick??a.cars[Math.floor(random(actor)*a.cars.length)]??null;
        actor.t=random(actor)*.71;actor.speed=3+random(actor)*4;
        if(actor.lane)place(actor,actor.lane.road[4]*.23);
      }
      if(actor.lane){
        const l=actor.lane,fx=Math.sin(l.angle),fz=Math.cos(l.angle);
        let speed=l.road[7]>=3?12.5:l.road[7]>=2?9.5:6.6;
        if(stateAt(l.to,l.angle,a.sim)!==2)speed=Math.min(speed,Math.max(0,((1-actor.t)*l.length-3.6)*1.5));
        const avoid=(x:number,z:number,range:number)=>{
          const dx=x-actor.x,dz=z-actor.z, ahead=dx*fx+dz*fz;
          if(ahead>0&&ahead<15&&Math.abs(dx*fz-dz*fx)<range)speed=Math.min(speed,Math.max(0,(ahead-4.8)*1.1));
        };
        if(state.altitude<5)avoid(px,pz,state.mode==="walk"?1.2:2.1);
        for(const other of carPool.current)if(other!==actor&&other.lane&&Math.abs(actor.y-other.y)<2)avoid(other.x,other.z,1.6);
        for(const other of pedPool.current)if(other.lane)avoid(other.x,other.z,1.12);
        actor.speed=T.MathUtils.damp(actor.speed,speed,speed<actor.speed?7.3:2.1,dt);
        advance(actor,dt,false);
      }
      const {x,y,z,angle,lane}=actor, visible=Boolean(lane), sx=Math.sin(angle),sz=Math.cos(angle);
      car.setColorAt(i,palettes[i%palettes.length]);
      draw(car,i,x,y+.47,z,angle,visible);draw(cabin,i,x,y+.91,z,angle,visible);
      draw(headlight,i,x+sx*1.88,y+.58,z+sz*1.88,angle,visible);draw(tail,i,x-sx*1.88,y+.58,z-sz*1.88,angle,visible);
      if(body&&shape){
        const enabled=visible&&Math.hypot(x-px,z-pz)<95;
        const position={x,y:y+.49,z};
        if(enabled&&!shape.isEnabled())body.setTranslation(position,true);
        shape.setEnabled(enabled);
        if(enabled){
          body.setNextKinematicTranslation(position);
          body.setNextKinematicRotation({x:0,y:Math.sin(angle*.5),z:0,w:Math.cos(angle*.5)});
        }
      }
    }
    for(let i=0;i<walkingCount;i++){
      const actor=pedPool.current[i];
      if(i>=cfg.people)actor.lane=null;
      else if(!actor.lane||!laneSet.has(actor.lane)||Math.hypot(actor.x-px,actor.z-pz)>145){
        actor.lane=a.walking[Math.floor(random(actor)*a.walking.length)]??null;
        actor.t=random(actor)*.93;actor.speed=.93+random(actor)*.57;
        if(actor.lane)place(actor,actor.lane.road[4]*.5+.83);
      }
      const stop=actor.lane&&((1-actor.t)*actor.lane.length<1.6&&actor.lane.to.signal&&stateAt(actor.lane.to,actor.lane.angle,a.sim)===2
        ||carPool.current.some(other=>other.lane&&Math.hypot(actor.x-other.x,actor.z-other.z)<2.7));
      if(actor.lane&&!stop)advance(actor,dt,true);
      const {x,y,z,angle}=actor,bounce=stop?0:Math.sin(a.sim*9+i)*.044;
      ped.setColorAt(i,palettes[(i+3)%palettes.length]);
      draw(ped,i,x,y+.77+bounce,z,angle,Boolean(actor.lane));
      draw(head,i,x,y+1.41+bounce,z,angle,Boolean(actor.lane));
    }
    a.junctions.forEach((j,i)=>{
      const lane=j.lanes[0], angle=lane.angle, width=lane.road[4]*.57;
      const x=j.x+Math.cos(angle)*width,z=j.z-Math.sin(angle)*width;
      draw(pole,i,x,1.95,z,angle);
      draw(bulb,i,x,4.02,z,angle);
      bulb.setColorAt(i,colors[stateAt(j,angle,a.sim)]);
      for(let bar=0;bar<5;bar++){
        const s=(bar-2)*.99;
        draw(stripe,i*5+bar,j.x+Math.cos(angle)*s-Math.sin(angle)*3.8,.092,j.z-Math.sin(angle)*s-Math.cos(angle)*3.8,angle);
      }
    });
    car.count=cabin.count=headlight.count=tail.count=cfg.traffic;
    ped.count=head.count=cfg.people;
    pole.count=bulb.count=a.junctions.length;stripe.count=a.junctions.length*5;
    for(const item of [car,cabin,headlight,tail,ped,head,pole,bulb,stripe]){
      item.instanceMatrix.needsUpdate=true;
      if(item.instanceColor)item.instanceColor.needsUpdate=true;
    }
  });
  return <>
    {Array.from({length:carCount},(_,i)=><RigidBody key={i} ref={body=>{bodies.current[i]=body;}} type="kinematicPosition" position={[0,-150,0]} colliders={false}>
      <CuboidCollider ref={shape=>{shapes.current[i]=shape;}} args={[.81,.44,1.84]}/>
    </RigidBody>)}
    {mesh(cars,carCount,<boxGeometry args={[1.63,.62,3.74]}/>,<meshStandardMaterial metalness={.22} roughness={.55}/>)}
    {mesh(glass,carCount,<boxGeometry args={[1.31,.36,1.86]}/>,<meshStandardMaterial color="#55546a" metalness={.38} roughness={.46}/>)}
    {mesh(front,carCount,<boxGeometry args={[1.29,.078,.055]}/>,<meshBasicMaterial color="#f2dfb3"/>)}
    {mesh(rear,carCount,<boxGeometry args={[1.29,.076,.055]}/>,<meshBasicMaterial color="#e34d60"/>)}
    {mesh(peds,walkingCount,<capsuleGeometry args={[.16,.65,3,6]}/>,<meshStandardMaterial roughness={.87}/>)}
    {mesh(heads,walkingCount,<sphereGeometry args={[.14,8,6]}/>,<meshStandardMaterial color="#ac7e65"/>)}
    {mesh(poles,junctionCount,<cylinderGeometry args={[.064,.082,3.94,6]}/>,<meshStandardMaterial color="#433b4b"/>)}
    {mesh(bulbs,junctionCount,<boxGeometry args={[.23,.35,.14]}/>,<meshBasicMaterial toneMapped={false}/>)}
    {mesh(stripes,junctionCount*5,<boxGeometry args={[.59,.007,1.86]}/>,<meshStandardMaterial color="#d7ccc6"/>)}
  </>;
}
