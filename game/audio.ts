"use client";

import {useEffect} from "react";
import {audioChannels,audioWorld,audibleMaster,spatialSample,engineCrossfade,recordingRate,boundedAudioCache,type Recording,type AudioChannel} from "./audio-model";
import {look} from "./input";
import {useGame} from "./store";

const assetRoot=(process.env.NEXT_PUBLIC_ASSET_URL||"").replace(/\/$/,"");
const ramp=(node:AudioParam,level:number,context:AudioContext,seconds=.055)=>
  node.setTargetAtTime(level,context.currentTime,seconds);

function synth(context:AudioContext,kind:"wind"|"market"|"steps"|"impact"|"radio"|"room"){
  const seconds=kind==="room"?1.25:kind==="radio"?8:kind==="steps"||kind==="impact"?.36:2.5;
  const length=Math.floor(context.sampleRate*seconds);
  const buffer=context.createBuffer(kind==="room"?2:1,length,context.sampleRate);
  let seed=17432;
  for(let ch=0;ch<buffer.numberOfChannels;ch++){
    const values=buffer.getChannelData(ch);
    let slow=0, medium=0;
    for(let i=0;i<length;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const noise=seed/2147483648-1, t=i/context.sampleRate, edge=Math.min(1,i/220,(length-i-1)/220);
      slow+=(noise-slow)*.044;
      medium+=(noise-medium)*.21;
      if(kind==="room"){
        values[i]=noise*Math.exp(-t*5.2)*(t>.015?.21:0);
      }else if(kind==="steps"||kind==="impact"){
        values[i]=(medium*.67+Math.sin(t*Math.PI*(kind==="steps"?106:83))*slow)*Math.exp(-t*(kind==="steps"?28:16))*edge;
      }else if(kind==="radio"){
        const notes=[220,277.18,329.63,440,293.66,246.94,329.63,277.18];
        const beat=t%1, note=notes[Math.floor(t)];
        values[i]=(Math.sin(2*Math.PI*t*note)*.16+Math.sin(2*Math.PI*t*note*2)*.033)*Math.exp(-beat*3.9)*Math.min(1,beat*120)*edge;
      }else if(kind==="market"){
        values[i]=(slow*.54+medium*.15)*(1+.18*Math.sin(t*17)+.23*Math.sin(t*29))*edge;
      }else values[i]=(slow*.49+medium*.28)*edge;
    }
  }
  return buffer;
}

type Loop={source:AudioBufferSourceNode;gain:GainNode;pan:StereoPannerNode;filter:BiquadFilterNode};
function riderMixer(context:AudioContext){
  const master=context.createGain(), limiter=context.createDynamicsCompressor();
  limiter.threshold.value=-10;limiter.knee.value=8;limiter.ratio.value=11;
  limiter.attack.value=.007;limiter.release.value=.14;
  const peak=context.createDynamicsCompressor();
  peak.threshold.value=-3;peak.knee.value=0;peak.ratio.value=20;peak.attack.value=.001;peak.release.value=.07;
  master.gain.value=0;master.connect(limiter).connect(peak).connect(context.destination);
  const room=context.createConvolver(), wet=context.createGain();
  room.buffer=synth(context,"room");wet.gain.value=0;
  room.connect(wet).connect(master);
  const cabinFilters:Partial<Record<AudioChannel,BiquadFilterNode>>={};
  const buses=Object.fromEntries(audioChannels.map(key=>{
    const node=context.createGain();
    if(key!=="radio"){
      const filter=context.createBiquadFilter();filter.type="lowpass";filter.frequency.value=12000;
      cabinFilters[key]=filter;
      node.connect(filter);filter.connect(master);filter.connect(room);
    }else node.connect(master);
    return [key,node];
  })) as Record<AudioChannel,GainNode>;
  const cache=boundedAudioCache<Promise<AudioBuffer|null>>(24);
  const loops=new Map<string,Loop>();
  const pending=new Set<string>();
  const retiring=new Map<string,number>();
  const recordings=new Map<string,Recording[]>();
  const oneShots=new Set<AudioBufferSourceNode>();
  const abort=new AbortController();
  let disposed=false;
  let engineVersion=0;
  let activeEngine="";
  let lastHorn=look.horn,lastShift=useGame.getState().shiftEvent,lastStep=audioWorld.step,lastImpact=audioWorld.impact;
  const wind=synth(context,"wind"),market=synth(context,"market"),step=synth(context,"steps"),impact=synth(context,"impact"),radio=synth(context,"radio");
  void fetch(`${assetRoot}/v4/audio/manifest.json`,{signal:abort.signal}).then(async response=>{
    if(!response.ok)return;
    const pack=await response.json();
    if(disposed||pack.schema!==1||!Array.isArray(pack.recordings)||pack.recordings.length>60)return;
    for(const entry of pack.recordings as Recording[]){
      if(typeof entry?.file!=="string"||!/^[a-z0-9-]+\.(wav|ogg|mp3)$/.test(entry.file)||typeof entry.slot!=="string"||
        !Number.isFinite(entry.level)||entry.level<0||entry.level>1||!entry.author||!entry.licence||!entry.reference)continue;
      if(entry.slot.startsWith("engine:")&&(!Number.isFinite(entry.rpm)||entry.rpm!<0||entry.rpm!>1))continue;
      const group=recordings.get(entry.slot)??[];
      if(!group.some(other=>other.rpm===entry.rpm&&other.loadBand===entry.loadBand))group.push(entry);
      recordings.set(entry.slot,group);
    }
    for(const group of recordings.values())group.sort((a,b)=>(a.rpm??0)-(b.rpm??0));
  }).catch(()=>{});
  const decode=(url:string)=>cache.get(url,()=>fetch(url,{signal:abort.signal}).then(response=>{
    if(!response.ok||Number(response.headers.get("content-length"))>4_000_000)throw Error("Audio asset unavailable");
    return response.arrayBuffer();
  }).then(bytes=>{
    if(bytes.byteLength>4_000_000||disposed)throw Error("Audio asset exceeds the voice budget");
    return context.decodeAudioData(bytes);
  }).then(data=>data.duration>45?null:data).catch(()=>null));
  const buffer=(file:string)=>decode(`${assetRoot}/audio/${file}.wav`);
  const recorded=(take:Recording)=>decode(`${assetRoot}/v4/audio/${take.file}`);
  const remove=(key:string)=>{
    const voice=loops.get(key);
    if(!voice)return;
    voice.source.stop();
    voice.source.disconnect();voice.filter.disconnect();voice.pan.disconnect();voice.gain.disconnect();
    loops.delete(key);
    retiring.delete(key);
  };
  const create=(key:string,sourceBuffer:AudioBuffer,channel:AudioChannel)=>{
    const source=context.createBufferSource(),gain=context.createGain(),pan=context.createStereoPanner(),filter=context.createBiquadFilter();
    gain.gain.value=0;filter.type="lowpass";filter.frequency.value=8000;
    source.buffer=sourceBuffer;source.loop=true;
    source.connect(filter).connect(pan).connect(gain).connect(buses[channel]);
    source.start(0,(loops.size*.211)%sourceBuffer.duration);
    const voice={source,gain,pan,filter};
    loops.set(key,voice);
    return voice;
  };
  const mix=(key:string,source:AudioBuffer|Promise<AudioBuffer|null>,channel:AudioChannel,level:number,rate=1,pan=0,frequency=8500)=>{
    let voice=loops.get(key);
    if(!voice&&level>.002){
      if(source instanceof Promise){
        if(pending.has(key))return;
        pending.add(key);
        const version=engineVersion;
        void source.then(value=>{
          pending.delete(key);
          if(value&&!disposed&&!loops.has(key)&&(channel!=="engine"||version===engineVersion))create(key,value,channel);
        });
        return;
      }
      voice=create(key,source,channel);
    }
    if(!voice)return;
    ramp(voice.source.playbackRate,rate,context);
    ramp(voice.gain.gain,level,context);
    ramp(voice.pan.pan,pan,context);
    ramp(voice.filter.frequency,frequency,context);
  };
  const play=(buffer:AudioBuffer|null,channel:AudioChannel,level:number,rate=1,pan=0)=>{
    if(!buffer||oneShots.size>=12||disposed)return;
    const source=context.createBufferSource(),gain=context.createGain(),panner=context.createStereoPanner();
    source.buffer=buffer;source.playbackRate.value=rate;gain.gain.value=level;panner.pan.value=pan;
    source.connect(gain).connect(panner).connect(buses[channel]);
    oneShots.add(source);
    source.onended=()=>{oneShots.delete(source);source.disconnect();gain.disconnect();panner.disconnect();};
    source.start();
  };

  function tick(){
    const game=useGame.getState();
    const cabin=game.audioProfile==="Cabin"||game.audioProfile==="Auto"&&game.mode==="drive"&&game.camera==="Cockpit";
    ramp(limiter.threshold,game.wideDynamics?-4:-10,context,.18);
    ramp(limiter.ratio,game.wideDynamics?4:11,context,.18);
    for(const channel of audioChannels){
      const filter=cabinFilters[channel];
      if(filter)ramp(filter.frequency,cabin?(channel==="engine"?2850:channel==="effects"?2200:1250):12000,context,.12);
    }
    const active=game.ready&&!game.paused&&!document.hidden;
    const scalar=audibleMaster(game.audio,!active,game.volume);
    ramp(master.gain,scalar,context,.040);
    ramp(wet.gain,audioWorld.indoors?.17:audioWorld.sheltered?.085:0,context,.16);
    for(const channel of audioChannels)ramp(buses[channel].gain,game.channelLevels[channel],context);
    const driving=active&&game.mode==="drive"&&scalar>0;
    const enabled=active&&scalar>0;
    const file=`engine-${game.vehicle}`;
    if(activeEngine!==file){
      engineVersion++;
      for(const key of loops.keys())if(key.startsWith("player:"))remove(key);
      activeEngine=file;
    }
    const currentTakes=recordings.get(`engine:${game.vehicle}`)??[];
    const currentKeys=new Set<string>();
    if(driving){
      const engine=buffer(file);
      const rate=.59+game.rpm*1.9;
      const gain=game.fuel>0?.13+game.rpm*.18:0;
      if(currentTakes.length){
        for(const {take,mix:weight} of engineCrossfade(currentTakes,game.rpm,game.driveLoad)){
          const key=`player:${take.id}`;
          currentKeys.add(key);
          if(loops.has(key))mix(key,engine,"engine",gain*weight*take.level*(.8+.3*game.driveLoad),recordingRate(take.rpm!,game.rpm));
          else mix(key,recorded(take).then(value=>value??engine),"engine",gain*weight*take.level,recordingRate(take.rpm!,game.rpm));
        }
      }
      if(!currentTakes.length||![...currentKeys].some(key=>loops.has(key))){
        currentKeys.add("player:base");
        mix("player:base",engine,"engine",gain,rate,0,5200);
      }
      currentKeys.add("player:load");
      mix("player:load",engine,"engine",game.fuel>0?game.driveLoad*(currentTakes.some(take=>take.loadBand==="loaded")?.035:.13):0,rate*.512,-.03,570+game.rpm*780);
      const tyre=recordings.get("effect:tyre")?.[0];
      if(tyre&&loops.has("tyre"))remove("tyre");
      const tyreSound=tyre?recorded(tyre).then(value=>value??buffer("tyre")):buffer("tyre");
      mix(tyre?"recorded:tyre":"tyre",tyreSound,"effects",Math.min(.39,game.slip*.32+(game.braking?game.speed*.0009:0))*(tyre?.level??1),.81+game.speed*.005);
    }else{
      const tyre=loops.get("recorded:tyre")??loops.get("tyre");
      if(tyre)ramp(tyre.gain.gain,0,context);
    }
    for(const [key,voice] of loops){
      if(!key.startsWith("player:"))continue;
      if(currentKeys.has(key)){retiring.delete(key);continue;}
      ramp(voice.gain.gain,0,context);
      const deadline=retiring.get(key);
      if(deadline===undefined)retiring.set(key,context.currentTime+.4);
      else if(context.currentTime>=deadline)remove(key);
    }
    const street=recordings.get("ambience:street")?.[0],river=recordings.get("ambience:river")?.[0];
    if(street&&loops.has("street"))remove("street");
    if(river&&loops.has("river"))remove("river");
    const streetLevel=enabled?(audioWorld.indoors?.035:.09+audioWorld.street*.18):0;
    if(street)mix("recorded:street",recorded(street).then(value=>value??market),"ambience",streetLevel*street.level,1,0,2500);
    else mix("street",market,"ambience",streetLevel,.81,0,1250);
    if(river)mix("recorded:river",recorded(river).then(value=>value??wind),"ambience",enabled?audioWorld.river*.30*river.level:0,1,-.17,1900);
    else mix("river",wind,"ambience",enabled?audioWorld.river*.30:0,.62,-.17,740);
    mix("pedestrians",market,"pedestrian",enabled?audioWorld.people.length*.026:0,1.26,.14,1730);
    if(enabled&&game.weather!=="Clear"&&game.weather!=="Fog"){
      const storm=game.weather==="Monsoon"?"monsoon":"rain";
      mix("weather-"+storm,buffer(storm),"weather",game.weather==="Monsoon"?.37:.27,1,0,audioWorld.indoors?720:5000);
    }
    for(const name of ["rain","monsoon"]){
      if(!enabled||game.weather.toLowerCase()!==name){
        const old=loops.get("weather-"+name);
        if(old)ramp(old.gain.gain,0,context);
      }
    }
    for(let i=0;i<5;i++){
      const emitter=audioWorld.traffic[i];
      const sample=emitter&&spatialSample(audioWorld.ear,emitter,100);
      const previous=loops.get("traffic-"+i);
      if(enabled&&sample)mix("traffic-"+i,buffer("engine-sedan"),"traffic",sample.gain*.32,sample.rate*(.77+i*.052),sample.pan,sample.lowPass);
      else if(previous)ramp(previous.gain.gain,0,context);
    }
    mix("radio",radio,"radio",enabled&&game.channelLevels.radio>0?.31:0);
    if(driving&&lastHorn!==look.horn){
      const origin={x:game.point[0]+Math.sin(game.yaw)*1.3,y:1.05,z:game.point[1]+Math.cos(game.yaw)*1.3,vx:0,vz:0,level:1};
      const horn=spatialSample(audioWorld.ear,origin,95);
      const take=recordings.get("effect:horn")?.[0];
      const sample=take?recorded(take).then(value=>value??buffer("horn")):buffer("horn");
      void sample.then(data=>play(data,"effects",.41*(cabin?.8:Math.max(.25,horn.gain))*(take?.level??1),1,horn.pan));
    }
    if(driving&&lastShift!==game.shiftEvent&&game.speed>8)void buffer("shift").then(data=>play(data,"effects",.22));
    if(enabled&&lastStep!==audioWorld.step)play(step,"pedestrian",.27,.91+(audioWorld.step%3)*.075);
    if(driving&&lastImpact!==audioWorld.impact)play(impact,"effects",audioWorld.impactLevel*.56,.88);
    lastHorn=look.horn;lastShift=game.shiftEvent;lastStep=audioWorld.step;lastImpact=audioWorld.impact;
  }
  const timer=setInterval(tick,58);
  return ()=>{
    disposed=true;abort.abort();clearInterval(timer);cache.clear();
    for(const key of loops.keys())remove(key);
    for(const source of oneShots)source.stop();
    void context.close().catch(()=>{});
  };
}

export function useGameAudio(){
  useEffect(()=>{
    let context:AudioContext|undefined;
    let dispose:(()=>void)|undefined;
    const unlock=()=>{
      if(!window.AudioContext)return;
      if(!context){context=new AudioContext({latencyHint:"interactive"});dispose=riderMixer(context);}
      if(context.state==="suspended")void context.resume().catch(()=>{});
    };
    window.addEventListener("pointerdown",unlock);
    window.addEventListener("keydown",unlock);
    return()=>{
      window.removeEventListener("pointerdown",unlock);window.removeEventListener("keydown",unlock);
      dispose?.();
    };
  },[]);
}
