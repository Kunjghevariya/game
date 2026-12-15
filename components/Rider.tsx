"use client";

import type { RefObject } from "react";
import type { Group } from "three";

const jacket="#304746", trim="#a49b7b", textile="#273537", helmet="#cdbbaa";
export function Rider({riderRef,compact}:{riderRef:RefObject<Group|null>;compact:boolean}){
  return <group ref={riderRef} position={[0,compact?.86:.91,-.23]}>
    <mesh position={[0,.19,.16]} rotation-x={compact?.33:.53} castShadow>
      <capsuleGeometry args={[.182,.29,4,9]}/><meshStandardMaterial color={jacket} roughness={.81}/>
    </mesh>
    <mesh position={[0,.28,-.008]} rotation-x={.42}>
      <boxGeometry args={[.29,.39,.13]}/><meshStandardMaterial color={trim} roughness={.83}/>
    </mesh>
    <group name="rider-head" position={[0,.53,.302]} rotation-x={-.22}>
      <mesh castShadow><sphereGeometry args={[.158,14,10]}/><meshStandardMaterial color={helmet} metalness={.24} roughness={.30}/></mesh>
      <mesh position={[0,-.004,.115]}><sphereGeometry args={[.118,12,7]}/><meshStandardMaterial color="#233235" metalness={.3} roughness={.15}/></mesh>
    </group>
    {[-1,1].map(side=><group key={side}>
      <group name={`rider-arm-${side}`} position={[side*.165,.30,.237]} rotation-x={1.04}>
        <mesh position={[side*.032,-.17,0]}><capsuleGeometry args={[.056,.29,3,7]}/><meshStandardMaterial color={jacket} roughness={.83}/></mesh>
        <mesh position={[side*.056,-.34,0]}><sphereGeometry args={[.059,7,6]}/><meshStandardMaterial color={textile}/></mesh>
      </group>
      <group name={`rider-leg-${side}`} position={[side*.14,.07,0]}>
        <mesh position={[side*.053,-.15,.14]} rotation-x={.99}><capsuleGeometry args={[.077,.28,3,7]}/><meshStandardMaterial color={textile}/></mesh>
        <mesh position={[side*.10,-.35,.20]} rotation-x={-.18}><capsuleGeometry args={[.064,.25,3,7]}/><meshStandardMaterial color={textile}/></mesh>
        <mesh position={[side*.10,-.48,.24]}><boxGeometry args={[.133,.10,.24]}/><meshStandardMaterial color="#50483f"/></mesh>
      </group>
    </group>)}
  </group>;
}
