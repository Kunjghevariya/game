import { dataRoot, type Point } from "./geo";
import { loadNetwork } from "./navigation";

type Waiting= {resolve:(r:Point[]|null)=>void; reject:()=>void};
let worker:Worker|undefined, serial=0;
const jobs=new Map<number,Waiting>();

function connection(){
  if(worker)return worker;
  const process=new Worker(new URL("./route.worker.ts",import.meta.url),{type:"module",name:"Surat routing"});
  process.onmessage=(event:MessageEvent<{id:number;route:Point[]|null;failed?:boolean}>)=>{
    const {id,route,failed}=event.data,job=jobs.get(id);
    jobs.delete(id);
    if(failed)job?.reject();
    else job?.resolve(route);
  };
  process.onerror=()=>{
    for(const job of jobs.values())job.reject();
    jobs.clear();
    process.terminate();
    if(worker===process)worker=undefined;
  };
  worker=process;
  return process;
}

export async function routeTo(start:Point,destination:Point,elevation?:number){
  if(typeof Worker!=="undefined"){
    try{
      const process=connection(),id=++serial;
      return await new Promise<Point[]|null>((resolve,reject)=>{
        const timer=setTimeout(()=>{jobs.delete(id);reject(Error("GPS worker timed out"));},12_000);
        jobs.set(id,{resolve:route=>{clearTimeout(timer);resolve(route);},reject:()=>{clearTimeout(timer);reject(Error("GPS worker unavailable"));}});
        process.postMessage({id,start,destination,elevation,url:new URL(`${dataRoot}/roads.json`,window.location.href).href});
      });
    }catch{/* Keep GPS available if a deployment blocks workers. */}
  }
  return (await loadNetwork()).route(start,destination,elevation);
}
