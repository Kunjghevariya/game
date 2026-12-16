export const channelDefaults={engine:.80,traffic:.60,ambience:.62,weather:.70,effects:.76,pedestrian:.62,radio:0};
export type AudioChannel=keyof typeof channelDefaults;
export type ChannelLevels=typeof channelDefaults;
export const audioChannels=Object.keys(channelDefaults) as AudioChannel[];

export function normalizedLevel(value:unknown,fallback:number) {
  return typeof value==="number"&&Number.isFinite(value)?Math.max(0,Math.min(1,value)):fallback;
}

export function readChannelLevels(value:unknown):ChannelLevels {
  const levels={...channelDefaults};
  if(value&&typeof value==="object")for(const channel of audioChannels){
    levels[channel]=normalizedLevel(Reflect.get(value,channel),levels[channel]);
  }
  return levels;
}

export function audibleMaster(enabled:boolean,paused:boolean,level:number){
  return enabled&&!paused?normalizedLevel(level,.58):0;
}

export type Emitter={x:number;y:number;z:number;vx:number;vz:number;level:number;blocked?:boolean};
type Listener={x:number;y:number;z:number;vx:number;vz:number;yaw:number};

export const audioWorld={
  ear:{x:0,y:0,z:0,vx:0,vz:0,yaw:0} as Listener,
  traffic:[] as Emitter[],
  people:[] as Emitter[],
  indoors:false, sheltered:false, river:0, street:0, step:0, impact:0, impactLevel:0,
};

export function spatialSample(ear:Listener,emitter:Emitter,reach:number){
  const x=emitter.x-ear.x,y=emitter.y-ear.y,z=emitter.z-ear.z;
  const distance=Math.hypot(x,y,z), reciprocal=distance>.1?1/distance:0;
  const pan=(Math.cos(ear.yaw)*x-Math.sin(ear.yaw)*z)*reciprocal;
  const closing=((ear.vx-emitter.vx)*x+(ear.vz-emitter.vz)*z)*reciprocal;
  const speed=Math.max(-55,Math.min(55,closing));
  const attenuation=Math.max(0,1-distance/reach)/(1+(distance/14)**2);
  return {
    pan,
    rate:343/(343-speed),
    gain:attenuation*normalizedLevel(emitter.level,0)*(emitter.blocked?.27:1),
    lowPass:emitter.blocked?820:5800,
  };
}

export type Recording = {
  id:string; file:string; slot:string; rpm?:number; level:number;
  author:string; licence:string; reference:string; capturedAt?:string; publishedOn?:string;
  loadBand?:"light"|"loaded";
};

export function rpmCrossfade(takes:Recording[], rpm:number) {
  if(!takes.length)return [];
  const at=normalizedLevel(rpm,0);
  const right=takes.findIndex(take=>(take.rpm??0)>at);
  if(right===0)return [{take:takes[0],mix:1}];
  if(right<0)return [{take:takes[takes.length-1],mix:1}];
  const left=takes[right-1],next=takes[right];
  const fraction=(at-left.rpm!)/(next.rpm!-left.rpm!);
  return [{take:left,mix:Math.cos(fraction*Math.PI/2)},{take:next,mix:Math.sin(fraction*Math.PI/2)}];
}

export function engineCrossfade(takes:Recording[],rpm:number,load:number){
  const light=takes.filter(take=>take.loadBand!=="loaded"), loaded=takes.filter(take=>take.loadBand==="loaded");
  if(!light.length||!loaded.length)return rpmCrossfade(takes,rpm);
  const amount=normalizedLevel(load,0)*Math.PI/2;
  return [
    ...rpmCrossfade(light,rpm).map(voice=>({...voice,mix:voice.mix*Math.cos(amount)})),
    ...rpmCrossfade(loaded,rpm).map(voice=>({...voice,mix:voice.mix*Math.sin(amount)})),
  ].filter(voice=>voice.mix>.002);
}

export function recordingRate(recorded:number, target:number) {
  return Math.max(.66,Math.min(1.52,(target+.16)/(recorded+.16)));
}

export function boundedAudioCache<T>(limit:number) {
  const entries=new Map<string,T>();
  return {get(key:string,load:()=>T){
    if(entries.has(key)){
      const value=entries.get(key)!;
      entries.delete(key);entries.set(key,value);
      return value;
    }
    const value=load();
    entries.set(key,value);
    if(entries.size>limit)entries.delete(entries.keys().next().value!);
    return value;
  },clear(){entries.clear();}};
}
