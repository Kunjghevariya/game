import { dataRoot, type Landmark, type Point, type Road } from "./geo";
import type { ActiveMission, MissionKind } from "./store";

type Node = {p:Point; y:number; edges:Edge[]};
type Edge = {to:number; weight:number};
type QueueItem = [number,number];

class MinQueue {
  private heap: QueueItem[]=[];
  push(item:QueueItem){
    const a=this.heap;let i=a.length;a.push(item);
    while(i>0){const parent=(i-1)>>1;if(a[parent][1]<=item[1])break;a[i]=a[parent];i=parent;}
    a[i]=item;
  }
  pop(){
    const a=this.heap,first=a[0],last=a.pop();
    if(!a.length||!last)return first;
    let i=0;
    while(i*2+1<a.length){
      let child=i*2+1;
      if(child+1<a.length&&a[child+1][1]<a[child][1])child++;
      if(last[1]<=a[child][1])break;
      a[i]=a[child];i=child;
    }
    a[i]=last;
    return first;
  }
  get size(){return this.heap.length;}
}
export const distance=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const nodeId=(x:number,z:number)=>`${Math.round(x*.72)},${Math.round(z*.72)}`;
export class RoadNetwork {
  private nodes:Node[]=[];
  private spatial=new Map<string,number[]>();
  constructor(roads:Road[]) {
    const ids=new Map<string,number[]>();
    const endpoints=(x:number,z:number,y:number)=>{
      const key=nodeId(x,z), matches=ids.get(key)??[];
      const current=matches.find(index=>Math.abs(this.nodes[index].y-y)<=.42);
      if(current!==undefined)return current;
      const index=this.nodes.length;
      this.nodes.push({p:[x,z],y,edges:[]});
      matches.push(index);ids.set(key,matches);
      const cell=`${Math.floor(x/96)},${Math.floor(z/96)}`;
      const bucket=this.spatial.get(cell)??[];
      if(!bucket.length)this.spatial.set(cell,bucket);
      bucket.push(index);
      return index;
    };
    for(const road of roads) {
      const [x,z,xx,zz,width,y,yy,rank,oneway]=road;
      if(rank<0)continue;
      const a=endpoints(x,z,y), b=endpoints(xx,zz,yy);
      if(a===b)continue;
      const weight=Math.hypot(x-xx,z-zz)*(1+(4-Math.min(4,rank))*.10+Math.max(0,6-width)*.12);
      this.nodes[a].edges.push({to:b,weight});
      if(oneway!==1)this.nodes[b].edges.push({to:a,weight});
    }
  }
  private nearest(point:Point,radius:number,elevation?:number) {
    const [x,z]=point, cx=Math.floor(x/96),cz=Math.floor(z/96), entries:QueueItem[]=[];
    const extent=Math.ceil(radius/96);
    for(let i=-extent;i<=extent;i++)for(let j=-extent;j<=extent;j++){
      const cell=this.spatial.get(`${cx+i},${cz+j}`)??[];
      for(const idx of cell){
        const d=distance(point,this.nodes[idx].p);
        const vertical=elevation===undefined?0:Math.abs(this.nodes[idx].y-elevation);
        if(d<=radius&&vertical<=1.6)entries.push([idx,d+vertical*3]);
      }
    }
    return entries.sort((a,b)=>a[1]-b[1]).slice(0,9);
  }
  route(from:Point,to:Point,elevation?:number):Point[]|null {
    const starts=this.nearest(from,115,elevation), targets=this.nearest(to,155);
    if(!starts.length||!targets.length)return null;
    const endDistances=new Map(targets),n=this.nodes.length;
    const score=new Float64Array(n).fill(Infinity), prev=new Int32Array(n).fill(-1),done=new Uint8Array(n);
    const heap=new MinQueue();
    for(const [node,d] of starts){score[node]=d*2;heap.push([node,d*2+distance(this.nodes[node].p,to)]);}
    let end=-1,best=Infinity;
    while(heap.size){
      const [at,f]=heap.pop();
      if(f>=best)break;
      if(done[at])continue;
      done[at]=1;
      const endDistance=endDistances.get(at);
      if(endDistance!==undefined&&score[at]+endDistance*2<best){end=at;best=score[at]+endDistance*2;}
      for(const edge of this.nodes[at].edges) {
        const next=score[at]+edge.weight;
        if(next>=score[edge.to])continue;
        score[edge.to]=next;prev[edge.to]=at;
        heap.push([edge.to,next+distance(this.nodes[edge.to].p,to)]);
      }
    }
    if(end<0)return null;
    const route:Point[]=[to];
    for(let at=end;at>=0;at=prev[at])route.push(this.nodes[at].p);
    route.push(from);
    return route.reverse();
  }
}

let network:Promise<RoadNetwork>|undefined;
export function loadNetwork() {
  return network??=fetch(`${dataRoot}/roads.json`).then(response=>{
    if(!response.ok)throw Error("Road graph unavailable");
    return response.json() as Promise<Road[]>;
  }).then(roads=>new RoadNetwork(roads)).catch(error=>{network=undefined;throw error;});
}
const curated=[
  {test:/^surat castle$/i,category:"Historic site"},
  {test:/^dutch garden$/i,category:"Garden"},
  {test:/^gopi talav$/i,category:"Lake"},
  {test:/^gandhi bag$/i,category:"Garden"},
  {test:/gandhi smruti hall/i,category:"Theatre"},
  {test:/^nehru udyan$/i,category:"Park"},
  {test:/^jagdishchandra bose aquarium/i,category:"Aquarium"},
  {test:/^surat (railway station|station)$/i,category:"Station"},
  {test:/^sardar (bridge|patel bridge)$/i,category:"Bridge"},
];
export function landmarksFor(places:Landmark[]){
  const selected: Landmark[]=[];
  for(const entry of curated) {
    const place=places.find(p=>entry.test.test(p.name));
    if(place)selected.push({...place,name:place.name.replace(/^dutch garden$/i,"Dutch Garden"),category:entry.category});
  }
  return selected;
}
export function createMission(kind:MissionKind, places:Landmark[], start:Point, now:number):ActiveMission|null {
  const candidates=[...places].sort((a,b)=>distance(a.point,start)-distance(b.point,start));
  const eligible=candidates.filter(place=>distance(place.point,start)>120);
  if(!eligible.length)return null;
  const stops: Landmark[]=[];
  const count=kind==="landmark"?1:kind==="checkpoint"?3:2;
  let previous=start;
  for(let i=0;i<count;i++){
    const available=eligible.filter(place=>!stops.includes(place)&&distance(place.point,previous)>165);
    if(!available.length)break;
    const next=available.sort((a,b)=>distance(a.point,previous)-distance(b.point,previous))[kind==="delivery"&&available.length>2?1:0];
    stops.push(next);previous=next.point;
  }
  if(stops.length<count)return null;
  return {kind,stops,step:0,startedAt:now,deadline:kind==="checkpoint"?now+240_000:null};
}
