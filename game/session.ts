"use client";

import { Howl, Howler } from "howler";
import { useEffect } from "react";
import { look } from "./input";
import { routeTo } from "./routing-client";
import { createMission, distance } from "./navigation";
import { announce, chooseVehicle, useGame, type MissionKind, type Progress } from "./store";
import type { Landmark } from "./geo";
import { freshVehicle, readGarage, rewards } from "./services";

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
    const route=await routeTo(useGame.getState().point,destination.point);
    if(request!==routeRequest)return;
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
const garageKey="surat-garage-v2";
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
    const garage=readGarage(readStorage(garageKey));
    const current=useGame.getState();
    useGame.setState({garage,...(garage.fleet[current.vehicle]??freshVehicle())});
    const prefs=readStorage<Pick<ReturnType<typeof useGame.getState>,"audio"|"volume"|"quality"|"locale"|"cinematicFx"|"transmission">>(prefsKey);
    if(prefs){
      const valid=["Low","Medium","High","Ultra"];
      useGame.setState({
        ...(typeof prefs.audio==="boolean"?{audio:prefs.audio}:{}),
        ...(typeof prefs.volume==="number"?{volume:Math.max(0,Math.min(1,prefs.volume))}:{}),
        ...(prefs.quality&&valid.includes(prefs.quality)?{quality:prefs.quality}:{}),
        ...(prefs.locale==="gu"||prefs.locale==="hi"?{locale:prefs.locale}:{}),
        ...(typeof prefs.cinematicFx==="boolean"?{cinematicFx:prefs.cinematicFx}:{}),
        ...(prefs.transmission==="Manual"?{transmission:"Manual" as const}:{}),
      });
    }else if(matchMedia("(pointer: coarse)").matches)useGame.setState({quality:"Low"});
    let timer:ReturnType<typeof setTimeout>|undefined;
    const flush=()=>{
      if(timer!==undefined){clearTimeout(timer);timer=undefined;}
      const {garage,vehicle,fuel,condition}=useGame.getState();
      writeStorage(garageKey,{...garage,fleet:{...garage.fleet,[vehicle]:{fuel,condition}}});
    };
    window.addEventListener("pagehide",flush);
    const unsubscribe=useGame.subscribe((state,last)=>{
      if(state.progress!==last.progress)writeStorage(progressKey,state.progress);
      if(state.quality!==last.quality||state.audio!==last.audio||state.volume!==last.volume||state.locale!==last.locale||state.cinematicFx!==last.cinematicFx||state.transmission!==last.transmission) {
        writeStorage(prefsKey,{audio:state.audio,volume:state.volume,quality:state.quality,locale:state.locale,cinematicFx:state.cinematicFx,transmission:state.transmission});
      }
      if(state.garage!==last.garage||state.condition!==last.condition)flush();
      if(state.fuel!==last.fuel&&timer===undefined)timer=setTimeout(flush,1600);
    });
    return()=>{unsubscribe();window.removeEventListener("pagehide",flush);if(timer!==undefined)flush();};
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
            const latest=useGame.getState();
            useGame.setState({progress:{...latest.progress,completed:latest.progress.completed+1},
              garage:{...latest.garage,balance:latest.garage.balance+rewards[mission.kind]}});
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
    const sounds=new Map<string,Howl>();
    const create=(name:string,loop:boolean)=>{
      const existing=sounds.get(name);
      if(existing)return existing;
      const sound=new Howl({src:[`${assetRoot}/audio/${name}.wav`],loop,volume:0});
      sounds.set(name,sound);
      return sound;
    };
    let unlocked=false, previousHorn=look.horn, previousShift=useGame.getState().shiftEvent;
    let engineName="";
    const unlock=()=>{unlocked=true;};
    window.addEventListener("pointerdown",unlock);
    window.addEventListener("keydown",unlock);
    const tick=setInterval(()=>{
      if(!unlocked)return;
      const game=useGame.getState();
      const active=game.audio&&game.ready&&!game.paused,driving=active&&game.mode==="drive";
      Howler.volume(game.volume);
      const nextEngine=`engine-${game.vehicle}`;
      if(nextEngine!==engineName){
        sounds.get(engineName)?.unload();sounds.delete(engineName);
        engineName=nextEngine;
      }
      const mix=(name:string,target:number,rate=1)=>{
        const loop=target>.008?create(name,true):sounds.get(name);
        if(!loop)return;
        loop.rate(rate);
        if(target>.008&&!loop.playing())loop.play();
        const level=active?loop.volume()+(target-loop.volume())*.48:0;
        loop.volume(level);
        if(target<=.008&&level<=.012&&loop.playing())loop.pause();
      };
      mix(engineName,driving&&game.fuel>0?.10+game.rpm*.21+game.driveLoad*.32:0,.61+game.rpm*1.72);
      mix("ambience",active?.32:0);
      mix("rain",active&&game.weather==="Rain"?.39:0);
      mix("monsoon",active&&game.weather==="Monsoon"?.62:0);
      mix("tyre",driving?.48*game.slip:0,.87+game.speed*.003);
      if(previousHorn!==look.horn&&driving){const horn=create("horn",false);horn.volume(.44);horn.play();}
      if(previousShift!==game.shiftEvent&&driving&&game.speed>9){const shift=create("shift",false);shift.volume(.23);shift.play();}
      previousHorn=look.horn;previousShift=game.shiftEvent;
    },52);
    return()=>{
      clearInterval(tick);
      window.removeEventListener("pointerdown",unlock);window.removeEventListener("keydown",unlock);
      for(const sound of sounds.values())sound.unload();
    };
  },[]);
}
