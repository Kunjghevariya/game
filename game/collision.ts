import type { Collider, Cuboid, Quaternion, Vector, World } from "@dimforge/rapier3d-compat";
import { ShapeUtils, Vector2 } from "three";
import { gableFaces, gablePoints, type Gable } from "./mapped-roof";
import type { Building, Point, Road } from "./geo";

export const fixedStep=1/60;
export const collisionEpsilon=.025;
export const cameraRadius=.23;
export function nearPlaneRadius(near:number,fov:number,aspect:number){
  return Math.max(cameraRadius,near*Math.tan(fov*Math.PI/360)*Math.hypot(1,aspect)+collisionEpsilon);
}

type XYZ=[number,number,number];
export type HullPart={offset:XYZ; half:XYZ};
type Dimensions={id:string;width:number;height:number;length:number;wheel:number};

export function vehicleHull({id,width,height,length,wheel}:Dimensions):HullPart[]{
  const bike=id==="motorcycle"||id==="scooter";
  const floor=wheel*.28-.46-wheel*.32;
  const deck=height*(bike?.51:id==="bus"?.58:.49)-.46-wheel*.32;
  const lower:HullPart={offset:[0,(floor+deck)*.5,0],half:[width*(bike?.34:.47),(deck-floor)*.5,length*.475]};
  const top=height*(bike?1.07:.98)-.46-wheel*.32;
  const cabOffset=(bike||id==="hatchback") ? .09 : .045;
  const cabReach=id==="bus"?.45:id==="rickshaw"?.33:id==="hatchback"?.30:.23;
  const cab:HullPart={offset:[0,(deck+top)*.5,-length*cabOffset],half:[width*(bike?.39:id==="bus"?.455:.40),(top-deck)*.5,length*cabReach]};
  return [lower,cab];
}

export function sweepHull(world:World,origin:Vector,rotation:Quaternion,motion:Vector,parts:HullPart[],shapes:Cuboid[],solid:(collider:Collider)=>boolean){
  if(Math.hypot(motion.x,motion.y,motion.z)<1e-6)return 1;
  let fraction=1;
  const sin=2*rotation.y*rotation.w, cos=1-2*rotation.y*rotation.y;
  for(let i=0;i<parts.length;i++){
    const [x,y,z]=parts[i].offset;
    const center={x:origin.x+x*cos+z*sin,y:origin.y+y,z:origin.z+z*cos-x*sin};
    const hit=world.castShape(center,rotation,motion,shapes[i],collisionEpsilon,fraction,false,undefined,undefined,undefined,undefined,solid);
    if(hit)fraction=Math.max(0,hit.time_of_impact-.015);
  }
  return fraction;
}

export function sweptSectors(start:Point,end:Point,width:number,size:number){
  const ids:string[]=[];
  for(let x=Math.floor((Math.min(start[0],end[0])-width)/size);x<=Math.floor((Math.max(start[0],end[0])+width)/size);x++){
    for(let z=Math.floor((Math.min(start[1],end[1])-width)/size);z<=Math.floor((Math.max(start[1],end[1])+width)/size);z++)ids.push(`${x}_${z}`);
  }
  return ids;
}

export type CollisionMesh={vertices:Float32Array;indices:Uint32Array};
export class CollisionGeometry {
  private vertices:number[]=[];
  private indices:number[]=[];

  private prism(lower:XYZ[],upper:XYZ[],top:number[],rings:number[],cap=true){
    const base=this.vertices.length/3,n=lower.length;
    for(const point of lower)this.vertices.push(...point);
    for(const point of upper)this.vertices.push(...point);
    for(let i=0;i<top.length;i+=3){
      const [a,b,c]=top.slice(i,i+3);
      this.indices.push(base+a,base+b,base+c);
      if(cap)this.indices.push(base+n+a,base+n+c,base+n+b);
    }
    let offset=0;
    for(const length of rings){
      for(let i=0;i<length;i++){
        const a=base+offset+i,b=base+offset+(i+1)%length;
        this.indices.push(a,a+n,b+n,a,b+n,b);
      }
      offset+=length;
    }
  }

  building([height,,footprint]:Building,roof?:Gable){
    if(roof){
      const base=this.vertices.length/3;
      const vertices=gablePoints(roof);
      this.prism(roof.corners.map(([x,z])=>[x,-.22,z]),vertices.slice(0,4),[0,1,2,0,2,3],[4],false);
      for(const ridge of vertices.slice(4))this.vertices.push(...ridge);
      for(const face of gableFaces)this.indices.push(...face.map(i=>base+4+i));
      return;
    }
    const rings=footprint.map((ring,i)=>{
      const points=ring.map(([x,z])=>new Vector2(x,z));
      if(points.length>1&&points[0].equals(points.at(-1)!))points.pop();
      const clean=points.filter((p,j)=>j===0||!p.equals(points[j-1]));
      if((ShapeUtils.area(clean)>0)!==(i===0))clean.reverse();
      return clean;
    }).filter(r=>r.length>=3&&Math.abs(ShapeUtils.area(r))>.001);
    if(!rings.length)return;
    const top=ShapeUtils.triangulateShape(rings[0],rings.slice(1)).flat();
    const points=rings.flat();
    this.prism(points.map(p=>[p.x,-.22,p.y]),points.map(p=>[p.x,Math.max(2.8,height),p.y]),top,rings.map(r=>r.length));
  }

  box([x,y,z]:XYZ,[width,height,depth]:XYZ,yaw=0){
    const cos=Math.cos(yaw),sin=Math.sin(yaw);
    const corners:Point[]=[[-width/2,-depth/2],[width/2,-depth/2],[width/2,depth/2],[-width/2,depth/2]];
    const face=(h:number):XYZ[]=>corners.map(([a,b])=>[x+a*cos+b*sin,h,z+b*cos-a*sin]);
    this.prism(face(y-height/2),face(y+height/2),[0,1,2,0,2,3],[4]);
  }

  road(r:Road,width:number,offset=0,level=.02,thickness=.20){
    const [x,z,xx,zz,,y,yy]=r;
    const length=Math.hypot(xx-x,zz-z);
    if(length<.15)return;
    const nx=(zz-z)/length,nz=(x-xx)/length;
    function point(side:number,end:boolean,h:number):XYZ{
      const lateral=offset+side*width*.5;
      return [(end?xx:x)+nx*lateral,(end?yy:y)+level+h,(end?zz:z)+nz*lateral];
    }
    const face=(h:number)=>[point(-1,false,h),point(1,false,h),point(1,true,h),point(-1,true,h)];
    this.prism(face(-thickness),face(0),[0,1,2,0,2,3],[4]);
  }

  mesh():CollisionMesh|null{
    return this.indices.length?{vertices:new Float32Array(this.vertices),indices:new Uint32Array(this.indices)}:null;
  }
}
