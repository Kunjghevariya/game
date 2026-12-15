import type { Road } from "./geo";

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
