"use client";

import { Camera, CloudSun, Compass, Fuel, MapPin, Wrench, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { type City } from "@/game/geo";
import { useLocale } from "@/game/locale";
import { distance } from "@/game/navigation";
import { buy, quote, serviceSites, type Purchase } from "@/game/services";
import { setDestination } from "@/game/session";
import { announce, setPhoto, toggleOverlay, useGame } from "@/game/store";
import { requestSuratWeather } from "@/game/weather";

export function LoadingSurat({city,error}:{city?:City;error:string}){
  const t=useLocale();
  return <div className="scene-state arrival" role={error?"alert":"status"}>
    <div className="arrival-lines" aria-hidden="true"/>
    <div className="arrival-content">
      <Compass size={34} strokeWidth={1.2}/>
      <span className="arrival-region">{t("GUJARAT, INDIA")}</span>
      <strong>{t(error?"Unable to load Surat":"Entering Surat")}</strong>
      <span>{error||t(city?"Loading streets and buildings":"Loading city map")}</span>
      {error?<button onClick={()=>location.reload()}>{t("Retry")}</button>:<div className="arrival-meter" aria-hidden="true"><span/></div>}
    </div>
  </div>;
}

export function WeatherSync(){
  const t=useLocale();
  const [loading,setLoading]=useState(false),[error,setError]=useState(false);
  const source=useGame(s=>s.weatherOrigin),observed=useGame(s=>s.weatherObserved);
  const pending=useRef<AbortController|null>(null);
  useEffect(()=>()=>pending.current?.abort(),[]);
  async function sync(){
    setLoading(true);setError(false);
    const controller=new AbortController();pending.current=controller;
    const timeout=setTimeout(()=>controller.abort(),9500);
    try{
      const weather=await requestSuratWeather(controller.signal);
      useGame.setState({weather:weather.weather,weatherOrigin:"open-meteo",weatherObserved:weather.observed});
    }catch{setError(true);}
    finally{clearTimeout(timeout);pending.current=null;setLoading(false);}
  }
  if(process.env.NEXT_PUBLIC_OPEN_METEO_ENABLED==="false")return null;
  return <div className="setting"><div><strong>{t("Use current Surat weather")}</strong><small aria-live="polite">
    {error?t("Weather unavailable"):source==="open-meteo"&&observed?`Open-Meteo · ${observed.replace("T"," ")} IST`:t("Weather stays simulated until requested.")}
  </small></div><button type="button" className="small-button weather-sync" onClick={()=>void sync()} disabled={loading}><CloudSun size={14}/>{loading?"…":t("Copy current conditions")}</button></div>;
}

export function ServicePanel({city}:{city:City}){
  const t=useLocale();
  const drive=useGame(s=>s.mode==="drive"),point=useGame(s=>s.point),speed=useGame(s=>s.speed);
  const fuel=useGame(s=>s.fuel),condition=useGame(s=>s.condition),balance=useGame(s=>s.garage.balance);
  const [message,setMessage]=useState("");
  const sites=serviceSites(city).sort((a,b)=>distance(point,a.point)-distance(point,b.point));
  const pay=(kind:Purchase)=>{
    const s=useGame.getState();
    const receipt=buy(s.garage,{fuel:s.fuel,condition:s.condition},kind);
    if(receipt.outcome==="bought"){
      useGame.setState({...receipt.vehicle,garage:{...s.garage,balance:receipt.balance}});
      const status=kind==="fuel"?"Fuel purchased":"Vehicle repaired";
      setMessage(status);announce(status);
    }else setMessage(receipt.outcome==="funds"?"Not enough credits":"Ready for the road");
  };
  return <div className="service-panel">
    <div className="service-status"><span>{t("Credits")} <strong>{balance}</strong></span><span>{t("Fuel")} <strong>{Math.round(fuel)}%</strong></span><span>{t("Condition")} <strong>{Math.round(condition)}%</strong></span></div>
    {sites.map(site=>{
      const near=drive&&speed<=5&&distance(site.point,point)<19;
      const kind=site.kind==="workshop"?"repair":"fuel",price=quote({fuel,condition},kind);
      const Icon=site.kind==="workshop"?Wrench:site.kind==="fuel"?Fuel:MapPin;
      return <div className="service-row" key={site.id}><span className="section-icon"><Icon size={18}/></span><div><strong>{site.name}</strong><small>{Math.round(distance(site.point,point))} m</small></div>
        {near&&site.kind!=="pavilion"?
          <button className="small-button" disabled={!price} onClick={()=>pay(kind)}>{price?`${t(kind==="fuel"?"Fuel":"Repair")} · ${price}`:t("Not needed")}</button>:
          <button className="small-button" onClick={()=>{void setDestination({...site,category:t("Services")});toggleOverlay("services");}}>{t("Route here")}</button>}
      </div>;
    })}
    <p aria-live="polite">{t(message||"Stop nearby to use this service")}</p>
  </div>;
}

export function PhotoBar(){
  const t=useLocale();
  const zoom=useGame(s=>s.focusDepth);
  return <div className="photo-tools"><strong>{t("Photo mode")}</strong>
    <label>{t("Camera distance")} <input type="range" min={-3} max={14} step={.5} value={zoom} onChange={e=>useGame.setState({focusDepth:Number(e.target.value)})}/></label>
    <button type="button" className="primary-button" onClick={()=>useGame.setState(s=>({captureVersion:s.captureVersion+1}))}><Camera size={16}/>{t("Save photo")}</button>
    <button type="button" className="icon-button" aria-label={t("Leave photo mode")} onClick={()=>setPhoto(false)}><X size={16}/></button>
  </div>;
}
