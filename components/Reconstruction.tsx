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

type Model={
  id:string;type:"glb"|"points"|"tiles"|"splat";url:string;collision:string|null;footprints:string[];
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
    let collisionMesh:{vertices:number[];indices:number[]}|undefined;
    optical.current=false;container.visible=false;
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
    if(model.collision)void fetch(`${root}/${model.collision}`,{signal:request.signal}).then(async response=>{
      if(!response.ok)throw Error("Capture collider unavailable");
      const mesh=await response.json() as {vertices:number[];indices:number[]};
      if(cancelled)return;
      if(!Array.isArray(mesh.vertices)||!Array.isArray(mesh.indices)||mesh.indices.length>36_000)throw Error("Invalid capture collider");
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
        const gltf=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
        mount(gltf.scene);
      }else if(model.type==="points"){
        const geometry=await new PLYLoader().loadAsync(url);
        if(geometry.getAttribute("position").count>2_000_000){geometry.dispose();return;}
        mount(new T.Points(geometry,new T.PointsMaterial({size:.07,vertexColors:geometry.hasAttribute("color"),color:"#b8c6bf"})));
      }else if(model.type==="tiles"){
        const {TilesRenderer}=await import("3d-tiles-renderer");
        if(cancelled)return;
        const renderer=new TilesRenderer(url);
        renderer.manager.addHandler(/\.gl(?:b|tf)$/i,new GLTFLoader(renderer.manager).setMeshoptDecoder(MeshoptDecoder));
        renderer.setCamera(camera);renderer.errorTarget=12;
        renderer.lruCache.maxSize=52;renderer.lruCache.maxBytesSize=85*1024*1024;
        renderer.addEventListener("load-model",loaded);
        container.visible=true;container.add(renderer.group);tiles.current=renderer;
        cleanupOptics=()=>{
          tiles.current=null;renderer.removeEventListener("load-model",loaded);
          container.remove(renderer.group);renderer.dispose();
        };
      }else{
        const {SparkRenderer,SplatMesh}=await import("@sparkjsdev/spark");
        if(cancelled)return;
        const spark=new SparkRenderer({renderer:gl,maxStdDev:Math.sqrt(5)});
        const splat=new SplatMesh({url,raycastable:false});
        container.visible=true;scene.add(spark);container.add(splat);
        cleanupOptics=()=>{container.remove(splat);scene.remove(spark);splat.dispose();spark.dispose();};
        await splat.initialized;
        loaded();
      }
    }
    void open().catch(()=>{});
    return ()=>{
      cancelled=true;request.abort();cleanupOptics?.();cleanupCollider?.();
      if(published){
        useGame.setState(s=>{const next={...s.captureFootprints};delete next[model.id];return {captureFootprints:next};});
      }
    };
  },[camera,gl,loader,model,rapier,scene,world]);
  return <group ref={parent} position={model.transform.translation} rotation-y={model.transform.yaw} scale={model.transform.scale}/>;
}

export function ReconstructedStreets({loader}:{loader:ChunkLoader}){
  const mode=useGame(s=>s.realLife),quality=useGame(s=>s.quality);
  const cell=useGame(s=>`${Math.floor(s.point[0]/48)}_${Math.floor(s.point[1]/48)}`);
  const [data,setData]=useState<Catalogue>();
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
  return <>{data.assets.filter(item=>Math.hypot(item.center[0]-x,item.center[1]-z)<155&&
    (item.type!=="splat"||quality==="High"||quality==="Ultra")).sort((a,b)=>
    Math.hypot(a.center[0]-x,a.center[1]-z)-Math.hypot(b.center[0]-x,b.center[1]-z)).slice(0,max)
    .map(model=><MountedCapture key={model.id} model={model} loader={loader}/>)}</>;
}
