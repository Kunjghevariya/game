"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { RigidBody, useRapier } from "@react-three/rapier";
import { Fragment, memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as T from "three";
import { buildingKey, facadeFloorSpan, facadeTile, recordedRoofTint } from "@/game/architecture";
import { type ChunkLoader } from "@/game/chunks";
import { chunkAt, insidePolygon, projectOnRoad, type Chunk, type City, type Point, type Road } from "@/game/geo";
import { gableFaces, gablePoints, mappedGable, type Gable } from "@/game/mapped-roof";
import { CollisionGeometry } from "@/game/collision";
import { medianClear, exposedBridgeEdge, overheadRoadAt, roadInHeightRange, sameLevelRoadAt, speedBreaker } from "@/game/road-detail";
import { RoadInspectionLines } from "./RoadInspection";
import { presets, useGame } from "@/game/store";
import { hdrEnvironments, randomFor as rng, streetArt } from "./WorldArt";
import { ReconstructedStreets } from "./Reconstruction";
import { PilotStreets } from "./PilotStreets";
import type { PilotSurvey } from "@/game/pilot";
import { LandmarkScenery } from "./Landmarks";
import { ServiceScenery } from "./ServiceScenery";

type Vertex = [number,number,number];
class Batch {
  positions:number[]=[]; colors:number[]=[]; uvs:number[]=[];
  vertex(p:Vertex,c:T.Color,uv:Point=[p[0],p[2]]) {
    this.positions.push(...p);this.colors.push(c.r,c.g,c.b);this.uvs.push(...uv);
  }
  triangle(a:Vertex,b:Vertex,c:Vertex,tint:T.Color) { this.vertex(a,tint);this.vertex(b,tint);this.vertex(c,tint); }
  quad(a:Vertex,b:Vertex,c:Vertex,d:Vertex,tint:T.Color,uv?:Point[]) {
    for(const i of [0,1,2,0,2,3])this.vertex([a,b,c,d][i],tint,uv?.[i]);
  }
  box(x:number,y:number,z:number,width:number,height:number,depth:number,yaw:number,tint:T.Color) {
    const c=Math.cos(yaw),s=Math.sin(yaw);
    const points:Vertex[]=[[-1,-1,-1],[1,-1,-1],[1,-1,1],[-1,-1,1],[-1,1,-1],[1,1,-1],[1,1,1],[-1,1,1]]
      .map(([a,b,d]):Vertex=>[x+(a*width*c+d*depth*s)*.5,y+b*height*.5,z+(d*depth*c-a*width*s)*.5]);
    for(const [a,b,c,d] of [[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7],[4,5,6,7],[3,2,1,0]])this.quad(points[a],points[b],points[c],points[d],tint);
  }
  polygon(rings:Point[][],height:number,tint:T.Color) {
    const contours=rings.map(r=>r.slice(0,-1).map(([x,z])=>new T.Vector2(x,z)));
    const faces=T.ShapeUtils.triangulateShape(contours[0],contours.slice(1));
    const v=contours.flat().map(({x,y:z}):Vertex=>[x,height,z]);
    for(const [a,b,c] of faces)this.triangle(v[a],v[c],v[b],tint);
  }
  geo() {
    const g=new T.BufferGeometry();
    g.setAttribute("position",new T.Float32BufferAttribute(this.positions,3));
    g.setAttribute("color",new T.Float32BufferAttribute(this.colors,3));
    g.setAttribute("uv",new T.Float32BufferAttribute(this.uvs,2));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}
const color=(hex:string)=>new T.Color(hex);
const asphalt=["#5e5b59","#575653","#555657","#515555","#515456","#4d5155"].map(color);
const concrete=color("#92817d"), curb=color("#655962"), stripe=color("#d9cfc0"), ochre=color("#e1bd76");
const parkTint=color("#62714f"), waterTint=color("#333f56"), white=color("#ffffff");
const palette=["#998582","#c9b3a1","#dbbca1","#9e8b84","#b58e81","#a9aaa5","#ccb5b1","#ce9f83","#8695a1","#b3a19c","#e4c8ad","#c8a991"].map(color);

function ribbon(batch:Batch, r:Road, width:number, offset:number, level:number, tint:T.Color,t0=0,t1=1) {
  const dx=r[2]-r[0],dz=r[3]-r[1],length=Math.hypot(dx,dz);
  const nx=dz/length, nz=-dx/length;
  const v=(side:number,t:number):Vertex=>[r[0]+dx*t+nx*(side*width/2+offset),r[5]+(r[6]-r[5])*t+level,r[1]+dz*t+nz*(side*width/2+offset)];
  batch.quad(v(-1,t0),v(-1,t1),v(1,t1),v(1,t0),tint);
}
function endCap(batch:Batch,r:Road,half:number,y:number,tint:T.Color) {
  const center:Vertex=[r[0],r[5]+y,r[1]];
  for(let i=0;i<9;i++) {
    const a=Math.PI*2*i/9,b=Math.PI*2*(i+1)/9;
    batch.triangle(center,[center[0]+Math.cos(b)*half,center[1],center[2]+Math.sin(b)*half],[center[0]+Math.cos(a)*half,center[1],center[2]+Math.sin(a)*half],tint);
  }
}
const dummy = new T.Object3D();
type Instance = {p:Vertex;s:Vertex;r?:number;c?:string};
function Instances({items,kind,castShadow=false,leaves}: {items:Instance[];kind:"tree"|"trunk"|"lamp"|"bulb"|"roof"|"rail";castShadow?:boolean;leaves?:T.Texture}) {
  const ref=useRef<T.InstancedMesh>(null);
  useEffect(()=>{
    const target=ref.current;
    if(!target)return;
    for(let i=0;i<items.length;i++){
      const item=items[i];
      dummy.position.set(...item.p);dummy.scale.set(...item.s);dummy.rotation.set(0,item.r??0,0);dummy.updateMatrix();
      target.setMatrixAt(i,dummy.matrix);
      if(item.c)target.setColorAt(i,color(item.c));
    }
    target.instanceMatrix.needsUpdate=true;
    if(target.instanceColor) target.instanceColor.needsUpdate=true;
    target.computeBoundingSphere();
  },[items]);
  if(!items.length)return null;
  return <instancedMesh ref={ref} args={[undefined,undefined,items.length]} castShadow={castShadow} receiveShadow>
    {kind==="tree"?<icosahedronGeometry args={[1,2]}/>:kind==="roof"?<cylinderGeometry args={[.49,.51,1,10]}/>:kind==="trunk"||kind==="lamp"?<cylinderGeometry args={[.62,1,1,6]}/>:<boxGeometry args={[1,1,1]}/>}
    {kind==="bulb"?<primitive object={bulbMaterial} attach="material"/>:<meshStandardMaterial map={leaves??null} roughness={.88} color={kind==="trunk"?"#514247":kind==="lamp"?"#242039":kind==="roof"?"#736766":kind==="rail"?"#978c91":"#ffffff"}/>}
  </instancedMesh>;
}
const flatMat=new T.MeshStandardMaterial({vertexColors:true,roughness:.95,side:T.DoubleSide});
const markMat=new T.MeshStandardMaterial({vertexColors:true,roughness:.90,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1});
const bulbMaterial=new T.MeshStandardMaterial({color:"#d2b19a",emissive:"#ffbc75",emissiveIntensity:.3,roughness:.48});
const routeMaterial=new T.MeshBasicMaterial({color:"#8edbb9",transparent:true,opacity:.59,depthWrite:false,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-4});
const waterMaterial=new T.ShaderMaterial({
  side:T.DoubleSide,
  uniforms:{time:{value:0}, day:{value:1},sun:{value:new T.Vector3(.5,.24,-.75)},golden:{value:0}, rain:{value:0}},
  vertexShader:`varying vec3 world; varying float distV; void main(){world=(modelMatrix*vec4(position,1.)).xyz;vec4 v=modelViewMatrix*vec4(position,1.);distV=length(v.xyz);gl_Position=projectionMatrix*v;}`,
  fragmentShader:`varying vec3 world; varying float distV; uniform float time,day,golden,rain;uniform vec3 sun;
    void main(){
      vec2 p=world.xz;
      float a=p.x*.19+p.y*.26+time*1.54,b=-p.x*.42+p.y*.31-time*.83,c=p.x*.71+p.y*.47+time*1.2;
      vec3 normal=normalize(vec3(cos(a)*.17+sin(b)*.08,1.,sin(c)*.085+cos(b)*.11)*(vec3(1.+rain,1.,1.+rain)));
      vec3 eye=normalize(cameraPosition-world);
      float fresnel=.035+.73*pow(1.-max(0.,dot(eye,normal)),3.);
      vec3 reflection=reflect(-eye,normal);
      vec3 sky=mix(vec3(.07,.14,.25),mix(vec3(.22,.46,.64),vec3(.78,.32,.16),golden),day);
      sky=mix(sky,sky*vec3(.42,.62,.81),clamp(reflection.y,0.,1.));
      vec3 base=mix(vec3(.017,.039,.066),vec3(.048,.26,.251),day);
      float sunSpark=pow(max(0.,dot(reflection,sun)),65.)*day*(1.-rain*.86);
      vec3 col=mix(base,sky,fresnel)+sunSpark*vec3(1.85,.81,.42);
      col=mix(col,mix(vec3(.02,.035,.065),vec3(.36,.43,.47),day),clamp(distV/1800.,0.,.45));
      gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});

function buildChunk(data:Chunk,near:boolean,realLife:boolean,trees:Point[], metadata:Map<string,PilotSurvey["buildings"][number]>,skip:Set<string>, network:Road[]) {
  const street=new Batch(), trims=new Batch(), marks=new Batch(), walls=new Batch(), caps=new Batch(), water=new Batch(), grass=new Batch(), details=new Batch(), signs=new Batch();
  const foliage:Instance[]=[], trunks:Instance[]=[], lamps:Instance[]=[],bulbs:Instance[]=[],towers:Instance[]=[],rails:Instance[]=[];
  const roofs=new Map<string,Gable>();
  const dividers:Road[]=[], bridgeEdges:{road:Road; offset:number}[]=[];
  const buildingBoxes=data.b.map(b=>{
    const ring=b[2][0], xs=ring.map(p=>p[0]), zs=ring.map(p=>p[1]);
    return [Math.min(...xs)-1,Math.min(...zs)-1,Math.max(...xs)+1,Math.max(...zs)+1];
  });
  const treeSpots=new Set<string>();
  const tree=(x:number,z:number,random:()=>number,small=false,mapped=false)=>{
    if(!mapped&&(trees.some(point=>Math.hypot(x-point[0],z-point[1])<4)||sameLevelRoadAt(x,z,0,network)))return;
    const id=`${Math.round(x/8)}_${Math.round(z/8)}`;
    if(treeSpots.has(id)||buildingBoxes.some(([x0,z0,x1,z1])=>x>=x0&&x<=x1&&z>=z0&&z<=z1)||data.w.some(w=>insidePolygon(x,z,w)))return;
    treeSpots.add(id);
    const naturalHeight=(small?2.2:3.7)+random()*3.7;
    const clearance=overheadRoadAt(x,z,0,network);
    const h=Math.min(naturalHeight,(clearance-.35)/1.4);
    if(h<1.65)return;
    const crown=h*(random()>.53?.36:.43);
    trunks.push({p:[x,h*.39,z],s:[.14,h*.78,.14]});
    const tints=["#586f40","#759354","#4c6746","#8d9c52","#647959"];
    foliage.push({p:[x,h*.85,z],s:[crown,crown*1.1,crown],r:random()*6.28,c:tints[Math.floor(random()*tints.length)]});
    if(near){
      foliage.push({p:[x+.78,h*.80,z-.58],s:[crown*.73,crown*.74,crown*.72],r:random()*6.28,c:tints[2]});
      foliage.push({p:[x-.92,h*1.05,z+.55],s:[crown*.56,crown*.60,crown*.58],r:random()*6.28,c:tints[1]});
    }
  };

  for(const [x,z] of trees)tree(x,z,rng(Math.round(x*113+z*39)),false,true);

  for(const r of data.r) {
    const [x,z,x1,z1,w,y,y1,rank]=r;
    const length=Math.hypot(x1-x,z1-z);
    if(length<.2)continue;
    const bridge=y>.1||y1>.1;
    const tint=asphalt[Math.max(0,rank)];
    if(bridge&&y>1.9&&y1>1.9&&length>14&&Math.round(Math.abs(x+z))%3===0){
      const mx=(x+x1)*.5,mz=(z+z1)*.5,top=(y+y1)*.5-.28;
      if(!roadInHeightRange(mx,mz,-.65,top+.08,network,r))rails.push({p:[mx,(top-.15)*.5,mz],s:[1.35,top+.15,1.35]});
    }
    if(rank<0) {ribbon(trims,r,w,0,.028,curb);continue;}
    const asphaltY=.035+(rank+1)*.004;
    ribbon(street,r,w,0,asphaltY,tint);
    endCap(street,r,w*.50,asphaltY,tint);
    if(bridge||rank>=1){
      const sidewalk=rank>=2?1.55:.92;
      for(const side of [-1,1]){
        const edge=(w+sidewalk)*side/2;
        ribbon(trims,r,sidewalk,edge,.078,concrete);
        ribbon(trims,r,.14,side*w*.50,.082,curb);
        if(rank>=2&&near)ribbon(marks,r,.095,side*w*.463,.098,stripe);
        if(y>.44&&y1>.44){
          const offset=side*(w/2+sidewalk-.13);
          for(const span of exposedBridgeEdge(r,offset,network)){
            bridgeEdges.push({road:span,offset});
            if(near)for(const band of [.32,.71])ribbon(details,span,.13,offset,band,curb);
          }
        }
      }
    }
    const humps=speedBreaker(r);
    for(const ramp of humps)ribbon(details,ramp,ramp[4],0,0,curb);
    if(near&&humps.length)for(let i=0;i<6;i++)ribbon(marks,humps[2],.24,(i-2.5)*w*.13,.006,ochre);
    if(near&&rank>=4&&w>11&&!r[8]&&length>23){
      const t=Math.min(.34,6/length);
      const divider:Road=[x+(x1-x)*t,z+(z1-z)*t,x1-(x1-x)*t,z1-(z1-z)*t,.62,y+(y1-y)*t,y1-(y1-y)*t,rank,0];
      if(medianClear(r,network)){
        dividers.push(divider);
        ribbon(trims,divider,.62,0,.22,concrete);
        if(length>29)ribbon(marks,divider,.095,.42,.107,ochre);
      }
    }
    if(rank>=2&&near){
      const repeat=10;
      const count=Math.floor(length/repeat);
      for(let i=0;i<count;i++)ribbon(marks,r,.11,0,.095,rank>=4?ochre:stripe,(i*repeat+2)/length,(i*repeat+6)/length);
      const random=rng(Math.round(x*113+z*39));
      if(length>=12&&random()>.43){
        const sign=random()<.5?-1:1, xx=(x+x1)/2+(z1-z)/length*(w*.5+1.65)*sign, zz=(z+z1)/2-(x1-x)/length*(w*.5+1.65)*sign;
        const py=(y+y1)/2;
        if(sameLevelRoadAt(xx,zz,py,network,r)||overheadRoadAt(xx,zz,py,network,r)<py+5.9)continue;
        lamps.push({p:[xx,py+2.85,zz],s:[.09,5.7,.09]});
        details.box(xx-(z1-z)/length*.23*sign,py+5.67,zz+(x1-x)/length*.23*sign,.12,.10,.69,Math.atan2(z1-z,x1-x),curb);
        if(!bridge&&rank>=3&&random()>.76) {
          const a=Math.atan2(x1-x,z1-z);
          details.box(xx,py+.55,zz,.50,.16,1.51,a,color("#6e5750"));
          for(const off of [-.53,.53])details.box(xx+Math.sin(a)*off,py+.27,zz+Math.cos(a)*off,.12,.54,.11,a,curb);
        }
        bulbs.push({p:[xx-(z1-z)/length*.39*sign,py+5.65,zz+(x1-x)/length*.39*sign],s:[.76,.12,.24],r:Math.atan2(z1-z,x1-x)});
        if(!bridge&&random()>.14)tree(xx+(z1-z)/length*2.6*sign,zz-(x1-x)/length*2.6*sign,random);
      }
    }
  }
  for(const building of data.b){
    const [height,seed,rings]=building;
    const key=buildingKey(building);
    if(skip.has(key))continue;
    const measured=metadata.get(key);
    const observed=realLife?data.architecture?.[key]:undefined;
    const gable=realLife?mappedGable(building,measured):null;
    const lift=gable?.eaves??Math.max(2.8,height), style=facadeTile(observed,realLife&&measured?.material==="brick"?4:seed%6);
    const tint=observed?.facadeColor?color(observed.facadeColor):realLife?palette[seed%palette.length].clone().lerp(concrete,.34):palette[seed%palette.length];
    const rowSpan=facadeFloorSpan(lift,observed?.floors);
    const roofTintOverride=recordedRoofTint(observed);
    if(gable){
      roofs.set(key,gable);
      const points=gablePoints(gable), roofTint=color(roofTintOverride??"#8c7770");
      for(const [a,b,c] of gableFaces)caps.triangle(points[a],points[b],points[c],roofTint);
    }else caps.polygon(rings,lift,color(roofTintOverride??(seed%3===0?"#84818a":"#b5a6a2")));
    for(const ring of rings)for(let i=1;i<ring.length;i++){
      const [x,z]=ring[i-1],[x1,z1]=ring[i],span=Math.hypot(x-x1,z-z1);
      if(span<.15)continue;
      const shift=(seed%7)*.127;
      // Do not fabricate a storefront on a source-enriched exterior.
      const retail=!observed&&near&&ring===rings[0]&&span>6&&seed%4<=1;
      const band=retail?Math.min(3.6,lift*.60):0;
      const wall=(low:number,high:number,tile:number,tone:T.Color)=>{
        const base=tile*1024+shift, shopTile=tile>=6&&tile<8;
        walls.quad([x,low,z],[x1,low,z1],[x1,high,z1],[x,high,z],tone,[[base,0],[base+span/(shopTile?4.7:2.7),0],[base+span/(shopTile?4.7:2.7),(high-low)/(shopTile?band:rowSpan)],[base,(high-low)/(shopTile?band:rowSpan)]]);
      };
      wall(band,lift,style,tint);
      if(retail){
        wall(0,band,6+seed%2,color("#e2c8a9"));
        const ux=(x1-x)/span,uz=(z1-z)/span,yaw=Math.atan2(-uz,ux);
        const outward=new T.Vector2(-uz,ux);
        const midX=(x+x1)*.5,midZ=(z+z1)*.5;
        if(insidePolygon(midX+outward.x*.35,midZ+outward.y*.35,rings))outward.negate();
        const signX=midX+outward.x*.11,signZ=midZ+outward.y*.11;
        details.box(midX+outward.x*.38,band*.56,midZ+outward.y*.38,Math.min(6.1,span-.25),.14,.94,yaw,color(seed%2?"#ba785c":"#4d7774"));
        const w=Math.min(span*.76,4.7),id=seed%4,left:Vertex=[signX-ux*w*.5,band*.68,signZ-uz*w*.5],right:Vertex=[signX+ux*w*.5,band*.68,signZ+uz*w*.5];
        if(!realLife)signs.quad(left,right,[right[0],band*.92,right[2]],[left[0],band*.92,left[2]],white,[[id*.25,0],[(id+1)*.25,0],[(id+1)*.25,1],[id*.25,1]]);
        if(lift>7&&style!==1){
          const bx=midX+outward.x*.33,bz=midZ+outward.y*.33;
          for(let y=band+2.74;y<Math.min(lift-.6,band+12);y+=3.15){
            details.box(bx,y,bz,Math.min(span*.73,5.3),.14,.78,yaw,concrete);
            details.box(bx+outward.x*.40,y+.38,bz+outward.y*.40,Math.min(span*.73,5.3),.12,.05,yaw,curb);
          }
        }
      }
      if(near&&!gable&&span>3)caps.quad([x,lift,z],[x1,lift,z1],[x1,lift+.32,z1],[x,lift+.32,z],concrete);
    }
    if(near&&!realLife&&height>7&&seed%3===0){
      const [minX,minZ,maxX,maxZ]=[Math.min(...rings[0].map(p=>p[0])),Math.min(...rings[0].map(p=>p[1])),Math.max(...rings[0].map(p=>p[0])),Math.max(...rings[0].map(p=>p[1]))];
      const bx=(minX+maxX)/2,bz=(minZ+maxZ)/2;
      if(insidePolygon(bx,bz,rings))towers.push({p:[bx,lift+.48,bz],s:[1.2+seed%4*.39,.96,1.5+seed%3*.32],r:(seed%4)*Math.PI/2});
    }
  }
  for(const p of data.w)water.polygon(p,-.08,waterTint);
  for(const p of data.p){
    grass.polygon(p,-.115,parkTint);
    if(!near)continue;
    const random=rng(Math.round(p[0][0][0]*113+p[0][0][1]*39));
    const xs=p[0].map(v=>v[0]), zs=p[0].map(v=>v[1]);
    const bounds=[Math.min(...xs),Math.min(...zs),Math.max(...xs),Math.max(...zs)];
    const attempts=Math.min(32,Math.ceil((bounds[2]-bounds[0])*(bounds[3]-bounds[1])/95));
    for(let i=0;i<attempts;i++){
      const x=T.MathUtils.lerp(bounds[0],bounds[2],random()),z=T.MathUtils.lerp(bounds[1],bounds[3],random());
      if(insidePolygon(x,z,p))tree(x,z,random,true);
    }
  }
  return {street:street.geo(),trims:trims.geo(),marks:marks.geo(),walls:walls.geo(),caps:caps.geo(),water:water.geo(),grass:grass.geo(),details:details.geo(),signs:signs.geo(),foliage,trunks,lamps,bulbs,towers,rails,dividers,bridgeEdges,roofs};
}

function SectorCollision({id,data,mesh,loader,skip}:{id:string;data:Chunk;mesh:ReturnType<typeof buildChunk>;loader:ChunkLoader;skip:Set<string>}){
  const {world,rapier}=useRapier();
  useLayoutEffect(()=>{
    const walls=new CollisionGeometry(), surfaces=new CollisionGeometry();
    for(const building of data.b){
      const key=`${building[1]}:${building[2][0][0].join(",")}`;
      if(!skip.has(key))walls.building(building,mesh.roofs.get(key));
    }
    for(const r of data.r){
      if((r[5]>.03||r[6]>.03)&&r[7]>=0)surfaces.road(r,r[4]+(r[7]>=2?3:1.6));
      for(const ramp of speedBreaker(r))surfaces.road(ramp,ramp[4],0,0,.17);
    }
    for(const {road,offset} of mesh.bridgeEdges)walls.road(road,.15,offset,.82,.77);
    for(const divider of mesh.dividers)walls.road(divider,.62,0,.22,.32);
    for(const {p,s,r} of [...mesh.trunks,...mesh.lamps,...mesh.rails])walls.box(p,s,r);
    const wallMesh=walls.mesh();
    const make=(mesh:ReturnType<CollisionGeometry["mesh"]>)=>mesh&&world.createCollider(
      rapier.ColliderDesc.trimesh(mesh.vertices,mesh.indices,rapier.TriMeshFlags.FIX_INTERNAL_EDGES)
        .setFriction(.68).setContactSkin(.012));
    const solids=make(wallMesh), deck=make(surfaces.mesh());
    if(solids)loader.setSolid(solids.handle,true);
    loader.setPhysical(id,true);
    return ()=>{
      loader.setPhysical(id,false);
      if(solids){loader.setSolid(solids.handle,false);if(solids.isValid())world.removeCollider(solids,true);}
      if(deck?.isValid())world.removeCollider(deck,true);
    };
  },[id,data,mesh,loader,world,rapier,skip]);
  return null;
}

const noTrees:Point[]=[];
const noRoadContext:Road[]=[];
const Sector=memo(function Sector({id,data,detail,collision,loader,art,shadows,realLife,trees,metadata,skip,network}: {
  id:string;data:Chunk;detail:boolean;collision:boolean;loader:ChunkLoader;art:ReturnType<typeof streetArt>;
  shadows:boolean;realLife:boolean;trees:Point[];metadata:Map<string,PilotSurvey["buildings"][number]>;skip:Set<string>;network:Road[];
}) {
  const mesh=useMemo(()=>buildChunk(data,detail,realLife,trees,metadata,skip,network),[data,detail,realLife,trees,metadata,skip,network]);
  useEffect(()=>()=>{for(const value of Object.values(mesh))if(value instanceof T.BufferGeometry)value.dispose();},[mesh]);
  return <>
    <mesh geometry={mesh.grass} material={flatMat} receiveShadow/>
    <mesh geometry={mesh.water} material={waterMaterial}/>
    <mesh geometry={mesh.street} material={art.road} receiveShadow/>
    <mesh geometry={mesh.trims} material={art.concrete} receiveShadow/>
    <mesh geometry={mesh.marks} material={markMat}/>
    <mesh geometry={mesh.walls} material={detail?art.facade:flatMat} castShadow={shadows&&detail} receiveShadow={detail}/>
    <mesh geometry={mesh.caps} material={flatMat} castShadow={shadows&&detail} receiveShadow/>
    {detail&&mesh.details.attributes.position.count>0&&<mesh geometry={mesh.details} material={flatMat} receiveShadow/>}
    {detail&&mesh.signs.attributes.position.count>0&&<mesh geometry={mesh.signs} material={art.signs}/>}
    {collision&&<SectorCollision id={id} data={data} mesh={mesh} loader={loader} skip={skip}/>}
    <Instances items={mesh.foliage} kind="tree" castShadow={shadows} leaves={art.leaves}/>
    <Instances items={mesh.trunks} kind="trunk"/>
    <Instances items={mesh.lamps} kind="lamp"/>
    <Instances items={mesh.bulbs} kind="bulb"/>
    <Instances items={mesh.towers} kind="roof"/>
    <Instances items={mesh.rails} kind="rail"/>
  </>;
});

export function CityWorld({city,loader,onSectors}: {city:City;loader:ChunkLoader;onSectors:(sectors:[string,Chunk][])=>void}) {
  const quality=useGame(s=>s.quality);
  const roadInspection=useGame(s=>s.roadInspection);
  const route=useGame(s=>s.route), pilot=useGame(s=>s.pilot), realLife=useGame(s=>s.realLife);
  const footprints=useGame(s=>s.captureFootprints);
  const skip=useMemo(()=>new Set(realLife?Object.values(footprints).flat():[]),[footprints,realLife]);
  const metadata=useMemo(()=>new Map((pilot?.buildings??[]).map(item=>[item.key,item])),[pilot]);
  const trees=useMemo(()=>{
    const bySector=new Map<string,Point[]>();
    for(const detail of pilot?.details??[]){
      if(detail.type!=="Point"||detail.tags.natural!=="tree")continue;
      const cell=chunkAt(...detail.geometry,city.chunkSize);
      const list=bySector.get(cell)??[];
      list.push(detail.geometry);bySector.set(cell,list);
    }
    return bySector;
  },[pilot,city.chunkSize]);
  const [cell,setCell]=useState(()=>chunkAt(city.spawn[0],city.spawn[1],city.chunkSize));
  const [sectors,setSectors]=useState<[string,Chunk][]>([]);
  const networks=useMemo(()=>{
    const loaded=new Map(sectors);
    return new Map(sectors.map(([id])=>{
      const [x,z]=id.split("_").map(Number);
      const roads:Road[]=[];
      for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++){
        const chunk=loaded.get(`${x+dx}_${z+dz}`);
        if(chunk)roads.push(...chunk.r);
      }
      return [id,roads];
    }));
  },[sectors]);
  const [art]=useState(streetArt);
  const ground=useMemo(()=>{
    const canvas=document.createElement("canvas");canvas.width=128;canvas.height=128;
    const ctx=canvas.getContext("2d")!,rand=rng(83),pixels=ctx.createImageData(128,128);
    for(let i=0;i<pixels.data.length;i+=4){ const n=rand()*13;pixels.data[i]=104+n;pixels.data[i+1]=92+n;pixels.data[i+2]=96+n;pixels.data[i+3]=255; }
    ctx.putImageData(pixels,0,0);
    const t=new T.CanvasTexture(canvas);t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(650,650);t.colorSpace=T.SRGBColorSpace;
    return t;
  },[]);
  useEffect(()=>()=>{art.dispose();ground.dispose();},[art,ground]);
  useFrame((_,dt)=>{
    const {point,hour,weather}=useGame.getState();
    const level=weather==="Monsoon"?.98:weather==="Rain"?.68:0;
    art.wet.value=T.MathUtils.damp(art.wet.value,level,2.9,dt);
    art.night.value=1-T.MathUtils.smoothstep(Math.sin((hour-6)*Math.PI/12),-.18,.16);
    const next=chunkAt(point[0],point[1],city.chunkSize);
    if(next!==cell)setCell(next);
  });
  const preset=presets[quality];
  const center=useMemo(()=>{
    const [x,z]=cell.split("_").map(Number);
    return [(x+.5)*city.chunkSize,(z+.5)*city.chunkSize] as Point;
  },[cell,city.chunkSize]);
  useEffect(()=>{
    let active=true;
    const ids=loader.nearby(...center,preset.radius);
    const start=ids.slice(0,Math.min(ids.length,9));
    async function stream(){
      const wanted=new Set(ids);
      const load=async (keys:string[])=>{
        const results=await Promise.allSettled(keys.map(async id=>[id,await loader.load(id)] as [string,Chunk]));
        if(!active)return [];
        const loaded=results.flatMap(result=>result.status==="fulfilled"?[result.value]:[]);
        setSectors(previous=>[...new Map([...previous.filter(([id])=>wanted.has(id)),...loaded])]);
        return keys.filter((_,i)=>results[i].status==="rejected");
      };
      const nearMisses=await load(start);
      if(!active)return;
      const farMisses=await load(ids.slice(start.length));
      let missing=[...nearMisses,...farMisses];
      while(active&&missing.length){
        await new Promise(resolve=>setTimeout(resolve,1400));
        if(active)missing=await load(missing);
      }
    }
    void stream();
    return ()=>{active=false;};
  },[center,loader,preset.radius]);
  useEffect(()=>{
    onSectors(sectors);
    if(sectors.length&&loader.canTravel([city.spawn[0],city.spawn[1]],[city.spawn[0],city.spawn[1]],5)&&!useGame.getState().ready)useGame.setState({ready:true});
  },[sectors,onSectors,loader,city.spawn]);
  const navGeometry=useMemo(()=>{
    const markings=new Batch();
    for(let i=2;i<route.length-1;i++){
      const [x,z]=route[i-1],[xx,zz]=route[i];
      if(Math.hypot(x-xx,z-zz)<.12||Math.hypot((x+xx)/2-center[0],(z+zz)/2-center[1])>city.chunkSize*1.9) continue;
      const near=loader.here((x+xx)/2,(z+zz)/2)?.r??[];
      const nearest=near.reduce<{dist:number;road:Road}|null>((best,r)=>{
        const dist=projectOnRoad((x+xx)/2,(z+zz)/2,r).distance;
        return r[7]>=0&&dist<(best?.dist??2.5)?{dist,road:r}:best;
      },null);
      const y=nearest?projectOnRoad(x,z,nearest.road).y:0;
      const yy=nearest?projectOnRoad(xx,zz,nearest.road).y:0;
      ribbon(markings,[x,z,xx,zz,1,y,yy,0,0],.45,0,.119,white);
    }
    return markings.geo();
  },[route,center,sectors,loader,city.chunkSize]);
  useEffect(()=>()=>navGeometry.dispose(),[navGeometry]);

  return <>
    <mesh geometry={navGeometry} material={routeMaterial}/>
    <StreetLightPool sectors={sectors}/>
    {!realLife&&<LandmarkScenery city={city}/>}
    {realLife&&<PilotStreets/>}
    <ReconstructedStreets loader={loader}/>
    <ServiceScenery city={city}/>
    <RigidBody type="fixed" colliders="cuboid"><mesh position={[0,-.32,0]} receiveShadow>
      <boxGeometry args={[22000,.36,22000]}/><meshStandardMaterial map={ground} roughness={.96}/>
    </mesh></RigidBody>
    {sectors.map(([id,data])=>{
      const [x,z]=id.split("_").map(Number);
      const [a,b]=cell.split("_").map(Number);
      const cells=Math.max(Math.abs(a-x),Math.abs(b-z));
      return <Fragment key={id}>
        <Sector id={id} data={data} loader={loader} detail={cells<=1 || quality==="Ultra"} collision={cells<=1} realLife={realLife} trees={trees.get(id)??noTrees} metadata={metadata} skip={skip} network={networks.get(id)??noRoadContext} art={art} shadows={preset.shadows>0&&cells<=1}/>
        {roadInspection&&cells<=1&&<RoadInspectionLines city={city} chunk={data}/>}
      </Fragment>;
    })}
  </>;
}

function StreetLightPool({sectors}: {sectors:[string,Chunk][]}) {
  const lamps=useRef<(T.PointLight|null)[]>([]);
  const locations=useMemo(()=>{
    return sectors.flatMap(([,chunk])=>chunk.r.filter(r=>r[7]>=2&&Math.hypot(r[2]-r[0],r[3]-r[1])>=12).flatMap(r=>{
      const random=rng(Math.round(r[0]*113+r[1]*39));
      if(random()<=.43)return [];
      const sign=random()<.5?-1:1, len=Math.hypot(r[2]-r[0],r[3]-r[1]), offset=r[4]*.5+1.26;
      return [[(r[0]+r[2])/2+(r[3]-r[1])/len*offset*sign,(r[5]+r[6])/2+5.63,(r[1]+r[3])/2-(r[2]-r[0])/len*offset*sign] as Vertex];
    }));
  },[sectors]);
  const timer=useRef(1);
  useFrame((_,dt)=>{
    timer.current+=dt;if(timer.current<.22)return;timer.current=0;
    const {hour,point}=useGame.getState(), night=hour<6.2||hour>18.05;
    bulbMaterial.emissiveIntensity=night?2.6:.15;
    const near=night ? locations.map(p=>[p,Math.hypot(p[0]-point[0],p[2]-point[1])] as const).filter(([,d])=>d<64).sort((a,b)=>a[1]-b[1]).slice(0,lamps.current.length):[];
    lamps.current.forEach((l,i)=>{
      if(!l)return;
      l.visible=Boolean(near[i]);
      if(near[i])l.position.set(...near[i][0]);
    });
  });
  return <>{Array.from({length:4},(_,i)=><pointLight key={i} ref={l=>{lamps.current[i]=l;}} visible={false} color="#ffc481" intensity={52} distance={16} decay={2}/>)}</>;
}

const skyVertex=`varying vec3 v; void main(){v=position; vec4 clip=projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position=clip.xyww;}`;
const skyFragment=`
 varying vec3 v;uniform float day,golden,rain,time;uniform vec3 sun;
 float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
 float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
 void main(){
   vec3 p=normalize(v); float elevation=max(0.,p.y);
   float aim=max(0.,dot(p,normalize(sun)));
   vec3 top=mix(vec3(.004,.014,.045),mix(vec3(.085,.215,.46),vec3(.094,.116,.27),golden),day);
   vec3 low=mix(vec3(.022,.047,.083),mix(vec3(.37,.64,.84),vec3(.84,.385,.19),golden),day);
   top=mix(top,vec3(.055,.088,.134),rain*.71);low=mix(low,vec3(.26,.35,.43),rain*.78);
   vec3 col=mix(low,top,smoothstep(.004,.64,elevation));
   col+=pow(aim,16.)*vec3(.96,.39,.10)*golden*day*(1.-rain);
   vec2 uv=p.xz/(.22+max(.015,p.y)) + vec2(time*.003,-time*.0014);
   float n=noise(uv*5.)*.56+noise(uv*13.)*.24+noise(uv*31.)*.13+noise(uv*70.)*.07;
   float cloud=smoothstep(.51-rain*.15,.75-rain*.16,n)*smoothstep(.015,.15,p.y);
   vec3 lit=mix(vec3(.75,.86,.88),vec3(.91,.52,.31),golden);
   col=mix(col,mix(vec3(.047,.076,.12),mix(lit,vec3(.30,.36,.42),rain),day),cloud*.69);
   col+=smoothstep(.99964,.99988,aim)*vec3(4.4,2.10,.87)*day*(1.-rain);
   float moon=dot(p,normalize(vec3(.53,.36,-.77)));
   col+= (1.-day)*(1.-rain)*vec3(.75,.85,1.)*(smoothstep(.99978,.999975,moon)*.98+pow(max(0.,moon),145.)*.10);
   vec2 cell=(vec2(atan(p.x,p.z),p.y)*392.);
   float stars=step(.995,hash(floor(cell)))*smoothstep(.26,.48,1.-length(fract(cell)-.5));
   col+=vec3(.37,.53,.85)*stars*(1.-day)*(1.-rain)*smoothstep(.09,.42,p.y);
   gl_FragColor=vec4(col,1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
 }`;
export function Atmosphere(){
  const {scene,camera,gl}=useThree();
  const quality=useGame(s=>s.quality);
  const sun=useRef<T.DirectionalLight>(null), hemi=useRef<T.HemisphereLight>(null), sky=useRef<T.Mesh>(null);
  const skyMaterial=useRef<T.ShaderMaterial>(null);
  const environments=useMemo(hdrEnvironments,[]);
  const sunDirection=useMemo(()=>new T.Vector3(),[]);
  const weatherBlend=useRef(0);
  const fog=useMemo(()=>new T.Fog("#c4969f",60,590),[]);
  const rainRef=useRef<T.LineSegments>(null);
  const uniforms=useMemo(()=>({day:{value:1},golden:{value:1},sun:{value:new T.Vector3(.8,.16,-.47)},rain:{value:0},time:{value:0}}),[]);
  const storm=useMemo(()=>{
    const random=rng(71), a=new Float32Array(1060*6);
    for(let i=0;i<a.length;i+=6){
      const x=(random()-.5)*105,y=random()*50,z=(random()-.5)*105;
      a.set([x,y,z,x-.24,y-1.05,z+.12],i);
    }
    const g=new T.BufferGeometry();g.setAttribute("position",new T.BufferAttribute(a,3));
    return g;
  },[]);
  useEffect(()=>{scene.fog=fog;return()=>{scene.fog=null;scene.environment=null;storm.dispose();for(const map of environments)map.dispose();};},[scene,fog,storm,environments]);
  useFrame(({clock},delta)=>{
    const {hour,weather,point,paused,realLife}=useGame.getState();
    const altitude=Math.sin(((hour-6)/12)*Math.PI);
    const day=T.MathUtils.smoothstep(altitude,-.19,.26);
    const golden=Math.max(0,1-Math.abs(altitude-.11)*2.4)*(day>.07?1:0)*(realLife?.62:1);
    const monsoon=weather==="Monsoon", rain=weather==="Rain"||monsoon, haze=weather==="Fog";
    const qualityConf=presets[quality],far=qualityConf.camera+50;
    if(camera.far!==far){camera.far=far;camera.updateProjectionMatrix();}
    weatherBlend.current=T.MathUtils.damp(weatherBlend.current,monsoon?.97:rain?.63:haze?.53:0,2.9,delta);
    const blend=weatherBlend.current;
    sunDirection.set(hour<12?-.76:.64,Math.max(.04,altitude*.84),-.77).normalize();
    if(skyMaterial.current){
      const u=skyMaterial.current.uniforms;
      u.day.value=day;u.golden.value=golden;u.rain.value=blend;u.sun.value.copy(sunDirection);
      if(!paused)u.time.value+=delta;
    }
    sky.current?.position.copy(camera.position);
    fog.near=haze?23:monsoon?31:rain?48:64;
    fog.far=haze?182:monsoon?212:rain?qualityConf.camera*.76:qualityConf.camera;
    fog.color.set(day>.19?(haze?"#99a9af":rain?"#677f94":golden>.49?"#b79b98":"#a3bec0"):"#132738");
    gl.toneMappingExposure=day>.18?(realLife?.92:1.02):.92;
    scene.environment=environments[blend>.51?3:day<.18?2:golden>.48?1:0];
    scene.environmentIntensity=day<.18?.55:blend>.50?.79:.83;
    if(sun.current){
      sun.current.position.set(point[0]+sunDirection.x*180,Math.max(30,sunDirection.y*180),point[1]+sunDirection.z*180);
      sun.current.target.position.set(point[0],0,point[1]);sun.current.target.updateMatrixWorld();
      sun.current.intensity=(2.55-blend*1.48)*day+.046;
      sun.current.color.set(day<.19?"#b9cef9":golden>.48?"#ffc39c":"#fff7e8");
      sun.current.castShadow=qualityConf.shadows>0&&day>.15;
    }
    if(hemi.current)hemi.current.intensity=.42+day*.88;
    const water=waterMaterial.uniforms;
    water.day.value=day;water.golden.value=golden;water.rain.value=blend;water.sun.value.copy(sunDirection);
    if(!paused)water.time.value+=delta;
    if(rainRef.current){
      rainRef.current.visible=rain;
      storm.setDrawRange(0,(monsoon?(quality==="Low"?415:1060):quality==="Low"?220:550)*2);
      if(rain){
        rainRef.current.position.set(camera.position.x,Math.floor(camera.position.y/20)*20-(paused?0:(clock.elapsedTime*(monsoon?33:23))%18),camera.position.z);
      }
    }
  });
  const shadow=presets[quality].shadows;
  return <>
    <mesh ref={sky} frustumCulled={false} renderOrder={-10}>
      <sphereGeometry args={[1050,36,18]}/>
      <shaderMaterial ref={skyMaterial} vertexShader={skyVertex} fragmentShader={skyFragment} uniforms={uniforms} side={T.BackSide} depthWrite={false} depthTest={false}/>
    </mesh>
    <ambientLight intensity={.21} color="#b8d1ef"/>
    <hemisphereLight ref={hemi} color="#c3dbec" groundColor="#927766"/>
    <directionalLight ref={sun} intensity={3} color="#ffc0a4" castShadow={shadow>0}
      shadow-mapSize-width={shadow||512} shadow-mapSize-height={shadow||512} shadow-camera-left={-75} shadow-camera-right={75}
      shadow-camera-top={75} shadow-camera-bottom={-75} shadow-camera-near={1} shadow-camera-far={360}
      shadow-bias={-.00035} shadow-normalBias={.045}/>
    <lineSegments ref={rainRef} geometry={storm} frustumCulled={false} visible={false}>
      <lineBasicMaterial color="#b4bacb" transparent opacity={.32} depthWrite={false}/>
    </lineSegments>
  </>;
}
