"use client";

import { useEffect, useMemo } from "react";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { landmarksFor } from "@/game/navigation";
import { useGame } from "@/game/store";
import { toWorld, type City, type Point } from "@/game/geo";

const stone=new T.MeshStandardMaterial({color:"#a47b5b",roughness:.94});
const coping=new T.MeshStandardMaterial({color:"#d1bc92",roughness:.83});
const timber=new T.MeshStandardMaterial({color:"#5f483c",roughness:.89});
const rail=new T.MeshStandardMaterial({color:"#3b5950",metalness:.48,roughness:.53});
const hedge=new T.MeshStandardMaterial({color:"#63794a",roughness:.97});

class Monument {
  private parts=new Map<T.Material,T.BufferGeometry[]>();
  add(shape:T.BufferGeometry,material:T.Material,x:number,y:number,z:number,yaw=0){
    if(yaw)shape.rotateY(yaw);
    shape.translate(x,y,z);
    if(!this.parts.has(material))this.parts.set(material,[]);
    this.parts.get(material)!.push(shape);
  }
  box(material:T.Material,x:number,y:number,z:number,w:number,h:number,d:number,yaw=0){
    this.add(new T.BoxGeometry(w,h,d),material,x,y,z,yaw);
  }
  pillar(material:T.Material,x:number,y:number,z:number,r:number,h:number,segments=12){
    this.add(new T.CylinderGeometry(r,r,h,segments),material,x,y,z);
  }
  beam(material:T.Material,a:T.Vector3,b:T.Vector3,r:number){
    const span=b.clone().sub(a),shape=new T.CylinderGeometry(r,r,span.length(),6);
    shape.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),span.normalize()));
    const center=a.clone().lerp(b,.5);this.add(shape,material,center.x,center.y,center.z);
  }
  finish(){
    return [...this.parts].flatMap(([material,pieces])=>{
      const geometry=mergeGeometries(pieces);
      for(const piece of pieces)piece.dispose();
      return geometry?[{material,geometry}]:[];
    });
  }
}

function castle(m:Monument){
  for(const x of [-23,23])for(const z of [-24,24]){
    m.pillar(stone,x,5.75,z,6.0,11.5,18);m.pillar(coping,x,11.04,z,6.35,.56,18);
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6;
      m.box(coping,x+Math.cos(a)*5.25,11.8,z+Math.sin(a)*5.25,1.18,1.46,1.25,a);
    }
  }
  for(const side of [-1,1]){
    m.box(stone,side*23,4.4,0,3.4,8.8,45);
    m.box(coping,side*23,9,0,4,.47,45);
    for(let i=-19;i<20;i+=3.2)m.box(coping,side*23,9.68,i,3.8,1.02,1.42);
    for(const x of [-14,14])m.box(stone,x,4.4,side*24,19,8.8,3.7);
    m.box(stone,0,8.12,side*24,12,2.05,3.8);
    for(let i=-19;i<20;i+=3.2)m.box(coping,i,9.68,side*24,1.4,1.02,4.05);
  }
  m.box(timber,0,2.6,24,5.1,5.2,.19);
  for(let i=-11;i<=11;i+=3.6)m.box(stone,i,8.6,0,2.3,4.4,12.0);
}
function garden(m:Monument){
  m.pillar(coping,0,.18,0,6.2,.36,32);
  m.pillar(rail,0,.36,0,5.42,.11,32);
  m.pillar(coping,0,.91,0,.95,1.21);
  m.pillar(coping,0,1.48,0,2.15,.23,24);
  for(const x of [-12,12])for(const z of [-12,12]){
    m.box(hedge,x,.41,z,12,.82,1.5);
    m.box(hedge,x-5.25,.43,z+4,1.5,.86,8);
    m.box(hedge,x+5.25,.43,z+4,1.5,.86,8);
    m.box(coping,x,.26,z+8,12,.52,.20);
    m.box(timber,x,.63,z+7.43,2.1,.17,.65);
  }
  m.box(coping,0,.017,0,3.8,.04,43);m.box(coping,0,.015,0,42,.036,3.2);
}
function promenade(m:Monument){
  m.box(coping,0,.12,0,56,.24,7);
  m.box(stone,0,.46,-3.4,56,.77,.62);
  m.box(coping,0,.87,-3.4,56,.16,.84);
  for(let x=-27;x<28;x+=3)m.pillar(coping,x,.70,-3.15,.14,.63,7);
  for(const x of [-20,0,20]){
    for(const a of [-1,1])for(const b of [-1,1])m.pillar(stone,x+a*2.75,1.82,b*1.86,.23,3.5);
    m.box(timber,x,3.56,0,6.3,.4,4.66);
    const roof=new T.CylinderGeometry(0,4.18,2.25,4);roof.rotateY(Math.PI*.25);
    m.add(roof,stone,x,4.78,0);
    m.box(timber,x,.60,.8,3.4,.18,.65);
  }
}
function cable(m:Monument){
  for(const z of [-70,70]){
    for(const x of [-12.2,12.2]){
      m.box(stone,x,16,z,2.78,42,3.2);
      m.box(coping,x,36.6,z,3.24,1.2,3.52);
      for(let i=1;i<=6;i++)for(const side of [-1,1])m.beam(rail,new T.Vector3(x,36-i*1.7,z),new T.Vector3(x,6.45,z+i*10.2*side),.105);
    }
    m.box(coping,0,27.5,z,26,1.75,2.4);
  }
}
function weir(m:Monument){
  for(let z=-58;z<=58;z+=16){
    m.box(stone,0,2.0,z,14,4,.95);
    for(const x of [-7.2,7.2])m.box(coping,x,3.3,z,1.25,6.6,2.3);
  }
  for(const x of [-7,7])m.box(rail,x,6.4,0,.17,.8,120);
}
function Site({point,yaw=0,distance=750,feature}:{point:Point;yaw?:number;distance?:number;feature:(m:Monument)=>void}){
  const nearby=useGame(s=>Math.hypot(s.point[0]-point[0],s.point[1]-point[1])<distance);
  const parts=useMemo(()=>{
    if(!nearby)return [];
    const mesh=new Monument();feature(mesh);return mesh.finish();
  },[nearby,feature]);
  useEffect(()=>()=>{for(const p of parts)p.geometry.dispose();},[parts]);
  if(!nearby)return null;
  return <group position={[point[0],0,point[1]]} rotation-y={yaw}>
    {parts.map(({material,geometry})=><mesh key={material.uuid} material={material} geometry={geometry} receiveShadow/>)}
  </group>;
}

export function LandmarkScenery({city}:{city:City}){
  const places=useMemo(()=>landmarksFor(city.landmarks),[city]);
  const get=(name:string)=>places.find(p=>p.name===name)?.point;
  const dutch=get("Dutch Garden"), fort=get("Surat Castle"), lake=city.landmarks.find(p=>p.name==="Gopi Talav Park")?.point;
  const cableBridge=toWorld([72.79584,21.182159],city);
  const weirBridge=toWorld([72.804194,21.218944],city);
  return <>
    {dutch&&<Site point={dutch} feature={garden} yaw={-.25}/>}
    {fort&&<Site point={fort} feature={castle} yaw={-.26} distance={1100}/>}
    {lake&&<Site point={[lake[0]-9,lake[1]+19]} feature={promenade} yaw={-.89}/>}
    <Site point={cableBridge} yaw={.488} feature={cable} distance={1300}/>
    <Site point={weirBridge} yaw={.17} feature={weir} distance={900}/>
  </>;
}
