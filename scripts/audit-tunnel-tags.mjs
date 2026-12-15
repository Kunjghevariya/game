import {open,readFile,writeFile} from "node:fs/promises";
import {PMTiles} from "pmtiles";
import {VectorTile} from "@mapbox/vector-tile";
import {PbfReader} from "pbf";
const city=JSON.parse(await readFile("public/data/city.json","utf8"));
const file=await open("public/data/surat.pmtiles","r");
const [west,south,east,north]=city.bbox,zoom=14;
const x=lon=>Math.floor((lon+180)/360*2**zoom);
const y=lat=>Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*2**zoom);
const archive=new PMTiles({getKey:()=>"surat-local",async getBytes(offset,length){
  const buffer=Buffer.alloc(length);
  const {bytesRead}=await file.read(buffer,0,length,offset);
  return {data:buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+bytesRead)};
}});
const byClass={}, clips=[];
let tiles=0;
try{
  for(let i=x(west);i<=x(east);i++)for(let j=y(north);j<=y(south);j++){
    const tile=await archive.getZxy(zoom,i,j);
    if(!tile)continue;
    tiles++;
    const layer=new VectorTile(new PbfReader(new Uint8Array(tile.data))).layers.transportation;
    for(let k=0;layer&&k<layer.length;k++){
      const feature=layer.feature(k);
      if(feature.properties.brunnel!=="tunnel")continue;
      const geometry=feature.toGeoJSON(i,j,zoom).geometry;
      const lines=geometry.type==="LineString"?[geometry.coordinates]:geometry.type==="MultiLineString"?geometry.coordinates:[];
      if(!lines.some(line=>line.some(([lon,lat])=>lon>=west&&lon<=east&&lat>=south&&lat<=north)))continue;
      const kind=feature.properties.class??"unknown";
      byClass[kind]=(byClass[kind]??0)+1;
      clips.push({class:kind,sourceTile:[i,j],geometry});
    }
  }
}finally{await file.close();}
await writeFile("docs/photorealistic-v4/tunnel-tags.json",JSON.stringify({zoom,tiles,bounds:city.bbox,byClass,tileFeatures:clips.length,clips},null,2)+"\n");
console.log({tiles,byClass,tileFeatures:clips.length});
