"use client";

import { ACESFilmicToneMapping, PCFShadowMap } from "three";
import { Canvas } from "@react-three/fiber";
import { Physics } from "@react-three/rapier";
import { Component, Suspense, useState, type ReactNode } from "react";
import { fixedStep } from "@/game/collision";
import { Cinematic } from "./Cinematic";
import { Player } from "./Player";
import { Traffic } from "./Traffic";
import { Atmosphere, CityWorld } from "./World";
import { presets, useGame } from "@/game/store";
import type { Chunk, City } from "@/game/geo";
import type { ChunkLoader } from "@/game/chunks";

class SceneBoundary extends Component<{children:ReactNode},{failed:boolean}> {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){
    return this.state.failed
      ? <div className="scene-state" role="alert">The 3D renderer could not start. Enable hardware acceleration or try another browser.</div>
      : this.props.children;
  }
}

export default function Scene({city,loader}: {city:City;loader:ChunkLoader}) {
  const quality=useGame(s=>s.quality);
  const paused=useGame(s=>s.paused);
  const debug=useGame(s=>s.roadInspection&&s.inspectionColliders);
  const preset=presets[quality];
  const [sectors,setSectors]=useState<[string,Chunk][]>([]);
  return <SceneBoundary><Canvas
    dpr={[.65,preset.dpr]} shadows={preset.shadows>0?{type:PCFShadowMap}:false}
    camera={{fov:62,near:.16,far:740,position:[city.spawn[0],4,city.spawn[1]-10]}}
    gl={{antialias:quality!=="Low",powerPreference:"high-performance",toneMapping:ACESFilmicToneMapping}}
    fallback={<div className="scene-state">WebGL is required to play.</div>}
  >
    <Suspense fallback={null}>
      <Atmosphere/>
      <Cinematic/>
      <Physics gravity={[0,-9.81,0]} timeStep={fixedStep} maxCcdSubsteps={4} numSolverIterations={6} paused={paused} colliders={false} debug={debug}>
        <CityWorld city={city} loader={loader} onSectors={setSectors}/>
        <Player city={city} loader={loader}/>
        <Traffic chunks={sectors} city={city} loader={loader}/>
      </Physics>
    </Suspense>
  </Canvas></SceneBoundary>;
}
