export type Transmission = "Automatic" | "Manual";
export type Drivetrain = { gear: number; shiftTime: number; steering: number; rpm: number };
type VehicleLimits = {max:number;power:number;steer:number;id:string};
type Input = {
  dt:number;forward:number;lateral:number;throttle:number;brake:number;steer:number;handbrake:boolean;
  grip:number;grounded:boolean;transmission:Transmission;shift:number;condition:number;fuel:number;realistic?:boolean;
};

const ratios=[.195,.335,.49,.665,.835,1];
const realisticRatios:Record<string,number[]>={
  sedan:[.208,.365,.55,.76,1], hatchback:[.22,.38,.57,.78,1], rickshaw:[.24,.42,.68,1],
  suv:[.18,.33,.51,.68,.84,1], bus:[.16,.28,.43,.62,.82,1],
};
const brakingByClass:Record<string,number>={sports:8.65,suv:7.9,sedan:8.1,hatchback:7.95,motorcycle:7.8,scooter:6.9,rickshaw:6.45,bus:6.15};
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
const blend=(current:number,target:number,rate:number,dt:number)=>current+(target-current)*(1-Math.exp(-rate*dt));

export function drivetrain():Drivetrain {return {gear:1,shiftTime:0,steering:0,rpm:.14};}

export function advanceDrive(state:Drivetrain,spec:VehicleLimits,input:Input) {
  const {dt,forward,lateral,transmission,shift,handbrake,fuel,grounded}=input;
  const top=spec.max/3.6, kmh=Math.abs(forward)*3.6;
  const bike=spec.id==="motorcycle"||spec.id==="scooter";
  const profile=input.realistic?realisticRatios[spec.id]:undefined;
  const count=profile?.length??(spec.id==="scooter"?1:spec.id==="rickshaw"?4:6);
  const gearRatio=(g:number)=>profile?.[g-1]??ratios[count===1?5:g-1+(6-count>0?1:0)]??1;
  let gear=state.gear;
  let shiftTime=Math.max(0,state.shiftTime-dt);
  const wanted=input.throttle-input.brake;
  if(transmission==="Manual"&&shift){
    const next=clamp(gear+Math.sign(shift),-1,count);
    if(next>0||kmh<5)gear=next;
  }else if(transmission==="Automatic"&&shiftTime===0){
    if(kmh<3.2&&wanted<-.03)gear=-1;
    else if(wanted>.05&&(gear<=0||kmh<3))gear=1;
    else if(gear>0){
      if(gear<count&&Math.abs(forward)/top>gearRatio(gear)*.86)gear++;
      else if(gear>1&&Math.abs(forward)/top<gearRatio(gear-1)*.66)gear--;
    }
  }
  const changed=gear!==state.gear;
  if(changed)shiftTime=spec.id==="scooter"?0:spec.id==="bus"?.24:.16;
  const failsafe=gear<0&&forward>1.0||gear>0&&forward< -1.0;
  const direction=Math.sign(gear);
  const throttle=transmission==="Manual"?input.throttle:Math.max(0,wanted*direction);
  const brake=transmission==="Manual"?input.brake:Math.max(0,-wanted*direction);
  const gearTop=gear<0?10:gear===0?top:top*gearRatio(gear);
  const engineDemand=fuel>0&&gear!==0?throttle:0;
  const engineRatio=clamp(Math.abs(forward)/gearTop,.09,1.03);
  const powerBand=.89+.19*Math.sin(Math.PI*engineRatio);
  const drivability=.56+clamp(input.condition,0,100)*.0044;
  const calibration=input.realistic?.77:1;
  const parkingGrip=input.realistic&&handbrake?clamp((Math.abs(forward)-.32)/1.2,0,1):1;
  const traction=grounded&&!failsafe?direction*spec.power*calibration*engineDemand*parkingGrip*(gear<0?.57:1)*powerBand
    *Math.max(.04,1-(engineRatio*.86)**3)*drivability*(shiftTime>0?.38:1):0;
  const roadGrip=clamp(input.grip,.37,1);
  const lateralGrip=roadGrip*(handbrake?(bike?.55:.31):1);
  const rolling=.29+Math.abs(forward)*(.056+Math.abs(forward)*.00355);
  const brakeForce=(brake*(input.realistic?(brakingByClass[spec.id]??8.1):16.5)+(handbrake?(input.realistic?4.3:10.8):0)+((failsafe&&throttle>.05)?12:0))*roadGrip;
  const predicted=forward+traction*dt;
  const next=clamp(predicted-Math.sign(predicted)*Math.min(Math.abs(predicted),(rolling+brakeForce+(engineDemand<.03?.66:0))*dt),-10,top);
  const atSpeed=Math.abs(next);
  const steeringLimit=spec.steer*Math.min(1,atSpeed*.31)/(1+atSpeed*(input.realistic?.083:.038));
  const steer=blend(state.steering,steeringLimit*input.steer*(handbrake?1.22:1)*(grounded?1:.16),7.8,dt);
  const turn=steer*Math.sign(next)*dt;
  const lateralNext=lateral*Math.exp(-(grounded?lateralGrip*5.7:.45)*dt)-turn*next*(1-lateralGrip)*1.28;
  const slip=grounded?clamp((Math.abs(lateralNext)*.31+Math.abs(turn*next)*(handbrake?7:2.1)+brake*atSpeed*.021),0,1):0;
  const baseRpm=gear===0?.13+throttle*.63:.12+engineRatio*.78+engineDemand*.052;
  const rpm=blend(state.rpm,baseRpm*(shiftTime>.065?.76:1),changed?15:8,dt);
  const lean=bike&&input.realistic
    ?clamp(-Math.atan2(steer*atSpeed,9.81)*Math.min(1,atSpeed*.66),-.67,.67)
    :clamp(-steer*atSpeed*(bike?.043:.0075),bike?-.65:-.09,bike?.65:.09);
  return { state:{gear,shiftTime,steering:steer,rpm},speed:next,lateral:lateralNext,turn,slip,lean,
    braking:handbrake||brake>.12||failsafe,changed,engineDemand };
}

export function rideHeight(wheel:number){return .46+wheel*.32;}

export function suspensionVelocity(velocity:number,gap:number,ride:number,dt:number){
  if(gap>ride+.43)return velocity;
  // Gravity is added by Rapier after this step.
  return velocity+(9.81+(ride-gap)*73-velocity*10.4)*dt;
}

export function impactDamage(speedBefore:number,speedAfter:number){
  return Math.round(Math.max(0,Math.abs(speedBefore)-Math.abs(speedAfter)-3.7)*2.45);
}
