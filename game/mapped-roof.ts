import type {Building,Point} from "./geo";

type RoofTags={roof:string|null;roofHeight:string|null;roofAngle:string|null;roofOrientation?:string|null};
export type Gable={corners:Point[];eaves:number;ridge:number;tips:Point[]};

const length=(a:Point,b:Point)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
const middle=(a:Point,b:Point):Point=>[(a[0]+b[0])*.5,(a[1]+b[1])*.5];
export const gableFaces=[[0,4,5],[0,5,1],[2,5,4],[2,4,3],[3,4,0],[1,5,2]] as const;

export function mappedGable([height,,footprint]:Building,tags:RoofTags|undefined):Gable|null{
  if(tags?.roof!=="gabled"||footprint.length!==1||footprint[0].length!==5)return null;
  const points=footprint[0].slice(0,-1);
  const signed=points.reduce((sum,a,i)=>{
    const b=points[(i+1)%4];return sum+a[0]*b[1]-a[1]*b[0];
  },0);
  if(signed<0)points.reverse();
  const edges=points.map((a,i)=>{
    const b=points[(i+1)%4];return {x:b[0]-a[0],z:b[1]-a[1],length:length(a,b)};
  });
  if(edges.some((a,i)=>{
    const b=edges[(i+1)%4],opposite=edges[(i+2)%4];
    return a.length<1.25||Math.abs(a.length-opposite.length)>a.length*.27||
      Math.abs(a.x*b.x+a.z*b.z)>a.length*b.length*.27;
  }))return null;
  const across=tags.roofOrientation==="across";
  const long=edges[0].length>=edges[1].length?0:1;
  const start=(long+Number(across))%4;
  const corners=Array.from({length:4},(_,i)=>points[(start+i)%4]);
  const tips=[middle(corners[0],corners[3]),middle(corners[1],corners[2])];
  const angle=Number(tags.roofAngle);
  const span=(length(corners[0],corners[3])+length(corners[1],corners[2]))*.25;
  const rise=Number(tags.roofHeight)||(angle>0&&angle<65?Math.tan(angle*Math.PI/180)*span:0);
  const eaves=height-rise;
  if(rise<.16||eaves<1.85)return null;
  return {corners,eaves,ridge:height,tips};
}

export function gablePoints(roof:Gable):[number,number,number][]{
  return [...roof.corners.map(([x,z]):[number,number,number]=>[x,roof.eaves,z]),
    ...roof.tips.map(([x,z]):[number,number,number]=>[x,roof.ridge,z])];
}
