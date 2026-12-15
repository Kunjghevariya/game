"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { MeshCollider, RigidBody } from "@react-three/rapier";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import * as T from "three";
import { type ChunkLoader } from "@/game/chunks";
import { chunkAt, insidePolygon, projectOnRoad, type Chunk, type City, type Point, type Road } from "@/game/geo";
import { announce, presets, useGame } from "@/game/store";

function rng(seed: number) {
  let n=seed|0;
  return ()=>{n=(Math.imul(n,1664525)+1013904223)|0;return (n>>>0)/4294967296;};
}
type Vertex = [number,number,number];
class Batch {
  positions:number[]=[]; colors:number[]=[]; uvs:number[]=[];
  vertex(p:Vertex,c:T.Color,uv:Point=[p[0],p[2]]) {
    this.positions.push(...p);this.colors.push(c.r,c.g,c.b);this.uvs.push(...uv);
  }
  triangle(a:Vertex,b:Vertex,c:Vertex,tint:T.Color) { this.vertex(a,tint);this.vertex(b,tint);this.vertex(c,tint); }
  quad(a:Vertex,b:Vertex,c:Vertex,d:Vertex,tint:T.Color,uv:Point[]=[[0,0],[1,0],[1,1],[0,1]]) {
    for(const i of [0,1,2,0,2,3])this.vertex([a,b,c,d][i],tint,uv[i]);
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
const asphalt=["#45414a","#38343f","#353440","#383945","#383945","#32343f"].map(color);
const concrete=color("#92817d"), curb=color("#655962"), stripe=color("#d9cfc0"), ochre=color("#e1bd76");
const parkTint=color("#66734a"), waterTint=color("#333f56"), white=color("#ffffff");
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
function facadeTexture() {
  const canvas=document.createElement("canvas");canvas.width=64;canvas.height=64;
  const ctx=canvas.getContext("2d")!;
  const base=ctx.createLinearGradient(0,0,64,62);
  base.addColorStop(0,"#fff7ec");base.addColorStop(1,"#b4abae");
  ctx.fillStyle=base;ctx.fillRect(0,0,64,64);
  ctx.fillStyle="#aaa0a3";ctx.fillRect(0,1,64,3);ctx.fillRect(2,0,4,64);
  ctx.fillStyle="#77747d";ctx.fillRect(11,13,43,36);
  ctx.fillStyle="#34374a";ctx.fillRect(14,14,37,33);
  const glass=ctx.createLinearGradient(16,14,49,46);
  glass.addColorStop(0,"#7e8496");glass.addColorStop(.49,"#5b5c73");glass.addColorStop(1,"#29283a");
  ctx.fillStyle=glass;ctx.fillRect(16,16,33,28);
  ctx.fillStyle="#a6a1a2";ctx.fillRect(32,15,2,30);ctx.fillRect(14,34,37,2);
  ctx.fillStyle="#e4dacd";ctx.fillRect(9,48,46,3);
  ctx.fillStyle="#b4a7a0";ctx.fillRect(5,57,54,2);
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.anisotropy=4;
  return texture;
}
const dummy = new T.Object3D();
type Instance = {p:Vertex;s:Vertex;r?:number;c?:string};
function Instances({items,kind,castShadow=false}: {items:Instance[];kind:"tree"|"trunk"|"lamp"|"bulb"|"roof"|"rail";castShadow?:boolean}) {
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
    {kind==="tree"?<icosahedronGeometry args={[1,1]}/>:kind==="trunk"||kind==="lamp"?<cylinderGeometry args={[.62,1,1,6]}/>:<boxGeometry args={[1,1,1]}/>}
    {kind==="bulb"?<primitive object={bulbMaterial} attach="material"/>:<meshStandardMaterial roughness={.87} color={kind==="trunk"?"#514247":kind==="lamp"?"#242039":kind==="roof"?"#b1a197":kind==="rail"?"#978c91":"#ffffff"}/>}
  </instancedMesh>;
}
const roadMat=new T.MeshStandardMaterial({vertexColors:true,roughness:.87,side:T.DoubleSide});
const flatMat=new T.MeshStandardMaterial({vertexColors:true,roughness:.95,side:T.DoubleSide});
const markMat=new T.MeshStandardMaterial({vertexColors:true,roughness:.90,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1});
const bulbMaterial=new T.MeshStandardMaterial({color:"#d2b19a",emissive:"#ffbc75",emissiveIntensity:.3,roughness:.48});
const routeMaterial=new T.MeshBasicMaterial({color:"#c190ff",transparent:true,opacity:.59,depthWrite:false,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-4});
const waterMaterial=new T.ShaderMaterial({
  side:T.DoubleSide,
  uniforms:{time:{value:0}, day:{value:1}},
  vertexShader:`varying vec2 p; varying float distV; void main(){p=position.xz; vec4 v=modelViewMatrix*vec4(position,1.0);distV=length(v.xyz);gl_Position=projectionMatrix*v;}`,
  fragmentShader:`varying vec2 p;varying float distV;uniform float time;uniform float day;
  void main(){float wave=sin(p.x*.21+p.y*.34+time*1.3)*.45+sin(p.x*.63-p.y*.23-time*.71)*.25+sin(p.x*.12+p.y*.40+time*.82)*.3;
  float gleam=pow(max(0.,wave),4.0); vec3 col=mix(vec3(.026,.041,.082),vec3(.10,.26,.33),day);
  col+=gleam*vec3(.26,.17,.15)*day; col=mix(col,vec3(.43,.35,.43),clamp(distV/1600.,0.,.45));gl_FragColor=vec4(col,1.); #include <colorspace_fragment>
  }`.replace(" #include","\n#include"),
});

function buildChunk(data:Chunk,near:boolean) {
  const street=new Batch(), trims=new Batch(), marks=new Batch(), walls=new Batch(), caps=new Batch(), water=new Batch(), grass=new Batch();
  const foliage:Instance[]=[], trunks:Instance[]=[], lamps:Instance[]=[],bulbs:Instance[]=[],towers:Instance[]=[],rails:Instance[]=[];
  const buildingBoxes=data.b.map(b=>{
    const ring=b[2][0], xs=ring.map(p=>p[0]), zs=ring.map(p=>p[1]);
    return [Math.min(...xs)-1,Math.min(...zs)-1,Math.max(...xs)+1,Math.max(...zs)+1];
  });
  const treeSpots=new Set<string>();
  const tree=(x:number,z:number,random:()=>number,small=false)=>{
    const id=`${Math.round(x/8)}_${Math.round(z/8)}`;
    if(treeSpots.has(id)||buildingBoxes.some(([x0,z0,x1,z1])=>x>=x0&&x<=x1&&z>=z0&&z<=z1)||data.w.some(w=>insidePolygon(x,z,w)))return;
    treeSpots.add(id);
    const h=(small?2.2:3.7)+random()*3.7, crown=h*.40;
    trunks.push({p:[x,h*.39,z],s:[.14,h*.78,.14]});
    const tints=["#536540","#758350","#475d43","#788552","#596e4a"];
    foliage.push({p:[x,h*.85,z],s:[crown,crown*1.1,crown],r:random()*6.28,c:tints[Math.floor(random()*tints.length)]});
    if(near){
      foliage.push({p:[x+.78,h*.80,z-.58],s:[crown*.73,crown*.74,crown*.72],r:random()*6.28,c:tints[2]});
      foliage.push({p:[x-.92,h*1.05,z+.55],s:[crown*.56,crown*.60,crown*.58],r:random()*6.28,c:tints[1]});
    }
  };

  for(const r of data.r) {
    const [x,z,x1,z1,w,y,y1,rank]=r;
    const length=Math.hypot(x1-x,z1-z);
    if(length<.2)continue;
    const bridge=y>.1||y1>.1;
    const tint=asphalt[Math.max(0,rank)];
    if(bridge && y>1.9 && y1>1.9 && length>14 && Math.round(Math.abs(x+z))%3===0) {
      const height=(y+y1)*.5;
      rails.push({p:[(x+x1)*.5,height*.45,(z+z1)*.5],s:[1.35,height+1,1.35]});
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
        if(bridge&&near)rails.push({p:[(x+x1)/2+(z1-z)/length*side*(w/2+sidewalk),(y+y1)/2+.72,(z+z1)/2-(x1-x)/length*side*(w/2+sidewalk)],s:[.12,.09,length],r:Math.atan2(x1-x,z1-z)});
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
        lamps.push({p:[xx,py+2.85,zz],s:[.09,5.7,.09]});
        bulbs.push({p:[xx-(z1-z)/length*.39*sign,py+5.65,zz+(x1-x)/length*.39*sign],s:[.76,.12,.24],r:Math.atan2(z1-z,x1-x)});
        if(!bridge&&random()>.14)tree(xx+(z1-z)/length*2.6*sign,zz-(x1-x)/length*2.6*sign,random);
      }
    }
  }
  for(const [height,seed,rings] of data.b){
    const lift=Math.max(2.8,height), tint=palette[seed%palette.length];
    caps.polygon(rings,lift,color(seed%3===0?"#84818a":"#b5a6a2"));
    for(const ring of rings)for(let i=1;i<ring.length;i++){
      const [x,z]=ring[i-1],[x1,z1]=ring[i],span=Math.hypot(x-x1,z-z1);
      if(span<.15)continue;
      const shift=(seed%7)*.127;
      walls.quad([x,0,z],[x1,0,z1],[x1,lift,z1],[x,lift,z],tint,[[shift,0],[shift+span/2.8,0],[shift+span/2.8,lift/3.15],[shift,lift/3.15]]);
      if(near && span>3)caps.quad([x,lift,z],[x1,lift,z1],[x1,lift+.32,z1],[x,lift+.32,z],concrete);
    }
    if(near&&height>7&&seed%3===0){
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
  return {street:street.geo(),trims:trims.geo(),marks:marks.geo(),walls:walls.geo(),caps:caps.geo(),water:water.geo(),grass:grass.geo(),foliage,trunks,lamps,bulbs,towers,rails};
}

const Sector=memo(function Sector({data,detail,collision,facade,shadows}: {data:Chunk;detail:boolean;collision:boolean;facade:T.Material;shadows:boolean}) {
  const mesh=useMemo(()=>buildChunk(data,detail),[data,detail]);
  useEffect(()=>()=>{for(const value of Object.values(mesh))if(value instanceof T.BufferGeometry)value.dispose();},[mesh]);
  const raised=useMemo(()=>{
    const b=new Batch();
    for(const r of data.r)if((r[5]>.03||r[6]>.03) && r[7]>=0) ribbon(b,r,r[4]+(r[7]>=2?3:1.6),0,.02,white);
    return b.geo();
  },[data]);
  useEffect(()=>()=>raised.dispose(),[raised]);
  return <>
    <mesh geometry={mesh.grass} material={flatMat} receiveShadow/>
    <mesh geometry={mesh.water} material={waterMaterial}/>
    <mesh geometry={mesh.street} material={roadMat} receiveShadow/>
    <mesh geometry={mesh.trims} material={flatMat} receiveShadow/>
    <mesh geometry={mesh.marks} material={markMat}/>
    <mesh geometry={mesh.walls} material={detail?facade:flatMat} castShadow={shadows&&detail} receiveShadow={detail}/>
    <mesh geometry={mesh.caps} material={flatMat} castShadow={shadows&&detail} receiveShadow/>
    {collision&&<RigidBody type="fixed" colliders={false}>
      {mesh.walls.attributes.position.count>0&&<MeshCollider type="trimesh"><mesh geometry={mesh.walls} visible={false}/></MeshCollider>}
      {mesh.caps.attributes.position.count>0&&<MeshCollider type="trimesh"><mesh geometry={mesh.caps} visible={false}/></MeshCollider>}
      {raised.attributes.position.count>0&&<MeshCollider type="trimesh"><mesh geometry={raised} visible={false}/></MeshCollider>}
    </RigidBody>}
    <Instances items={mesh.foliage} kind="tree" castShadow={shadows}/>
    <Instances items={mesh.trunks} kind="trunk"/>
    <Instances items={mesh.lamps} kind="lamp"/>
    <Instances items={mesh.bulbs} kind="bulb"/>
    <Instances items={mesh.towers} kind="roof"/>
    <Instances items={mesh.rails} kind="rail"/>
  </>;
});

export function CityWorld({city,loader,onSectors}: {city:City;loader:ChunkLoader;onSectors:(sectors:Chunk[])=>void}) {
  const quality=useGame(s=>s.quality);
  const route=useGame(s=>s.route);
  const [cell,setCell]=useState(()=>chunkAt(city.spawn[0],city.spawn[1],city.chunkSize));
  const [sectors,setSectors]=useState<[string,Chunk][]>([]);
  const [texture]=useState(facadeTexture);
  const material=useMemo(()=>new T.MeshStandardMaterial({vertexColors:true,map:texture,roughness:.86,side:T.DoubleSide}),[texture]);
  const ground=useMemo(()=>{
    const canvas=document.createElement("canvas");canvas.width=128;canvas.height=128;
    const ctx=canvas.getContext("2d")!,rand=rng(83),pixels=ctx.createImageData(128,128);
    for(let i=0;i<pixels.data.length;i+=4){ const n=rand()*13;pixels.data[i]=104+n;pixels.data[i+1]=92+n;pixels.data[i+2]=96+n;pixels.data[i+3]=255; }
    ctx.putImageData(pixels,0,0);
    const t=new T.CanvasTexture(canvas);t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(650,650);t.colorSpace=T.SRGBColorSpace;
    return t;
  },[]);
  useEffect(()=>()=>{material.dispose();texture.dispose();ground.dispose();},[material,texture,ground]);
  useFrame(()=>{
    const {point}=useGame.getState();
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
      try {
        const load=(keys:string[])=>Promise.all(keys.map(async id=>[id,await loader.load(id)] as [string,Chunk]));
        const initial=await load(start);
        if(!active)return;
        setSectors(initial);
        useGame.setState({ready:true});
        const remaining=await load(ids.slice(start.length));
        if(active)setSectors([...initial,...remaining]);
      }catch(error){if(active)announce(error instanceof Error?error.message:"A city sector failed to load");}
    }
    void stream();
    return ()=>{active=false;};
  },[center,loader,preset.radius]);
  useEffect(()=>{onSectors(sectors.map(([,chunk])=>chunk));},[sectors,onSectors]);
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
    <RigidBody type="fixed" colliders="cuboid"><mesh position={[0,-.32,0]} receiveShadow>
      <boxGeometry args={[22000,.36,22000]}/><meshStandardMaterial map={ground} roughness={.96}/>
    </mesh></RigidBody>
    {sectors.map(([id,data])=>{
      const [x,z]=id.split("_").map(Number);
      const [a,b]=cell.split("_").map(Number);
      const cells=Math.max(Math.abs(a-x),Math.abs(b-z));
      return <Sector key={id} data={data} detail={cells<=1 || quality==="Ultra"} collision={cells<=1} facade={material} shadows={preset.shadows>0&&cells<=1}/>;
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
  varying vec3 v; uniform float day;uniform float golden;uniform vec3 sun;uniform float rain;
  float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
  void main(){
    vec3 p=normalize(v); float e=max(0.,p.y);float g=pow(max(0.,dot(p,normalize(sun))),9.);
    vec3 top=mix(vec3(.017,.013,.057),mix(vec3(.102,.089,.345),vec3(.14,.28,.56),1.-golden),day);
    vec3 low=mix(vec3(.09,.044,.12),mix(vec3(.91,.376,.295),vec3(.45,.54,.72),1.-golden),day);
    top=mix(top,vec3(.12,.14,.21),rain*.7);low=mix(low,vec3(.39,.39,.47),rain*.75);
    vec3 col=mix(low,top,smoothstep(.001,.66,e)); col+=g*vec3(.50,.18,.08)*golden*(1.-rain);
    vec2 uv=p.xz/(max(.13,p.y)+.36);float n=noise(uv*9.)*.61+noise(uv*22.)*.27+noise(uv*53.)*.12;
    float cloud=smoothstep(.52,.74,n)*smoothstep(.018,.11,p.y);
    col=mix(col,mix(vec3(.047,.026,.087),mix(vec3(.92,.525,.47),vec3(.63,.70,.80),1.-golden),day),cloud*.62);
    float d=dot(p,normalize(sun));col+=smoothstep(.99955,.99985,d)*vec3(2.9,1.38,.64)*day*(1.-rain);
    gl_FragColor=vec4(col,1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
export function Atmosphere(){
  const {scene,camera,gl}=useThree();
  const quality=useGame(s=>s.quality);
  const sun=useRef<T.DirectionalLight>(null), hemi=useRef<T.HemisphereLight>(null), sky=useRef<T.Mesh>(null);
  const fog=useMemo(()=>new T.Fog("#c4969f",60,590),[]);
  const rainRef=useRef<T.LineSegments>(null);
  const uniforms=useMemo(()=>({day:{value:1},golden:{value:1},sun:{value:new T.Vector3(.8,.16,-.47)},rain:{value:0}}),[]);
  const storm=useMemo(()=>{
    const random=rng(71), a=new Float32Array(460*6);
    for(let i=0;i<a.length;i+=6){
      const x=(random()-.5)*105,y=random()*65,z=(random()-.5)*105;
      a.set([x,y,z,x-.09,y-.93,z+.03],i);
    }
    const g=new T.BufferGeometry();g.setAttribute("position",new T.BufferAttribute(a,3));
    return g;
  },[]);
  useEffect(()=>{scene.fog=fog;return()=>{scene.fog=null;storm.dispose();};},[scene,fog,storm]);
  useFrame(({clock},delta)=>{
    const {hour,weather,point,paused}=useGame.getState();
    const altitude=Math.sin(((hour-6)/12)*Math.PI);
    const day=T.MathUtils.smoothstep(altitude,-.14,.31),golden=1-Math.min(1,Math.abs(altitude-.09)*2.5);
    const rain=weather==="Rain", haze=weather==="Fog";
    const qualityConf=presets[quality];
    camera.far=qualityConf.camera+50;camera.updateProjectionMatrix();
    uniforms.day.value=day;uniforms.golden.value=golden;uniforms.rain.value=rain?1:haze?.72:0;
    uniforms.sun.value.set(.64,Math.max(.055,altitude*.78),-.76).normalize();
    sky.current?.position.copy(camera.position);
    fog.near=haze?25:rain?55:58;
    fog.far=haze?175:rain?qualityConf.camera*.76:qualityConf.camera;
    fog.color.set(day>.25?(haze?"#9a8d9c":rain?"#817a93":"#c18f9e"):"#1c1936");
    gl.toneMappingExposure=1.13;
    if(sun.current){
      sun.current.position.set(point[0]+105,Math.max(34,altitude*175),point[1]-130);
      sun.current.target.position.set(point[0],0,point[1]);sun.current.target.updateMatrixWorld();
      sun.current.intensity=rain?1.38*day+.05:3.05*day+.10;
      sun.current.color.set(golden>.47?"#ffbea1":"#fff1df");
    }
    if(hemi.current)hemi.current.intensity=.78+day*.81;
    waterMaterial.uniforms.day.value=day;
    if(!paused)waterMaterial.uniforms.time.value+=delta;
    if(rainRef.current){
      rainRef.current.visible=rain;
      if(rain){rainRef.current.position.set(camera.position.x,Math.floor(camera.position.y/20)*20+(paused?0:-(clock.elapsedTime*22)%17),camera.position.z);}
    }
  });
  const shadow=presets[quality].shadows;
  return <>
    <mesh ref={sky} frustumCulled={false} renderOrder={-10}>
      <sphereGeometry args={[1050,36,18]}/>
      <shaderMaterial vertexShader={skyVertex} fragmentShader={skyFragment} uniforms={uniforms} side={T.BackSide} depthWrite={false} depthTest={false}/>
    </mesh>
    <ambientLight intensity={.39}/>
    <hemisphereLight ref={hemi} color="#c6cfff" groundColor="#8d6074"/>
    <directionalLight ref={sun} intensity={3} color="#ffc0a4" castShadow={shadow>0}
      shadow-mapSize-width={shadow||512} shadow-mapSize-height={shadow||512} shadow-camera-left={-75} shadow-camera-right={75}
      shadow-camera-top={75} shadow-camera-bottom={-75} shadow-camera-near={1} shadow-camera-far={360}
      shadow-bias={-.00035} shadow-normalBias={.045}/>
    <lineSegments ref={rainRef} geometry={storm} frustumCulled={false} visible={false}>
      <lineBasicMaterial color="#b4bacb" transparent opacity={.32} depthWrite={false}/>
    </lineSegments>
  </>;
}
