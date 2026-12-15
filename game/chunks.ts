import { chunkAt, dataRoot, insidePolygon, type Chunk, type City } from "./geo";

type CacheEntry = { promise: Promise<Chunk>; chunk?: Chunk };
export class ChunkLoader {
  private cache = new Map<string, CacheEntry>();
  private known: Set<string>;
  constructor(private city: City) { this.known=new Set(city.chunks); }
  load(id: string): Promise<Chunk> {
    const existing=this.cache.get(id);
    if(existing) {
      this.cache.delete(id);
      this.cache.set(id,existing);
      return existing.promise;
    }
    const entry: CacheEntry={promise: fetch(`${dataRoot}/chunks/${id}.json`).then(response=>{
      if(!response.ok)throw Error(`Could not load city sector ${id}`);
      return response.json() as Promise<Chunk>;
    }).then(chunk=>{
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
  here(x: number,z: number) { return this.cache.get(chunkAt(x,z,this.city.chunkSize))?.chunk; }
  wet(x: number,z: number) { return this.here(x,z)?.w.some(polygon=>insidePolygon(x,z,polygon)) ?? false; }
}
