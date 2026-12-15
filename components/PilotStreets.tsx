"use client";

import {useEffect,useMemo} from "react";
import {CanvasTexture,SRGBColorSpace} from "three";
import {useGame} from "@/game/store";
import type {PilotPlace} from "@/game/pilot";

function MappedSign({place}:{place:PilotPlace}){
  const facade=place.facade!;
  const texture=useMemo(()=>{
    const c=document.createElement("canvas");c.width=512;c.height=120;
    const g=c.getContext("2d")!;
    g.fillStyle="#273c3c";g.fillRect(0,0,512,120);
    g.strokeStyle="#bbc8ba";g.lineWidth=3;g.strokeRect(5,5,502,110);
    g.fillStyle="#ece8d6";g.textAlign="center";g.textBaseline="middle";
    const scripts=[place.names?.gu,place.names?.hi,place.names?.en??place.name].filter(Boolean);
    for(let i=0;i<scripts.length;i++){
      g.font=`${scripts.length===1?35:27}px "Noto Sans Gujarati","Noto Sans Devanagari",Arial,sans-serif`;
      g.fillText(scripts[i]!,256,60+(i-(scripts.length-1)*.5)*32,485);
    }
    const map=new CanvasTexture(c);map.colorSpace=SRGBColorSpace;
    return map;
  },[place]);
  useEffect(()=>()=>texture.dispose(),[texture]);
  return <mesh position={[facade.point[0]+Math.sin(facade.yaw)*.035,2.95,facade.point[1]+Math.cos(facade.yaw)*.035]} rotation-y={facade.yaw}>
    <planeGeometry args={[facade.width,Math.min(.8,facade.width*.29)]}/>
    <meshStandardMaterial map={texture} roughness={.83}/>
  </mesh>;
}

export function PilotStreets(){
  const survey=useGame(s=>s.pilot);
  const cell=useGame(s=>`${Math.floor(s.point[0]/64)}_${Math.floor(s.point[1]/64)}`);
  const visible=useMemo(()=>{
    const [x,z]=cell.split("_").map(v=>(Number(v)+.5)*64);
    return (survey?.places??[]).filter(p=>p.evidence==="mapped"&&p.facade&&Math.hypot(p.point[0]-x,p.point[1]-z)<119).slice(0,12);
  },[survey,cell]);
  return <>{visible.map(place=><MappedSign key={place.id} place={place}/>)}</>;
}
