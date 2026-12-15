"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as T from "three";
import { useGame } from "@/game/store";

const fragment=`
  varying vec2 screen;
  uniform sampler2D picture, depthBuffer;
  uniform vec2 pixel;
  uniform float farZ, nearZ, strength, glowScale;
  float distanceAt(vec2 uv){
    float depth=texture2D(depthBuffer,uv).x;
    return nearZ*farZ/max(.001,farZ-depth*(farZ-nearZ));
  }
  vec3 highlights(vec2 uv){
    vec3 rgb=texture2D(picture,uv).rgb;
    return rgb*max(0.0,1.0-1.35/max(.001,max(rgb.r,max(rgb.g,rgb.b))));
  }
  float shadowAt(vec2 offset,float distance){
    float delta=distance-distanceAt(screen+offset*pixel);
    return smoothstep(.066,.33,delta)*(1.-smoothstep(.66,2.70,delta));
  }
  void main(){
    vec3 color=texture2D(picture,screen).rgb;
    float d=distanceAt(screen);
    float radius=mix(8.0,2.2,smoothstep(2.,85.,d));
    float ao=(shadowAt(vec2(radius,0.),d)+shadowAt(vec2(-radius,0.),d)+
      shadowAt(vec2(0.,radius),d)+shadowAt(vec2(0.,-radius),d)+
      shadowAt(vec2(radius,radius)*.7,d)+shadowAt(vec2(-radius,radius)*.7,d))*.1667;
    vec3 glow=highlights(screen)*.065;
    glow+=(highlights(screen+vec2(7.,0.)*pixel)+highlights(screen-vec2(7.,0.)*pixel)+
      highlights(screen+vec2(0.,7.)*pixel)+highlights(screen-vec2(0.,7.)*pixel))*.075;
    glow+=(highlights(screen+vec2(11.,11.)*pixel)+highlights(screen+vec2(-11.,11.)*pixel)+
      highlights(screen+vec2(11.,-11.)*pixel)+highlights(screen-vec2(11.,11.)*pixel))*.05;
    float edge=clamp(length((screen-.5)*vec2(1.3,.92)),0.,1.);
    color=color*(1.-ao*strength)*(1.-glowScale*.14*edge*edge)+glow*.29*glowScale;
    gl_FragColor=vec4(color,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function Cinematic():null{
  const {gl,scene,camera}=useThree();
  const quality=useGame(state=>state.quality);
  const enabled=useGame(state=>state.cinematicFx);
  const captured=useRef(0);
  const pipeline=useMemo(()=>{
    const target=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType)});
    const geometry=new T.PlaneGeometry(2,2);
    const shader=new T.ShaderMaterial({uniforms:{
      picture:{value:target.texture},depthBuffer:{value:target.depthTexture},pixel:{value:new T.Vector2()},
      farZ:{value:600},nearZ:{value:.16},strength:{value:.59},glowScale:{value:1},
    },vertexShader:"varying vec2 screen;void main(){screen=uv;gl_Position=vec4(position.xy,0.,1.);}",
    fragmentShader:fragment,depthWrite:false,depthTest:false});
    const output=new T.Scene();output.add(new T.Mesh(geometry,shader));
    return {target,geometry,shader,output,ortho:new T.Camera(),dims:new T.Vector2()};
  },[]);
  useEffect(()=>()=>{pipeline.target.dispose();pipeline.geometry.dispose();pipeline.shader.dispose();},[pipeline]);
  useFrame(()=>{
    if(!enabled||quality==="Low"||quality==="Medium"||!gl.extensions.has("EXT_color_buffer_float")){
      gl.render(scene,camera);
    }else{
      const {target,output,ortho,shader,dims}=pipeline;
      gl.getDrawingBufferSize(dims);
      if(target.width!==dims.x||target.height!==dims.y)target.setSize(dims.x,dims.y);
      shader.uniforms.pixel.value.set(1/dims.x,1/dims.y);
      shader.uniforms.farZ.value=camera.far;
      shader.uniforms.nearZ.value=camera.near;
      shader.uniforms.strength.value=quality==="Ultra"?.78:.59;
      shader.uniforms.glowScale.value=useGame.getState().realLife?.38:1;
      gl.setRenderTarget(target);
      gl.render(scene,camera);
      gl.setRenderTarget(null);
      gl.render(output,ortho);
    }
    const {captureVersion,photo}=useGame.getState();
    if(photo&&captureVersion!==captured.current){
      captured.current=captureVersion;
      gl.domElement.toBlob(blob=>{
        if(!blob)return;
        const url=URL.createObjectURL(blob);
        const link=document.createElement("a");
        link.href=url;link.download=`surat-photo-${captureVersion}.png`;
        link.click();
        setTimeout(()=>URL.revokeObjectURL(url),8000);
      },"image/png");
    }
  },1);
  return null;
}
