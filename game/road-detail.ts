import { projectOnRoad, type Road } from "./geo";

export function speedBreaker(road:Road):Road[]{
  const [x,z,xx,zz,width,y,yy,rank,oneway]=road;
  if(rank<1||rank>2||y>.1||yy>.1||Math.hypot(xx-x,zz-z)<=22||Math.abs(Math.round(x*7+z*13))%11!==0)return [];
  const profile=[[.43,.053],[.468,.16],[.521,.16],[.56,.053]];
  return profile.slice(0,-1).map(([t,height],i)=>{
    const [end,nextHeight]=profile[i+1];
    return [
      x+(xx-x)*t,z+(zz-z)*t,x+(xx-x)*end,z+(zz-z)*end,width*.91,
      y+(yy-y)*t+height,y+(yy-y)*end+nextHeight,rank,oneway,
    ];
  });
}


export function roadSlice(road:Road,from:number,to:number):Road {
  const [x,z,xx,zz,width,y,yy,rank,direction]=road;
  return [x+(xx-x)*from,z+(zz-z)*from,x+(xx-x)*to,z+(zz-z)*to,width,
    y+(yy-y)*from,y+(yy-y)*to,rank,direction];
}

export function roadInHeightRange(x:number,z:number,minimum:number,maximum:number,roads:Road[],exclude:Road){
  return roads.some(road=>{
    if(road===exclude||road[7]<0)return false;
    if(maximum<Math.min(road[5],road[6])||minimum>Math.max(road[5],road[6]))return false;
    const hit=projectOnRoad(x,z,road);
    return hit.y>=minimum&&hit.y<=maximum&&hit.distance<road[4]*.5+.27;
  });
}

export function sameLevelRoadAt(x:number,z:number,y:number,roads:Road[],exclude:Road){
  return roadInHeightRange(x,z,y-.58,y+.58,roads,exclude);
}

export function overheadRoadAt(x:number,z:number,y:number,roads:Road[],exclude?:Road){
  let deck=Infinity;
  for(const road of roads){
    if(road===exclude||road[7]<0||Math.max(road[5],road[6])<y+.65)continue;
    const hit=projectOnRoad(x,z,road);
    if(hit.y>y+.6&&hit.distance<road[4]*.5+1.6)deck=Math.min(deck,hit.y);
  }
  return deck;
}

export function exposedBridgeEdge(road:Road,offset:number,network:Road[]):Road[]{
  const dx=road[2]-road[0],dz=road[3]-road[1],length=Math.hypot(dx,dz);
  if(length<.2||Math.min(road[5],road[6])<=.44)return [];
  const nx=dz/length,nz=-dx/length, count=Math.max(1,Math.ceil(length/4.5));
  const spans:Road[]=[];
  let start:number|null=null;
  for(let i=0;i<count;i++){
    const blocked=[0,.5,1].some(fraction=>{
      const along=(i+fraction)/count;
      const y=road[5]+(road[6]-road[5])*along;
      // A lower ramp's guard can still project above the neighboring deck.
      return roadInHeightRange(road[0]+dx*along+nx*offset,road[1]+dz*along+nz*offset,
        y-3.22,y+.86,network,road);
    });
    if(blocked&&start!==null){
      spans.push(roadSlice(road,start,i/count));start=null;
    }else if(!blocked&&start===null)start=i/count;
  }
  if(start!==null)spans.push(roadSlice(road,start,1));
  return spans;
}
