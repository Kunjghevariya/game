"use client";

import { Howl, Howler } from "howler";
import { useEffect } from "react";
import { look } from "./input";
import { createMission, distance, loadNetwork } from "./navigation";
import { announce, chooseVehicle, useGame, type MissionKind, type Progress } from "./store";
import type { Landmark } from "./geo";

let routeRequest=0;
export const missionName:Record<MissionKind,string>={
  landmark:"Landmark hunt",taxi:"Taxi shift",delivery:"City courier",checkpoint:"Checkpoint run",
};
export async function setDestination(destination:Landmark|null, quiet=false) {
  if(!quiet&&useGame.getState().mission) {
    announce("End the active mission to set another route");
    return;
  }
  const request=++routeRequest;
  useGame.setState({destination,route:[]});
  if(!destination)return;
  try {
    const graph=await loadNetwork();
    if(request!==routeRequest)return;
    const route=graph.route(useGame.getState().point,destination.point);
    useGame.setState({route:route??[]});
    if(!route)announce("No connected road route. Destination marked on the map.");
  }catch{
    if(request===routeRequest)announce("The road graph could not be loaded");
  }
}
export function startMission(kind:MissionKind, places:Landmark[]){
  const mission=createMission(kind,places,useGame.getState().point,Date.now());
  if(!mission){announce("Move to another area to find available mission stops");return;}
  if(kind==="taxi")chooseVehicle("sedan");
  else if(kind==="delivery")chooseVehicle("scooter");
  else if(kind==="checkpoint")chooseVehicle("sports");
  useGame.setState({mission,paused:false,overlay:null});
  void setDestination(mission.stops[0],true);
  announce(`${missionName[kind]} started`);
}
export function cancelMission(){
  useGame.setState({mission:null});
  void setDestination(null,true);
}
const progressKey="surat-progress-v1";
const prefsKey="surat-settings-v1";
function readStorage<T>(key:string):Partial<T>|undefined{
  try{return JSON.parse(localStorage.getItem(key)||"null")??undefined;}catch{return undefined;}
}
function writeStorage(key:string,value:unknown){
  try{localStorage.setItem(key,JSON.stringify(value));}catch{}
}
export function useSession(places:Landmark[]){
  useEffect(()=>{
    const stored=readStorage<Progress>(progressKey);
    if(stored&&Number.isInteger(stored.completed)&&Array.isArray(stored.discovered)){
      useGame.setState({progress:{completed:Math.max(0,stored.completed??0),discovered:stored.discovered.filter(x=>typeof x==="string")}});
    }
    const prefs=readStorage<Pick<ReturnType<typeof useGame.getState>,"audio"|"volume"|"quality">>(prefsKey);
    if(prefs){
      const valid=["Low","Medium","High","Ultra"];
      useGame.setState({
        ...(typeof prefs.audio==="boolean"?{audio:prefs.audio}:{}),
        ...(typeof prefs.volume==="number"?{volume:Math.max(0,Math.min(1,prefs.volume))}:{}),
        ...(prefs.quality&&valid.includes(prefs.quality)?{quality:prefs.quality}:{}),
      });
    }else if(matchMedia("(pointer: coarse)").matches)useGame.setState({quality:"Low"});
    return useGame.subscribe((state,last)=>{
      if(state.progress!==last.progress)writeStorage(progressKey,state.progress);
      if(state.quality!==last.quality||state.audio!==last.audio||state.volume!==last.volume) {
        writeStorage(prefsKey,{audio:state.audio,volume:state.volume,quality:state.quality});
      }
    });
  },[]);

  useEffect(()=>{
    let last=Date.now(), rerouted=0;
    const timer=setInterval(()=>{
      const state=useGame.getState(), now=Date.now(), elapsed=now-last;
      last=now;
      const {point,progress,mission,destination,mode,altitude,speed,route}=state;
      if(state.paused){
        if(mission?.deadline)useGame.setState({mission:{...mission,deadline:mission.deadline+elapsed}});
        return;
      }
      if(!state.ready)return;
      const found=places.find(place=>distance(point,place.point)<42&&!progress.discovered.includes(place.id)&&(mode!=="drone"||altitude<50));
      if(found){
        useGame.setState({progress:{...progress,discovered:[...progress.discovered,found.id]}});
        announce(`Discovered ${found.name}`);
      }
      if(mission){
        if(mission.deadline&&now>mission.deadline){
          cancelMission();announce("Time is up");return;
        }
        const target=mission.stops[mission.step];
        const needStop=mission.kind==="taxi"||mission.kind==="delivery";
        const accepted=distance(point,target.point)<(mission.kind==="checkpoint"?54:44)
          &&(!needStop||(mode==="drive"&&speed<=12))
          && (mode!=="drone"||mission.kind==="landmark"&&altitude<50);
        if(accepted){
          if(mission.step+1===mission.stops.length){
            const latest=useGame.getState().progress;
            useGame.setState({progress:{...latest,completed:latest.completed+1}});
            cancelMission();announce(`${missionName[mission.kind]} completed`);return;
          }
          const step=mission.step+1;
          useGame.setState({mission:{...mission,step}});
          void setDestination(mission.stops[step],true);
          announce(needStop?(mission.kind==="taxi"?"Passenger picked up":"Parcel collected"):`Checkpoint ${step} cleared`);
          return;
        }
      }
      if(destination&&route.length>2&&now-rerouted>3700&&route.every(p=>distance(point,p)>110)){
        rerouted=now;
        void setDestination(destination,true);
      }
    },450);
    return ()=>clearInterval(timer);
  },[places]);
}

const assetRoot=(process.env.NEXT_PUBLIC_ASSET_URL||"").replace(/\/$/,"");
export function useGameAudio(){
  useEffect(()=>{
    let sounds: Record<"engine"|"ambience"|"rain"|"horn", Howl>|undefined, previousHorn=look.horn;
    const unlock=()=>{
      if(sounds)return;
      const create=(id:string,loop:boolean)=>new Howl({src:[`${assetRoot}/audio/${id}.wav`],loop,volume:0});
      sounds={engine:create("engine",true),ambience:create("ambience",true),rain:create("rain",true),horn:create("horn",false)};
    };
    window.addEventListener("pointerdown",unlock);
    window.addEventListener("keydown",unlock);
    const tick=setInterval(()=>{
      if(!sounds)return;
      const game=useGame.getState();
      const active=game.audio&&game.ready&&!game.paused;
      Howler.volume(game.volume);
      for(const [name,level] of [
        ["engine",active&&game.mode==="drive"?.20+game.rpm*.30:0],
        ["ambience",active?.36:0],
        ["rain",active&&game.weather==="Rain"?.38:0],
      ] as const){
        const s=sounds[name];
        s.volume(level);
        if(level>0&&!s.playing())s.play();
        if(level===0&&s.playing())s.pause();
      }
      sounds.engine.rate(.70+game.rpm*1.22);
      if(previousHorn!==look.horn&&active){sounds.horn.volume(.44);sounds.horn.play();}
      previousHorn=look.horn;
    },140);
    return()=>{
      clearInterval(tick);
      window.removeEventListener("pointerdown",unlock);window.removeEventListener("keydown",unlock);
      if(sounds)for(const sound of Object.values(sounds))sound.unload();
    };
  },[]);
}
