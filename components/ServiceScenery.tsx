"use client";

import { useMemo } from "react";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import type { City } from "@/game/geo";
import { roomFloor, serviceSites, type ServiceSite } from "@/game/services";
import { useGame } from "@/game/store";

function BuildingPart({position,size,color,metalness=0}:{position:[number,number,number];size:[number,number,number];color:string;metalness?:number}){
  return <mesh position={position} receiveShadow><boxGeometry args={size}/><meshStandardMaterial color={color} roughness={.74} metalness={metalness}/></mesh>;
}

function StreetSite({site}:{site:ServiceSite}){
  const visible=useGame(s=>Math.hypot(s.point[0]-site.point[0],s.point[1]-site.point[1])<320);
  if(!visible)return null;
  const fuel=site.kind==="fuel";
  if(site.kind==="pavilion")return null;
  return <group position={[site.point[0],0,site.point[1]]} rotation-y={-.88}>
    <RigidBody type="fixed" colliders={false}>
      {[-1,1].map(side=><group key={side}>
        <CuboidCollider args={[.23,1.77,.26]} position={[side*4.3,1.78,-1.9]}/>
        <CuboidCollider args={[.415,.73,.36]} position={[side*2.6,.73,-1.1]}/>
      </group>)}
      {!fuel&&<CuboidCollider args={[4.45,1.35,.155]} position={[0,1.37,-3.7]}/>}
    </RigidBody>
    <BuildingPart position={[0,.06,0]} size={[fuel?14:10,.28,7.5]} color="#8e8d77"/>
    {[-1,1].map(side=><group key={side}>
      <BuildingPart position={[side*4.3,1.78,-1.9]} size={[.46,3.55,.52]} color={fuel?"#727e6a":"#62534c"}/>
      <BuildingPart position={[side*2.6,.73,-1.1]} size={[.83,1.46,.72]} color={fuel?"#936649":"#496158"}/>
      {fuel&&<BuildingPart position={[side*2.6,1.05,-.72]} size={[.53,.37,.06]} color="#e7bd83" metalness={.2}/>}
    </group>)}
    <BuildingPart position={[0,3.45,-.78]} size={[fuel?12.9:10,.33,5.6]} color={fuel?"#e0ad68":"#736452"}/>
    <BuildingPart position={[0,3.37,1.98]} size={[fuel?13:10,.61,.17]} color={fuel?"#455e58":"#a47959"}/>
    {!fuel&&<BuildingPart position={[0,1.37,-3.7]} size={[8.9,2.7,.31]} color="#38524e" metalness={.27}/>}
  </group>;
}

function ChaiStand({city}:{city:City}){
  const [x,z,yaw]=city.spawn;
  const sx=x+Math.sin(yaw)*35+Math.cos(yaw)*9.8,sz=z+Math.cos(yaw)*35-Math.sin(yaw)*9.8;
  const visible=useGame(s=>Math.hypot(s.point[0]-sx,s.point[1]-sz)<145);
  if(!visible)return null;
  return <group position={[sx,0,sz]} rotation-y={yaw+Math.PI/2}>
    <RigidBody type="fixed" colliders={false}><CuboidCollider args={[1.17,.54,.635]} position={[0,.57,0]}/></RigidBody>
    <BuildingPart position={[0,.57,0]} size={[2.34,1.08,1.27]} color="#75575a"/>
    <BuildingPart position={[0,1.11,0]} size={[2.53,.13,1.35]} color="#c3a278"/>
    {[-1,1].map(side=><group key={side}>
      <BuildingPart position={[side*1.04,1.30,-.58]} size={[.074,2.6,.074]} color="#46382f"/>
      <BuildingPart position={[side*.64,1.27,.065]} size={[.38,.20,.55]} color={side===1?"#deac66":"#ad7753"}/>
    </group>)}
    <BuildingPart position={[0,2.56,0]} size={[2.85,.12,1.75]} color="#b86c4b"/>
    <BuildingPart position={[0,2.49,.91]} size={[2.85,.23,.064]} color="#d99563"/>
    <group position={[.27,0,-.67]}>
      <mesh position={[0,.92,0]}><capsuleGeometry args={[.16,.58,4,8]}/><meshStandardMaterial color="#b67e62"/></mesh>
      <mesh position={[0,1.53,0]}><sphereGeometry args={[.143,9,7]}/><meshStandardMaterial color="#9a6d54"/></mesh>
      <BuildingPart position={[-.087,.43,0]} size={[.12,.66,.17]} color="#324b47"/>
      <BuildingPart position={[.087,.43,0]} size={[.12,.66,.17]} color="#324b47"/>
    </group>
  </group>;
}

export function ServiceScenery({city}:{city:City}){
  const sites=useMemo(()=>serviceSites(city),[city]);
  const interior=useGame(s=>s.interior),realLife=useGame(s=>s.realLife);
  return <>
    {!realLife&&<ChaiStand city={city}/>}
    {sites.map(site=><StreetSite site={site} key={site.id}/>)}
    {interior&&<group position={[interior.point[0],roomFloor,interior.point[1]]}>
      <pointLight color="#ffddac" position={[0,3.2,0]} intensity={81} distance={12}/>
      <pointLight color="#a6d1dd" position={[0,2.4,3]} intensity={25} distance={10}/>
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[5.2,.15,4.6]} position={[0,-.15,0]}/>
        <CuboidCollider args={[.16,2.0,4.6]} position={[-5,1.9,0]}/>
        <CuboidCollider args={[.16,2.0,4.6]} position={[5,1.9,0]}/>
        <CuboidCollider args={[5.1,2.0,.16]} position={[0,1.9,-4.45]}/>
        <CuboidCollider args={[5.1,2.0,.16]} position={[0,1.9,4.45]}/>
      </RigidBody>
      <BuildingPart position={[0,-.055,0]} size={[10.2,.11,9]} color={interior.kind==="workshop"?"#77817a":"#aa8f6f"}/>
      <BuildingPart position={[0,3.62,0]} size={[10.2,.12,9]} color="#6d6d57"/>
      <BuildingPart position={[-5,1.8,0]} size={[.32,3.6,9]} color="#aba089"/>
      <BuildingPart position={[5,1.8,0]} size={[.32,3.6,9]} color="#aba089"/>
      <BuildingPart position={[0,1.8,-4.44]} size={[10.1,3.6,.32]} color="#9e947e"/>
      <BuildingPart position={[0,1.8,4.44]} size={[10.1,3.6,.32]} color="#9e947e"/>
      <BuildingPart position={[0,1.1,4.23]} size={[1.57,2.2,.15]} color="#486260"/>
      {[[-3,-3],[3,-3],[-3,2],[3,2]].map(([x,z],i)=><group key={i}>
        <BuildingPart position={[x,.91,z]} size={[1.9,.12,.73]} color="#877153"/>
        <BuildingPart position={[x,.43,z]} size={[1.64,.86,.58]} color="#5e5244"/>
        {[-.55,.14,.51].map(dx=><BuildingPart key={dx} position={[x+dx,1.08,z]} size={[.23,.31,.27]} color={dx<0?"#d4af73":"#586e60"}/>)}
      </group>)}
      <mesh position={[0,3.44,0]}><boxGeometry args={[3.1,.09,.19]}/><meshBasicMaterial color="#ffe5b8" toneMapped={false}/></mesh>
    </group>}
  </>;
}
