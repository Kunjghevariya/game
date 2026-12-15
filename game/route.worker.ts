import type {Point, Road} from "./geo";
import { RoadNetwork } from "./navigation";

type RouteJob={id:number; start:Point; destination:Point; url:string};
let source="", network:Promise<RoadNetwork>|undefined;
self.onmessage=async(event:MessageEvent<RouteJob>)=>{
  const {id,start,destination,url}=event.data;
  if(source!==url){source=url;network=undefined;}
  try{
    network??=fetch(url).then(response=>{
      if(!response.ok)throw Error("Road graph unavailable");
      return response.json() as Promise<Road[]>;
    }).then(roads=>new RoadNetwork(roads));
    const roadGraph=await network;
    self.postMessage({id,route:roadGraph.route(start,destination)});
  }catch{
    network=undefined;
    self.postMessage({id,failed:true});
  }
};
