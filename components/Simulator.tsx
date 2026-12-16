"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { useDeferredValue, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, AudioLines, Camera, CarFront, Check,
  ChevronRight, CloudFog, CloudRain, Compass, Crosshair, Drone, Flag, Footprints, Gamepad2, Flashlight, Fuel, Menu, Wrench, CornerUpLeft, CornerUpRight,
  Layers, Map, MapPin, Maximize, Minimize, Navigation, Package, Pause, Play, RotateCcw, Search,
  Settings, Sun, Timer, Volume2, VolumeX, X,
} from "lucide-react";
import { ChunkLoader } from "@/game/chunks";
import { dataRoot, toLonLat, type City, type Landmark } from "@/game/geo";
import { act, attachInput, keys, toggleDrone } from "@/game/input";
import { useLocale } from "@/game/locale";
import { watchGamepad } from "@/game/gamepad";
import { trafficDiagnostics } from "@/game/traffic-rules";
import { nextInstruction } from "@/game/gps-instructions";
import { rewards } from "@/game/services";
import { LoadingSurat, PhotoBar, ServicePanel, WeatherSync } from "./Extras";
import { distance, landmarksFor } from "@/game/navigation";
import { cancelMission, missionName, setDestination, startMission,  useSession } from "@/game/session";
import { announce, chooseVehicle, cycleCamera, presets, setPhoto, toggleOverlay, useGame, vehicles, type Quality, type Vehicle } from "@/game/store";

const Scene = dynamic(() => import("./Scene"), { ssr: false });
const CityMap = dynamic(() => import("./CityMap"), { ssr: false });
import { useGameAudio } from "@/game/audio";
import { audioChannels, channelDefaults } from "@/game/audio-model";

import { loadBusinessDirectory, loadPilot, matchingBusinesses, type BusinessDirectory } from "@/game/pilot";
import { PilotPanel } from "./PilotPanel";
import { RoadInspectionReadout } from "./RoadInspection";

const CloudSave = dynamic(() => import("./CloudSave"), { ssr:false });
const emptyPlaces: Landmark[]=[];
const assetRoot=(process.env.NEXT_PUBLIC_ASSET_URL||"").replace(/\/$/,"");
const missions = [
  {kind:"landmark",icon:MapPin, title:"Landmark hunt",description:"Discover Surat’s historic places."},
  {kind:"taxi",icon:CarFront,title:"Taxi shift",description:"Pick up and drop off a passenger."},
  {kind:"delivery",icon:Package,title:"City courier",description:"Collect a parcel and deliver it."},
  {kind:"checkpoint",icon:Flag,title:"Checkpoint run",description:"Reach three checkpoints before time runs out."},
] as const;
const staticControls=[
  ["W A S D","Move / drive"],["Space","Brake / jump"],["E","Enter / exit"],["C","Camera"],["M","Map"],
];
const expandedControls=[
  ...staticControls,["Shift","Sprint / boost drone"],["H","Horn"],["L","Headlights"],["Z / X","Indicators"],["F","Drone"],["Q","Descend in drone"],["R","Reset to start"],["Esc","Pause"],["Drag","Look around"],["G","Services"],["P","Photo mode"],[", / .","Transmission"],
];

function clockLabel(hour:number) {
  const mins=Math.floor(hour*60)%1440;
  return `${String(Math.floor(mins/60)).padStart(2,"0")}:${String(mins%60).padStart(2,"0")}`;
}

function Brand() {
  const t=useLocale();
  return <div className="brand">
    <div className="brand-icon"><Compass size={22} strokeWidth={1.8}/></div>
    <div><strong>{t("SURAT")}</strong><span>{t("OPEN WORLD")}</span></div>
  </div>;
}

function Shortcut({code,children}:{code:string;children:ReactNode}) {
  return <span className="shortcut"><kbd>{code}</kbd><span>{children}</span></span>;
}

function VehicleButton({vehicle,active,featured=false,onClick}: {vehicle:Vehicle;active:boolean;featured?:boolean;onClick:()=>void}) {
  const t=useLocale();
  return <button type="button" className={`vehicle-card ${active?"selected":""} ${featured?"featured":""}`} style={{"--vehicle":vehicle.accent} as CSSProperties} aria-label={`${t("Select")} ${vehicle.name}, ${t(vehicle.type)}`} aria-pressed={active} onClick={onClick}>
    <div className="vehicle-art">
      <Image unoptimized src={`${assetRoot}/garage/${vehicle.id}.webp`} alt="" fill sizes="(max-width: 850px) 210px, 270px" draggable={false}/>
    </div>
    <div className="vehicle-details"><div><small>{t(vehicle.type)}</small><strong>{vehicle.name}</strong></div>
      {active?<span className="equipped"><Check size={11}/> {t("Selected")}</span>:<ArrowUpRight size={16} className="vehicle-arrow"/>}
    </div>
  </button>;
}

function Garage({section}:{section:"garage"|"activities"}) {
  const t=useLocale();
  const [tab,setTab]=useState(section);
  const active=useGame(s=>s.vehicle),progress=useGame(s=>s.progress),credits=useGame(s=>s.garage.balance);
  useEffect(()=>setTab(section),[section]);
  return <aside className="garage panel" aria-label={t("Garage")}>
    <div className="garage-head">
      <div className="section-icon"><CarFront size={19}/></div><div><h2>{t("Garage")}</h2><p>{t("Choose your ride")}</p></div>
      <span className="count">{vehicles.length} {t("vehicles")}</span>
    </div>
    <div className="garage-tabs">
      <button type="button" className={tab==="garage"?"tab active":"tab"} onClick={()=>setTab("garage")}>{t("Vehicles")}</button>
      <button type="button" className={tab==="activities"?"tab active":"tab"} onClick={()=>setTab("activities")}>{t("Progress")}</button>
    </div>
    {tab==="garage"?<div className="garage-list">
      {vehicles.map((vehicle,index)=><VehicleButton vehicle={vehicle} active={vehicle.id===active} featured={index===0} key={vehicle.id} onClick={()=>chooseVehicle(vehicle.id)}/>)}
    </div>:<div className="progress-list">
      <div className="summary-row"><Fuel size={19}/><span>{t("Credits")}</span><strong>{credits}</strong></div>
      <div className="summary-row"><MapPin size={19}/><span>{t("Landmarks discovered")}</span><strong>{progress.discovered.length}</strong></div>
      <div className="summary-row"><Flag size={19}/><span>{t("Missions completed")}</span><strong>{progress.completed}</strong></div>
    </div>}
  </aside>;
}

function Speedometer() {
  const t=useLocale();
  const fuel=useGame(s=>s.fuel),condition=useGame(s=>s.condition);
  const mode=useGame(s=>s.mode),speed=useGame(s=>s.speed),gear=useGame(s=>s.gear),altitude=useGame(s=>s.altitude);
  const rpm=useGame(s=>s.rpm),vehicleId=useGame(s=>s.vehicle);
  const headlight=useGame(s=>s.headlights),indicator=useGame(s=>s.indicator);
  const vehicle=vehicles.find(vehicle=>vehicle.id===vehicleId)!;
  const unit=mode==="drive"?"KM/H":mode==="drone"?"M ALT":"ON FOOT";
  const value=mode==="drive"?speed:mode==="drone"?altitude:null;
  const fill=mode==="drive"?Math.max(6,Math.min(270,speed/(vehicle.max*.82)*270)):mode==="drone"?Math.max(6,altitude/185*270):22;
  return <div className="speedometer" style={{"--fill":`${fill}deg`,"--rpm":`${Math.round(rpm*100)}%`} as CSSProperties}>
    <div className="speed-arc" aria-hidden="true"/><div className="speed-ticks" aria-hidden="true"/>
    <div className="speed-read">
      {value!==null?<output aria-label={t(mode==="drive"?"Speed in kilometres per hour":"Drone altitude")}>{String(value).padStart(2,"0")}</output>:<Footprints size={37}/>}
      <span>{t(unit)}</span>
      {mode==="drive"&&<div className="gear-tray"><ArrowLeft size={13} className={indicator===-1?"instrument-on flash":""}/><output aria-label={t("Gear")} className="gear">{gear}</output><ArrowRight size={13} className={indicator===1?"instrument-on flash":""}/></div>}
    </div>
    {mode==="drive"&&<div className="instrument-lights">
      <AudioLines size={12}/><span role="meter" aria-label={t("Tachometer")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(rpm*100)}/><Flashlight className={headlight?"instrument-on":""} size={14}/>
    </div>}
    {mode==="drive"&&<div className="vehicle-status" aria-label={t("Condition")}>
      <button type="button" title={t("Open services")} aria-label={t("Open services")} onClick={()=>toggleOverlay("services")}><Fuel size={12}/>{Math.ceil(fuel)}%</button>
      <span className={condition<58?"warning":""}><Wrench size={11}/>{Math.round(condition)}%</span>
    </div>}
  </div>;
}

function PlaceHUD({city,places}:{city?:City;places:Landmark[]}) {
  const t=useLocale();
  const route=useGame(s=>s.route),inside=useGame(s=>s.interior),weatherSource=useGame(s=>s.weatherOrigin);
  const point=useGame(s=>s.point),hour=useGame(s=>s.hour),weather=useGame(s=>s.weather), mission=useGame(s=>s.mission), destination=useGame(s=>s.destination);
  const realLife=useGame(s=>s.realLife), captures=useGame(s=>Object.keys(s.captureFootprints).length);
  const activeCity=useGame(s=>s.ready), yaw=useGame(s=>s.yaw), speed=useGame(s=>s.speed);
  const resetVersion=useGame(s=>s.resetVersion),vehicleRecoveryVersion=useGame(s=>s.vehicleRecoveryVersion);
  const sub=city?.landmarks.filter(p=>["suburb","neighbourhood"].includes(p.category)).sort((a,b)=>distance(a.point,point)-distance(b.point,point))[0];
  const nearby=places.find(p=>distance(p.point,point)<145);
  const startDistance=city?distance(point,[city.spawn[0],city.spawn[1]]):0;
  const area=inside?.name||nearby?.name||(startDistance<450?"Nanpura":sub&&distance(sub.point,point)<950?sub.name:"Surat");
  const WeatherIcon=weather==="Clear"?Sun:weather==="Rain"||weather==="Monsoon"?CloudRain:CloudFog;
  const meters=destination?Math.round(distance(point,destination.point)):0;
  const next=nextInstruction(route,point);
  const Turn=next?.label==="Turn left"?CornerUpLeft:next?.label==="Turn right"?CornerUpRight:Navigation;
  return <div className="place-hud" data-world-x={point[0]} data-world-z={point[1]} data-world-yaw={yaw} data-speed={speed} data-area={area} data-altitude={useGame.getState().altitude}
    data-nearby-vehicles={trafficDiagnostics.nearby} data-reset-version={resetVersion} data-vehicle-recovery-version={vehicleRecoveryVersion}>
    <div className="mode-tag"><span className={activeCity?"dot online":"dot"} /> {t(mission?missionName[mission.kind]:realLife?"Real Life Mode":"Free roam")}</div>
    <h2>{t(area)}</h2>
    <div className="place-meta"><MapPin size={13}/> {t("Surat, Gujarat")} <span/> <WeatherIcon size={15}/> {clockLabel(hour)}{weatherSource==="open-meteo"&&<abbr title="Open-Meteo">WX</abbr>}{realLife&&captures>0&&<span className="capture-badge">{captures} {t("captured models")}</span>}</div>
    {destination&&<div className="route-hud">
      <Turn size={17}/><div><strong>{t(destination.name)}</strong><small>{meters<1000?`${meters} m`:`${(meters/1000).toFixed(1)} km`}{mission?` · Stop ${mission.step+1}/${mission.stops.length}`:""}</small>{next&&<span className="route-maneuver">{t(next.label)} · {Math.round(next.distance)} m</span>}</div>
      {mission?.deadline&&<span className="deadline"><Timer size={14}/>{Math.max(0,Math.ceil((mission.deadline-Date.now())/1000))}s</span>}
    </div>}
  </div>;
}

function TouchControls(){
  const t=useLocale();
  const mode=useGame(s=>s.mode), paused=useGame(s=>s.paused);
  if(paused)return null;
  const bind=(code:string)=>({
    onPointerDown:(e:PointerEvent<HTMLButtonElement>)=>{e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);keys.add(code);},
    onPointerUp:(e:PointerEvent<HTMLButtonElement>)=>{e.preventDefault();keys.delete(code);},
    onPointerCancel:()=>keys.delete(code),onLostPointerCapture:()=>keys.delete(code),
  });
  return <div className="touch-controls">
    <div className="touch-steer">
      <button aria-label={t("Steer left")} {...bind("KeyA")}><ArrowLeft/></button>
      <button aria-label={t("Steer right")} {...bind("KeyD")}><ArrowRight/></button>
    </div>
    <div className="touch-drive">
      {mode==="drive"&&<button aria-label={t("Horn")} onClick={()=>act("KeyH")}><AudioLines size={16}/></button>}
      {mode==="drive"&&<button aria-label={t("Toggle headlights")} onClick={()=>act("KeyL")}><Flashlight size={16}/></button>}
      <button aria-label={t(mode==="drive"?"Accelerate":"Move forward")} {...bind("KeyW")}><ArrowUp/></button>
      <button aria-label={t(mode==="drive"?"Brake and reverse":"Move back")} {...bind("KeyS")}><ArrowDown/></button>
      <button aria-label={t(mode==="drive"?"Handbrake":mode==="drone"?"Ascend":"Jump")} {...bind("Space")}><span>{t(mode==="drive"?"Brake":mode==="drone"?"Up":"Jump")}</span></button>
      {mode==="drone"&&<button aria-label={t("Descend")} {...bind("KeyQ")}><span>{t("Down")}</span></button>}
      {mode!=="drive"&&<button aria-label={t(mode==="drone"?"Boost":"Sprint")} {...bind("ShiftLeft")}><span>{t(mode==="drone"?"Boost":"Run")}</span></button>}
    </div>
  </div>;
}

function ModeTool({children,label,click,active=false}:{children:ReactNode;label:string;click:()=>void;active?:boolean}){
  const t=useLocale();
  return <button type="button" title={t(label)} aria-label={t(label)} className={`icon-button ${active?"tool-active":""}`} onClick={event=>{click();if(event.detail&&event.currentTarget.closest(".viewport-tools"))event.currentTarget.blur();}}>{children}</button>;
}

function GameViewport({city,loader,error}: {city?:City;loader?:ChunkLoader;error:string}) {
  const t=useLocale();
  const world=useRef<HTMLDivElement>(null);
  const photo=useGame(s=>s.photo),site=useGame(s=>s.nearService),interior=useGame(s=>s.interior);
  const inspection=useGame(s=>s.roadInspection);
  const [fullscreen,setFullscreen]=useState(false);
  const ready=useGame(s=>s.ready), paused=useGame(s=>s.paused),mode=useGame(s=>s.mode),camera=useGame(s=>s.camera),notice=useGame(s=>s.notice);
  const viewTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const [viewLabel,setViewLabel]=useState("");
  const places=useMemo(()=>city?landmarksFor(city.landmarks):emptyPlaces,[city]);
  const toggleFullscreen=async()=>{
    try {
      if(document.fullscreenElement)await document.exitFullscreen();
      else if(world.current?.requestFullscreen)await world.current.requestFullscreen();
      else setFullscreen(v=>!v);
    }catch{setFullscreen(v=>!v);}
  };
  useEffect(()=>{
    const update=()=>setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange",update);
    return()=>document.removeEventListener("fullscreenchange",update);
  },[]);
  useEffect(()=>{
    if(camera==="Chase"&&!viewTimer.current)return;
    setViewLabel(`${camera} camera`);
    clearTimeout(viewTimer.current);
    viewTimer.current=setTimeout(()=>setViewLabel(""),1900);
    return()=>clearTimeout(viewTimer.current);
  },[camera]);
  return <section ref={world} aria-label={t("Surat game viewport")} className={`game-panel ${fullscreen?"full-viewport":""}`}>
    <div className="scene">
      {city&&loader&&<Scene city={city} loader={loader}/>}
      {!ready&&<LoadingSurat city={city} error={error}/>}
    </div>
    {photo?<PhotoBar/>:<><div className="scene-vignette" aria-hidden="true"/>
    {ready&&<PlaceHUD city={city} places={places}/>}
    <div className="viewport-tools">
      <ModeTool label={interior?"Exit room (E)":mode==="walk"&&site?.indoor?"Enter room (E)":mode==="walk"?"Enter nearby vehicle (E)":"Enter or exit vehicle (E)"} active={mode==="walk"} click={()=>act("KeyE")}><Footprints size={17}/></ModeTool>
      <ModeTool label={mode==="drone"?"Land drone (F)":"Fly drone (F)"} active={mode==="drone"} click={()=>{if(!paused)toggleDrone();}}><Drone size={18}/></ModeTool>
      <ModeTool label="Change camera (C)" click={cycleCamera}><Camera size={17}/></ModeTool>
      <ModeTool label="Photo mode" click={()=>setPhoto(true)}><Crosshair size={17}/></ModeTool>
      <button type="button" className={`icon-button ${inspection?"tool-active":""}`} aria-label="Data quality overlay" title="Data quality overlay" aria-pressed={inspection} onClick={event=>{useGame.setState({roadInspection:!inspection});event.currentTarget.blur();}}><Layers size={17}/></button>
      <ModeTool label={fullscreen?"Leave fullscreen":"Fullscreen"} click={()=>void toggleFullscreen()}>{fullscreen?<Minimize size={17}/>:<Maximize size={17}/>}</ModeTool>
    </div>
    {inspection&&ready&&loader&&<RoadInspectionReadout loader={loader}/>}
    {viewLabel&&<div className="camera-toast">{viewLabel}</div>}
    {notice&&<div className="notice" role="status">{notice}</div>}
    {city&&ready&&<div className="mini-wrap">
      <CityMap city={city}/>
      <button className="mini-expand" type="button" aria-label={t("Expand city map")} title={t("Expand city map")} onClick={()=>toggleOverlay("map")}><Maximize size={13}/></button>
      <button className="mini-caption" type="button" onClick={()=>toggleOverlay("map")}><Map size={12}/> {t("City map")} <kbd>M</kbd></button>
    </div>}
    {ready&&<Speedometer/>}
    {ready&&mode==="walk"&&site?.indoor&&<button type="button" className="interior-prompt" onClick={()=>act("KeyE")}>{t(interior?"Exit room (E)":"Enter room (E)")}</button>}
    <TouchControls/></>}
    {fullscreen&&<Overlay city={city} places={places} embedded/>}
  </section>;
}

function MissionCards({places}: {places:Landmark[]}) {
  const t=useLocale();
  const mission=useGame(s=>s.mission);
  const ready=useGame(s=>s.ready);
  return <section className="activities" id="missions">
    <div className="activity-heading"><div><div className="section-icon"><Flag size={18}/></div><h2>{t("City activities")}</h2></div>
      {mission&&<button className="text-button" onClick={cancelMission}>{t("End active mission")}</button>}
    </div>
    <div className="mission-grid">
      {missions.map(({kind,icon:Icon,title,description})=><button type="button" key={kind} onClick={()=>startMission(kind,places)} disabled={!ready} className={`mission-card ${mission?.kind===kind?"running":""}`}>
        <span className="mission-icon"><Icon size={20}/></span><span><strong>{t(title)}</strong><small>{t(description)}</small><span className="mission-reward">+{rewards[kind]} {t("Credits")}</span></span><ChevronRight size={16} className="mission-arrow"/>
      </button>)}
    </div>
  </section>;
}

function SettingsPanel(){
  const t=useLocale(),locale=useGame(s=>s.locale);
  const quality=useGame(s=>s.quality), hour=useGame(s=>s.hour),timeRunning=useGame(s=>s.timeRunning),weather=useGame(s=>s.weather);
  const audio=useGame(s=>s.audio), volume=useGame(s=>s.volume), channelLevels=useGame(s=>s.channelLevels);
  const transmission=useGame(s=>s.transmission),cinematicFx=useGame(s=>s.cinematicFx), sensitivity=useGame(s=>s.lookSensitivity);
  const traffic=useGame(s=>s.trafficEnabled);
  const fov=useGame(s=>s.viewFov),audioProfile=useGame(s=>s.audioProfile),wideDynamics=useGame(s=>s.wideDynamics);
  return <div className="settings-content">
    <div className="setting"><div><strong>{t("Graphics quality")}</strong><small>{t("Controls render distance, shadows and traffic density.")}</small></div>
      <div className="segmented">{(Object.keys(presets) as Quality[]).map(option=><button key={option} type="button" aria-pressed={quality===option} onClick={()=>useGame.setState({quality:option})}>{t(option)}</button>)}</div>
    </div>
    <div className="setting"><div><strong>{t("Traffic and pedestrians")}</strong></div>
      <button type="button" role="switch" aria-label={t("Traffic and pedestrians")} aria-checked={traffic} className="switch" onClick={()=>useGame.setState({trafficEnabled:!traffic})}/></div>
    <div className="setting"><div><strong>{t("Weather")}</strong><small>{t("Change the conditions over Surat.")}</small></div><div className="segmented">
      {(["Clear","Rain","Fog","Monsoon"] as const).map(option=><button key={option} type="button" aria-pressed={weather===option} onClick={()=>useGame.setState({weather:option,weatherOrigin:"simulation",weatherObserved:null})}>{t(option)}</button>)}
    </div></div>
    <div className="setting"><label htmlFor="hour"><strong>{t("Time of day")}</strong><small>{t("Local simulation time")} · {clockLabel(hour)}</small></label><input id="hour" type="range" min={0} max={23.99} step={.05} value={hour} onChange={e=>useGame.setState({hour:Number(e.target.value)})}/></div>
    <div className="setting"><div><strong>{t("Day and night cycle")}</strong><small>{t("Let time advance during play.")}</small></div><button type="button" role="switch" aria-label={t("Day and night cycle")} aria-checked={timeRunning} className="switch" onClick={()=>useGame.setState({timeRunning:!timeRunning})}/></div>
    <div className="setting"><label htmlFor="vol"><strong>{t("Audio")}</strong><small>{t("Engine, horn and city ambience.")}</small></label><div className="volume"><button className="quiet-icon" type="button" aria-label={t(audio?"Mute audio":"Unmute audio")} onClick={()=>useGame.setState({audio:!audio})}>{audio?<Volume2 size={18}/>:<VolumeX size={18}/>}</button><input id="vol" type="range" min={0} max={1} step={.02} value={volume} onChange={e=>useGame.setState({volume:Number(e.target.value),audio:true})}/></div></div>
    <div className="setting"><div><strong>{t("Cinematic effects")}</strong><small>{t("Bloom and contact shading on High and Ultra.")}</small></div><button type="button" role="switch" aria-label={t("Cinematic effects")} aria-checked={cinematicFx} className="switch" onClick={()=>useGame.setState({cinematicFx:!cinematicFx})}/></div>
    <div className="setting"><div><strong>{t("Transmission")}</strong><small>{t("Shift with comma and period in Manual.")}</small></div><div className="segmented">{(["Automatic","Manual"] as const).map(option=><button type="button" key={option} aria-pressed={transmission===option} onClick={()=>useGame.setState({transmission:option})}>{t(option)}</button>)}</div></div>
    <div className="setting"><div><strong>{t("Language")}</strong></div><div className="segmented">{([["en","English"],["gu","ગુજરાતી"],["hi","हिन्दी"]] as const).map(([id,label])=><button key={id} type="button" lang={id} aria-pressed={locale===id} onClick={()=>useGame.setState({locale:id})}>{label}</button>)}</div></div>
    <div className="setting"><label htmlFor="look-sensitivity"><strong>{t("Look sensitivity")}</strong></label><input id="look-sensitivity" type="range" min=".25" max="2" step=".05" value={sensitivity} onChange={e=>useGame.setState({lookSensitivity:Number(e.target.value)})}/></div>
    <div className="setting"><label htmlFor="view-angle"><strong>{t("Field of view")}</strong><small>{fov}° · {t("Real Life Mode")}</small></label><input id="view-angle" type="range" min="45" max="90" step="1" value={fov} onChange={event=>useGame.setState({viewFov:Number(event.target.value)})}/></div>
    <WeatherSync/>
    <details className="audio-mixer"><summary>{t("Spatial audio mixer")}</summary>
      <div className="segmented" aria-label={t("Sound perspective")}>{(["Auto","Cabin","Exterior"] as const).map(profile=><button key={profile} type="button" aria-pressed={audioProfile===profile} onClick={()=>useGame.setState({audioProfile:profile})}>{t(profile)}</button>)}</div>
      <label><span>{t("Wide dynamic range")}</span><input type="checkbox" checked={wideDynamics} onChange={event=>useGame.setState({wideDynamics:event.target.checked})}/></label>
      {audioChannels.map(channel=><label key={channel}><span>{t(channel[0].toUpperCase()+channel.slice(1))}</span>
        <input aria-label={t(channel[0].toUpperCase()+channel.slice(1)+" volume")} type="range" min="0" max="1" step=".02"
          value={channelLevels[channel]} onChange={event=>useGame.setState({channelLevels:{...channelLevels,[channel]:Number(event.target.value)}})}/>
        <output>{Math.round(channelLevels[channel]*100)}%</output></label>)}
      <button type="button" className="secondary-button" onClick={()=>useGame.setState({audio:true,volume:.58,channelLevels:{...channelDefaults},wideDynamics:false,audioProfile:"Auto"})}>{t("Reset audio levels")}</button>
    </details>
    <CloudSave/>
  </div>;
}

function MapPanel({city,places}: {city:City;places:Landmark[]}) {
  const t=useLocale();
  const [query,setQuery]=useState("");
  const deferred=useDeferredValue(query);
  const [directory,setDirectory]=useState<BusinessDirectory>();
  const [directoryError,setDirectoryError]=useState(false);
  const searchDirectory=deferred.trim().length>=2;
  useEffect(()=>{
    if(!searchDirectory||directory)return;
    let active=true;
    void loadBusinessDirectory().then(result=>{if(active){setDirectory(result);setDirectoryError(false);}}).catch(()=>{if(active)setDirectoryError(true);});
    return ()=>{active=false;};
  },[searchDirectory,directory]);
  const pilot=useGame(s=>s.pilot),language=useGame(s=>s.locale);
  const destination=useGame(s=>s.destination), progress=useGame(s=>s.progress),route=useGame(s=>s.route),mission=useGame(s=>s.mission);
  const searched=useMemo(()=>[...matchingBusinesses(pilot?.places??[],deferred),
    ...matchingBusinesses(directory?.places??[],deferred).slice(0,18)].map(place=>({...place,name:place.names?.[language]??place.name})),[directory,pilot,deferred,language]);
  const pilotSelection=pilot?.places.find(place=>place.id===destination?.id);
  const selected=pilotSelection??directory?.places.find(place=>place.id===destination?.id);
  const sourceList=pilotSelection?pilot:directory;
  const visible=query.trim()?[...new globalThis.Map([...city.landmarks,...places].map(p=>[p.id,p])).values()].filter(p=>[p.name,t(p.name)].some(name=>name.toLowerCase().includes(query.trim().toLowerCase()))).concat(searched).slice(0,18):places;
  const mapPins=searched.length>0?searched.slice(0,12):places.length?places:city.landmarks.slice(0,12);
  const miles=route.reduce((sum,p,i)=>sum+(i===0?0:distance(p,route[i-1])),0);
  return <div className="map-layout">
    <div className="map-sidebar">
      <label className="searchbox"><Search size={16}/><input aria-label={t("Search locations")} placeholder={t("Search locations")} value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&visible[0])void setDestination(visible[0]);}}/></label>
      {destination&&<div className="destination-card"><Navigation size={16}/><div><strong>{t(destination.name)}</strong><small>{miles? `${(miles/1000).toFixed(1)} km by road`:t("Waypoint")}</small></div>{!mission&&<button className="quiet-icon" aria-label={t("Clear GPS route")} onClick={()=>void setDestination(null)}><X size={15}/></button>}</div>}
      {sourceList&&selected&&<PilotPanel key={selected.id} city={city} survey={sourceList} place={{...selected,name:selected.names?.[language]??selected.name}}/>}
      {searchDirectory&&!directory&&<small role="status" className="pilot-data-note">{t(directoryError?"City directory unavailable":"Loading city directory…")}</small>}
      {pilot&&!selected&&<small className="pilot-data-note">{t("Pilot business data")} · {pilot.capturedAt}</small>}
      <h3>{t(query?"Search results":"Landmarks")}</h3>
      <div className="place-list">
        {visible.map(place=><button key={place.id} className={place.id===destination?.id?"chosen":""} onClick={()=>void setDestination(place)}><MapPin size={17}/><span><strong>{t(place.name)}</strong><small>{t(place.category.replaceAll("_"," "))}</small></span>{progress.discovered.includes(place.id)?<Check size={15}/>:<ArrowUpRight size={15}/>}</button>)}
        {!visible.length&&<p className="empty">{t("No locations match your search.")}</p>}
      </div>
    </div>
    <div className="map-column">
      <CityMap city={city} large places={mapPins}/>
      <div className="map-help"><span>{t("Click the map to set a waypoint")}</span><span>© OpenStreetMap · OpenMapTiles · OpenFreeMap</span></div>
    </div>
  </div>;
}

function Overlay({city,places,embedded=false}: {city?:City;places:Landmark[];embedded?:boolean}) {
  const t=useLocale();
  const overlay=useGame(s=>s.overlay);
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const element=dialog.current;
    if(!overlay||!element)return;
    const container=element.closest(".game-panel");
    if(embedded&&!container?.classList.contains("full-viewport"))return;
    if(!embedded&&document.querySelector(".game-panel.full-viewport"))return;
    if(!element.open)element.showModal();
    return()=>{if(element.open)element.close();};
  },[overlay,embedded]);
  if(!overlay)return null;
  const close=()=>toggleOverlay(overlay);
  const title=t(overlay==="map"?"City map":overlay==="settings"?"Settings":overlay==="services"?"Services":overlay==="menu"?"Main menu":"Paused");
  return <dialog ref={dialog} className={`overlay-window ${overlay==="map"?"wide":""}`} aria-label={title} onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===e.currentTarget)close();}}>
    <div className="overlay-inner">
      <div className="overlay-head"><div className="section-icon">{overlay==="map"?<Map size={21}/>:overlay==="settings"?<Settings size={21}/>:<Pause size={21}/>}</div><h2>{title}</h2><button className="icon-button" type="button" aria-label={t("Close dialog")} onClick={close}><X size={21}/></button></div>
      {overlay==="map"?(city?<MapPanel city={city} places={places}/>:<p className="empty">{t("Surat is loading…")}</p>):overlay==="settings"?<SettingsPanel/>:overlay==="services"&&city?<ServicePanel city={city}/>:<div className="pause-content">
        <button className="primary-button" onClick={close}><Play size={17}/> {t("Resume exploration")}</button>
        <button className="secondary-button" onClick={()=>toggleOverlay("settings")}><Settings size={16}/> {t("Settings")}</button>
        <button className="secondary-button" onClick={()=>{useGame.setState(s=>({resetVersion:s.resetVersion+1}));close();}}><RotateCcw size={16}/> {t("Return to starting point")}</button>
        {overlay==="menu"&&<><button className="secondary-button" onClick={()=>toggleOverlay("map")}><Map size={16}/> {t("City map")}</button><button className="secondary-button" onClick={()=>setPhoto(true)}><Camera size={16}/> {t("Photo mode")}</button></>}
        <div className="pause-keys">{expandedControls.map(([key,label])=><Shortcut key={key} code={key}>{t(label)}</Shortcut>)}</div>
      </div>}
    </div>
  </dialog>;
}

export default function Simulator() {
  const t=useLocale(),locale=useGame(s=>s.locale),pad=useGame(s=>s.padConnected),realLife=useGame(s=>s.realLife);
  const [city,setCity]=useState<City>();
  const traffic=useGame(s=>s.trafficEnabled);
  const [error,setError]=useState("");
  const [garageTab,setGarageTab]=useState<"garage"|"activities">("garage");
  const loader=useMemo(()=>city?new ChunkLoader(city):undefined,[city]);
  const places=useMemo(()=>city?landmarksFor(city.landmarks):emptyPlaces,[city]);
  const point=useGame(s=>s.point),overlay=useGame(s=>s.overlay),audio=useGame(s=>s.audio),ready=useGame(s=>s.ready);
  const coordinate=city?toLonLat(point,city):[72.815,21.190];
  useEffect(()=>attachInput(),[]);
  useEffect(()=>watchGamepad(),[]);
  useEffect(()=>{document.documentElement.lang=locale;},[locale]);
  useEffect(()=>{
    const controller=new AbortController();
    fetch(`${dataRoot}/city.json`,{signal:controller.signal}).then(r=>{
      if(!r.ok)throw Error("City data could not be loaded");
      return r.json() as Promise<City>;
    }).then(result=>{
      useGame.setState({point:[result.spawn[0],result.spawn[1]],yaw:result.spawn[2]});
      setCity(result);
    }).catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:"City data could not be loaded");});
    return ()=>controller.abort();
  },[]);
  useEffect(()=>{
    let active=true;
    const timer=setTimeout(()=>void loadPilot().then(pilot=>{if(active)useGame.setState({pilot});}).catch(()=>{}),650);
    return ()=>{active=false;clearTimeout(timer);};
  },[]);
  useSession(places);
  useGameAudio();
  const showMissions=()=>{
    setGarageTab("activities");
    requestAnimationFrame(()=>document.getElementById("missions")?.scrollIntoView({behavior:"smooth",block:"nearest"}));
  };
  return <>
    <header className="topbar">
      <div className="topbar-inner">
        <Brand/>
        <nav aria-label={t("Simulator")}>
          <button type="button" className={!overlay?"active":""} onClick={()=>{if(overlay)toggleOverlay(overlay);setGarageTab("garage");window.scrollTo({top:0,behavior:"smooth"});}}><Compass size={17}/> {t("Explore")}</button>
          <button type="button" aria-pressed={realLife} className={realLife?"active":""} onClick={()=>{
            if(overlay)toggleOverlay(overlay);
            useGame.setState({realLife:!realLife,camera:realLife?"Chase":"Cockpit"});
          }}><Crosshair size={16}/> {t("Real Life Mode")}</button>
          <button type="button" className={overlay==="map"?"active":""} onClick={()=>toggleOverlay("map")}><Map size={16}/> {t("City map")}</button>
          <button type="button" onClick={showMissions}><Flag size={16}/> {t("Missions")}</button>
        </nav>
        <div className="top-tools">
          <ModeTool label="Main menu" click={()=>toggleOverlay("menu")}><Menu size={17}/></ModeTool>
          <ModeTool label={audio?"Mute audio":"Unmute audio"} click={()=>useGame.setState({audio:!audio})}>{audio?<Volume2 size={17}/>:<VolumeX size={17}/>}</ModeTool>
          <ModeTool label="Settings" click={()=>toggleOverlay("settings")}><Settings size={18}/></ModeTool>
          <ModeTool label="Pause (Esc)" click={()=>toggleOverlay("pause")}><Pause size={17}/></ModeTool>
        </div>
      </div>
    </header>
    <main className={`dashboard ${realLife?"real-life-dashboard":""}`}>
      <div className="intro">
        <div><div className="eyebrow"><MapPin size={13}/> {t("GUJARAT, INDIA")}</div><h1>{t("Explore")} <em>{t("Surat.")}</em></h1></div>
        <div className="telemetry"><div className="coords"><Crosshair size={15}/> {coordinate[1].toFixed(4)}° N <span>·</span> {coordinate[0].toFixed(4)}° E</div><span className="sim-tag"><span className={ready?"dot online":"dot"}/> {t(traffic?"Simulated traffic":"Traffic off")}</span></div>
      </div>
      <div className="dashboard-grid">
        <div className="game-column">
          <GameViewport city={city} loader={loader} error={error}/>
          <div className="controls-bar"><Gamepad2 size={18} className={pad?"pad-connected":""} aria-label={pad?t("Gamepad connected"):undefined}/><div className="shortcuts">{staticControls.map(([key,label])=><Shortcut key={key} code={key}>{t(label)}</Shortcut>)}</div><button type="button" className="text-button" onClick={()=>toggleOverlay("pause")}>{t("All controls")} <ChevronRight size={14}/></button></div>
        </div>
        <Garage section={garageTab}/>
      </div>
      {(!realLife||garageTab==="activities")&&<MissionCards places={places}/>}
      <footer className="data-footer"><div className="data-links"><a href="/capture">{t("Capture workspace")}</a><a href="/coverage">Data coverage</a></div><span><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a> · <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a> · <a href="https://openfreemap.org/" target="_blank" rel="noreferrer">OpenFreeMap</a> · <a href="https://overturemaps.org/" target="_blank" rel="noreferrer">Overture Maps</a></span></footer>
    </main>
    <Overlay city={city} places={places}/>
  </>;
}
