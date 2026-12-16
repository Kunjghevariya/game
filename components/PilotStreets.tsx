"use client";

import {useEffect,useMemo,useState} from "react";
import {SRGBColorSpace,TextureLoader,type Texture} from "three";
import {useGame} from "@/game/store";
import {loadStorefronts,storefrontRoot,type Storefront} from "@/game/storefronts";

function VerifiedSign({storefront}:{storefront:Storefront}){
  const {point,yaw,height,width,signHeight,image}=storefront;
  const [texture,setTexture]=useState<Texture>();
  useEffect(()=>{
    let active=true;
    const loaded=new TextureLoader().load(`${storefrontRoot}/${image}`,result=>{
      if(!active){result.dispose();return;}
      result.colorSpace=SRGBColorSpace;
      setTexture(result);
    },undefined,()=>{});
    return ()=>{active=false;loaded.dispose();};
  },[image]);
  if(!texture)return null;
  return <mesh position={[point[0]+Math.sin(yaw)*.04,height,point[1]+Math.cos(yaw)*.04]} rotation-y={yaw}>
    <planeGeometry args={[width,signHeight]}/>
    <meshStandardMaterial map={texture} roughness={.85}/>
  </mesh>;
}

export function PilotStreets(){
  const cell=useGame(s=>`${Math.floor(s.point[0]/64)}_${Math.floor(s.point[1]/64)}`);
  const replacements=useGame(s=>s.captureFootprints);
  const [storefronts,setStorefronts]=useState<Storefront[]>([]);
  useEffect(()=>{
    let active=true;
    void loadStorefronts().then(result=>{if(active)setStorefronts(result);}).catch(()=>{});
    return ()=>{active=false;};
  },[]);
  const visible=useMemo(()=>{
    const [x,z]=cell.split("_").map(v=>(Number(v)+.5)*64);
    const detailed=new Set(Object.values(replacements).flat());
    return storefronts.filter(item=>!detailed.has(item.footprint)&&Math.hypot(item.point[0]-x,item.point[1]-z)<116).slice(0,12);
  },[cell,storefronts,replacements]);
  return <>{visible.map(item=><VerifiedSign key={item.placeId} storefront={item}/>)}</>;
}
