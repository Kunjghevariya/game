import {readFile, writeFile} from "node:fs/promises";
import {distanceMeters, summarizeImagery} from "../game/imagery-coverage.mjs";

const read=async path=>JSON.parse(await readFile(path,"utf8"));
const input=process.argv[2]??".captures/mapillary-v5-coverage.json";
const reviews=await read(process.argv[3]??"docs/real-world-v5/mapillary-review.json");
const {observedAt,bounds,mapillary}=await read(input);
if(!mapillary?.positions&&mapillary?.summary?.imageCount>0)throw Error("Use --include-positions when collecting provider metadata for coverage.");
const positions=mapillary.positions??[];
const [city,corridor,directory,reconstruction,signage,audio]=await Promise.all([
  read("public/data/city.json"),read("public/v4/corridor.json"),read("public/v4/businesses.json"),
  read("public/pilot/reconstruction/manifest.json"),read("public/v4/storefronts/manifest.json"),read("public/v4/audio/manifest.json"),
]);
const citywide=bounds.length===4&&bounds.every((value,i)=>value===city.bbox[i]);
if(!citywide)throw Error("The public city coverage snapshot requires the entire bundled Surat extract.");
const result=positions.length||mapillary.status==="complete"?summarizeImagery(positions,reviews):null;
const usable=image=>reviews[image.id]?.usable===true;
const sequences=(result?.continuity??[]).map(sequence=>{
  const images=positions.filter(image=>image.sequence===sequence.id).sort((a,b)=>(a.date??"9999").localeCompare(b.date??"9999"));
  const finalDated=images.findLast(image=>image.date);
  let furthestFromStart=0;
  for(const image of images)furthestFromStart=Math.max(furthestFromStart,distanceMeters(images[0].point,image.point));
  return {...sequence,location:images[0].point,earliest:images[0].date,latest:finalDated.date,
    maxDistanceFromStartMeters:Number(furthestFromStart.toFixed(3)),facadeFrames:images.filter(image=>reviews[image.id]?.facadeVisible===true).length,
    usableFrames:images.filter(usable).length,images:images.map(image=>({id:image.id,creator:reviews[image.id]?.creator??null,
      review:reviews[image.id]?.evidence??null}))};
}).sort((a,b)=>b.usableFrames-a.usableFrames||b.facadeFrames-a.facadeFrames||b.longestMeters-a.longestMeters||b.latest.localeCompare(a.latest));
const {buildings,roads,elevated,mappedHeights,overtureHeights,gloBfpHeights}=city.stats;
const sourcedHeight=mappedHeights+overtureHeights+gloBfpHeights;
const surveyed=reconstruction.assets.filter(asset=>asset.evidence?.class==="surveyed-reconstruction"&&asset.evidence.checkpoint);
const photoAssets=reconstruction.assets.filter(asset=>asset.evidence?.class==="photo-verified-facade");
const totalFootprints=assets=>new Set(assets.flatMap(asset=>asset.footprints)).size;
const measure=(count,total)=>({count,total,percent:total?Number((count/total*100).toFixed(4)):null});
const nanpuraImages=positions.filter(({point:[lon,lat]})=>lon>=corridor.bbox[0]&&lon<=corridor.bbox[2]&&lat>=corridor.bbox[1]&&lat<=corridor.bbox[3]);
const snapshot={schema:1,cityRevision:city.revision,observedAt,bounds,
  metrics:{buildingFootprints:measure(buildings,buildings),sourceBackedHeights:measure(sourcedHeight,buildings),
    estimatedHeights:measure(buildings-sourcedHeight,buildings),surveyedFootprints:measure(totalFootprints(surveyed),buildings),
    photographedFootprints:measure(totalFootprints(photoAssets),buildings),verifiedStorefronts:measure(signage.storefronts.length,directory.places.length),
    geographicallySourcedRoads:measure(roads,roads),inferredElevatedRoads:measure(elevated,roads),unverifiedRoadElevations:measure(roads,roads),
    cellsWithFrames:mapillary.status==="complete"?measure(mapillary.cells.filter(cell=>cell.count>0).length,mapillary.requestedCells):null,
    cellsWithoutFrames:mapillary.status==="complete"?measure(mapillary.cells.filter(cell=>cell.count===0).length,mapillary.requestedCells):null},
  usableFacadeFrames:positions.filter(usable).length,recordedAssets:audio.recordings.length,
  imagery:{provider:"Mapillary",license:"CC BY-SA",status:mapillary.status,requestedCells:mapillary.requestedCells,
    cells:mapillary.cells,summary:result?{...result,continuity:sequences}:null,
    nanpura:{id:corridor.id,bbox:corridor.bbox,lengthMeters:corridor.metres,
      images:mapillary.status==="complete"?nanpuraImages.length:null,ready:surveyed.some(asset=>asset.id===corridor.id)}},
};
await writeFile("public/v5/coverage.json",`${JSON.stringify(snapshot,null,2)}\n`);
console.log(`Published ${positions.length} frame observations and ${sequences.length} ranked sequences in public/v5/coverage.json.`);
