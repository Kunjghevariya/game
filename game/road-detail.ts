import { projectOnRoad, type Road } from "./geo";

export function speedBreaker(road:Road):Road[]{
  const [x,z,xx,zz,width,y,yy,rank,oneway]=road;
  if(rank<1||rank>2||y>.1||yy>.1||Math.hypot(xx-x,zz-z)<=22||Math.abs(Math.round(x*7+z*13))%11!==0)return [];
  // Return the approach to the actual ground surface so a short bonnet
  // does not meet a vertical face before the front axle reaches the ramp.
  const profile=[[.35,-.14],[.415,-.02],[.478,.13],[.522,.13],[.585,-.02],[.65,-.14]];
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

export function roadInHeightRange(x:number,z:number,minimum:number,maximum:number,roads:Road[],exclude?:Road){
  return roads.some(road=>{
    if(road===exclude||road[7]<0)return false;
    if(maximum<Math.min(road[5],road[6])||minimum>Math.max(road[5],road[6]))return false;
    const [x0,z0,x1,z1,width]=road,margin=width*.5+.27;
    if(x<Math.min(x0,x1)-margin||x>Math.max(x0,x1)+margin||z<Math.min(z0,z1)-margin||z>Math.max(z0,z1)+margin)return false;
    const hit=projectOnRoad(x,z,road);
    return hit.y>=minimum&&hit.y<=maximum&&hit.distance<margin;
  });
}

export function sameLevelRoadAt(x:number,z:number,y:number,roads:Road[],exclude?:Road){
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

export function medianClear(road:Road,network:Road[],edge=.31) {
  const length=Math.hypot(road[2]-road[0],road[3]-road[1]);
  if(length<.2)return false;
  const nx=(road[3]-road[1])/length,nz=(road[0]-road[2])/length;
  const samples=Math.max(2,Math.ceil(length/2.5));
  for(let i=0;i<=samples;i++){
    const inset=Math.min(.42,9/length);
    const along=inset+(1-2*inset)*i/samples;
    const x=road[0]+(road[2]-road[0])*along,z=road[1]+(road[3]-road[1])*along;
    const height=road[5]+(road[6]-road[5])*along;
    if([-edge,0,edge].some(offset=>roadInHeightRange(x+nx*offset,z+nz*offset,height-.34,height+.34,network,road)))return false;
  }
  return true;
}
