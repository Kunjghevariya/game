"use client";

import { useEffect, useRef, useState, useId } from "react";
import * as maplibre from "maplibre-gl";
import type { GeoJSONSource, Map as MapInstance, StyleSpecification } from "maplibre-gl";
import { Protocol } from "pmtiles";
import { dataRoot, toLonLat, toWorld, type City, type Landmark, type Point } from "@/game/geo";
import { announce, useGame } from "@/game/store";
import { setDestination } from "@/game/session";

let installed=false;
function installProtocol(){
  if(installed)return;
  maplibre.setWorkerUrl("/workers/maplibre.mjs");
  maplibre.setWorkerCount(2);
  maplibre.addProtocol("pmtiles",new Protocol().tile);
  installed=true;
}
const styleFor=(url:string, city:City):StyleSpecification=>({
  version: 8,
  sources: {
    surat:{type:"vector",url:`pmtiles://${url}`,bounds:city.bbox,attribution:'<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> © OpenMapTiles · <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap contributors</a>'},
    route:{type:"geojson",data:{type:"FeatureCollection",features:[]}},
  },
  layers:[
    {id:"base",type:"background",paint:{"background-color":"#1c282b"}},
    {id:"park",type:"fill",source:"surat","source-layer":"park",paint:{"fill-color":"#364a3c","fill-opacity":.9}},
    {id:"grass",type:"fill",source:"surat","source-layer":"landcover",paint:{"fill-color":"#2a443b","fill-opacity":.75}},
    {id:"river",type:"fill",source:"surat","source-layer":"water",paint:{"fill-color":"#24485b","fill-outline-color":"#3a6074"}},
    {id:"building",type:"fill",source:"surat","source-layer":"building",minzoom:13,paint:{"fill-color":"#37413d","fill-opacity":.83}},
    {id:"small",type:"line",source:"surat","source-layer":"transportation",filter:["in",["get","class"],["literal",["minor","service","track","path"]]],paint:{"line-color":"#647975","line-width":["interpolate",["linear"],["zoom"],12,.32,16,1.34,19,3.2],"line-opacity":.78}},
    {id:"street",type:"line",source:"surat","source-layer":"transportation",filter:["in",["get","class"],["literal",["motorway","trunk","primary","secondary","tertiary"]]],layout:{"line-cap":"round","line-join":"round"},paint:{"line-color":"#a29476","line-width":["interpolate",["linear"],["zoom"],11,.55,15,2.25,19,8]}},
    {id:"route-out",type:"line",source:"route",layout:{"line-cap":"round","line-join":"round"},paint:{"line-width":8,"line-color":"#213d36"}},
    {id:"route-line",type:"line",source:"route",layout:{"line-cap":"round","line-join":"round"},paint:{"line-width":4,"line-color":"#b7e2c4"}},
  ],
});

export default function CityMap({city,large=false,places=[]}:{city:City;large?:boolean;places?:Landmark[]}) {
  const container=useRef<HTMLDivElement>(null);
  const mapRef=useRef<MapInstance|null>(null);
  const marker=useRef<maplibre.Marker|null>(null);
  const destinationMarker=useRef<maplibre.Marker|null>(null);
  const point=useGame(s=>s.point),yaw=useGame(s=>s.yaw);
  const route=useGame(s=>s.route), destination=useGame(s=>s.destination);
  const [loaded,setLoaded]=useState(false),[failed,setFailed]=useState(false);
  const description=useId();
  useEffect(()=>{
    if(!container.current)return;
    installProtocol();
    let map:MapInstance;
    const start=useGame.getState().point;
    const archive=new URL(`${dataRoot}/surat.pmtiles`,window.location.href).href;
    try{
      map=new maplibre.Map({
        container:container.current,style:styleFor(archive,city),center:toLonLat(start,city),zoom:large?13.55:15.55,
        maxZoom:18.5,minZoom:11.2,attributionControl:false,interactive:true,dragRotate:false,touchPitch:false,
        scrollZoom:large ? true:false,keyboard:large,dragPan:large,doubleClickZoom:large,
        renderWorldCopies:false,fadeDuration:0,canvasContextAttributes:{antialias:false},
      });
    }catch {setFailed(true);return;}
    mapRef.current=map;
    const el=document.createElement("span");el.className="map-player";el.setAttribute("aria-label","Your position");
    marker.current=new maplibre.Marker({element:el,rotationAlignment:"map"}).setLngLat(toLonLat(start,city)).addTo(map);
    const pin=document.createElement("span");pin.className="map-pin";pin.setAttribute("aria-label","Destination");
    destinationMarker.current=new maplibre.Marker({element:pin});
    map.on("load",()=>setLoaded(true));
    map.on("error",event=>{if(event.error?.message.includes("HTTP")||event.error?.message.includes("response")||event.error?.message.includes("Worker"))setFailed(true);});
    if(large){
      map.addControl(new maplibre.NavigationControl({showCompass:false}),"top-right");
      map.on("click",event=>{
        if((event.originalEvent.target as HTMLElement).closest(".map-landmark"))return;
        const point=toWorld([event.lngLat.lng,event.lngLat.lat],city);
        if(point[0]<city.bounds[0]||point[0]>city.bounds[2]||point[1]<city.bounds[1]||point[1]>city.bounds[3]){
          announce("Choose a point within playable Surat");return;
        }
        void setDestination({id:"map-pin",name:"Pinned destination",category:"Waypoint",point});
      });
    }
    return()=>{
      setLoaded(false);
      marker.current?.remove();destinationMarker.current?.remove();map.remove();mapRef.current=null;
    };
  },[city,large]);
  useEffect(()=>{
    const map=mapRef.current;
    if(!map||!large||!loaded)return;
    const pins=places.map(place=>{
      const el=document.createElement("button");el.type="button";el.className="map-landmark";
      el.title=place.name;el.setAttribute("aria-label",`Route to ${place.name}`);el.textContent="◆";
      el.addEventListener("click",e=>{e.stopPropagation();void setDestination(place);});
      return new maplibre.Marker({element:el}).setLngLat(toLonLat(place.point,city)).addTo(map);
    });
    return ()=>pins.forEach(pin=>pin.remove());
  },[city,large,loaded,places]);
  useEffect(()=>{
    const center=toLonLat(point,city);
    marker.current?.setLngLat(center).setRotation(180-yaw*180/Math.PI);
    if(!large)mapRef.current?.jumpTo({center});
  },[point,yaw,city,large]);
  useEffect(()=>{
    const map=mapRef.current;
    if(!map||!loaded)return;
    const source=map.getSource("route") as GeoJSONSource|undefined;
    source?.setData({type:"FeatureCollection",features:route.length>1?[{
      type:"Feature",properties:{},geometry:{type:"LineString",coordinates:route.map((point:Point)=>toLonLat(point,city))},
    }]:[]});
    if(destination){
      destinationMarker.current?.setLngLat(toLonLat(destination.point,city)).addTo(map);
      if(large&&route.length>1){
        const positions=route.map(p=>toLonLat(p,city));
        const b=new maplibre.LngLatBounds(positions[0],positions[0]);
        for(const p of positions)b.extend(p);
        map.fitBounds(b,{padding:45,duration:450,maxZoom:15.5});
      }
    }else destinationMarker.current?.remove();
  },[city,destination,large,loaded,route]);
  return <div className={`map-shell ${large?"map-large":"map-small"}`} aria-describedby={description}>
    <div ref={container} className="map-canvas" aria-label={large?"Interactive map of Surat":"Surat mini-map"}/>
    <span id={description} className="sr-only">Map data from OpenStreetMap contributors, OpenMapTiles and OpenFreeMap</span>
    {failed&&<div className="map-error">Map tiles unavailable</div>}
    {!large&&<span className="north">N</span>}
  </div>;
}
