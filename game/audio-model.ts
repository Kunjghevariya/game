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
