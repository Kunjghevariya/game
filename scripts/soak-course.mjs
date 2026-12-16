const radians=value=>Math.atan2(Math.sin(value),Math.cos(value));
const clamp=(value,lower,upper)=>Math.min(upper,Math.max(lower,value));

/** @returns {[number,number,number,boolean]} */
export function followCourse(path,position,course){
  let projection=null;
  const limit=path.length-2;
  for(let i=Math.max(0,course.index-10);i<=Math.min(limit,course.index+12);i++){
    const a=path[i],b=path[i+1], dx=b.x-a.x,dz=b.z-a.z;
    const length=Math.hypot(dx,dz);
    if(length<.001)continue;
    const u=((position.x-a.x)*dx+(position.z-a.z)*dz)/(length*length);
    const clamped=clamp(u,0,1);
    const error=Math.hypot(position.x-a.x-dx*clamped,position.z-a.z-dz*clamped);
    const fraction=i===0&&u<0||i===limit&&u>1?u:clamped;
    if(!projection||error<projection.error){
      projection={index:i,s:a.d+fraction*(b.d-a.d),error};
    }
  }
  if(!projection)return [0,0,0,true];
  course.index=projection.index;
  const back=course.reverse;
  const remaining=back?projection.s:path.at(-1).d-projection.s;
  const speed=position.speed/3.6;
  const stoppingDistance=speed*speed/17+.86;
  if(position.speed<2&&remaining<=4){
    course.reverse=!back;
    course.legs++;
    return [0,0,0,true];
  }
  if(remaining<=stoppingDistance)return [0,0,0,true];

  const intended=clamp(projection.s+(back?-1:1)*(5+speed*.63),0,path.at(-1).d);
  let index=projection.index;
  while(index>0&&path[index].d>intended)index--;
  while(index<limit&&path[index+1].d<intended)index++;
  const a=path[index],b=path[index+1];
  const t=clamp((intended-a.d)/(b.d-a.d||1),0,1);
  const x=a.x+(b.x-a.x)*t,z=a.z+(b.z-a.z)*t;
  const desired=Math.atan2(x-position.x,z-position.z)+(back?Math.PI:0);
  const angle=radians(desired-position.yaw);
  const steer=clamp(angle*1.78,-1,1)*(back?-1:1);
  const fx=Math.sin(position.yaw)*(back?-1:1),fz=Math.cos(position.yaw)*(back?-1:1);
  let trafficLimit=Infinity;
  for(const car of position.traffic??[]){
    if(Math.abs(car.y-(position.y??0))>1.6)continue;
    const dx=car.x-position.x,dz=car.z-position.z, ahead=dx*fx+dz*fz;
    if(ahead>0&&ahead<24&&Math.abs(dx*fz-dz*fx)<1.8)trafficLimit=Math.min(trafficLimit,Math.max(0,(ahead-6.2)*2.35));
  }
  const target=Math.min(trafficLimit,back?19:32,Math.max(5,remaining*1.58),Math.abs(angle)>.50?13:36);
  const drive=position.speed<target?clamp((target-position.speed)*.11,.19,.68):0;
  // The service pedal selects reverse at low speed. Separate braking from direction changes.
  if(target<1||position.speed>target+4)return [steer,0,0,true];
  return back?[steer,0,drive,false]:[steer,drive,0,false];
}
