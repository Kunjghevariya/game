"use client";

import {useEffect,useState} from "react";
import type { City } from "@/game/geo";
import { correctedDestination, readCorrections, saveCorrection, type PilotCorrection, type PilotPlace, type PlaceCoverage } from "@/game/pilot";
import { setDestination } from "@/game/session";
import { useLocale } from "@/game/locale";
import {loadStorefronts,type Storefront} from "@/game/storefronts";

export function PilotPanel({city,survey,place}:{city:City;survey:PlaceCoverage;place:PilotPlace}){
  const t=useLocale();
  const [saved,setSaved]=useState(()=>readCorrections()[place.id]);
  const [editing,setEditing]=useState(false),[message,setMessage]=useState("");
  const [kind,setKind]=useState<PilotCorrection["kind"]>(saved?.kind??"Location");
  const [lat,setLat]=useState(String((saved?.coordinate??place.coordinate)[1]));
  const [lon,setLon]=useState(String((saved?.coordinate??place.coordinate)[0]));
  const [note,setNote]=useState(saved?.note??"");
  const [reference,setReference]=useState(saved?.evidence??"");
  const [photo,setPhoto]=useState<Storefront>();
  useEffect(()=>{
    let active=true;
    void loadStorefronts().then(list=>{if(active)setPhoto(list.find(item=>item.placeId===place.id));}).catch(()=>{});
    return ()=>{active=false;};
  },[place.id]);
  return <aside className="pilot-source-card" aria-label={t("Business source details")}>
    <strong>{place.name}</strong>
    <small>{t(place.evidence==="mapped"?"Mapped by OpenStreetMap contributors":"Overture directory listing")}{place.confidence!==null&&` · ${Math.round(place.confidence*100)}% ${t("source confidence")}`}</small>
    <small>{t("Snapshot")} <time dateTime={survey.capturedAt}>{survey.capturedAt}</time> · {place.building?t("Source-backed geographic geometry"):t("Building unconfirmed")}</small>
    {photo&&<small>{t("Photo-verified facade")} · {photo.source.capturedAt} · {photo.source.author}</small>}
    <small>{place.floor===null?t("Floor unconfirmed"):t("Floor")+" "+place.floor} · {place.entrance?.length?t("Entrance mapped"):t("Entrance unconfirmed")}</small>
    <div className="pilot-source-links">{[...new Set(place.sources.map(source=>source.license))].map(license=><a key={license} href={
      license==="ODbL-1.0"?"https://www.openstreetmap.org/copyright":"https://cdla.dev/permissive-2-0/"} target="_blank" rel="noreferrer">{license}</a>)}</div>
    {saved&&<small>{t("Local suggestion")} · {saved.kind}{saved.evidence&&` · ${saved.evidence}`}</small>}
    <button type="button" className="secondary-button" onClick={()=>{setEditing(!editing);setMessage("");}}>{t(editing?"Close correction":"Suggest a correction")}</button>
    {saved&&saved.kind!=="Facade"&&<button type="button" className="secondary-button" onClick={()=>void setDestination(correctedDestination(city,survey,place,saved))}>{t("Route to suggested point")}</button>}
    {editing&&<form className="pilot-correction" onSubmit={event=>{
      event.preventDefault();
      const correction={coordinate:[Number(lon),Number(lat)] as [number,number],note:note.trim().slice(0,220),evidence:reference.trim().slice(0,300),kind,recordedAt:new Date().toISOString()};
      if(!saveCorrection(survey,place.id,correction)){setMessage(t("Use coordinates inside the pilot area and add a note."));return;}
      setSaved(correction);setMessage(t("Correction saved on this device."));setEditing(false);
    }}>
      <label>{t("Correction type")}<select value={kind} onChange={event=>setKind(event.target.value as PilotCorrection["kind"])}>
        {(["Location","Entrance","Facade"] as const).map(choice=><option key={choice} value={choice}>{t(choice)}</option>)}
      </select></label>
      <label>{t("Latitude")}<input required type="number" step="any" value={lat} onChange={e=>setLat(e.target.value)}/></label>
      <label>{t("Longitude")}<input required type="number" step="any" value={lon} onChange={e=>setLon(e.target.value)}/></label>
      <label>{t("Correction note")}<textarea required maxLength={220} value={note} onChange={e=>setNote(e.target.value)}/></label>
      <label>{t("Source evidence")}<input maxLength={300} value={reference} onChange={e=>setReference(e.target.value)}/></label>
      <button type="submit" className="primary-button">{t("Save locally")}</button>
    </form>}
    {message&&<small role="status">{message}</small>}
  </aside>;
}
