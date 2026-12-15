export const cityRegions={
  current:[72.774,21.153,72.869,21.232],
  prototype:[72.802,21.179,72.834,21.204],
  vesu:[72.759,21.128,72.807,21.167],
  "dumas-road":[72.695,21.079,72.823,21.188],
  "diamond-bourse":[72.775,21.093,72.82,21.125],
  "municipal-envelope":[72.685,21.055,73.016,21.331],
};

export function resolveRegion(args){
  const value=(name)=>args.find(arg=>arg.startsWith(`--${name}=`))?.slice(name.length+3);
  const region=value("region")??(args.includes("--prototype")?"prototype":"current");
  if(!Object.hasOwn(cityRegions,region))throw Error(`Unknown Surat region: ${region}`);
  const bboxInput=value("bbox");
  const bbox=bboxInput?bboxInput.split(",").map(Number):[...cityRegions[region]];
  if(bbox.length!==4||!bbox.every(Number.isFinite)||bbox[0]>=bbox[2]||bbox[1]>=bbox[3]||
     bbox[0]<-180||bbox[2]>180||bbox[1]<-85||bbox[3]>85)throw Error("Provide WGS84 bbox coordinates west,south,east,north");
  if(bboxInput&&!value("out"))throw Error("Supply --out=PATH for a custom box");
  const output=value("out")??(region==="current"||region==="prototype"?"public/data":`.gis/regions/${region}`);
  const spawnDefault=!bboxInput&&["current","prototype","municipal-envelope"].includes(region)?[72.8101,21.1883]:[(bbox[0]+bbox[2])/2,(bbox[1]+bbox[3])/2];
  const alternative=value("spawn");
  const spawn=alternative?alternative.split(",").map(Number):spawnDefault;
  if(spawn.length!==2||!spawn.every(Number.isFinite)||spawn[0]<bbox[0]||spawn[0]>bbox[2]||spawn[1]<bbox[1]||spawn[1]>bbox[3]) throw Error("Spawn must be longitude,latitude inside the bounding box");
  return {region,bbox,output,spawn,prototype:region==="prototype",dryRun:args.includes("--dry-run")};
}
