import { insidePolygon, projectOnRoad, type Building, type Point, type Road } from "./geo";

export const rampReview: Point = [72.799, 21.194];

export function roadCrossSection(road: Road, t: number, buildings: Building[], vehicleWidth: number) {
  const [x,z,xx,zz,width,y,yy]=road;
  const length=Math.hypot(xx-x,zz-z);
  if(length<.15)return null;
  const px=x+(xx-x)*t, pz=z+(zz-z)*t, deck=y+(yy-y)*t;
  const nx=(zz-z)/length, nz=(x-xx)/length;
  let left=width/2, right=width/2;
  for(const [height,,rings] of buildings){
    if(deck>Math.max(2.8,height))continue;
    if(insidePolygon(px,pz,rings)){left=right=0;break;}
    for(const ring of rings)for(let i=0;i<ring.length;i++){
      const [ax,az]=ring[i], [bx,bz]=ring[(i+1)%ring.length];
      const sx=bx-ax, sz=bz-az, cross=nx*sz-nz*sx;
      if(Math.abs(cross)<1e-6)continue;
      const dx=ax-px, dz=az-pz;
      const alongEdge=(dx*nz-dz*nx)/cross;
      if(alongEdge<0||alongEdge>1)continue;
      const lateral=(dx*sz-dz*sx)/cross;
      if(lateral<0)left=Math.min(left,-lateral);
      else right=Math.min(right,lateral);
    }
  }
  return {point:[px,pz] as Point,deck,normal:[nx,nz] as Point,left,right,
    clearWidth:left+right,centeredMargin:Math.min(left,right)-vehicleWidth/2};
}

export function nearestInspectionRoad(roads: Road[], point: Point, altitude: number) {
  let best:{road:Road;projected:ReturnType<typeof projectOnRoad>;score:number}|null=null;
  for(const road of roads){
    if(road[7]<0)continue;
    const projected=projectOnRoad(...point,road);
    if(projected.distance>24)continue;
    const score=projected.distance+Math.abs(projected.y-altitude)*2;
    if(!best||score<best.score)best={road,projected,score};
  }
  return best;
}
