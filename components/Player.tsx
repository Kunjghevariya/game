"use client";

import { useFrame, useLoader, useThree } from "@react-three/fiber";
import { CapsuleCollider, CuboidCollider, RigidBody, useBeforePhysicsStep, useRapier, type RapierCollider, type RapierRigidBody } from "@react-three/rapier";
import { Suspense, useEffect, useMemo, useRef } from "react";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import * as T from "three";
import type { ChunkLoader } from "@/game/chunks";
import { audioWorld } from "@/game/audio-model";
import { cameraRadius, collisionEpsilon, fixedStep, nearPlaneRadius, sweepHull, vehicleHull } from "@/game/collision";
import { projectOnRoad, type City } from "@/game/geo";
import { look, pressed } from "@/game/input";
import { advanceDrive, drivetrain, impactDamage, rideHeight, suspensionVelocity } from "@/game/drive";
import { pad } from "@/game/gamepad";
import { Rider } from "./Rider";
import { Cockpit, cockpitEye } from "./Cockpit";
import { roomFloor, serviceSites } from "@/game/services";
import { protectRecovery } from "@/game/traffic-rules";
import { announce, useGame, vehicles, type Vehicle } from "@/game/store";

const assetRoot=(process.env.NEXT_PUBLIC_ASSET_URL||"").replace(/\/$/,"");
export const modelPath=(id:string)=>`${assetRoot}/models/${id}.glb`;

export function CarModel({spec,modelRef,children}: {spec:Vehicle; modelRef:React.RefObject<T.Group|null>;children?:React.ReactNode}) {
  const gltf=useLoader(GLTFLoader,modelPath(spec.id),loader=>loader.setMeshoptDecoder(MeshoptDecoder));
  const clone=useMemo(()=>{
    const group=gltf.scene.clone(true);
    group.traverse(node=>{if(node instanceof T.Mesh){node.castShadow=true;node.receiveShadow=true;}});
    return group;
  },[gltf]);
  return <group ref={modelRef}><primitive object={clone}/>{children}</group>;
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
  const carArt=useRef<T.Group>(null), walker=useRef<T.Group>(null), rider=useRef<T.Group>(null), underbody=useRef<T.Group>(null);
  const contact=useRef<T.Mesh<T.PlaneGeometry,T.ShaderMaterial>>(null);
  const contactUniforms=useMemo(()=>({opacity:{value:.56}}),[]);
  const liftAxis=useMemo(()=>new T.Vector3(0,1,0),[]);
  const quat=useMemo(()=>new T.Quaternion(),[]);
  const beam=useRef<T.SpotLight>(null), lightTarget=useRef<T.Object3D>(null);
  const turnLeft=useRef<T.Mesh>(null),turnRight=useRef<T.Mesh>(null),brakeLights=useRef<T.Group>(null),reverseLights=useRef<T.Group>(null);
  const {camera,gl}=useThree();
  const {world,rapier}=useRapier();
  const [x,z,heading]=city.spawn;
  const sites=useMemo(()=>serviceSites(city),[city]);
  const vehicle=useGame(s=>s.vehicle);
  const cockpit=useGame(s=>s.mode==="drive"&&s.camera==="Cockpit"&&!s.photo);
  const spec=vehicles.find(car=>car.id===vehicle)!;
  const bike=spec.id==="motorcycle"||spec.id==="scooter";
  const ride=rideHeight(spec.wheel);
  const hull=useMemo(()=>vehicleHull(spec),[spec]);
  const shapes=useMemo(()=>hull.map(({half})=>new rapier.Cuboid(...half)),[hull,rapier]);
  const eye=useMemo(()=>new rapier.Ball(cameraRadius),[rapier]);
  const viewportHull=useMemo(()=>new rapier.Ball(cameraRadius),[rapier]);
  const walkingShape=useMemo(()=>new rapier.Capsule(.52,.28),[rapier]);
  const identity=useMemo(()=>({x:0,y:0,z:0,w:1}),[]);
  const fixed=rapier.QueryFilterFlags.ONLY_FIXED;
  const solid=useMemo(()=>(collider:RapierCollider)=>loader.isSolid(collider.handle),[loader]);
  const controllerRef=useRef<ReturnType<typeof world.createCharacterController>|null>(null);
  useEffect(()=>{
    const control=world.createCharacterController(.03);
    control.enableAutostep(.32,.28,true);control.enableSnapToGround(.27);
    control.setMaxSlopeClimbAngle(Math.PI*.28);
    controllerRef.current=control;
    return()=>{
      controllerRef.current=null;
      world.removeCharacterController(control);
    };
  },[world]);
  const state=useRef({
    carYaw:heading,footYaw:heading,lookYaw:0,lookPitch:0,mode:"drive",roll:0,pitch:0,go:0,walkY:0,
    saved: new T.Vector3(x,.58,z),drone:new T.Vector3(x,19,z), foot:new T.Vector3(x,.88,z),
    focus:new T.Vector3(x,1.2,z), lastReport:0, hourTick:0, reset:0, vehicle:0,
    physicsReady:false,wheel:0,orbit:0,initialized:false, jumped:false, waterTime:0,
    engine:drivetrain(), slip:0,driveLoad:0,braking:false, previousSpeed:0, hitTime:0, ground:-.14, steerAngle:0,stepClock:0,
    lastSafe:new T.Vector3(x,.6,z),lastYaw:heading,pendingSpawn:false,streamNotice:false,audioTick:0,stepDistance:0,
  });
  const drag=useRef<number|null>(null);
  useEffect(()=>{
    const element=gl.domElement;
    const down=(e:PointerEvent)=>{
      if(e.button!==0||(useGame.getState().paused&&!useGame.getState().photo))return;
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
    const hit=world.castRay(ray,500,true,fixed,undefined,undefined,exclude);
    return hit?py-hit.timeOfImpact:-.14;
  }

  function clearance(from:T.Vector3,to:T.Vector3,radius=eye){
    const travel=to.clone().sub(from);
    if(travel.lengthSq()<.000001)return to;
    const hit=world.castShape(from,identity,travel,radius,collisionEpsilon,1,false,fixed);
    return hit?from.clone().addScaledVector(travel,Math.max(0,hit.time_of_impact-.015)):to;
  }

  function spawnClear(px:number,pz:number,yaw:number,ground:number){
    if(!loader.canTravel([px,pz],[px,pz],spec.length*.5+.2)||loader.solidAt(px,ground+.4,pz))return false;
    const rotation=quat.setFromAxisAngle(liftAxis,yaw);
    return hull.every(({offset},i)=>{
      const point=new T.Vector3(...offset).applyQuaternion(rotation);
      point.add(new T.Vector3(px,ground+ride+.045,pz));
      return !world.intersectionWithShape(point,rotation,shapes[i],fixed);
    });
  }

  function restore(px:number,pz:number,yaw:number,ground:number){
    const target=car.current;
    if(!target||!spawnClear(px,pz,yaw,ground))return false;
    const s=state.current;
    s.carYaw=yaw;s.footYaw=yaw;s.lookYaw=0;s.lookPitch=0;s.go=0;s.walkY=0;s.waterTime=0;s.engine=drivetrain();s.previousSpeed=0;s.ground=ground;
    s.saved.set(px,ground+ride+.045,pz);s.lastSafe.copy(s.saved);s.lastYaw=yaw;
    protectRecovery(px,pz,spec.length,Date.now());
    s.foot.set(px,ground+.88,pz);s.drone.set(px,ground+22,pz);
    target.setTranslation(s.saved,true);target.setLinvel({x:0,y:0,z:0},true);
    target.setRotation(quat.setFromAxisAngle(liftAxis,yaw),true);
    target.setAngvel({x:0,y:0,z:0},true);
    body.current?.setTranslation(s.mode==="walk"?s.foot:{x:px,y:-200,z:pz},true);
    return true;
  }

  function roadSpawn(px:number,pz:number,preferred:number,ground:number,includeAnchor=false){
    if(includeAnchor&&restore(px,pz,preferred,ground))return true;
    const roads=(loader.here(px,pz)?.r??[]).filter(r=>r[7]>=0).map(r=>({r,hit:projectOnRoad(px,pz,r)}))
      .filter(({hit})=>hit.distance<68).sort((a,b)=>a.hit.distance-b.hit.distance).slice(0,24);
    for(const {r,hit} of roads){
      const yaw=Math.atan2(r[2]-r[0],r[3]-r[1]);
      for(const offset of [.22,0,-.20]){
        const sx=hit.x+Math.cos(yaw)*r[4]*offset, sz=hit.z-Math.sin(yaw)*r[4]*offset;
        const surface=groundAt(sx,sz,hit.y+.32,car.current??undefined);
        if(restore(sx,sz,yaw,surface))return true;
      }
    }
    return false;
  }

  function canStand(px:number,pz:number,y:number){
    return loader.canTravel([px,pz],[px,pz],.32)&&!loader.solidAt(px,y,pz)&&
      !world.intersectionWithShape({x:px,y,z:pz},identity,walkingShape,fixed);
  }

  useBeforePhysicsStep(()=>{
    const target=car.current, avatar=body.current;
    if(!target||!avatar||!capsule.current)return;
    const game=useGame.getState(), s=state.current, dt=fixedStep;
    if(!game.ready || game.paused)return;
    capsule.current.setEnabled(game.mode==="walk");

    if(!s.physicsReady||game.resetVersion!==s.reset||s.pendingSpawn){
      const initial=!s.physicsReady;
      s.pendingSpawn=true;
      if(!loader.canTravel([x,z],[x,z],spec.length*.5+.2)||!roadSpawn(x,z,heading,groundAt(x,z,.38,target),true)){
        target.setLinvel({x:0,y:0,z:0},true);
        if(game.point[0]!==x||game.point[1]!==z)useGame.setState({point:[x,z]});
        return;
      }
      s.pendingSpawn=false;s.physicsReady=true;s.reset=game.resetVersion;s.vehicle=game.fleetVersion;
      useGame.setState({interior:null});
      if(!initial)announce("Returned to the starting point");
      return;
    }
    if(game.fleetVersion!==s.vehicle){
      s.vehicle=game.fleetVersion;
      const fresh=s.mode==="drone"?s.drone:s.mode==="walk"?s.foot:vec(target.translation());
      if(!roadSpawn(fresh.x,fresh.z,s.carYaw,s.ground)){
        s.pendingSpawn=true;
        return;
      }
    }

    if(look.interact){
      look.interact=false;
      if(game.mode==="drive"){
        if(Math.abs(s.go)>6.5)announce("Slow down to exit the vehicle");
        else {
          const p=target.translation();
          const offset=spec.width*.52+.76;
          const ahead=new T.Vector3(p.x,p.y+.28,p.z);
          const exit=[1,-1].map(side=>{
            const tx=p.x+Math.cos(s.carYaw)*offset*side, tz=p.z-Math.sin(s.carYaw)*offset*side;
            const at=new T.Vector3(tx,groundAt(tx,tz,p.y+.65,target)+.84,tz);
            const sideEye=new T.Vector3(at.x,ahead.y,at.z);
            return canStand(at.x,at.z,at.y)&&clearance(ahead,sideEye).distanceToSquared(sideEye)<.003?at:null;
          }).find(Boolean);
          if(!exit){announce("No space to open either door");return;}
          s.foot.copy(exit);s.walkY=0;
          avatar.setTranslation(s.foot,true);
          capsule.current.setEnabled(true);
          s.footYaw=s.carYaw;
          useGame.setState({mode:"walk",camera:"Chase"});
        }
      }else if(game.mode==="walk"){
        const currentInterior=game.interior;
        if(currentInterior){
          const [tx,tz]=currentInterior.point;
          s.foot.set(tx,groundAt(tx,tz,20,target)+.87,tz);
          avatar.setTranslation(s.foot,true);s.walkY=0;
          useGame.setState({interior:null});
          return;
        }
        const site=sites.find(candidate=>candidate.indoor&&Math.hypot(candidate.point[0]-s.foot.x,candidate.point[1]-s.foot.z)<5.7);
        if(site){
          s.foot.set(site.point[0],roomFloor+.86,site.point[1]+2.5);
          avatar.setTranslation(s.foot,true);s.walkY=0;s.footYaw=Math.PI;s.lookYaw=0;
          useGame.setState({interior:site,camera:"Cockpit"});
          announce(site.name);
          return;
        }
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
        if(!canStand(s.foot.x,s.foot.z,s.foot.y)||(loader.wet(s.foot.x,s.foot.z)&&ground<.10)){
          useGame.setState({mode:"drone"});announce("Move to a loaded, clear landing area");return;
        }
        avatar.setTranslation(s.foot,true);
      }
      s.lookYaw=0;s.lookPitch=0;s.mode=mode;
    }

    const ahead=clamp(Number(pressed("KeyW","ArrowUp"))-Number(pressed("KeyS","ArrowDown"))+pad.move,-1,1);
    const steer=clamp(Number(pressed("KeyA","ArrowLeft"))-Number(pressed("KeyD","ArrowRight"))+pad.steering,-1,1);
    const hand=pressed("Space") || pad.jump;
    const p=target.translation(), velocity=target.linvel();
    if(mode==="drive") {
      const [minX,minZ,maxX,maxZ]=city.bounds;
      if(p.x<minX+5||p.x>maxX-5||p.z<minZ+5||p.z>maxZ-5 || p.y<-.8){
        if(!restore(s.lastSafe.x,s.lastSafe.z,s.lastYaw,s.lastSafe.y-ride-.045))s.pendingSpawn=true;
        useGame.setState({vehicleRecoveryVersion:game.vehicleRecoveryVersion+1});
        announce("Reached the edge of the playable map");return;
      }
      const fx=Math.sin(s.carYaw),fz=Math.cos(s.carYaw);
      const forward=velocity.x*fx+velocity.z*fz, lateral=velocity.x*fz-velocity.z*fx;
      let ground=groundAt(p.x,p.z,p.y+1.65,target);
      if(ground>p.y+.44)ground=groundAt(p.x,p.z,p.y+.18,target);
      const gap=p.y-ground;
      s.ground=ground;
      const grip=game.weather==="Monsoon"?.60:game.weather==="Rain"?.78:1;
      const throttle=Math.max(Number(pressed("KeyW","ArrowUp")),pad.throttle), brake=Math.max(Number(pressed("KeyS","ArrowDown")),pad.brake);
      const result=advanceDrive(s.engine,spec,{
        dt,forward,lateral,throttle,brake,steer,handbrake:hand,grip,grounded:gap<ride+.44,
        transmission:game.transmission,shift:look.shift,condition:game.condition,fuel:game.fuel,realistic:game.realLife,
      });
      look.shift=0;
      s.engine=result.state;s.slip=result.slip;s.driveLoad=result.engineDemand;s.braking=result.braking;
      if(result.changed)useGame.setState({shiftEvent:game.shiftEvent+1});
      if(result.turn){
        const nextYaw=wrap(s.carYaw+result.turn);
        const orientation=quat.setFromAxisAngle(liftAxis,nextYaw);
        const fits=hull.every(({offset},i)=>{
          const part=new T.Vector3(...offset).applyQuaternion(orientation).add(vec(p));
          return !world.intersectionWithShape(part,orientation,shapes[i],fixed,undefined,undefined,target,solid);
        });
        if(fits)s.carYaw=nextYaw;
      }
      const forwardX=Math.sin(s.carYaw),forwardZ=Math.cos(s.carYaw);
      const axleDistance=Math.min(3.75,spec.length*.76)*.5;
      const frontGround=groundAt(p.x+fx*axleDistance,p.z+fz*axleDistance,p.y+.29,target);
      const rearGround=groundAt(p.x-fx*axleDistance,p.z-fz*axleDistance,p.y+.29,target);
      const wheelSupport=Math.max(ground,Math.min(ground+.28,Math.max(frontGround,rearGround)));
      const vertical=suspensionVelocity(velocity.y,p.y-wheelSupport,ride,dt);
      const orientation=quat.setFromAxisAngle(liftAxis,s.carYaw);
      target.setRotation(orientation,true);
      const vx=forwardX*result.speed+forwardZ*result.lateral, vz=forwardZ*result.speed-forwardX*result.lateral;
      const inRange=loader.canTravel([p.x,p.z],[p.x+vx*.21,p.z+vz*.21],spec.length*.5+.18);
      if(!inRange&&!s.streamNotice)announce("Waiting for the next road sector");
      s.streamNotice=!inRange;
      const fraction=inRange?sweepHull(world,p,orientation,{x:vx*dt,y:0,z:vz*dt},hull,shapes,solid):0;
      target.setLinvel({x:vx*fraction,y:vertical,z:vz*fraction},true);
      s.go=result.speed*fraction;
      s.steerAngle=damping(s.steerAngle,steer*(bike?.36:.49),9,dt);
      s.roll=damping(s.roll,result.lean,8,dt);
      const slope=clamp((rearGround-frontGround)/(axleDistance*2),-.20,.20);
      s.pitch=damping(s.pitch,slope+(result.braking?.046:result.engineDemand*-.031),8,dt);
      s.stepClock+=dt;
      const impact=impactDamage(s.previousSpeed,inRange?Math.min(Math.abs(forward),Math.abs(s.go)):forward);
      if(impact>=4&&s.stepClock-s.hitTime>.55&&!result.braking){
        s.hitTime=s.stepClock;
        audioWorld.impact++;audioWorld.impactLevel=Math.min(1,impact*.045);
        useGame.setState({condition:Math.max(0,game.condition-impact)});
        if(impact>=10)announce("Vehicle damaged");
      }
      s.previousSpeed=s.go;
      const nextSpeed=s.go;
      if(loader.wet(p.x,p.z)&&ground<.18){
        s.waterTime+=dt;
        if(s.waterTime>1.1){
          if(!restore(s.lastSafe.x,s.lastSafe.z,s.lastYaw,s.lastSafe.y-ride-.045))s.pendingSpawn=true;
          useGame.setState({vehicleRecoveryVersion:game.vehicleRecoveryVersion+1});
          announce("Vehicle recovered from the river");
        }
      }else{
        s.waterTime=0;
        if(Math.abs(nextSpeed)<34&&Math.abs(ride-gap)<.24&&loader.canTravel([p.x,p.z],[p.x,p.z],spec.length*.5+.4)){
          s.lastSafe.set(p.x,p.y,p.z);s.lastYaw=s.carYaw;
        }
      }
    }else{
      s.go=0;s.slip=0;s.driveLoad=0;s.braking=false;
      const direction=s.footYaw+s.lookYaw;
      const run=pressed("ShiftLeft","ShiftRight")||pad.sprint;
      const side = steer;
      const norm=Math.max(1,Math.hypot(ahead,side));
      const mx=(Math.sin(direction)*ahead+Math.cos(direction)*side)/norm;
      const mz=(Math.cos(direction)*ahead-Math.sin(direction)*side)/norm;
      if(mode==="walk"){
        const controller=controllerRef.current;
        if(!controller)return;
        const speed=game.realLife?(run?3.8:1.48):(run?6.6:3.2);
        s.walkY=Math.max(-20,s.walkY-19*dt);
        if(hand&&!s.jumped&&controller.computedGrounded())s.walkY=6.1;
        s.jumped=hand;
        const next:[number,number]=[s.foot.x+mx*speed*dt,s.foot.z+mz*speed*dt];
        const clear=Boolean(game.interior)||loader.canTravel([s.foot.x,s.foot.z],next,.32);
        controller.computeColliderMovement(capsule.current,{x:clear?mx*speed*dt:0,y:s.walkY*dt,z:clear?mz*speed*dt:0});
        const shift=controller.computedMovement();
        if(controller.computedGrounded()){
          s.stepDistance+=Math.hypot(shift.x,shift.z);
          if(s.stepDistance>(run?1.35:.76)){s.stepDistance=0;audioWorld.step++;}
        }
        s.foot.set(clamp(s.foot.x+shift.x,city.bounds[0]+4,city.bounds[2]-4),s.foot.y+shift.y,clamp(s.foot.z+shift.z,city.bounds[1]+4,city.bounds[3]-4));
        if (!game.interior&&loader.wet(s.foot.x,s.foot.z)&&s.foot.y<.96) {s.foot.set(x,.88,z);announce("Returned to shore");}
        avatar.setNextKinematicTranslation(s.foot);
        if(controller.computedGrounded()&&s.walkY<0)s.walkY=0;
        if(ahead||side){
          const yaw=Math.atan2(mx,mz),delta=wrap(yaw-(walker.current?.rotation.y??0));
          if(walker.current)walker.current.rotation.y+=delta*.17;
        }
      }else{
        const droneSpeed=run?42:23;
        const altitude=Number(hand)-Number(pressed("KeyQ","ControlLeft")||pad.descend);
        const nextX=clamp(s.drone.x+mx*dt*droneSpeed,city.bounds[0]+4,city.bounds[2]-4);
        const nextZ=clamp(s.drone.z+mz*dt*droneSpeed,city.bounds[1]+4,city.bounds[3]-4);
        const ground=groundAt(s.drone.x,s.drone.z,s.drone.y,target);
        const safe=loader.canTravel([s.drone.x,s.drone.z],[nextX,nextZ],.32);
        const wanted=new T.Vector3(safe?nextX:s.drone.x,clamp(s.drone.y+altitude*dt*droneSpeed*.7,Math.max(3,ground+1.4),185),safe?nextZ:s.drone.z);
        s.drone.copy(clearance(s.drone,wanted));
      }
    }
  });

  useFrame(({clock},dt)=>{
    const target=car.current, avatar=body.current, s=state.current, game=useGame.getState();
    if(!target||!avatar)return;
    const mode=game.mode;
    if(!game.paused || game.photo){
      s.lookYaw=wrap(s.lookYaw-look.x*.0046*game.lookSensitivity);
      s.lookPitch=clamp(s.lookPitch+look.y*.004*game.lookSensitivity,-.83,.60);
    }
    look.x=look.y=0;
    const position=mode==="drive"?vec(target.translation()):mode==="walk"?s.foot:s.drone;
    const yaw=(mode==="drive"?s.carYaw:s.footYaw)+s.lookYaw;
    const f=new T.Vector3(Math.sin(yaw),0,Math.cos(yaw));
    const right=new T.Vector3(f.z,0,-f.x);
    if(carArt.current){
      carArt.current.rotation.set(s.pitch,0,s.roll);
      if(underbody.current)underbody.current.position.y=-ride+(s.ground<.02?.176:0);
      if(rider.current){
        rider.current.rotation.z=damping(rider.current.rotation.z,s.roll*.26,7,dt);
        const head=rider.current.getObjectByName("rider-head");
        if(head)head.rotation.y=damping(head.rotation.y,s.steerAngle*.6,7,dt);
        for(const side of [-1,1]){
          const arm=rider.current.getObjectByName(`rider-arm-${side}`);
          if(arm)arm.rotation.z=s.steerAngle*side*.29;
        }
      }
      carArt.current.visible=mode!=="drive"||game.camera!=="Cockpit"||game.photo;
      if(!game.paused)s.wheel+=s.go*dt/spec.wheel;
      for(let i=0;i<4;i++){
        const wheel=carArt.current.getObjectByName(`wheel-${i}`);
        if(wheel){wheel.rotation.order="YXZ";wheel.rotation.x=s.wheel;wheel.rotation.y=i<(bike||spec.id==="rickshaw"?1:2)?s.steerAngle:0;}
      }
    }
    if(walker.current){
      walker.current.position.copy(s.foot).y-=.82;
      walker.current.visible=mode==="walk"&&(game.camera!=="Cockpit"||game.photo);
      const moving=pressed("KeyW","KeyA","KeyS","KeyD","ArrowUp","ArrowDown","ArrowLeft","ArrowRight")||Math.abs(pad.steering)+Math.abs(pad.move)>.05;
      const rhythm=clock.elapsedTime*(pressed("ShiftLeft","ShiftRight")?13:7.5);
      if(!game.paused)for(const side of [-1,1]){
        const leg=walker.current.getObjectByName(`leg-${side}`),arm=walker.current.getObjectByName(`arm-${side}`);
        if(leg)leg.rotation.x=damping(leg.rotation.x,moving?Math.sin(rhythm)*side*.70:0,12,dt);
        if(arm)arm.rotation.x=damping(arm.rotation.x,moving?-Math.sin(rhythm)*side*.58:0,12,dt);
      }
    }
    if(contact.current){
      const p=target.translation();
      contact.current.position.set(p.x,s.ground+(s.ground<.02?.195:.082),p.z);
      contact.current.rotation.set(-Math.PI/2,0,s.carYaw);
      contact.current.scale.set(spec.width*.86,spec.length*.63,1);
      contactUniforms.opacity.value=mode==="drive"&&game.camera==="Cockpit"?0:.59*Math.max(0,1-Math.abs(p.y-s.ground-ride)*.9);
    }
    const viewSpeed=Math.abs(s.go);
    if(camera instanceof T.PerspectiveCamera){
      const next=game.camera==="Cinematic"?47:game.realLife?game.viewFov:game.camera==="Cockpit"?70:54+Math.min(viewSpeed*.35,12);
      const fov=damping(camera.fov,next,5,dt);
      if(Math.abs(camera.fov-fov)>.04){camera.fov=fov;camera.updateProjectionMatrix();}
    }
    if(beam.current&&lightTarget.current){
      beam.current.target=lightTarget.current;
      beam.current.visible=game.headlights;
    }
    const blink=(Date.now()%840)<460;
    if(turnLeft.current)turnLeft.current.visible=game.indicator===-1&&blink;
    if(turnRight.current)turnRight.current.visible=game.indicator===1&&blink;
    if(brakeLights.current)brakeLights.current.visible=mode==="drive"&&s.braking;
    if(reverseLights.current)reverseLights.current.visible=mode==="drive"&&s.engine.gear===-1;

    const desired=position.clone(), focus=position.clone();
    if(game.photo){
      desired.addScaledVector(f,-(6.3+game.focusDepth)).y+=2.65+s.lookPitch*(8+game.focusDepth);
      focus.y+=.71;
    }else if(game.camera==="Cockpit") {
      const view=cockpitEye(spec);
      const y=mode==="drive"?view.y-ride+(s.ground<.02?.176:0):game.realLife?.78:.65;
      desired.y+=y;
      if(mode==="drive"){
        desired.x+=Math.sin(s.carYaw)*view.z+Math.cos(s.carYaw)*view.x;
        desired.z+=Math.cos(s.carYaw)*view.z-Math.sin(s.carYaw)*view.x;
      }
      focus.copy(desired).addScaledVector(f,21).y+=s.lookPitch*13;
    } else if(game.camera==="Cinematic") {
      if(!game.paused)s.orbit+=dt*.32;
      desired.x+=Math.cos(s.orbit+ yaw)*10;
      desired.y+=5.2;
      desired.z+=Math.sin(s.orbit+yaw)*10;
      focus.y+=.55;
    } else {
      const distance=mode==="drive"?spec.length*.59+3.78+Math.min(viewSpeed*.047,1.85):mode==="walk"?4.6:11;
      desired.addScaledVector(f,-distance).addScaledVector(right,mode==="drive"?.62:.22);
      desired.y+=(mode==="drive"?2.16+spec.height*.51:mode==="walk"?2.16:5.5)+s.lookPitch*distance;
      focus.addScaledVector(f,mode==="drive"?8.5:mode==="walk"?1.5:11);
      focus.y+=mode==="drive"?1.12:mode==="walk"?.55:-2.0;
    }
    const anchor=position.clone();
    anchor.y+=game.camera==="Cockpit"&&!game.photo?desired.y-position.y:mode==="walk"?.72:1.05;
    if(camera instanceof T.PerspectiveCamera)viewportHull.radius=nearPlaneRadius(camera.near,camera.fov,camera.aspect);
    if(game.ready)desired.copy(clearance(anchor,desired,viewportHull));
    if(!s.initialized){camera.position.copy(desired);s.focus.copy(focus);s.initialized=true;}
    if(!game.paused||!game.ready||game.photo) {
      const factor=1-Math.exp(-dt*(game.camera==="Cockpit"?18:8));
      camera.position.lerp(desired,factor);
      if(game.ready)camera.position.copy(clearance(anchor,camera.position,viewportHull));
      s.focus.lerp(focus,factor);
      if(s.focus.distanceToSquared(camera.position)>.0001)camera.lookAt(s.focus);
    }

    if(!s.pendingSpawn&&clock.elapsedTime-s.lastReport>.12) {
      s.lastReport=clock.elapsedTime;
      const velocity=target.linvel();
      const kmh=mode==="drive"?Math.round(Math.hypot(velocity.x,velocity.z)*3.6):mode==="drone"&&pressed("KeyW","KeyA","KeyS","KeyD")?(pressed("ShiftLeft","ShiftRight")?151:83):0;
      const hourTick=clock.elapsedTime-s.hourTick;s.hourTick=clock.elapsedTime;
      const ear=audioWorld.ear;
      const step=Math.max(.07,hourTick);
      const forward=camera.getWorldDirection(new T.Vector3());
      Object.assign(ear,{vx:clamp((camera.position.x-ear.x)/step,-56,56),vz:clamp((camera.position.z-ear.z)/step,-56,56),
        x:camera.position.x,y:camera.position.y,z:camera.position.z,yaw:Math.atan2(forward.x,forward.z)});
      audioWorld.indoors=Boolean(game.interior);
      const cover=world.castRay(new rapier.Ray(position,{x:0,y:1,z:0}),5,false,fixed,undefined,undefined,target);
      audioWorld.sheltered=Boolean(cover);
      if(clock.elapsedTime-s.audioTick>.65){
        s.audioTick=clock.elapsedTime;
        audioWorld.river=Math.max(0,1-loader.waterDistance(position.x,position.z)/90);
        audioWorld.street=Math.min(1,audioWorld.people.length*.10+audioWorld.traffic.length*.07);
      }
      const gear=mode!=="drive"?"N":s.engine.gear===-1?"R":s.engine.gear===0||(kmh<2&&!s.driveLoad&&game.transmission==="Automatic")?"N":String(s.engine.gear);
      const fuel=mode==="drive"&&!game.paused?Math.max(0,game.fuel-Math.min(.25,hourTick)*(.004+s.driveLoad*.031+Math.abs(s.go)*.0005)):game.fuel;
      const nearService=sites.find(site=>Math.hypot(position.x-site.point[0],position.z-site.point[1])<16)??null;
      useGame.setState({nearService,
        point:[position.x,position.z],speed:kmh,rpm:mode==="drive"?s.engine.rpm:0,fuel,slip:s.slip,driveLoad:s.driveLoad,braking:s.braking,
        yaw,gear,altitude:Math.max(0,Math.round(position.y)),
        hour:game.timeRunning&&!game.paused?(game.hour+Math.min(.25,hourTick)*.006)%24:game.hour,
      });
    }
  });

  return <>
    <RigidBody ref={car} colliders={false} position={[x,.57,z]} enabledRotations={[false,true,false]} angularDamping={8} ccd canSleep={false}>
      {hull.map(({offset,half},i)=><CuboidCollider key={i} args={half} position={offset} friction={.06} contactSkin={.012}
        frictionCombineRule={rapier.CoefficientCombineRule.Min} restitution={.04}
        mass={([1350,208,1960,1390,119,310,8300][vehicles.indexOf(spec)]??1200)*(i===0?.83:.17)}/>)}
      <group ref={underbody} position={[0,-ride+.176,0]}>
        <Suspense fallback={<mesh position={[0,.57,0]} castShadow><boxGeometry args={[spec.width,.55,spec.length]}/><meshStandardMaterial color={spec.accent}/></mesh>}>
          <CarModel spec={spec} modelRef={carArt}>{bike&&<Rider riderRef={rider} compact={spec.id==="scooter"}/>}</CarModel>
        </Suspense>
        {cockpit&&<Cockpit spec={spec} steering={state}/>}
        <group>
          <object3D ref={lightTarget} position={[0,.1,21]}/>
          <spotLight ref={beam} position={[0,spec.height*.55,spec.length*.51]} intensity={161} distance={55} angle={.37} penumbra={.63} color="#fdf2d4" visible={false}/>
          <group ref={brakeLights} visible={false}>
            {[-1,1].map(side=><mesh key={side} position={[spec.width*.32*side,spec.height*.42,-spec.length*.51]}>
              <boxGeometry args={[spec.width*.20,.068,.042]}/><meshBasicMaterial color="#ff1a31"/>
            </mesh>)}
          </group>
          {!bike&&<group ref={reverseLights} visible={false}>
            {[-1,1].map(side=><mesh key={side} position={[side*spec.width*.18,spec.height*.37,-spec.length*.517]}>
              <boxGeometry args={[spec.width*.083,.047,.026]}/><meshBasicMaterial color="#eaf1ff" toneMapped={false}/>
            </mesh>)}
          </group>}
          {[[-1,turnLeft],[1,turnRight]].map(([side,ref])=><mesh key={Number(side)} ref={ref as typeof turnLeft} visible={false} position={[Number(side)*spec.width*.43,spec.height*.44,-spec.length*.503]}>
            <boxGeometry args={[.12,.065,.04]}/><meshBasicMaterial color="#ff9c31"/>
          </mesh>)}
        </group>
      </group>
    </RigidBody>
    <RigidBody ref={body} colliders={false} type="kinematicPosition" position={[x,-200,z]}><CapsuleCollider ref={capsule} args={[.52,.28]} sensor={false} collisionGroups={0x00020001}/></RigidBody>
    <Driver model={walker}/>
    <mesh ref={contact} renderOrder={1}>
      <planeGeometry args={[2,2]}/>
      <shaderMaterial transparent depthWrite={false} polygonOffset polygonOffsetFactor={-3} uniforms={contactUniforms}
        vertexShader="varying vec2 p;void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}"
        fragmentShader="varying vec2 p;uniform float opacity;void main(){gl_FragColor=vec4(.006,.011,.014,opacity*max(0.,1.-dot(p,p))*max(0.,1.-dot(p,p)));}"/>
    </mesh>
  </>;
}
