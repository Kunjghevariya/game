"use client";

import {useFrame,useThree} from "@react-three/fiber";
import {useEffect,useMemo,useRef,type RefObject} from "react";
import * as T from "three";
import {useGame,type Vehicle} from "@/game/store";

const rubber=new T.MeshStandardMaterial({color:"#171918",roughness:.83});
const polymer=new T.MeshStandardMaterial({color:"#272d2b",roughness:.72,metalness:.05});
const metal=new T.MeshStandardMaterial({color:"#6b726f",roughness:.58,metalness:.58});

export function cockpitEye(spec:Vehicle){
  const bike=spec.id==="motorcycle"||spec.id==="scooter";
  return {x:bike||spec.id==="rickshaw"?0:-spec.width*.23,y:bike?1.14:spec.height*(spec.id==="bus"?.77:.76),z:spec.length*.17};
}

export function Cockpit({spec,steering}:{spec:Vehicle;steering:RefObject<{steerAngle:number}>}){
  const quality=useGame(s=>s.quality);
  const reversing=useGame(s=>s.gear==="R");
  const {gl,scene}=useThree();
  const mirror=useRef<T.Mesh>(null),wheel=useRef<T.Group>(null),wiper=useRef<T.Group>(null);
  const eye=cockpitEye(spec),bike=spec.id==="motorcycle"||spec.id==="scooter";
  const rear=useMemo(()=>{
    const camera=new T.PerspectiveCamera(71,2.44,.16,130);
    const target=new T.WebGLRenderTarget(180,74);
    return {camera,target,point:new T.Vector3(),direction:new T.Vector3(),rotation:new T.Quaternion(),last:0};
  },[]);
  const display=useMemo(()=>{
    const c=document.createElement("canvas");c.width=384;c.height=146;
    const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;
    return {c,ctx:c.getContext("2d")!,texture,text:""};
  },[]);
  useEffect(()=>()=>{rear.target.dispose();display.texture.dispose();},[rear,display]);
  const rearView=!bike&&(quality==="High"||quality==="Ultra"||quality==="Medium"&&reversing);
  useFrame(({clock})=>{
    const state=useGame.getState();
    if(wheel.current)wheel.current.rotation.z=steering.current.steerAngle*(bike?.34:2.6);
    if(wiper.current){
      wiper.current.visible=state.weather==="Rain"||state.weather==="Monsoon";
      const speed=state.weather==="Monsoon"?5.5:3.4;
      wiper.current.rotation.z=.11+Math.max(0,Math.sin(clock.elapsedTime*speed))*.97;
    }
    const text=`${state.speed}|${state.gear}|${Math.round(state.rpm*16)}`;
    if(text!==display.text){
      const {ctx,texture}=display;
      display.text=text;
      ctx.fillStyle="#131e20";ctx.fillRect(0,0,384,146);
      ctx.font="600 60px monospace";ctx.fillStyle="#dbf5ec";ctx.fillText(String(state.speed).padStart(2,"0"),29,81);
      ctx.font="22px monospace";ctx.fillText("km/h",141,78);
      ctx.fillStyle="#a7cdb4";ctx.fillText(state.gear,306,77);
      for(let i=0;i<16;i++){
        ctx.fillStyle=i<state.rpm*16?(i<13?"#80c6a0":"#f4a46c"):"#344648";
        ctx.fillRect(22+i*21,106,16,12);
      }
      texture.needsUpdate=true;
    }
    if(!rearView||!mirror.current||state.paused||clock.elapsedTime-rear.last<.22)return;
    rear.last=clock.elapsedTime;
    const root=mirror.current.parent!;
    root.getWorldQuaternion(rear.rotation);
    rear.point.set(0,.4,-spec.length*.52);root.localToWorld(rear.point);
    rear.direction.set(0,-.07,-1).applyQuaternion(rear.rotation);
    rear.camera.position.copy(rear.point);rear.camera.lookAt(rear.point.add(rear.direction));
    const prior=gl.getRenderTarget();
    const update=gl.shadowMap.autoUpdate;
    mirror.current.visible=false;gl.shadowMap.autoUpdate=false;
    try{gl.setRenderTarget(rear.target);gl.render(scene,rear.camera);}
    finally{gl.setRenderTarget(prior);gl.shadowMap.autoUpdate=update;mirror.current.visible=true;}
  });
  return <group>
    {!bike&&<>
      <mesh position={[0,eye.y-.34,eye.z+.76]} material={polymer}><boxGeometry args={[spec.width*.94,.23,.46]}/></mesh>
      <mesh position={[0,eye.y+.47,eye.z+.92]} material={polymer}><boxGeometry args={[spec.width*.94,.091,.15]}/></mesh>
      {[-1,1].map(sign=><mesh key={sign} rotation-z={sign*.126} position={[sign*spec.width*.455,eye.y+.065,eye.z+.90]} material={polymer}>
        <boxGeometry args={[.067,.85,.098]}/>
      </mesh>)}
      <mesh position={[0,eye.y+.375,eye.z+.817]} rotation-x={-.39} material={rubber}>
        <boxGeometry args={[.038,.17,.051]}/>
      </mesh>
      <mesh position={[0,eye.y+.266,eye.z+.834]} material={rubber}>
        <boxGeometry args={[.328,.141,.019]}/>
      </mesh>
      <mesh ref={mirror} position={[0,eye.y+.266,eye.z+.822]} rotation-y={Math.PI}>
        <planeGeometry args={[.32,.13]}/>
        {rearView?<meshBasicMaterial map={rear.target.texture} side={T.DoubleSide}/>:<meshStandardMaterial color="#9ca9a5" roughness={.22} metalness={.9} side={T.DoubleSide}/>}
      </mesh>
      <group ref={wiper} position={[.25,eye.y-.26,eye.z+.95]}>
        <mesh position={[-.21,.076,0]} rotation-z={-.27} material={rubber}><boxGeometry args={[.47,.021,.018]}/></mesh>
        <mesh position={[-.50,.16,0]} material={rubber}><boxGeometry args={[.29,.038,.018]}/></mesh>
      </group>
    </>}
    <mesh position={[eye.x,eye.y-(bike?.198:.165),eye.z+.63]} rotation-y={Math.PI}>
      <planeGeometry args={[bike?.24:.37,bike?.09:.125]}/>
      <meshBasicMaterial map={display.texture} side={T.DoubleSide}/>
    </mesh>
    <group ref={wheel} position={[eye.x,eye.y-(bike?.27:.306),eye.z+(bike?.48:.40)]}>
      {bike?<mesh material={metal}><boxGeometry args={[.63,.043,.041]}/></mesh>:<>
        <mesh material={rubber}><torusGeometry args={[.155,.021,8,32]}/></mesh>
        <mesh material={metal}><boxGeometry args={[.30,.035,.028]}/></mesh>
        <mesh material={polymer}><circleGeometry args={[.069,20]}/></mesh>
      </>}
    </group>
  </group>;
}
