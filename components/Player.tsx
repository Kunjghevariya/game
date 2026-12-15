"use client";

import { useFrame, useLoader, useThree } from "@react-three/fiber";
import { CapsuleCollider, CuboidCollider, RigidBody, useBeforePhysicsStep, useRapier, type RapierCollider, type RapierRigidBody } from "@react-three/rapier";
import { Suspense, useEffect, useMemo, useRef } from "react";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import * as T from "three";
import type { ChunkLoader } from "@/game/chunks";
import { projectOnRoad, type City } from "@/game/geo";
import { look, pressed } from "@/game/input";
import { announce, useGame, vehicles, type Vehicle } from "@/game/store";

const assetRoot=(process.env.NEXT_PUBLIC_ASSET_URL||"").replace(/\/$/,"");
export const modelPath=(id:string)=>`${assetRoot}/models/${id}.glb`;

export function CarModel({spec,modelRef}: {spec:Vehicle; modelRef:React.RefObject<T.Group|null>}) {
  const gltf=useLoader(GLTFLoader,modelPath(spec.id),loader=>loader.setMeshoptDecoder(MeshoptDecoder));
  const clone=useMemo(()=>{
    const group=gltf.scene.clone(true);
    group.traverse(node=>{if(node instanceof T.Mesh){node.castShadow=true;node.receiveShadow=true;}});
    return group;
  },[gltf]);
  return <group ref={modelRef}><primitive object={clone}/></group>;
}

function Driver({model}: {model:React.RefObject<T.Group|null>}) {
  return <group ref={model}>
    <group position={[0,1.17,0]}>
      <mesh castShadow><capsuleGeometry args={[.24,.32,5,8]}/><meshStandardMaterial color="#7763b6" roughness={.9}/></mesh>
      <mesh position={[0,-.02,-.19]} castShadow><boxGeometry args={[.30,.40,.16]}/><meshStandardMaterial color="#27263c" roughness={.82}/></mesh>
      <mesh position={[0,.48,0]} castShadow><sphereGeometry args={[.17,12,9]}/><meshStandardMaterial color="#9c614a"/></mesh>
      <mesh position={[0,.55,-.023]}><sphereGeometry args={[.168,10,8,0,Math.PI*2,0,Math.PI*.58]}/><meshStandardMaterial color="#231d30"/></mesh>
      <mesh position={[0,.61,.155]}><boxGeometry args={[.30,.036,.18]}/><meshStandardMaterial color="#231d30"/></mesh>
      {[-1,1].map(side=><group key={side}>
        <group name={`leg-${side}`} position={[side*.133,-.31,0]}>
          <mesh position={[0,-.35,0]} castShadow><capsuleGeometry args={[.092,.524,4,7]}/><meshStandardMaterial color="#303148"/></mesh>
          <mesh position={[0,-.69,.07]}><boxGeometry args={[.18,.116,.31]}/><meshStandardMaterial color="#d5c8c4"/></mesh>
        </group>
        <group name={`arm-${side}`} position={[side*.28,.18,0]}>
          <mesh position={[0,-.23,0]}><capsuleGeometry args={[.070,.34,4,7]}/><meshStandardMaterial color="#6650a1"/></mesh>
          <mesh position={[0,-.46,0]}><sphereGeometry args={[.062,8,6]}/><meshStandardMaterial color="#9c614a"/></mesh>
        </group>
      </group>)}
    </group>
  </group>;
}

const vec=(v:{x:number;y:number;z:number})=>new T.Vector3(v.x,v.y,v.z);
const clamp=T.MathUtils.clamp;
const damping=T.MathUtils.damp;
function wrap(a:number) {return Math.atan2(Math.sin(a),Math.cos(a));}

export function Player({city,loader}: {city:City;loader:ChunkLoader}) {
  const car=useRef<RapierRigidBody>(null), body=useRef<RapierRigidBody>(null), capsule=useRef<RapierCollider>(null);
  const carArt=useRef<T.Group>(null), walker=useRef<T.Group>(null);
  const beam=useRef<T.SpotLight>(null), lightTarget=useRef<T.Object3D>(null);
  const turnLeft=useRef<T.Mesh>(null),turnRight=useRef<T.Mesh>(null),brakeLights=useRef<T.Group>(null);
  const {camera,gl}=useThree();
  const {world,rapier}=useRapier();
  const [x,z,heading]=city.spawn;
  const vehicle=useGame(s=>s.vehicle);
  const spec=vehicles.find(car=>car.id===vehicle)!;
  const controller=useMemo(()=>{
    const ctrl=world.createCharacterController(.03);
    ctrl.enableAutostep(.32,.28,true);ctrl.enableSnapToGround(.27);
    ctrl.setMaxSlopeClimbAngle(Math.PI*.28);
    return ctrl;
  },[world]);
  useEffect(()=>()=>world.removeCharacterController(controller),[controller,world]);
  const state=useRef({
    carYaw:heading,footYaw:heading,lookYaw:0,lookPitch:0,mode:"drive",roll:0,pitch:0,go:0,walkY:0,
    saved: new T.Vector3(x,.58,z),drone:new T.Vector3(x,19,z), foot:new T.Vector3(x,.88,z),
    focus:new T.Vector3(x,1.2,z), lastReport:0, hourTick:0, reset:0, vehicle:0,
    physicsReady:false,wheel:0,orbit:0,initialized:false, jumped:false, waterTime:0, lastSafe:new T.Vector3(x,.6,z),
  });
  const drag=useRef<number|null>(null);
  useEffect(()=>{
    const element=gl.domElement;
    const down=(e:PointerEvent)=>{
      if(e.button!==0||useGame.getState().paused)return;
      drag.current=e.pointerId;element.setPointerCapture(e.pointerId);
    };
    const move=(e:PointerEvent)=>{if(drag.current===e.pointerId){look.x+=e.movementX;look.y+=e.movementY;}};
    const up=()=>{drag.current=null;};
    element.addEventListener("pointerdown",down);element.addEventListener("pointermove",move);
    element.addEventListener("pointerup",up);element.addEventListener("pointercancel",up);
    return()=>{element.removeEventListener("pointerdown",down);element.removeEventListener("pointermove",move);
      element.removeEventListener("pointerup",up);element.removeEventListener("pointercancel",up);};
  },[gl]);

  function groundAt(px:number,pz:number,py:number,exclude?:RapierRigidBody) {
    const ray=new rapier.Ray({x:px,y:py,z:pz},{x:0,y:-1,z:0});
    const hit=world.castRay(ray,500,true,rapier.QueryFilterFlags.ONLY_FIXED,undefined,undefined,exclude);
    return hit?py-hit.timeOfImpact:-.14;
  }

  function restore(px:number,pz:number,yaw:number,ground:number) {
    const target=car.current;
    if(!target)return;
    const s=state.current;
    s.carYaw=yaw;s.footYaw=yaw;s.lookYaw=0;s.lookPitch=0;s.go=0;s.walkY=0;s.waterTime=0;
    s.saved.set(px,ground+.63,pz);s.lastSafe.copy(s.saved);
    s.foot.set(px,ground+.88,pz);s.drone.set(px,ground+22,pz);
    target.setTranslation(s.saved,true);target.setLinvel({x:0,y:0,z:0},true);
    target.setRotation(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),yaw),true);
    body.current?.setTranslation(s.mode==="walk"?s.foot:{x:px,y:-200,z:pz},true);
  }

  useBeforePhysicsStep(()=>{
    const target=car.current, avatar=body.current;
    if(!target||!avatar||!capsule.current)return;
    const game=useGame.getState(), s=state.current, dt=1/60;
    if(!game.ready || game.paused)return;
    capsule.current.setEnabled(game.mode==="walk");
    if(!s.physicsReady){s.physicsReady=true;restore(x,z,heading,-.14);return;}

    if(game.resetVersion!==s.reset){
      s.reset=game.resetVersion;
      restore(x,z,heading,groundAt(x,z,20,target));
      announce("Returned to the starting point");
    }
    if(game.fleetVersion!==s.vehicle){
      s.vehicle=game.fleetVersion;
      const fresh=s.mode==="drone"?s.drone:s.mode==="walk"?s.foot:vec(target.translation());
      const roads=loader.here(fresh.x,fresh.z)?.r.filter(r=>r[7]>=0)??[];
      const closest=roads.map(r=>({r,hit:projectOnRoad(fresh.x,fresh.z,r)})).sort((a,b)=>a.hit.distance-b.hit.distance)[0];
      if(closest&&closest.hit.distance<72){
        const {r,hit}=closest,yaw=Math.atan2(r[2]-r[0],r[3]-r[1]);
        restore(hit.x+Math.cos(yaw)*r[4]*.22,hit.z-Math.sin(yaw)*r[4]*.22,yaw,hit.y);
      }else restore(x,z,heading,groundAt(x,z,20,target));
    }

    if(look.interact){
      look.interact=false;
      if(game.mode==="drive"){
        if(Math.abs(s.go)>6.5)announce("Slow down to exit the vehicle");
        else {
          const p=target.translation();
          s.foot.set(p.x+Math.cos(s.carYaw)*(spec.width*.52+.60),p.y+.18,p.z-Math.sin(s.carYaw)*(spec.width*.52+.60));
          avatar.setTranslation(s.foot,true);
          capsule.current.setEnabled(true);
          s.footYaw=s.carYaw;
          useGame.setState({mode:"walk",camera:"Chase"});
        }
      }else if(game.mode==="walk"){
        const p=target.translation();
        if(Math.hypot(p.x-s.foot.x,p.z-s.foot.z)<=5)useGame.setState({mode:"drive",camera:"Chase"});
        else announce("Move closer to your vehicle to enter");
      }
    }
    const mode=useGame.getState().mode;
    if(mode!==s.mode){
      if(mode==="drone"){
        const p=s.mode==="drive"?vec(target.translation()):s.foot;
        s.drone.copy(p);s.drone.y+=21;s.footYaw=s.mode==="drive"?s.carYaw:s.footYaw;
      }
      if(s.mode==="drone"&&mode==="walk"){
        const ground=groundAt(s.drone.x,s.drone.z,s.drone.y+2,target);
        s.foot.set(s.drone.x,ground+.88,s.drone.z);
        if(loader.wet(s.foot.x,s.foot.z)&&ground<.10)s.foot.set(x,.88,z);
        avatar.setTranslation(s.foot,true);
      }
      s.lookYaw=0;s.lookPitch=0;s.mode=mode;
    }

    const ahead=Number(pressed("KeyW","ArrowUp"))-Number(pressed("KeyS","ArrowDown"));
    const steer=Number(pressed("KeyA","ArrowLeft"))-Number(pressed("KeyD","ArrowRight"));
    const hand=pressed("Space");
    const p=target.translation(), velocity=target.linvel();
    if(mode==="drive") {
      const [minX,minZ,maxX,maxZ]=city.bounds;
      if(p.x<minX+5||p.x>maxX-5||p.z<minZ+5||p.z>maxZ-5 || p.y<-.8){
        restore(s.lastSafe.x,s.lastSafe.z,s.carYaw,Math.max(-.14,s.lastSafe.y-.63));
        announce("Reached the edge of the playable map");return;
      }
      const fx=Math.sin(s.carYaw),fz=Math.cos(s.carYaw),sx=fz,sz=-fx;
      const forward=velocity.x*fx+velocity.z*fz;
      const lateral=velocity.x*sx+velocity.z*sz;
      const wet=game.weather==="Rain";
      const grip=(wet?.70:1)*(hand?.32:1);
      const cross=forward*ahead<-.8;
      const power=cross?18:spec.power*(ahead<0?.67:1);
      const maxSpeed=spec.max/3.6;
      const drag=Math.abs(forward)*(.09+Math.abs(forward)*.006)+(ahead===0?1.45:0)+(hand?16:0);
      const traction=ahead*power*(ahead>0&&!cross?Math.max(.14,1-(forward/maxSpeed)**2):1);
      const diff=forward+traction*dt;
      const nextSpeed=clamp(diff-Math.sign(diff)*Math.min(Math.abs(diff),drag*dt),-11,maxSpeed);
      const steering=steer*spec.steer*Math.min(1,Math.abs(nextSpeed)*.30)*(1/(1+Math.abs(nextSpeed)*.027))*(hand?1.32:1);
      const turn=steering*Math.sign(nextSpeed)*dt;
      s.carYaw=wrap(s.carYaw+turn);
      const forwardX=Math.sin(s.carYaw),forwardZ=Math.cos(s.carYaw);
      const sideForce=lateral*Math.max(0,1-5.5*grip*dt)-turn*forward*(1-grip)*.8;
      let ground=groundAt(p.x,p.z,p.y+1.65,target);
      if(ground>p.y+.44){ground=groundAt(p.x,p.z,p.y+.18,target);}
      let vertical=velocity.y;
      const ride=.54+(spec.wheel-.32)*.45;
      const gap=p.y-ground;
      if(gap<1.05)vertical+=((ride-gap)*61-vertical*8)*dt;
      target.setRotation(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),s.carYaw),true);
      target.setLinvel({x:forwardX*nextSpeed+forwardZ*sideForce,y:vertical,z:forwardZ*nextSpeed-forwardX*sideForce},true);
      s.go=nextSpeed;
      s.roll=damping(s.roll,-steering*(spec.id==="motorcycle"||spec.id==="scooter"?.27:.047),8,dt);
      s.pitch=damping(s.pitch,cross?.052:ahead*.024,7,dt);
      if(loader.wet(p.x,p.z)&&ground<.18){
        s.waterTime+=dt;
        if(s.waterTime>1.1){
          restore(s.lastSafe.x,s.lastSafe.z,s.carYaw,Math.max(-.14,s.lastSafe.y-.63));announce("Vehicle recovered from the river");
        }
      }else{
        s.waterTime=0;
        if(Math.abs(nextSpeed)<34 && loader.here(p.x,p.z))s.lastSafe.set(p.x,p.y,p.z);
      }
    }else{
      s.go=0;
      const direction=s.footYaw+s.lookYaw;
      const run=pressed("ShiftLeft","ShiftRight");
      const side = steer;
      const norm=Math.max(1,Math.hypot(ahead,side));
      const mx=(Math.sin(direction)*ahead+Math.cos(direction)*side)/norm;
      const mz=(Math.cos(direction)*ahead-Math.sin(direction)*side)/norm;
      if(mode==="walk"){
        const speed=run?6.6:3.2;
        s.walkY=Math.max(-20,s.walkY-19*dt);
        if(hand&&!s.jumped&&controller.computedGrounded())s.walkY=6.1;
        s.jumped=hand;
        controller.computeColliderMovement(capsule.current,{x:mx*speed*dt,y:s.walkY*dt,z:mz*speed*dt});
        const shift=controller.computedMovement();
        s.foot.set(clamp(s.foot.x+shift.x,city.bounds[0]+4,city.bounds[2]-4),s.foot.y+shift.y,clamp(s.foot.z+shift.z,city.bounds[1]+4,city.bounds[3]-4));
        if (loader.wet(s.foot.x,s.foot.z)&&s.foot.y<.96) {s.foot.set(x,.88,z);announce("Returned to shore");}
        avatar.setNextKinematicTranslation(s.foot);
        if(controller.computedGrounded()&&s.walkY<0)s.walkY=0;
        if(ahead||side){
          const yaw=Math.atan2(mx,mz),delta=wrap(yaw-(walker.current?.rotation.y??0));
          if(walker.current)walker.current.rotation.y+=delta*.17;
        }
      }else{
        const droneSpeed=run?42:23;
        const altitude=Number(hand)-Number(pressed("KeyQ","ControlLeft"));
        const nextX=clamp(s.drone.x+mx*dt*droneSpeed,city.bounds[0]+4,city.bounds[2]-4);
        const nextZ=clamp(s.drone.z+mz*dt*droneSpeed,city.bounds[1]+4,city.bounds[3]-4);
        const ground=groundAt(nextX,nextZ,250,target);
        s.drone.set(nextX,clamp(s.drone.y+altitude*dt*droneSpeed*.7,Math.max(3,ground+2.3),185),nextZ);
      }
    }
  });

  useFrame(({clock},dt)=>{
    const target=car.current, avatar=body.current, s=state.current, game=useGame.getState();
    if(!target||!avatar)return;
    const mode=game.mode;
    if(!game.paused){
      s.lookYaw=wrap(s.lookYaw-look.x*.0046);
      s.lookPitch=clamp(s.lookPitch+look.y*.004,-.83,.60);
    }
    look.x=look.y=0;
    const position=mode==="drive"?vec(target.translation()):mode==="walk"?s.foot:s.drone;
    const yaw=(mode==="drive"?s.carYaw:s.footYaw)+s.lookYaw;
    const f=new T.Vector3(Math.sin(yaw),0,Math.cos(yaw));
    const right=new T.Vector3(f.z,0,-f.x);
    if(carArt.current){
      carArt.current.rotation.set(s.pitch,0,s.roll);
      carArt.current.visible=mode!=="drive"||game.camera!=="Cockpit";
      if(!game.paused)s.wheel+=s.go*dt/spec.wheel;
      for(let i=0;i<4;i++){
        const wheel=carArt.current.getObjectByName(`wheel-${i}`);
        if(wheel)wheel.rotation.x=s.wheel;
      }
    }
    if(walker.current){
      walker.current.position.copy(s.foot).y-=.82;
      walker.current.visible=mode==="walk"&&game.camera!=="Cockpit";
      const moving=pressed("KeyW","KeyA","KeyS","KeyD","ArrowUp","ArrowDown","ArrowLeft","ArrowRight");
      const rhythm=clock.elapsedTime*(pressed("ShiftLeft","ShiftRight")?13:7.5);
      if(!game.paused)for(const side of [-1,1]){
        const leg=walker.current.getObjectByName(`leg-${side}`),arm=walker.current.getObjectByName(`arm-${side}`);
        if(leg)leg.rotation.x=damping(leg.rotation.x,moving?Math.sin(rhythm)*side*.70:0,12,dt);
        if(arm)arm.rotation.x=damping(arm.rotation.x,moving?-Math.sin(rhythm)*side*.58:0,12,dt);
      }
    }
    if(beam.current&&lightTarget.current){
      beam.current.target=lightTarget.current;
      beam.current.visible=game.headlights;
    }
    const blink=(Date.now()%840)<460;
    if(turnLeft.current)turnLeft.current.visible=game.indicator===-1&&blink;
    if(turnRight.current)turnRight.current.visible=game.indicator===1&&blink;
    if(brakeLights.current)brakeLights.current.visible=mode==="drive"&&pressed("Space","KeyS","ArrowDown");

    const desired=position.clone(), focus=position.clone();
    if(game.camera==="Cockpit") {
      const y=mode==="drive"?spec.height*.65:.65;
      desired.y+=y;
      if(mode==="drive")desired.addScaledVector(f,spec.length*.15);
      focus.copy(desired).addScaledVector(f,21).y+=s.lookPitch*13;
    } else if(game.camera==="Cinematic") {
      if(!game.paused)s.orbit+=dt*.32;
      desired.x+=Math.cos(s.orbit+ yaw)*10;
      desired.y+=5.2;
      desired.z+=Math.sin(s.orbit+yaw)*10;
      focus.y+=.55;
    } else {
      const distance=mode==="drive"?spec.length*.68+4.35:mode==="walk"?4.6:11;
      desired.addScaledVector(f,-distance).addScaledVector(right,mode==="drive"?.88:.22);
      desired.y+=(mode==="drive"?2.34+spec.height*.51:mode==="walk"?2.16:5.5)+s.lookPitch*distance;
      focus.addScaledVector(f,mode==="drive"?8.5:mode==="walk"?1.5:11);
      focus.y+=mode==="drive"?1.12:mode==="walk"?.55:-2.0;
    }
    if(game.camera!=="Cockpit"&&game.ready){
      const anchor=position.clone();anchor.y+=.67;
      const offset=desired.clone().sub(anchor), distance=offset.length();
      offset.normalize();
      const hit=world.castRay(new rapier.Ray(anchor,offset),distance,true,rapier.QueryFilterFlags.ONLY_FIXED,undefined,undefined,mode==="walk"?avatar:target);
      if(hit&&hit.timeOfImpact>.3)desired.copy(anchor).addScaledVector(offset,Math.max(.55,hit.timeOfImpact-.26));
    }
    if(!s.initialized){camera.position.copy(desired);s.focus.copy(focus);s.initialized=true;}
    if(!game.paused||!game.ready) {
      const factor=1-Math.exp(-dt*(game.camera==="Cockpit"?18:8));
      camera.position.lerp(desired,factor);s.focus.lerp(focus,factor);camera.lookAt(s.focus);
    }

    if(clock.elapsedTime-s.lastReport>.12) {
      s.lastReport=clock.elapsedTime;
      const velocity=target.linvel();
      const kmh=mode==="drive"?Math.round(Math.hypot(velocity.x,velocity.z)*3.6):mode==="drone"&&pressed("KeyW","KeyA","KeyS","KeyD")?(pressed("ShiftLeft","ShiftRight")?151:83):0;
      const hourTick=clock.elapsedTime-s.hourTick;s.hourTick=clock.elapsedTime;
      const gear=s.go<-.5?"R":kmh<2?"N":String(Math.min(6,1+Math.floor(kmh/31)));
      useGame.setState({
        point:[position.x,position.z],speed:kmh,rpm:mode==="drive"?Math.min(1,.14+(kmh%31)/48+(pressed("KeyW")?.17:0)):0,
        yaw,gear,altitude:Math.max(0,Math.round(position.y)),
        hour:game.timeRunning&&!game.paused?(game.hour+Math.min(.25,hourTick)*.006)%24:game.hour,
      });
    }
  });

  return <>
    <RigidBody ref={car} colliders={false} position={[x,.57,z]} enabledRotations={[false,true,false]} mass={1200} angularDamping={8} ccd canSleep={false}>
      <CuboidCollider args={[spec.width*.47,.41,spec.length*.47]} friction={.29} restitution={.08}/>
      <group position={[0,-(.54+(spec.wheel-.32)*.45),0]}>
        <Suspense fallback={<mesh position={[0,.57,0]} castShadow><boxGeometry args={[spec.width,.55,spec.length]}/><meshStandardMaterial color={spec.accent}/></mesh>}>
          <CarModel spec={spec} modelRef={carArt}/>
        </Suspense>
        <group>
          <object3D ref={lightTarget} position={[0,.1,21]}/>
          <spotLight ref={beam} position={[0,spec.height*.55,spec.length*.51]} intensity={115} distance={44} angle={.35} penumbra={.63} color="#fdf2d4" visible={false}/>
          <group ref={brakeLights} visible={false}>
            {[-1,1].map(side=><mesh key={side} position={[spec.width*.32*side,spec.height*.42,-spec.length*.51]}>
              <boxGeometry args={[spec.width*.20,.068,.042]}/><meshBasicMaterial color="#ff1a31"/>
            </mesh>)}
          </group>
          {[[-1,turnLeft],[1,turnRight]].map(([side,ref])=><mesh key={Number(side)} ref={ref as typeof turnLeft} visible={false} position={[Number(side)*spec.width*.43,spec.height*.44,-spec.length*.503]}>
            <boxGeometry args={[.12,.065,.04]}/><meshBasicMaterial color="#ff9c31"/>
          </mesh>)}
        </group>
      </group>
    </RigidBody>
    <RigidBody ref={body} colliders={false} type="kinematicPosition" position={[x,-200,z]}><CapsuleCollider ref={capsule} args={[.52,.28]} sensor={false} collisionGroups={0x00020001}/></RigidBody>
    <Driver model={walker}/>
  </>;
}
