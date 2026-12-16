export function leftHandOffset(width:number,oneWay:boolean) {
  return width*(oneWay?.10:.235);
}

export function junctionAspect(x:number,z:number,yaw:number,elapsed:number) {
  const axis=Math.abs(Math.sin(yaw))>=Math.SQRT1_2?0:14;
  const stage=(elapsed+Math.abs(Math.floor(x+z))%23+axis)%28;
  return stage<9.4?"green":stage<11.5?"amber":"red" as const;
}

export function canEnterJunction(aspect:ReturnType<typeof junctionAspect>,remaining:number,speed:number) {
  return remaining<=1.8||aspect==="green"||aspect==="amber"&&remaining<=speed*.7;
}

export function needsJunctionReservation(incoming:number,outgoing:number) {
  return outgoing>=3||incoming>=2&&outgoing===1;
}

type TrafficLink<L>={from:{lanes:L[]};to:{lanes:L[]}};

export function throughTrafficLanes<L extends TrafficLink<L>>(lanes:L[],leavesLoadedArea:(lane:L)=>boolean=()=>false) {
  const approaches=new Map<TrafficLink<L>["to"],L[]>();
  const exits=new Map<L,number>();
  const closed:L[]=[];
  for(const lane of lanes){
    const arriving=approaches.get(lane.to)??[];
    if(!approaches.has(lane.to))approaches.set(lane.to,arriving);
    arriving.push(lane);
    const count=lane.to.lanes.filter(next=>next.to!==lane.from).length+Number(leavesLoadedArea(lane));
    exits.set(lane,count);
    if(!count)closed.push(lane);
  }
  for(let index=0;index<closed.length;index++){
    const lane=closed[index];
    for(const approach of approaches.get(lane.from)??[]){
      if(approach.from===lane.to)continue;
      const count=exits.get(approach)!-1;
      exits.set(approach,count);
      if(!count)closed.push(approach);
    }
  }
  return new Set(lanes.filter(lane=>exits.get(lane)!>0));
}

export function followingSpeed(currentLimit:number,gap:number,otherSpeed:number) {
  return Math.min(currentLimit,Math.max(0,otherSpeed*.58+(gap-4.8)*.92));
}

export function trafficLaneOffset(width:number,oneWay:boolean,halfWidth:number) {
  return Math.min(leftHandOffset(width,oneWay),Math.max(0,width/2-halfWidth-.15));
}

export function oncomingYieldOffset(width:number,halfWidth:number,ahead:number,side:number,headingDot:number) {
  // Positive lateral displacement is toward the left edge of the lane.
  if(headingDot>-.5||ahead< -2||ahead>14||side>0||side< -3)return null;
  return Math.max(0,width/2-halfWidth-.15);
}

export function shouldBackUpAtCrossing(ahead:number,side:number,headingDifference:number) {
  const headingDot=Math.cos(headingDifference);
  if(ahead<=0||ahead>6||Math.abs(headingDot)>.62)return false;
  const crossing=Math.sin(headingDifference);
  const otherDistance=side/crossing;
  const distance=ahead+otherDistance*headingDot;
  return distance>1.5&&distance<4.3&&otherDistance>-.7&&otherDistance<2.4&&distance>otherDistance+1.2;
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

export function trafficVehicleScale(index:number){
  const shape=index%8===5?[.40,.58,.51]:index%8===1?[.74,.87,.64]:[1,1,1];
  return shape as [number,number,number];
}

// Nearby simulated vehicle poses for driving diagnostics. The audio listener
// independently mixes a smaller subset according to distance and occlusion.
export const trafficDiagnostics={nearby:""};
