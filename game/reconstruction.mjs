/**
 * Horizontal least-squares similarity for a Y-up, metre-scale local model.
 * Vertical observations must reference the simulator's local datum.
 */
export function fitControls(controls,city){
  if(!Array.isArray(controls)||controls.length<3||controls.length>120)throw new Error("Provide at least three surveyed controls");
  const points=controls.map(({local,geo})=>{
    if(!Array.isArray(local)||local.length!==3||!Array.isArray(geo)||geo.length!==3||
      ![...local,...geo].every(Number.isFinite)||geo[0]<city.bbox[0]||geo[0]>city.bbox[2]||geo[1]<city.bbox[1]||geo[1]>city.bbox[3]){
      throw new Error("Control point is outside Surat or has an invalid coordinate");
    }
    return {local,world:[(geo[0]-city.origin[0])*city.scale[0],geo[2],(city.origin[1]-geo[1])*city.scale[1]]};
  });
  const mean=key=>[0,1,2].map(id=>points.reduce((sum,p)=>sum+p[key][id],0)/points.length);
  const local=mean("local"), world=mean("world");
  let xx=0, zz=0, xz=0, dot=0, cross=0;
  for(const p of points){
    const x=p.local[0]-local[0], z=p.local[2]-local[2], e=p.world[0]-world[0], s=p.world[2]-world[2];
    xx+=x*x;zz+=z*z;xz+=x*z;
    dot+=x*e+z*s;cross+=z*e-x*s;
  }
  if(xx+zz<.01||xx*zz-xz*xz<(xx+zz)**2*.008)throw new Error("Control points are collinear or tightly clustered");
  const yaw=Math.atan2(cross,dot), scale=Math.hypot(cross,dot)/(xx+zz), cos=Math.cos(yaw),sin=Math.sin(yaw);
  if(scale<.01||scale>100)throw new Error("Model scale is outside the supported range");
  const translation=[world[0]-scale*(local[0]*cos+local[2]*sin),world[1]-scale*local[1],world[2]-scale*(local[2]*cos-local[0]*sin)];
  let squared=0, maximum=0;
  for(const p of points){
    const aligned=transformVertex(p.local,{translation,yaw,scale});
    const error=Math.hypot(...aligned.map((v,i)=>v-p.world[i]));
    squared+=error*error;maximum=Math.max(maximum,error);
  }
  const residual=Math.sqrt(squared/points.length);
  if(residual>.85||maximum>1.45||Math.sqrt((xx+zz)/points.length)*scale<3)throw new Error("Model exceeds survey tolerance or has insufficient control span");
  return {translation,yaw,scale,residual,maximum};
}

export function transformVertex([x,y,z],{translation,yaw,scale}){
  const c=Math.cos(yaw),s=Math.sin(yaw);
  return [translation[0]+scale*(x*c+z*s),translation[1]+scale*y,translation[2]+scale*(z*c-x*s)];
}

export function validateReplacements(assets,known){
  const used=new Set();
  for(const asset of assets)for(const id of asset.footprints??[]){
    if(!known.has(id))throw new Error(`Unknown replacement footprint ${id}`);
    if(used.has(id))throw new Error(`Duplicate replacement footprint ${id}`);
    used.add(id);
  }
}

export function validAssetPath(path){
  return typeof path==="string"&&path.length>0&&path.length<200&&path.split("/").every(segment=>
    segment!=="."&&segment!==".."&&/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(segment));
}
