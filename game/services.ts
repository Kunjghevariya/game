import { toWorld, type City, type Point } from "./geo";

export type ServiceSite={id:string;name:string;point:Point; kind:"fuel"|"workshop"|"pavilion"; indoor:boolean};
export type VehicleStatus={fuel:number;condition:number};
export type GarageSave={balance:number;fleet:Record<string,VehicleStatus>};
export type Purchase="fuel"|"repair";
export const rewards={landmark:85,taxi:140,delivery:120,checkpoint:220} as const;
export const roomFloor=-38;
export const freshGarage=():GarageSave=>({balance:250,fleet:{}});
const statusBase={fuel:100,condition:100};
export const freshVehicle=():VehicleStatus=>({...statusBase});

export function serviceSites(city:City):ServiceSite[]{
  const [x,z,yaw]=city.spawn;
  const along=(forward:number,left:number):Point=>[
    x+forward*Math.sin(yaw)+left*Math.cos(yaw),
    z+forward*Math.cos(yaw)-left*Math.sin(yaw),
  ];
  const garden=city.landmarks.find(l=>l.name.toLowerCase()==="dutch garden");
  const sites:ServiceSite[]=[
    {id:"nanpura-fuel",name:"Nanpura Fuel Stop",point:along(28,13),kind:"fuel",indoor:false},
    {id:"nanpura-works",name:"Nanpura Motor Works",point:along(-23,13),kind:"workshop",indoor:true},
    {id:"athwa-fuel",name:"Athwa Fuel Stop",point:toWorld([72.80551,21.17732],city),kind:"fuel",indoor:false},
  ];
  if(garden)sites.push({id:"garden-pavilion",name:"Dutch Garden Pavilion",point:[garden.point[0]+25,garden.point[1]+12],kind:"pavilion",indoor:true});
  return sites.filter(site=>site.point[0]>city.bounds[0]&&site.point[0]<city.bounds[2]&&site.point[1]>city.bounds[1]&&site.point[1]<city.bounds[3]);
}

const clamp=(n:number,max:number)=>Math.max(0,Math.min(max,n));
const numeric=(n:unknown,fallback:number,max:number)=>typeof n==="number"&&Number.isFinite(n)?clamp(n,max):fallback;
export function readGarage(value:unknown):GarageSave {
  const output=freshGarage();
  if(!value||typeof value!=="object")return output;
  const stored=value as {balance?:unknown;fleet?:Record<string,unknown>};
  output.balance=Math.round(numeric(stored.balance,250,1_000_000));
  if(stored.fleet&&typeof stored.fleet==="object")for(const kind of ["sports","motorcycle","suv","sedan","hatchback","scooter","rickshaw","bus"]){
    const status=stored.fleet[kind] as {fuel?:unknown;condition?:unknown}|undefined;
    if(status&&typeof status==="object")output.fleet[kind]={
      fuel:numeric(status.fuel,100,100),condition:numeric(status.condition,100,100),
    };
  }
  return output;
}

export function quote(status:VehicleStatus,kind:Purchase) {
  const missing=100-status[kind==="repair"?"condition":"fuel"];
  return missing<.5?0:Math.max(1,Math.ceil(missing*(kind==="repair"?1.5:.8)));
}

export function buy(garage:GarageSave,status:VehicleStatus,kind:Purchase) {
  const price=quote(status,kind);
  if(price===0)return {outcome:"full"} as const;
  if(garage.balance<price)return {outcome:"funds"} as const;
  const vehicle={...status,[kind==="repair"?"condition":"fuel"]:100};
  return {outcome:"bought",balance:garage.balance-price,vehicle} as const;
}
