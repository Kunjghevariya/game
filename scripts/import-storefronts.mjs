import {createHash} from "node:crypto";
import {mkdir,readFile,realpath,rename,stat,writeFile} from "node:fs/promises";
import {dirname,resolve,sep} from "node:path";
import sharp from "sharp";
import {validAssetPath} from "../game/reconstruction.mjs";

const project=process.argv[2];
if(!project)throw new Error("Usage: node scripts/import-storefronts.mjs storefronts.json [--dry-run]");
const output=process.env.SURAT_STOREFRONTS_OUT??"public/v4/storefronts";
const root=await realpath(dirname(project));
const {storefronts}=JSON.parse(await readFile(project,"utf8"));
if(!Array.isArray(storefronts)||storefronts.length>250)throw new Error("Provide up to 250 approved storefront crops");
const [city,pilot,directory]=await Promise.all(["data/city.json","pilot/survey.json","v4/businesses.json"].map(file=>readFile(`public/${file}`,"utf8").then(JSON.parse)));
const places=new Map([...directory.places,...pilot.places].map(item=>[item.id,item]));
const keys=new Set(city.chunks),sectors=new Map(),seen=new Set(),ready=[];
const world=([lon,lat])=>[(lon-city.origin[0])*city.scale[0],(city.origin[1]-lat)*city.scale[1]];
const allowed=new Set(["owned-with-permission","CC0-1.0","CC-BY-4.0","CC-BY-SA-4.0"]);

async function footprintNear(key,x,z){
  const col=Math.floor(x/city.chunkSize), row=Math.floor(z/city.chunkSize);
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
    const id=`${col+i}_${row+j}`;
    if(!keys.has(id))continue;
    if(!sectors.has(id))sectors.set(id,JSON.parse(await readFile(`public/data/chunks/${id}.json`,"utf8")));
    const hit=sectors.get(id).b.find(([,seed,rings])=>`${seed}:${rings[0][0].join(",")}`===key);
    if(hit)return hit;
  }
  return null;
}

for(const item of storefronts){
  const {placeId,footprint,coordinate,height,width,signHeight,file,source}=item;
  const place=places.get(placeId);
  if(!place||seen.has(placeId)||!footprint||!validAssetPath(file)||!source||!allowed.has(source.licence)||!source.author?.trim()||!source.reference?.trim()||
    !source.reviewedBy?.trim()||!/^\d{4}-\d{2}-\d{2}$/.test(source.capturedAt??"")||source.permissionConfirmed!==true||source.privacyReviewed!==true){
    throw new Error("Every sign needs a unique mapped listing, a footprint and reviewed imagery rights");
  }
  if(!Array.isArray(coordinate)||coordinate.length!==2||![...coordinate,height,width,signHeight].every(Number.isFinite)||
    height<.6||height>9||width<.15||width>7||signHeight<.08||signHeight>3)throw new Error("Provide measured sign position and plausible dimensions");
  seen.add(placeId);
  const [x,z]=world(coordinate);
  if(Math.hypot(x-place.point[0],z-place.point[1])>75)throw new Error("Measured sign is outside the business location review radius");
  const building=await footprintNear(footprint,x,z);
  if(!building||height+signHeight*.5>building[0]+.5)throw new Error("Sign is outside its surveyed mapped building");
  const ring=building[2][0];
  const area=ring.slice(1).reduce((total,p,i)=>total+ring[i][0]*p[1]-p[0]*ring[i][1],0);
  let face;
  for(let i=1;i<ring.length;i++){
    const [a,b]=ring[i-1], [c,d]=ring[i],dx=c-a,dz=d-b,length=Math.hypot(dx,dz);
    if(length<width)continue;
    const t=((x-a)*dx+(z-b)*dz)/length**2;
    if(t*length<width*.5||(1-t)*length<width*.5)continue;
    const point=[a+t*dx,b+t*dz],distance=Math.hypot(x-point[0],z-point[1]);
    if(!face||distance<face.distance)face={point,distance,yaw:Math.atan2(Math.sign(area)*dz,-Math.sign(area)*dx)};
  }
  if(!face||face.distance>.55)throw new Error("Sign must align with a measured outer facade segment");
  if(ready.some(other=>other.entry.footprint===footprint&&Math.abs(other.entry.height-height)<.5*(other.entry.signHeight+signHeight)&&
    Math.hypot(other.entry.point[0]-face.point[0],other.entry.point[1]-face.point[1])<.45*(other.entry.width+width)))throw new Error("Overlapping signs on a facade");
  const absolute=await realpath(resolve(root,file));
  if(!absolute.startsWith(root+sep))throw new Error("Photo crop escaped its capture folder");
  const input=await stat(absolute);
  if(!input.isFile()||input.size>15_000_000)throw new Error("Source crop exceeds 15 MB");
  const photo=sharp(absolute,{limitInputPixels:20_000_000});
  const {format}=await photo.metadata();
  if(!["jpeg","png","webp"].includes(format))throw new Error("Use a reviewed JPEG, PNG or WebP crop");
  const pixels=await photo.autoOrient().resize({width:1024,height:512,fit:"inside",withoutEnlargement:true}).webp({quality:90}).toBuffer();
  const image=createHash("sha256").update(pixels).digest("hex").slice(0,32)+".webp";
  ready.push({pixels,entry:{placeId,footprint,coordinate,point:face.point,yaw:face.yaw,height,width,signHeight,image,
    source:{author:source.author,licence:source.licence,reference:source.reference,capturedAt:source.capturedAt,reviewedBy:source.reviewedBy}}});
}
if(!process.argv.includes("--dry-run")){
  await mkdir(output,{recursive:true});
  for(const item of ready)await writeFile(resolve(output,item.entry.image),item.pixels);
  const temp=resolve(output,`.manifest-${process.pid}.json`);
  await writeFile(temp,JSON.stringify({schema:1,storefronts:ready.map(item=>item.entry)},null,2)+"\n");
  await rename(temp,resolve(output,"manifest.json"));
}
console.log(`Validated ${ready.length} photo-verified storefronts.`);
