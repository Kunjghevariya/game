"use client";

import {useEffect,useRef,useState} from "react";
import {useFrame,useThree} from "@react-three/fiber";
import {useRapier} from "@react-three/rapier";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {MeshoptDecoder} from "three/addons/libs/meshopt_decoder.module.js";
import {PLYLoader} from "three/addons/loaders/PLYLoader.js";
import type {TilesRenderer} from "3d-tiles-renderer";
import type {ChunkLoader} from "@/game/chunks";
import {useGame} from "@/game/store";
import type {DataSource} from "@/game/pilot";
import type {Point} from "@/game/geo";
import {opticalOverlap,validAssetPath,validCollider} from "@/game/reconstruction.mjs";

type Model={
  id:string;type:"glb"|"points"|"tiles"|"splat";url:string;collision:string|null;footprints:string[];
  bytes?:number; opticalBounds?:number[]; evidence?:{class:string;scope?:string};
  center:Point;source:DataSource;transform:{translation:[number,number,number];scale:number;yaw:number};
};
type Catalogue={schema:1;assets:Model[]};
const root=(process.env.NEXT_PUBLIC_ASSET_URL||"").replace(/\/$/,"")+"/pilot/reconstruction";
let catalog:Promise<Catalogue>|undefined;

function disposeObject(root:T.Object3D){
  const dispose=new Set<T.BufferGeometry|T.Material|T.Texture>();
  root.traverse(object=>{
    if(object instanceof T.Mesh||object instanceof T.Points){
      if(object.geometry)dispose.add(object.geometry);
      for(const material of Array.isArray(object.material)?object.material:[object.material]){
        for(const value of Object.values(material))if(value instanceof T.Texture)dispose.add(value);
        dispose.add(material);
      }
    }
  });
  for(const asset of dispose)asset.dispose();
}

function MountedCapture({model,loader}:{model:Model;loader:ChunkLoader}){
  const parent=useRef<T.Group>(null),tiles=useRef<TilesRenderer|null>(null);
  const {gl,scene,camera,size}=useThree();
  const {world,rapier}=useRapier();
  const optical=useRef(false);
  useFrame(()=>{
    if(tiles.current){
      tiles.current.group.updateWorldMatrix(true,false);
      camera.updateMatrixWorld();
      tiles.current.setResolution(camera,size.width,size.height);
      tiles.current.update();
    }
  });
  useEffect(()=>{
    const container=parent.current!;
    const request=new AbortController();
    let cleanupOptics:(()=>void)|undefined;
    let cleanupCollider:(()=>void)|undefined;
    let cancelled=false, published=false;
    let mountedTiles=0;
    let collisionMesh:{vertices:number[];indices:number[]}|undefined;
    optical.current=false;container.visible=false;
    function unpublish(){
      if(!published)return;
      published=false;
      useGame.setState(state=>{
        const next={...state.captureFootprints};
        delete next[model.id];
        return {captureFootprints:next};
      });
      cleanupCollider?.();
      cleanupCollider=undefined;
    }
    function update(){
      if(cancelled||published||!optical.current||(model.collision&&!collisionMesh))return;
      if(collisionMesh){
        const body=world.createCollider(rapier.ColliderDesc.trimesh(new Float32Array(collisionMesh.vertices),new Uint32Array(collisionMesh.indices),
          rapier.TriMeshFlags.FIX_INTERNAL_EDGES).setFriction(.65));
        loader.setSolid(body.handle,true);
        cleanupCollider=()=>{loader.setSolid(body.handle,false);if(body.isValid())world.removeCollider(body,true);};
      }
      published=true;container.visible=true;
      useGame.setState(s=>({captureFootprints:{...s.captureFootprints,[model.id]:model.footprints}}));
    }
    const loaded=()=>{if(!cancelled){optical.current=true;update();}};
    const tileLoaded=()=>{mountedTiles++;loaded();};
    const tileDisposed=()=>{
      mountedTiles=Math.max(0,mountedTiles-1);
      if(mountedTiles===0){optical.current=false;container.visible=false;unpublish();}
    };
    if(model.collision)void fetch(`${root}/${model.collision}`,{signal:request.signal}).then(async response=>{
      if(!response.ok)throw Error("Capture collider unavailable");
      const mesh=await response.json() as {vertices:number[];indices:number[]};
      if(cancelled)return;
      if(!validCollider(mesh))throw Error("Invalid capture collider");
      collisionMesh=mesh;update();
    }).catch(()=>{});
    const url=`${root}/${model.url}`;
    const mount=(model:T.Object3D)=>{
      if(cancelled){disposeObject(model);return;}
      container.add(model);
      cleanupOptics=()=>{container.remove(model);disposeObject(model);};
      loaded();
    };
    async function open(){
      if(model.type==="glb"){
        const file=await fetch(url,{signal:request.signal});
        if(!file.ok)throw Error("Capture mesh unavailable");
        const bytes=await file.arrayBuffer();
        if(bytes.byteLength>34_000_000||cancelled)return;
        const gltf=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes,`${root}/`);
        mount(gltf.scene);
      }else if(model.type==="points"){
        const file=await fetch(url,{signal:request.signal});
        if(!file.ok)throw Error("Point cloud unavailable");
        const bytes=await file.arrayBuffer();
        if(bytes.byteLength>24_000_000||cancelled)return;
        const geometry=new PLYLoader().parse(bytes);
        if(geometry.getAttribute("position").count>2_000_000){geometry.dispose();return;}
        mount(new T.Points(geometry,new T.PointsMaterial({size:.07,vertexColors:geometry.hasAttribute("color"),color:"#b8c6bf"})));
      }else if(model.type==="tiles"){
        const {TilesRenderer}=await import("3d-tiles-renderer");
        if(cancelled)return;
        const renderer=new TilesRenderer(url);
        renderer.manager.addHandler(/\.gl(?:b|tf)$/i,new GLTFLoader(renderer.manager).setMeshoptDecoder(MeshoptDecoder));
        renderer.setCamera(camera);renderer.errorTarget=12;
        renderer.fetchOptions={signal:request.signal};
        renderer.lruCache.maxSize=52;renderer.lruCache.maxBytesSize=85*1024*1024;
        renderer.addEventListener("load-model",tileLoaded);
        renderer.addEventListener("dispose-model",tileDisposed);
        container.add(renderer.group);tiles.current=renderer;
        cleanupOptics=()=>{
          tiles.current=null;
          renderer.removeEventListener("load-model",tileLoaded);
          renderer.removeEventListener("dispose-model",tileDisposed);
          container.remove(renderer.group);renderer.dispose();
        };
      }else{
        const {SparkRenderer,SplatMesh}=await import("@sparkjsdev/spark");
        if(cancelled)return;
        if(model.evidence&&model.evidence.class!=="synthetic"&&model.evidence.scope!=="facade-only")return;
        const spark=new SparkRenderer({renderer:gl,maxStdDev:2,depthTest:true,depthWrite:false});
        spark.renderOrder=10;
        const splat=new SplatMesh({url,raycastable:false});
        scene.add(spark);container.add(splat);
        cleanupOptics=()=>{container.remove(splat);scene.remove(spark);splat.dispose();spark.dispose();};
        await splat.initialized;
        loaded();
      }
    }
    void open().catch(()=>{
      if(cancelled)return;
      cleanupOptics?.();cleanupOptics=undefined;
      unpublish();
    });
    return ()=>{
      cancelled=true;request.abort();cleanupOptics?.();unpublish();
    };
  },[camera,gl,loader,model,rapier,scene,world]);
  return <group ref={parent} position={model.transform.translation} rotation-y={model.transform.yaw} scale={model.transform.scale}/>;
}

export function ReconstructedStreets({loader}:{loader:ChunkLoader}){
  const mode=useGame(s=>s.realLife),quality=useGame(s=>s.quality);
  const cell=useGame(s=>`${Math.floor(s.point[0]/48)}_${Math.floor(s.point[1]/48)}`);
  const [data,setData]=useState<Catalogue>();
  const selected=useRef(new Set<string>());
  useEffect(()=>{
    if(!mode)return;
    let active=true;
    catalog??=fetch(`${root}/manifest.json`).then(async r=>{
      if(!r.ok)throw new Error("No reconstruction catalogue");
      const valid=await r.json() as Catalogue;
      if(valid.schema!==1||!Array.isArray(valid.assets))throw new Error("Invalid reconstruction catalogue");
      return valid;
    }).catch(error=>{catalog=undefined;throw error;});
    void catalog.then(value=>{if(active)setData(value);}).catch(()=>{});
    return ()=>{active=false;};
  },[mode]);
  if(!mode||!data?.assets.length)return null;
  const [x,z]=cell.split("_").map(v=>(Number(v)+.5)*48);
  const max=quality==="Low"?0:quality==="Ultra"?3:quality==="High"?2:1;
  if(!max)return null;
  const within=(model:Model)=>Math.hypot(model.center[0]-x,model.center[1]-z);
  const candidates=data.assets.filter(item=>item&&/^[a-z0-9-]{2,50}$/.test(item.id)&&["glb","points","tiles","splat"].includes(item.type)&&
    validAssetPath(item.url)&&(!item.collision||validAssetPath(item.collision))&&Array.isArray(item.footprints)&&
    item.footprints.every(id=>typeof id==="string")&&(!item.footprints.length||item.collision)&&
    Array.isArray(item.center)&&item.center.length===2&&item.center.every(Number.isFinite)&&
    Array.isArray(item.transform?.translation)&&item.transform.translation.length===3&&item.transform.translation.every(Number.isFinite)&&
    Number.isFinite(item.transform.yaw)&&item.transform.scale>0&&item.transform.scale<=100&&
    within(item)<(selected.current.has(item.id)?180:142)&&(item.type!=="splat"||quality==="High"||quality==="Ultra"))
    .sort((a,b)=>(within(a)-(selected.current.has(a.id)?20:0))-(within(b)-(selected.current.has(b.id)?20:0)));
  const visible:Model[]=[], claimed=new Set<string>();
  let bytes=0;
  for(const item of candidates){
    if(visible.length>=max)break;
    const size=item.bytes??0;
    if(!Number.isFinite(size)||size<0||bytes+size>142_000_000||visible.some(model=>model.id===item.id)||item.footprints.some(id=>claimed.has(id))||
      (item.opticalBounds&&visible.some(model=>model.opticalBounds&&opticalOverlap(item.opticalBounds,model.opticalBounds))))continue;
    bytes+=size;
    visible.push(item);
    for(const id of item.footprints)claimed.add(id);
  }
  selected.current=new Set(visible.map(item=>item.id));
  return <>{visible.map(model=><MountedCapture key={model.id} model={model} loader={loader}/>)}</>;
}
