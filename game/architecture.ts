import manifest from "@/public/v6/manifest.json";
import type {Building} from "./geo";

export type ArchitectureRecord={
  facadeColor?:string;facadeMaterial?:string;roofColor?:string;roofMaterial?:string;
  roofShape?:string;floors?:number;
};
export type ArchitectureMap=Record<string,ArchitectureRecord>;
const colorPattern=/^#[0-9a-f]{6}$/i;
const materials=new Set(["plaster","brick","concrete","stone","metal","metal_plates","glass","wood","asphalt","roof_tiles","tile","tiles","slate","gravel","tar_paper","eternit","copper","aluminium","steel"]);
const shapes=new Set(["flat","gabled","hipped","half_hipped","skillion","pyramidal","mansard","gambrel","dome","round","sawtooth","saltbox","onion","spherical"]);
const sectors=new Set(manifest.sectors);
export const buildingKey=(building:Building)=>`${building[1]}:${building[2][0][0].join(",")}`;

export function sanitizeArchitecture(raw:unknown,allowed:ReadonlySet<string>,revision:string,id:string):ArchitectureMap{
  if(!raw||typeof raw!=="object")return {};
  const data=raw as {schema?:number;cityRevision?:string;sector?:string;buildings?:unknown};
  if(data.schema!==1||data.cityRevision!==revision||data.sector!==id||
    !data.buildings||typeof data.buildings!=="object"||Array.isArray(data.buildings))return {};
  const output:ArchitectureMap=Object.create(null);
  for(const [key,value] of Object.entries(data.buildings)){
    if(!allowed.has(key)||!value||typeof value!=="object")continue;
    const p=value as Record<string,unknown>,entry:ArchitectureRecord={};
    for(const field of ["facadeColor","roofColor"] as const)
      if(typeof p[field]==="string"&&colorPattern.test(p[field]))entry[field]=p[field];
    for(const field of ["facadeMaterial","roofMaterial"] as const)
      if(typeof p[field]==="string"&&materials.has(p[field]))entry[field]=p[field];
    if(typeof p.roofShape==="string"&&shapes.has(p.roofShape))entry.roofShape=p.roofShape;
    if(typeof p.floors==="number"&&Number.isInteger(p.floors)&&p.floors>=1&&p.floors<=150)entry.floors=p.floors;
    if(Object.keys(entry).length)output[key]=entry;
  }
  return output;
}
export function hasArchitecture(revision:string,id:string){
  return revision===manifest.cityRevision&&sectors.has(id);
}
export async function fetchArchitecture(revision:string,id:string):Promise<unknown>{
  if(!hasArchitecture(revision,id))return null;
  try{
    const response=await fetch(`/v6/architecture/${id}.json`,{signal:AbortSignal.timeout(1800)});
    return response.ok?await response.json():null;
  }catch{return null;}
}
// Dedicated neutral-textured atlas tiles; original 0..7 styles remain intact.
export function facadeTile(record:ArchitectureRecord|undefined,fallback:number){
  if(!record||(!record.facadeColor&&!record.facadeMaterial&&!record.floors))return fallback;
  switch(record.facadeMaterial){
    case "brick":return 9;
    case "glass":return 12;
    case "concrete":case "stone":return 10;
    case "metal":case "metal_plates":case "aluminium":case "steel":return 11;
    default:return 8;
  }
}
export function facadeFloorSpan(height:number,floors:number|undefined,fallback=3.15){
  if(!floors||!Number.isInteger(floors))return fallback;
  const span=height/floors;
  // Conflicting height/floor data stays observational; do not stretch windows unrealistically.
  return span>=1.8&&span<=6.5?span:fallback;
}
export function recordedRoofTint(record:ArchitectureRecord|undefined):string|undefined{
  if(record?.roofColor)return record.roofColor;
  // Material informs an approximate neutral render color, not an observed actual color.
  switch(record?.roofMaterial){
    case "metal":case "metal_plates":case "aluminium":case "steel":return "#a4acb2";
    case "concrete":return "#9a9892";
    case "tar_paper":return "#595958";
    case "roof_tiles":case "tile":case "tiles":return "#9d715c";
    default:return undefined;
  }
}
