import { channelDefaults, type ChannelLevels } from "./audio-model";
import { create } from "zustand";
import type { PilotSurvey } from "./pilot";
import type { Landmark, Point } from "./geo";
import type { Transmission } from "./drive";
import {freshGarage,freshVehicle,type GarageSave,type ServiceSite} from "./services";

export const vehicles = [
  { id: "sports", name: "Pulse GT", type: "Sports car", accent: "#b99afa", max: 220, power: 10.8, steer: 1.62, width: 1.90, length: 4.48, height: 1.24, wheel: .36 },
  { id: "motorcycle", name: "Apex 900", type: "Motorcycle", accent: "#ff9664", max: 182, power: 10.1, steer: 2.06, width: .78, length: 2.20, height: 1.18, wheel: .32 },
  { id: "suv", name: "Terra X", type: "SUV", accent: "#a0c5a9", max: 158, power: 7.3, steer: 1.42, width: 1.92, length: 4.65, height: 1.87, wheel: .40 },
  { id: "sedan", name: "Metro S", type: "Sedan", accent: "#a3c4d8", max: 168, power: 7.5, steer: 1.60, width: 1.735, length: 4.00, height: 1.525, wheel: .31 },
  { id: "hatchback", name: "Metro H", type: "Hatchback", accent: "#e4a278", max: 150, power: 6.8, steer: 1.77, width: 1.71, length: 3.79, height: 1.52, wheel: .29 },
  { id: "scooter", name: "Tempo", type: "Scooter", accent: "#78ccbc", max: 85, power: 5.8, steer: 2.24, width: .70, length: 1.88, height: 1.10, wheel: .25 },
  { id: "rickshaw", name: "Surat Auto", type: "Auto-rickshaw", accent: "#f1c56c", max: 73, power: 5.4, steer: 1.85, width: 1.35, length: 2.68, height: 1.76, wheel: .27 },
  { id: "bus", name: "Tapi Transit", type: "City bus", accent: "#97aff4", max: 105, power: 4.2, steer: 1.02, width: 2.42, length: 9.0, height: 3.02, wheel: .48 },
] as const;
export type Vehicle = typeof vehicles[number];
export type VehicleId = Vehicle["id"];
export type Mode = "drive" | "walk" | "drone";
export type CameraMode = "Chase" | "Cockpit" | "Cinematic";
export type Weather = "Clear" | "Rain" | "Fog" | "Monsoon";
export const presets = {
  Low: { radius: 1, dpr: 0.8, shadows: 0, traffic: 7, people: 3, camera: 370 },
  Medium: { radius: 2, dpr: 1.15, shadows: 1024, traffic: 14, people: 8, camera: 580 },
  High: { radius: 2, dpr: 1.5, shadows: 2048, traffic: 21, people: 12, camera: 740 },
  Ultra: { radius: 3, dpr: 1.75, shadows: 2048, traffic: 32, people: 16, camera: 1000 },
} as const;
export type Quality = keyof typeof presets;
export type MissionKind = "landmark" | "taxi" | "delivery" | "checkpoint";
export type ActiveMission = { kind: MissionKind; stops: Landmark[]; step: number; startedAt: number; deadline: number | null };
export type Progress = { completed: number; discovered: string[] };

type Game = {
  vehicle: VehicleId; mode: Mode; fleetVersion: number; resetVersion: number; vehicleRecoveryVersion: number; camera: CameraMode;
  paused: boolean; overlay: "map" | "settings" | "pause" | "services" | "menu" | null; ready: boolean; quality: Quality;
  weather: Weather; hour: number; timeRunning: boolean; headlights: boolean; indicator: -1 | 0 | 1;
  cinematicFx: boolean; transmission:Transmission; shiftEvent:number; slip:number; driveLoad:number; braking:boolean; condition:number; fuel:number;
  audio: boolean; volume: number; channelLevels:ChannelLevels; speed: number; rpm: number; gear: string; point: Point; yaw: number; altitude: number;
  mission: ActiveMission | null; progress: Progress; destination: Landmark | null; route: Point[];
  notice: string; garage:GarageSave; interior:ServiceSite|null; nearService:ServiceSite|null;
  photo:boolean; captureVersion:number; focusDepth:number; padConnected:boolean; locale:"en"|"gu"|"hi";
  realLife:boolean; trafficEnabled:boolean; lookSensitivity:number; viewFov:number; audioProfile:"Auto"|"Cabin"|"Exterior"; wideDynamics:boolean; pilot:PilotSurvey|null; captureFootprints:Record<string,string[]>;
  weatherOrigin:"simulation"|"open-meteo"; weatherObserved:string|null;
  roadInspection:boolean; inspectionColliders:boolean;
};

export const useGame = create<Game>(() => ({
  vehicle: "sports", mode: "drive", fleetVersion: 0, resetVersion: 0, vehicleRecoveryVersion: 0, camera: "Cockpit",
  paused: false, overlay: null, ready: false, quality: "Medium",
  weather: "Clear", hour: 17.35, timeRunning: true, headlights: false, indicator: 0,
  cinematicFx: true, transmission:"Automatic",shiftEvent:0,slip:0,driveLoad:0,braking:false,condition:100,fuel:100,
  audio: true, volume: .58, channelLevels:{...channelDefaults}, speed: 0, rpm: 0, gear: "N", point: [0,0], yaw: 0, altitude: 0,
  mission: null, progress: { completed: 0, discovered: [] }, destination: null, route: [],
  notice: "", garage:freshGarage(),interior:null,nearService:null,photo:false,captureVersion:0,focusDepth:0,padConnected:false,locale:"en",
  weatherOrigin:"simulation",weatherObserved:null,realLife:true,trafficEnabled:true,lookSensitivity:1,viewFov:62,audioProfile:"Auto",wideDynamics:false,pilot:null,captureFootprints:{},
  roadInspection:false,inspectionColliders:false,
}));

let noticeTimer: ReturnType<typeof setTimeout>;
export function announce(notice: string) {
  clearTimeout(noticeTimer);
  useGame.setState({ notice });
  noticeTimer=setTimeout(()=>useGame.setState({notice:""}),3700);
}
export function chooseVehicle(vehicle: VehicleId) {
  const current=useGame.getState();
  if(current.vehicle===vehicle && current.mode==="drive")return;
  const {garage,fuel,condition}=current;
  const fleet={...garage.fleet,[current.vehicle]:{fuel,condition}};
  const next=fleet[vehicle]??freshVehicle();
  useGame.setState({vehicle,mode:"drive",interior:null,garage:{...garage,fleet},...next,fleetVersion:current.fleetVersion+1,camera:current.realLife?"Cockpit":"Chase"});
}
export function toggleOverlay(overlay: Game["overlay"]) {
  const next = useGame.getState().overlay === overlay ? null : overlay;
  useGame.setState({overlay:next,paused:Boolean(next)});
}
export function setPhoto(photo:boolean){
  useGame.setState({photo,overlay:null,paused:photo});
}
export function cycleCamera() {
  const {camera}=useGame.getState();
  useGame.setState({camera:camera==="Chase"?"Cockpit":camera==="Cockpit"?"Cinematic":"Chase"});
}
