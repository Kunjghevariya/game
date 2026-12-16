import { buildingKey, fetchArchitecture, hasArchitecture, sanitizeArchitecture } from "./architecture";
import { sweptSectors } from "./collision";
import { chunkAt, dataRoot, insidePolygon, type Chunk, type City } from "./geo";

type CacheEntry = { promise: Promise<Chunk>; chunk?: Chunk };
export class ChunkLoader {
  private cache = new Map<string, CacheEntry>();
  private known: Set<string>;
  private physical=new Set<string>();
  private solids=new Set<number>();
  constructor(private city: City) { this.known=new Set(city.chunks); }
  load(id: string): Promise<Chunk> {
    const existing=this.cache.get(id);
    if(existing) {
      this.cache.delete(id);
      this.cache.set(id,existing);
      return existing.promise;
    }
    const sourceArchitecture=hasArchitecture(this.city.revision,id)?fetchArchitecture(this.city.revision,id):null;
    const entry: CacheEntry={promise: fetch(`${dataRoot}/chunks/${id}.json`).then(response=>{
      if(!response.ok)throw Error(`Could not load city sector ${id}`);
      return response.json() as Promise<Chunk>;
    }).then(async chunk=>{
      if(sourceArchitecture){
        const raw=await sourceArchitecture;
        const architecture=sanitizeArchitecture(raw,new Set(chunk.b.map(buildingKey)),this.city.revision,id);
        if(Object.keys(architecture).length)chunk={...chunk,architecture};
      }
      entry.chunk=chunk;
      return chunk;
    }).catch(error=>{
      if(this.cache.get(id)===entry)this.cache.delete(id);
      throw error;
    })};
    this.cache.set(id,entry);
    while(this.cache.size>94){
      const oldest=this.cache.keys().next();
      if(oldest.done)break;
      this.cache.delete(oldest.value);
    }
    return entry.promise;
  }
  nearby(x: number, z: number, radius: number) {
    const cx=Math.floor(x/this.city.chunkSize), cz=Math.floor(z/this.city.chunkSize);
    const ids = [];
    for(let i=-radius;i<=radius;i++)for(let j=-radius;j<=radius;j++) {
      const id=`${cx+i}_${cz+j}`;
      if(this.known.has(id)) ids.push(id);
    }
    return ids.sort((a,b)=>this.distance(a,x,z)-this.distance(b,x,z));
  }
  distance(id: string,x: number,z: number) {
    const [cx,cz]=id.split("_").map(Number), s=this.city.chunkSize;
    return Math.hypot((cx+.5)*s-x,(cz+.5)*s-z);
  }
  setSolid(handle:number,ready:boolean){
    if(ready)this.solids.add(handle);
    else this.solids.delete(handle);
  }
  isSolid(handle:number){return this.solids.has(handle);}
  setPhysical(id:string,ready:boolean) {
    if(ready)this.physical.add(id);
    else this.physical.delete(id);
  }
  canTravel(start:[number,number],end:[number,number],margin:number) {
    return sweptSectors(start,end,margin,this.city.chunkSize).every(id=>this.physical.has(id));
  }
  solidAt(x:number,y:number,z:number) {
    return this.nearby(x,z,1).some(id=>this.cache.get(id)?.chunk?.b.some(([height,,rings])=>
      y<Math.max(2.8,height)&&insidePolygon(x,z,rings)));
  }
  here(x: number,z: number) { return this.cache.get(chunkAt(x,z,this.city.chunkSize))?.chunk; }
  loadedNearby(x:number,z:number){
    return this.nearby(x,z,1).flatMap(id=>this.cache.get(id)?.chunk??[]);
  }
  waterDistance(x:number,z:number,limit=90){
    let nearest=limit;
    for(const id of this.nearby(x,z,1))for(const polygon of this.cache.get(id)?.chunk?.w??[]){
      if(insidePolygon(x,z,polygon))return 0;
      for(const ring of polygon)for(let i=1;i<ring.length;i++){
        const [ax,az]=ring[i-1], [bx,bz]=ring[i], dx=bx-ax,dz=bz-az;
        const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1)));
        nearest=Math.min(nearest,Math.hypot(x-ax-dx*t,z-az-dz*t));
      }
    }
    return nearest;
  }
  wet(x: number,z: number) { return this.here(x,z)?.w.some(polygon=>insidePolygon(x,z,polygon)) ?? false; }
}
