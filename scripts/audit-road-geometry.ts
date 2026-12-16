import {readFileSync, writeFileSync} from "node:fs";
import {chunkAt, projectOnRoad, toLonLat, toWorld, type Building, type Chunk, type City, type Point, type Road} from "../game/geo";
import {nearestInspectionRoad, rampReview, roadCrossSection} from "../game/road-inspection";

const read=<T>(path:string)=>JSON.parse(readFileSync(path,"utf8")) as T;
const city=read<City>("public/data/city.json"), roads=read<Road[]>("public/data/roads.json");
const chunkIds=new Set(city.chunks), loaded=new Map<string,Chunk>();
const nearbyBuildings=([x,z]:Point)=>{
  const buildings:Building[]=[];
  for(const dx of [-1,0,1])for(const dz of [-1,0,1]){
    const id=chunkAt(x+dx*city.chunkSize,z+dz*city.chunkSize,city.chunkSize);
    if(!chunkIds.has(id))continue;
    let chunk=loaded.get(id);
    if(!chunk){chunk=read<Chunk>(`public/data/chunks/${id}.json`);loaded.set(id,chunk);}
    buildings.push(...chunk.b);
  }
  return buildings;
};
const round=(value:number)=>Number(value.toFixed(3));
const ramp=toWorld(rampReview,city);
const candidates=roads.map((road,index)=>({road,index,hit:projectOnRoad(...ramp,road)})).filter(item=>item.hit.distance<38);
const overlaps=[];
for(const {road:upper,index,hit} of candidates){
  if(Math.max(upper[5],upper[6])<.3)continue;
  for(const {road:lower,index:other} of candidates){
    if(Math.max(lower[5],lower[6])>.03)continue;
    let closest:{point:Point;gap:number;distance:number}|undefined;
    const length=Math.hypot(upper[2]-upper[0],upper[3]-upper[1]);
    const steps=Math.ceil(length);
    for(let i=0;i<=steps;i++){
      const t=i/steps;
      const point:Point=[upper[0]+(upper[2]-upper[0])*t,upper[1]+(upper[3]-upper[1])*t];
      if(Math.hypot(point[0]-ramp[0],point[1]-ramp[1])>38)continue;
      const hit=projectOnRoad(...point,lower);
      const gap=upper[5]+(upper[6]-upper[5])*t-hit.y;
      if(gap>.35&&hit.distance<lower[4]/2+.8&&(!closest||gap<closest.gap))closest={point,gap,distance:hit.distance};
    }
    if(closest)overlaps.push({inferredRoadIndex:index,lowerRoadIndex:other,deckDifferenceM:round(closest.gap),
      lateralSeparationM:round(closest.distance),upperWidthM:upper[4],lowerWidthM:lower[4],location:toLonLat(closest.point,city)});
  }
}

type Incident={x:number;z:number;edge?:number;nearby?:{x:number;z:number;speed:number}[];reason?:string};
const {tour}=read<{tour:{recoveries:Incident[];restarts:{from:Point;reason:string;seconds:number}[]}}>("docs/photorealistic-v4/soak-active.json");
function inspect(point:Point){
  const selection=nearestInspectionRoad(roads,point,0);
  if(!selection)return null;
  const {road,projected}=selection;
  const section=roadCrossSection(road,projected.t,nearbyBuildings(point),1.90);
  return {roadWidthM:road[4],roadClass:road[7],distanceFromCenterM:round(projected.distance),
    centerOpenWidthM:section?round(section.clearWidth):null,centeredMarginM:section?round(section.centeredMargin):null};
}
const recoveries=tour.recoveries.map((event,i)=>{
  const point:Point=[event.x,event.z];
  const nearby=(event.nearby??[]).map(car=>({distanceM:round(Math.hypot(car.x-event.x,car.z-event.z)),speedKmh:car.speed}));
  return {number:i+1,location:toLonLat(point,city),baselineEdge:event.edge??null,geometry:inspect(point),nearby,
    reason:event.reason??null,evidence:event.reason?"driver could not find a connected lane":nearby.some(car=>car.distanceM<9&&car.speedKmh<2)?
      "stationary traffic nearby; contact unrecorded":"cause unresolved; static sweep and contact data unavailable"};
});
const resets=tour.restarts.map((event,i)=>({number:i+1,seconds:event.seconds,location:toLonLat(event.from,city),
  geometry:inspect(event.from),reason:event.reason}));
const output={cityRevision:city.revision,tour:"V4 final active run",recoveries,resets,ramp:{location:rampReview,
  searchRadiusM:38,candidateSegments:candidates.length,maximumDeckAtAnchorM:Math.max(0,...candidates.filter(item=>item.hit.distance<item.road[4]/2).map(item=>item.hit.y)),
  overlaps:overlaps.sort((a,b)=>a.deckDifferenceM-b.deckDifferenceM),minimumCenterlineDistanceM:Math.min(...candidates.map(item=>item.hit.distance))}};
writeFileSync("docs/real-world-v5/road-geometry-audit.json",JSON.stringify(output,null,2)+"\n");
console.log(`${recoveries.length} recoveries, ${resets.length} resets and ${overlaps.length} local inferred deck overlaps examined.`);
