import { useEffect, useMemo, useState } from "react";
import { BufferGeometry, Float32BufferAttribute } from "three";
import { type ChunkLoader } from "@/game/chunks";
import { toWorld, type Chunk, type City } from "@/game/geo";
import { nearestInspectionRoad, rampReview, roadCrossSection } from "@/game/road-inspection";
import { useGame, vehicles } from "@/game/store";

type Vertex=[number,number,number];
const colors = ["#60e5ed","#eac76b","#ff9b62","#ae9aff","#f978ad"];

export function RoadInspectionLines({city,chunk}:{city:City;chunk:Chunk}) {
  const lines=useMemo(()=>{
    const positions=colors.map(()=>[] as number[]);
    const nodes=new Map<string,{point:Vertex;edges:Set<string>}>();
    function add(group:number,a:Vertex,b:Vertex){positions[group].push(...a,...b);}
    function mark(group:number,x:number,z:number,y:number,radius:number){
      add(group,[x-radius,y,z],[x+radius,y,z]);
      add(group,[x,y,z-radius],[x,y,z+radius]);
    }
    for(const [x,z,xx,zz,width,y,yy,rank] of chunk.r){
      const length=Math.hypot(xx-x,zz-z);
      if(length<.15||rank<0)continue;
      const deck=y>.03||yy>.03;
      const height=y+.24, end=yy+.24;
      add(deck?2:0,[x,height,z],[xx,end,zz]);
      const nx=(zz-z)/length*width/2, nz=(x-xx)/length*width/2;
      for(const side of [-1,1])add(1,[x+side*nx,height,z+side*nz],[xx+side*nx,end,zz+side*nz]);
      if(deck&&Math.abs(y-yy)>.3)add(2,[x,.24,z],[x,height,z]);
      for(const [ax,az,h,bx,bz] of [[x,z,y,xx,zz],[xx,zz,yy,x,z]]){
        const key=`${Math.round(ax*2)},${Math.round(az*2)},${Math.round(h*2)}`;
        const node=nodes.get(key)??{point:[ax,h+.32,az] as Vertex,edges:new Set<string>()};
        node.edges.add(`${Math.round(bx*2)},${Math.round(bz*2)}`);
        nodes.set(key,node);
      }
    }
    for(const {point:[x,y,z],edges} of nodes.values())if(edges.size>2)mark(4,x,z,y,1.5);
    for(const [, , rings, source] of chunk.b)for(const ring of rings)for(let i=0;i<ring.length;i++){
      const [x,z]=ring[i], [xx,zz]=ring[(i+1)%ring.length];
      add(source===0?2:3,[x,.31,z],[xx,.31,zz]);
    }
    const [rx,rz]=toWorld(rampReview,city);
    if(chunk.r.some(([x,z])=>Math.hypot(x-rx,z-rz)<18)){
      for(const y of [.5,3,6])mark(4,rx,rz,y,10);
      add(4,[rx,.5,rz],[rx,7,rz]);
    }
    return positions.map(points=>new BufferGeometry().setAttribute("position",new Float32BufferAttribute(points,3)));
  },[city,chunk]);
  useEffect(()=>()=>lines.forEach(line=>line.dispose()),[lines]);
  return <>{lines.map((geometry,i)=><lineSegments key={colors[i]} geometry={geometry} renderOrder={8}>
    <lineBasicMaterial color={colors[i]} fog={false} depthTest={false} depthWrite={false} toneMapped={false}/>
  </lineSegments>)}</>;
}

function measure(loader:ChunkLoader){
  const {point,altitude,vehicle}=useGame.getState();
  const sectors=loader.loadedNearby(...point);
  const road=nearestInspectionRoad(sectors.flatMap(sector=>sector.r),point,altitude);
  const width=vehicles.find(item=>item.id===vehicle)!.width;
  if(!road)return null;
  const section=roadCrossSection(road.road,road.projected.t,sectors.flatMap(sector=>sector.b),width);
  return section?{section,width,roadWidth:road.road[4],elevated:road.road[5]>.03||road.road[6]>.03}:null;
}

export function RoadInspectionReadout({loader}:{loader:ChunkLoader}) {
  const [sample,setSample]=useState<ReturnType<typeof measure>>(null);
  useEffect(()=>{
    function update(){setSample(measure(loader));}
    update();
    const timer=setInterval(update,500);
    return ()=>clearInterval(timer);
  },[loader]);
  const collision=useGame(s=>s.inspectionColliders);
  return <aside className="inspection-readout" aria-label="Road geometry diagnostics">
    <strong>Road geometry</strong>
    {sample?<>
      <span>Road width {sample.roadWidth.toFixed(1)} m · vehicle {sample.width.toFixed(2)} m</span>
      <span>Open width {sample.section.clearWidth.toFixed(2)} m · centered margin {sample.section.centeredMargin.toFixed(2)} m</span>
      <span>Deck {sample.section.deck.toFixed(2)} m above simulation datum · {sample.elevated?"inferred elevation":"unverified elevation"}</span>
    </>:<span>Move within 24 m of a streamed road.</span>}
    <div className="inspection-key">{["Centerline","Road edge","Inferred deck / height","Sourced height","Junction / review site"].map((item,i)=><span key={item}><i style={{background:colors[i]}}/>{item}</span>)}</div>
    <label><input type="checkbox" checked={collision} onChange={event=>useGame.setState({inspectionColliders:event.target.checked})}/> Live collision geometry</label>
    <a href="/coverage">Coverage and source evidence</a>
  </aside>;
}
