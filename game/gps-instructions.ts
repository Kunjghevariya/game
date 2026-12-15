import type {Point} from "./geo";
import { distance } from "./navigation";

export function nextInstruction(route:Point[],point:Point){
  if(route.length<2)return null;
  const end=route[route.length-1];
  if(distance(point,end)<29)return {label:"Arrive at destination",distance:distance(point,end)} as const;
  let selected=0,best=Infinity,fraction=0;
  for(let i=0;i<route.length-1;i++){
    const [x,z]=route[i],[xx,zz]=route[i+1],dx=xx-x,dz=zz-z,length=dx*dx+dz*dz;
    const t=length>0?Math.min(1,Math.max(0,((point[0]-x)*dx+(point[1]-z)*dz)/length)):0;
    const d=Math.hypot(point[0]-x-dx*t,point[1]-z-dz*t);
    if(d<best){best=d;selected=i;fraction=t;}
  }
  let meters=distance(route[selected],route[selected+1])*(1-fraction);
  for(let i=selected+1;i<route.length-1;i++){
    const a=route[i-1],b=route[i],c=route[i+1];
    const first=Math.atan2(b[0]-a[0],b[1]-a[1]),next=Math.atan2(c[0]-b[0],c[1]-b[1]);
    const turn=Math.atan2(Math.sin(next-first),Math.cos(next-first));
    if(Math.abs(turn)>.48&&meters>4&&distance(a,b)>3&&distance(b,c)>6){
      return {label:turn>0?"Turn left":"Turn right",distance:meters} as const;
    }
    meters+=distance(b,c);
  }
  return {label:"Continue straight",distance:meters} as const;
}
