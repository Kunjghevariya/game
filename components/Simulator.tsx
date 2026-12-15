"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, AudioLines, Camera, CarFront, Check,
  ChevronRight, CloudFog, CloudRain, Compass, Crosshair, Drone, Flag, Footprints, Gamepad2, Flashlight,
  Map, MapPin, Maximize, Minimize, Navigation, Package, Pause, Play, RotateCcw, Search,
  Settings, Sun, Timer, Volume2, VolumeX, X,
} from "lucide-react";
import { ChunkLoader } from "@/game/chunks";
import { dataRoot, toLonLat, type City, type Landmark } from "@/game/geo";
import { act, attachInput, keys, toggleDrone } from "@/game/input";
import { distance, landmarksFor } from "@/game/navigation";
import { cancelMission, missionName, setDestination, startMission, useGameAudio, useSession } from "@/game/session";
import { announce, chooseVehicle, cycleCamera, presets, toggleOverlay, useGame, vehicles, type Quality, type Vehicle } from "@/game/store";

const Scene = dynamic(() => import("./Scene"), { ssr: false });
const CityMap = dynamic(() => import("./CityMap"), { ssr: false });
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
  ...staticControls,["Shift","Sprint / boost drone"],["H","Horn"],["L","Headlights"],["Z / X","Indicators"],["F","Drone"],["Q","Descend in drone"],["R","Reset to start"],["Esc","Pause"],["Drag","Look around"],
];

function clockLabel(hour:number) {
  const mins=Math.floor(hour*60)%1440;
  return `${String(Math.floor(mins/60)).padStart(2,"0")}:${String(mins%60).padStart(2,"0")}`;
}

function Brand() {
  return <div className="brand">
    <div className="brand-icon"><Compass size={22} strokeWidth={1.8}/></div>
    <div><strong>SURAT</strong><span>OPEN WORLD</span></div>
  </div>;
}

function Shortcut({code,children}:{code:string;children:ReactNode}) {
  return <span className="shortcut"><kbd>{code}</kbd><span>{children}</span></span>;
}

function VehicleButton({vehicle,active,featured=false,onClick}: {vehicle:Vehicle;active:boolean;featured?:boolean;onClick:()=>void}) {
  return <button type="button" className={`vehicle-card ${active?"selected":""} ${featured?"featured":""}`} style={{"--vehicle":vehicle.accent} as CSSProperties} aria-label={`Select ${vehicle.name}, ${vehicle.type}`} aria-pressed={active} onClick={onClick}>
    <div className="vehicle-art">
      <Image unoptimized src={`${assetRoot}/garage/${vehicle.id}.webp`} alt="" fill sizes="(max-width: 850px) 210px, 270px" draggable={false}/>
    </div>
    <div className="vehicle-details"><div><small>{vehicle.type}</small><strong>{vehicle.name}</strong></div>
      {active?<span className="equipped"><Check size={11}/> Selected</span>:<ArrowUpRight size={16} className="vehicle-arrow"/>}
    </div>
  </button>;
}

function Garage({section}:{section:"garage"|"activities"}) {
  const [tab,setTab]=useState(section);
  const active=useGame(s=>s.vehicle),progress=useGame(s=>s.progress);
  useEffect(()=>setTab(section),[section]);
  return <aside className="garage panel" aria-label="Garage">
    <div className="garage-head">
      <div className="section-icon"><CarFront size={19}/></div><div><h2>Garage</h2><p>Choose your ride</p></div>
      <span className="count">{vehicles.length} vehicles</span>
    </div>
    <div className="garage-tabs">
      <button type="button" className={tab==="garage"?"tab active":"tab"} onClick={()=>setTab("garage")}>Vehicles</button>
      <button type="button" className={tab==="activities"?"tab active":"tab"} onClick={()=>setTab("activities")}>Progress</button>
    </div>
    {tab==="garage"?<div className="garage-list">
      {vehicles.map((vehicle,index)=><VehicleButton vehicle={vehicle} active={vehicle.id===active} featured={index===0} key={vehicle.id} onClick={()=>chooseVehicle(vehicle.id)}/>)}
    </div>:<div className="progress-list">
      <div className="summary-row"><MapPin size={19}/><span>Landmarks discovered</span><strong>{progress.discovered.length}</strong></div>
      <div className="summary-row"><Flag size={19}/><span>Missions completed</span><strong>{progress.completed}</strong></div>
    </div>}
  </aside>;
}

function Speedometer() {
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
      {value!==null?<output aria-label={mode==="drive"?"Speed in kilometres per hour":"Drone altitude"}>{String(value).padStart(2,"0")}</output>:<Footprints size={37}/>}
      <span>{unit}</span>
      {mode==="drive"&&<div className="gear-tray"><ArrowLeft size={13} className={indicator===-1?"instrument-on flash":""}/><output aria-label="Gear" className="gear">{gear}</output><ArrowRight size={13} className={indicator===1?"instrument-on flash":""}/></div>}
    </div>
    {mode==="drive"&&<div className="instrument-lights"><AudioLines size={12}/><span/><Flashlight className={headlight?"instrument-on":""} size={14}/></div>}
  </div>;
}

function PlaceHUD({city,places}:{city?:City;places:Landmark[]}) {
  const point=useGame(s=>s.point),hour=useGame(s=>s.hour),weather=useGame(s=>s.weather), mission=useGame(s=>s.mission), destination=useGame(s=>s.destination);
  const activeCity=useGame(s=>s.ready);
  const sub=city?.landmarks.filter(p=>["suburb","neighbourhood"].includes(p.category)).sort((a,b)=>distance(a.point,point)-distance(b.point,point))[0];
  const nearby=places.find(p=>distance(p.point,point)<145);
  const startDistance=city?distance(point,[city.spawn[0],city.spawn[1]]):0;
  const area=nearby?.name||(startDistance<450?"Nanpura":sub&&distance(sub.point,point)<950?sub.name:"Surat");
  const WeatherIcon=weather==="Clear"?Sun:weather==="Rain"||weather==="Monsoon"?CloudRain:CloudFog;
  const meters=destination?Math.round(distance(point,destination.point)):0;
  return <div className="place-hud">
    <div className="mode-tag"><span className={activeCity?"dot online":"dot"} /> {mission?missionName[mission.kind]:"Free roam"}</div>
    <h2>{area}</h2>
    <div className="place-meta"><MapPin size={13}/> Surat, Gujarat <span/> <WeatherIcon size={15}/> {clockLabel(hour)}</div>
    {destination&&<div className="route-hud">
      <Navigation size={17}/><div><strong>{destination.name}</strong><small>{meters<1000?`${meters} m`:`${(meters/1000).toFixed(1)} km`}{mission?` · Stop ${mission.step+1}/${mission.stops.length}`:""}</small></div>
      {mission?.deadline&&<span className="deadline"><Timer size={14}/>{Math.max(0,Math.ceil((mission.deadline-Date.now())/1000))}s</span>}
    </div>}
  </div>;
}

function TouchControls(){
  const mode=useGame(s=>s.mode), paused=useGame(s=>s.paused);
  if(paused)return null;
  const bind=(code:string)=>({
    onPointerDown:(e:PointerEvent<HTMLButtonElement>)=>{e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);keys.add(code);},
    onPointerUp:(e:PointerEvent<HTMLButtonElement>)=>{e.preventDefault();keys.delete(code);},
    onPointerCancel:()=>keys.delete(code),onLostPointerCapture:()=>keys.delete(code),
  });
  return <div className="touch-controls">
    <div className="touch-steer">
      <button aria-label="Steer left" {...bind("KeyA")}><ArrowLeft/></button>
      <button aria-label="Steer right" {...bind("KeyD")}><ArrowRight/></button>
    </div>
    <div className="touch-drive">
      {mode==="drive"&&<button aria-label="Horn" onClick={()=>act("KeyH")}><AudioLines size={16}/></button>}
      {mode==="drive"&&<button aria-label="Toggle headlights" onClick={()=>act("KeyL")}><Flashlight size={16}/></button>}
      <button aria-label={mode==="drive"?"Accelerate":"Move forward"} {...bind("KeyW")}><ArrowUp/></button>
      <button aria-label={mode==="drive"?"Brake and reverse":"Move back"} {...bind("KeyS")}><ArrowDown/></button>
      <button aria-label={mode==="drive"?"Handbrake":mode==="drone"?"Ascend":"Jump"} {...bind("Space")}><span>{mode==="drive"?"Brake":mode==="drone"?"Up":"Jump"}</span></button>
      {mode==="drone"&&<button aria-label="Descend" {...bind("KeyQ")}><span>Down</span></button>}
      {mode!=="drive"&&<button aria-label={mode==="drone"?"Boost":"Sprint"} {...bind("ShiftLeft")}><span>{mode==="drone"?"Boost":"Run"}</span></button>}
    </div>
  </div>;
}

function ModeTool({children,label,click,active=false}:{children:ReactNode;label:string;click:()=>void;active?:boolean}){
  return <button type="button" title={label} aria-label={label} className={`icon-button ${active?"tool-active":""}`} onClick={event=>{click();if(event.detail&&event.currentTarget.closest(".viewport-tools"))event.currentTarget.blur();}}>{children}</button>;
}

function GameViewport({city,loader,error}: {city?:City;loader?:ChunkLoader;error:string}) {
  const world=useRef<HTMLDivElement>(null);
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
  return <section ref={world} aria-label="Surat game viewport" className={`game-panel ${fullscreen?"full-viewport":""}`}>
    <div className="scene">
      {city&&loader&&<Scene city={city} loader={loader}/>}
      {!ready&&<div className="scene-state"><Compass size={30}/><strong>{error?"Unable to load Surat":"Entering Surat"}</strong><span>{error||"Loading streets and buildings"}</span>{error&&<button onClick={()=>location.reload()}>Retry</button>}</div>}
    </div>
    <div className="scene-vignette" aria-hidden="true"/>
    {ready&&<PlaceHUD city={city} places={places}/>}
    <div className="viewport-tools">
      <ModeTool label={mode==="walk"?"Enter nearby vehicle (E)":"Enter or exit vehicle (E)"} active={mode==="walk"} click={()=>act("KeyE")}><Footprints size={17}/></ModeTool>
      <ModeTool label={mode==="drone"?"Land drone (F)":"Fly drone (F)"} active={mode==="drone"} click={()=>{if(!paused)toggleDrone();}}><Drone size={18}/></ModeTool>
      <ModeTool label="Change camera (C)" click={cycleCamera}><Camera size={17}/></ModeTool>
      <ModeTool label={fullscreen?"Leave fullscreen":"Fullscreen"} click={()=>void toggleFullscreen()}>{fullscreen?<Minimize size={17}/>:<Maximize size={17}/>}</ModeTool>
    </div>
    {viewLabel&&<div className="camera-toast">{viewLabel}</div>}
    {notice&&<div className="notice" role="status">{notice}</div>}
    {city&&ready&&<div className="mini-wrap">
      <CityMap city={city}/>
      <button className="mini-expand" type="button" aria-label="Expand city map" title="Expand city map" onClick={()=>toggleOverlay("map")}><Maximize size={13}/></button>
      <button className="mini-caption" type="button" onClick={()=>toggleOverlay("map")}><Map size={12}/> City map <kbd>M</kbd></button>
    </div>}
    {ready&&<Speedometer/>}
    <TouchControls/>
    {fullscreen&&<Overlay city={city} places={places} embedded/>}
  </section>;
}

function MissionCards({places}: {places:Landmark[]}) {
  const mission=useGame(s=>s.mission);
  const ready=useGame(s=>s.ready);
  return <section className="activities" id="missions">
    <div className="activity-heading"><div><div className="section-icon"><Flag size={18}/></div><h2>City activities</h2></div>
      {mission&&<button className="text-button" onClick={cancelMission}>End active mission</button>}
    </div>
    <div className="mission-grid">
      {missions.map(({kind,icon:Icon,title,description})=><button type="button" key={kind} onClick={()=>startMission(kind,places)} disabled={!ready} className={`mission-card ${mission?.kind===kind?"running":""}`}>
        <span className="mission-icon"><Icon size={20}/></span><span><strong>{title}</strong><small>{description}</small></span><ChevronRight size={16} className="mission-arrow"/>
      </button>)}
    </div>
  </section>;
}

function SettingsPanel(){
  const quality=useGame(s=>s.quality), hour=useGame(s=>s.hour),timeRunning=useGame(s=>s.timeRunning),weather=useGame(s=>s.weather);
  const audio=useGame(s=>s.audio), volume=useGame(s=>s.volume);
  const transmission=useGame(s=>s.transmission),cinematicFx=useGame(s=>s.cinematicFx);
  return <div className="settings-content">
    <div className="setting"><div><strong>Graphics quality</strong><small>Controls render distance, shadows and traffic density.</small></div>
      <div className="segmented">{(Object.keys(presets) as Quality[]).map(option=><button key={option} type="button" aria-pressed={quality===option} onClick={()=>useGame.setState({quality:option})}>{option}</button>)}</div>
    </div>
    <div className="setting"><div><strong>Weather</strong><small>Change the conditions over Surat.</small></div><div className="segmented">
      {(["Clear","Rain","Fog","Monsoon"] as const).map(option=><button key={option} type="button" aria-pressed={weather===option} onClick={()=>useGame.setState({weather:option})}>{option}</button>)}
    </div></div>
    <div className="setting"><label htmlFor="hour"><strong>Time of day</strong><small>Local simulation time · {clockLabel(hour)}</small></label><input id="hour" type="range" min={0} max={23.99} step={.05} value={hour} onChange={e=>useGame.setState({hour:Number(e.target.value)})}/></div>
    <div className="setting"><div><strong>Day and night cycle</strong><small>Let time advance during play.</small></div><button type="button" role="switch" aria-label="Day and night cycle" aria-checked={timeRunning} className="switch" onClick={()=>useGame.setState({timeRunning:!timeRunning})}/></div>
    <div className="setting"><label htmlFor="vol"><strong>Audio</strong><small>Engine, horn and city ambience.</small></label><div className="volume"><button className="quiet-icon" type="button" aria-label={audio?"Mute audio":"Unmute audio"} onClick={()=>useGame.setState({audio:!audio})}>{audio?<Volume2 size={18}/>:<VolumeX size={18}/>}</button><input id="vol" type="range" min={0} max={1} step={.02} value={volume} onChange={e=>useGame.setState({volume:Number(e.target.value),audio:true})}/></div></div>
    <div className="setting"><div><strong>Cinematic effects</strong><small>Bloom and contact shading on High and Ultra.</small></div><button type="button" role="switch" aria-label="Cinematic effects" aria-checked={cinematicFx} className="switch" onClick={()=>useGame.setState({cinematicFx:!cinematicFx})}/></div>
    <div className="setting"><div><strong>Transmission</strong><small>Shift with comma and period in Manual.</small></div><div className="segmented">{(["Automatic","Manual"] as const).map(option=><button type="button" key={option} aria-pressed={transmission===option} onClick={()=>useGame.setState({transmission:option})}>{option}</button>)}</div></div>
    <CloudSave/>
  </div>;
}

function MapPanel({city,places}: {city:City;places:Landmark[]}) {
  const [query,setQuery]=useState("");
  const destination=useGame(s=>s.destination), progress=useGame(s=>s.progress),route=useGame(s=>s.route),mission=useGame(s=>s.mission);
  const visible=query.trim()?[...new globalThis.Map([...city.landmarks,...places].map(p=>[p.id,p])).values()].filter(p=>p.name.toLowerCase().includes(query.trim().toLowerCase())).slice(0,18):places;
  const mapPins=places.length?places:city.landmarks.slice(0,12);
  const miles=route.reduce((sum,p,i)=>sum+(i===0?0:distance(p,route[i-1])),0);
  return <div className="map-layout">
    <div className="map-sidebar">
      <label className="searchbox"><Search size={16}/><input aria-label="Search locations" placeholder="Search locations" value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&visible[0])void setDestination(visible[0]);}}/></label>
      {destination&&<div className="destination-card"><Navigation size={16}/><div><strong>{destination.name}</strong><small>{miles? `${(miles/1000).toFixed(1)} km by road`:"Waypoint"}</small></div>{!mission&&<button className="quiet-icon" aria-label="Clear GPS route" onClick={()=>void setDestination(null)}><X size={15}/></button>}</div>}
      <h3>{query?"Search results":"Landmarks"}</h3>
      <div className="place-list">
        {visible.map(place=><button key={place.id} className={place.id===destination?.id?"chosen":""} onClick={()=>void setDestination(place)}><MapPin size={17}/><span><strong>{place.name}</strong><small>{place.category.replaceAll("_"," ")}</small></span>{progress.discovered.includes(place.id)?<Check size={15}/>:<ArrowUpRight size={15}/>}</button>)}
        {!visible.length&&<p className="empty">No locations match your search.</p>}
      </div>
    </div>
    <div className="map-column">
      <CityMap city={city} large places={mapPins}/>
      <div className="map-help"><span>Click the map to set a waypoint</span><span>© OpenStreetMap · OpenMapTiles · OpenFreeMap</span></div>
    </div>
  </div>;
}

function Overlay({city,places,embedded=false}: {city?:City;places:Landmark[];embedded?:boolean}) {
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
  const title=overlay==="map"?"City map":overlay==="settings"?"Settings":"Paused";
  return <dialog ref={dialog} className={`overlay-window ${overlay==="map"?"wide":""}`} aria-label={title} onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===e.currentTarget)close();}}>
    <div className="overlay-inner">
      <div className="overlay-head"><div className="section-icon">{overlay==="map"?<Map size={21}/>:overlay==="settings"?<Settings size={21}/>:<Pause size={21}/>}</div><h2>{title}</h2><button className="icon-button" type="button" aria-label="Close dialog" onClick={close}><X size={21}/></button></div>
      {overlay==="map"?(city?<MapPanel city={city} places={places}/>:<p className="empty">Surat is loading…</p>):overlay==="settings"?<SettingsPanel/>:<div className="pause-content">
        <button className="primary-button" onClick={close}><Play size={17}/> Resume exploration</button>
        <button className="secondary-button" onClick={()=>toggleOverlay("settings")}><Settings size={16}/> Settings</button>
        <button className="secondary-button" onClick={()=>{useGame.setState(s=>({resetVersion:s.resetVersion+1}));close();}}><RotateCcw size={16}/> Return to starting point</button>
        <div className="pause-keys">{expandedControls.map(([key,label])=><Shortcut key={key} code={key}>{label}</Shortcut>)}</div>
      </div>}
    </div>
  </dialog>;
}

export default function Simulator() {
  const [city,setCity]=useState<City>();
  const [error,setError]=useState("");
  const [garageTab,setGarageTab]=useState<"garage"|"activities">("garage");
  const loader=useMemo(()=>city?new ChunkLoader(city):undefined,[city]);
  const places=useMemo(()=>city?landmarksFor(city.landmarks):emptyPlaces,[city]);
  const point=useGame(s=>s.point),overlay=useGame(s=>s.overlay),audio=useGame(s=>s.audio),ready=useGame(s=>s.ready);
  const coordinate=city?toLonLat(point,city):[72.815,21.190];
  useEffect(()=>attachInput(),[]);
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
  useSession(places);
  useGameAudio();
  const showMissions=()=>{
    setGarageTab("activities");
    document.getElementById("missions")?.scrollIntoView({behavior:"smooth",block:"nearest"});
  };
  return <>
    <header className="topbar">
      <div className="topbar-inner">
        <Brand/>
        <nav aria-label="Simulator">
          <button type="button" className={!overlay?"active":""} onClick={()=>{if(overlay)toggleOverlay(overlay);setGarageTab("garage");window.scrollTo({top:0,behavior:"smooth"});}}><Compass size={17}/> Explore</button>
          <button type="button" className={overlay==="map"?"active":""} onClick={()=>toggleOverlay("map")}><Map size={16}/> City map</button>
          <button type="button" onClick={showMissions}><Flag size={16}/> Missions</button>
        </nav>
        <div className="top-tools">
          <ModeTool label={audio?"Mute audio":"Unmute audio"} click={()=>useGame.setState({audio:!audio})}>{audio?<Volume2 size={17}/>:<VolumeX size={17}/>}</ModeTool>
          <ModeTool label="Settings" click={()=>toggleOverlay("settings")}><Settings size={18}/></ModeTool>
          <ModeTool label="Pause (Esc)" click={()=>toggleOverlay("pause")}><Pause size={17}/></ModeTool>
        </div>
      </div>
    </header>
    <main className="dashboard">
      <div className="intro">
        <div><div className="eyebrow"><MapPin size={13}/> GUJARAT, INDIA</div><h1>Explore <em>Surat.</em></h1></div>
        <div className="telemetry"><div className="coords"><Crosshair size={15}/> {coordinate[1].toFixed(4)}° N <span>·</span> {coordinate[0].toFixed(4)}° E</div><span className="sim-tag"><span className={ready?"dot online":"dot"}/> Simulated traffic</span></div>
      </div>
      <div className="dashboard-grid">
        <div className="game-column">
          <GameViewport city={city} loader={loader} error={error}/>
          <div className="controls-bar"><Gamepad2 size={18}/><div className="shortcuts">{staticControls.map(([key,label])=><Shortcut key={key} code={key}>{label}</Shortcut>)}</div><button type="button" className="text-button" onClick={()=>toggleOverlay("pause")}>All controls <ChevronRight size={14}/></button></div>
        </div>
        <Garage section={garageTab}/>
      </div>
      <MissionCards places={places}/>
      <footer className="data-footer"><span>Surat Open World</span><span><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a> · <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a> · <a href="https://openfreemap.org/" target="_blank" rel="noreferrer">OpenFreeMap</a> · <a href="https://overturemaps.org/" target="_blank" rel="noreferrer">Overture Maps</a></span></footer>
    </main>
    <Overlay city={city} places={places}/>
  </>;
}
