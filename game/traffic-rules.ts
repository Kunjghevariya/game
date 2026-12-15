export function leftHandOffset(width:number,oneWay:boolean) {
  return width*(oneWay?.10:.235);
}

export function junctionAspect(x:number,z:number,yaw:number,elapsed:number) {
  const axis=Math.abs(Math.sin(yaw))>=Math.SQRT1_2?0:14;
  const stage=(elapsed+Math.abs(Math.floor(x+z))%23+axis)%28;
  return stage<9.4?"green":stage<11.5?"amber":"red" as const;
}

export function followingSpeed(currentLimit:number,gap:number,otherSpeed:number) {
  return Math.min(currentLimit,Math.max(0,otherSpeed*.58+(gap-4.8)*.92));
}

export function canCross(aspect:ReturnType<typeof junctionAspect>,nearVehicle:boolean) {
  return aspect==="red"&&!nearVehicle;
}

export const recoveryZone={x:0,z:0,radius:0,until:0};

export function protectRecovery(x:number,z:number,length:number,now:number){
  Object.assign(recoveryZone,{x,z,radius:Math.max(7,length*.5+5),until:now+1300});
}

export function overlapsRecovery(x:number,z:number,now:number){
  return now<recoveryZone.until&&Math.hypot(x-recoveryZone.x,z-recoveryZone.z)<recoveryZone.radius;
}
