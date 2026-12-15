import { toWorld,type City,type Landmark,type Point } from "./geo";

export type DataSource={provider:string;license:string;date?:string;record?:string;confidence?:number};
export type PilotPlace=Landmark&{
  names?:Partial<Record<"en"|"gu"|"hi",string>>;
  coordinate:Point;building:string|null;floor:string|null;confidence:number|null;
  evidence:"mapped"|"directory";sources:DataSource[];
  facade:{point:Point;yaw:number;width:number}|null;entrance?:string[];
};
type DetailBase={id:string;tags:Record<string,unknown>;sources:DataSource[]};
type Detail=DetailBase&({type:"Point";geometry:Point}|{type:"LineString";geometry:Point[]}|{type:"Polygon";geometry:Point[][]});
export type PilotSurvey={
  schema:1;coverage:string;capturedAt:string;overtureRelease:string|null;bbox:[number,number,number,number];
  counts:Record<string,number>;places:PilotPlace[];details:Detail[];
  entrances:{id:string;point:Point;type:string;level:string|null;sources:DataSource[]}[];
  buildings:{key:string;material:string|null;roof:string|null;roofHeight:string|null;roofAngle:string|null;roofOrientation?:string|null;levels:string|null;sources:DataSource[]}[];
};
const assetRoot=(process.env.NEXT_PUBLIC_ASSET_URL||"").replace(/\/$/,"");
let surveying:Promise<PilotSurvey>|undefined;
export function loadPilot(){
  return surveying??=fetch(`${assetRoot}/pilot/survey.json`).then(async response=>{
    if(!response.ok)throw Error("Pilot survey unavailable");
    const survey=await response.json() as PilotSurvey;
    if(survey.schema!==1||!Array.isArray(survey.details)||!Array.isArray(survey.places))throw Error("Invalid pilot survey");
    return survey;
  }).catch(error=>{surveying=undefined;throw error;});
}

export function matchingBusinesses(places:PilotPlace[],query:string){
  const needle=query.toLocaleLowerCase().trim();
  if(!needle)return [];
  return places.filter(place=>[place.name,place.category.replaceAll("_"," "),...Object.values(place.names??{})]
    .some(text=>text?.toLocaleLowerCase().includes(needle)));
}

export type BusinessDirectory={schema:1;capturedAt:string;bbox:PilotSurvey["bbox"];places:PilotPlace[]};
export type PlaceCoverage=Pick<BusinessDirectory,"capturedAt"|"bbox"|"places">;
let directoryRequest:Promise<BusinessDirectory>|undefined;
export function loadBusinessDirectory(){
  return directoryRequest??=fetch(`${assetRoot}/v4/businesses.json`).then(async response=>{
    if(!response.ok)throw Error("Business directory unavailable");
    const directory=await response.json() as BusinessDirectory;
    if(directory.schema!==1||!Array.isArray(directory.places))throw Error("Invalid business directory");
    return {...directory,places:directory.places.map(place=>({...place,evidence:"directory",building:null,floor:null,facade:null}))} as BusinessDirectory;
  }).catch(error=>{directoryRequest=undefined;throw error;});
}

export type PilotCorrection={coordinate:Point; note:string; evidence?:string; kind:"Location"|"Entrance"|"Facade"; recordedAt:string};
type Corrections=Record<string,PilotCorrection>;
const correctionKey="surat-pilot-corrections-v1";

export function readCorrections():Corrections{
  try{
    const value=JSON.parse(localStorage.getItem(correctionKey)||"{}");
    if(!value||typeof value!=="object"||Array.isArray(value))return {};
    const observations=Object.entries(value as Record<string,Partial<PilotCorrection>|null>).filter(([id,entry])=>
      /^(osm|overture):/.test(id)&&entry&&Array.isArray(entry.coordinate)&&entry.coordinate.length===2&&entry.coordinate.every(Number.isFinite)&&
      typeof entry.note==="string"&&(entry.evidence===undefined||typeof entry.evidence==="string")&&["Location","Entrance","Facade"].includes(entry.kind??"")&&typeof entry.recordedAt==="string");
    return Object.fromEntries(observations) as Corrections;
  }catch{return {};}
}

export function validCorrection(bounds:PilotSurvey["bbox"],[longitude,latitude]:Point){
  return Number.isFinite(longitude)&&Number.isFinite(latitude)
    &&longitude>=bounds[0]&&longitude<=bounds[2]&&latitude>=bounds[1]&&latitude<=bounds[3];
}

export function saveCorrection(survey:PlaceCoverage,id:string,correction:PilotCorrection){
  if(!survey.places.some(place=>place.id===id)||!validCorrection(survey.bbox,correction.coordinate)||!correction.note.trim())return false;
  const next={...readCorrections(),[id]:correction};
  try{localStorage.setItem(correctionKey,JSON.stringify(next));return true;}catch{return false;}
}

export function correctedDestination(city:City,survey:PlaceCoverage,place:PilotPlace,correction?:PilotCorrection):Landmark{
  if(correction&&(correction.kind==="Location"||correction.kind==="Entrance")&&validCorrection(survey.bbox,correction.coordinate)){
    return {...place,point:toWorld(correction.coordinate,city)};
  }
  return place;
}
