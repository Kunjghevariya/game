import { mkdir,writeFile } from "node:fs/promises";
import { Document, NodeIO } from "@gltf-transform/core";
import { EXTMeshoptCompression, KHRMaterialsClearcoat, KHRMaterialsEmissiveStrength } from "@gltf-transform/extensions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, CylinderGeometry, SphereGeometry, Color } from "three";

const models = {
  sports: {length:4.48,width:1.90,wheel:.36,paint:"#a16afa",style:"sport",height:1.24},
  suv: {length:4.65,width:1.92,wheel:.40,paint:"#658971",style:"suv",height:1.87},
  sedan: {length:4.00,width:1.735,wheel:.31,paint:"#aab8c3",style:"sedan",height:1.525},
  hatchback: {length:3.79,width:1.71,wheel:.29,paint:"#9e5335",style:"hatchback",height:1.52},
  motorcycle: {length:2.20,width:.78,wheel:.32,paint:"#fa783b",style:"bike",height:1.18},
  scooter: {length:1.88,width:.70,wheel:.25,paint:"#76bca8",style:"scooter",height:1.10},
  rickshaw: {length:2.68,width:1.35,wheel:.27,paint:"#476d45",style:"auto",height:1.76},
  bus: {length:9.0,width:2.42,wheel:.48,paint:"#366e86",style:"bus",height:3.02},
};
const requested=process.argv[2];
if(requested&&!Object.hasOwn(models,requested))throw Error(`Unknown vehicle ${requested}`);
const selected=Object.entries(models).filter(([id])=>!requested||id===requested);
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions([EXTMeshoptCompression,KHRMaterialsClearcoat,KHRMaterialsEmissiveStrength]).registerDependencies({
  "meshopt.encoder": MeshoptEncoder,
  "meshopt.decoder": MeshoptDecoder,
});
await mkdir("public/models",{recursive:true});
await mkdir("public/audio",{recursive:true});

for (const [id,spec] of selected) {
  const doc=new Document(), buffer=doc.createBuffer(), scene=doc.createScene(id);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method:EXTMeshoptCompression.EncoderMethod.QUANTIZE});
  const clearcoat=doc.createExtension(KHRMaterialsClearcoat);
  const emissionStrength=doc.createExtension(KHRMaterialsEmissiveStrength);
  const materials={};
  function material(name, color, metal=0, roughness=.55, emission=0) {
    const c=new Color(color);
    const m=doc.createMaterial(name).setBaseColorFactor([c.r,c.g,c.b,1]).setMetallicFactor(metal).setRoughnessFactor(roughness);
    if(emission){
      m.setEmissiveFactor([c.r*emission,c.g*emission,c.b*emission]);
      m.setExtension("KHR_materials_emissive_strength",emissionStrength.createEmissiveStrength().setEmissiveStrength(name==="tail"?1.65:1.25));
    }
    if(name==="paint"||name==="glass")m.setExtension("KHR_materials_clearcoat",clearcoat.createClearcoat().setClearcoatFactor(name==="paint"?.79:.93).setClearcoatRoughnessFactor(name==="paint"?.17:.095));
    materials[name]=m;
  }
  material("paint",spec.paint,.52,.26);
  material("highlight",new Color(spec.paint).multiplyScalar(1.2),.32,.29);
  material("trim","#20202c",.24,.44);
  material("rubber","#1c2021",0,.96);
  material("brushed","#787e7b",.70,.39);
  material("alloy","#c3bab0",.74,.29);
  material("glass","#303f4c",.50,.19);
  material("darkglass","#282638",.48,.28);
  material("tail","#ff263c",.15,.34,.52);
  material("head","#fff4d5",.05,.3,.5);
  material("indicator","#ffab46",.05,.3,.47);
  material("plate","#e3e2df",.03,.75);
  material("canopy",spec.style==="auto"?"#d9ab39":"#b7c4bf",.03,.88);
  material("lens","#dde0dc",.37,.25);
  material("seat","#383a36",.01,.88);

  function part(name,geometry,mat="paint",position=[0,0,0],parent=scene) {
    const attrs=geometry.attributes;
    const primitive=doc.createPrimitive().setMaterial(materials[mat]);
    for(const [key,label,type] of [["position","POSITION","VEC3"],["normal","NORMAL","VEC3"]]) {
      primitive.setAttribute(label,doc.createAccessor().setBuffer(buffer).setType(type).setArray(attrs[key].array));
    }
    if(geometry.index)primitive.setIndices(doc.createAccessor().setBuffer(buffer).setType("SCALAR").setArray(geometry.index.array));
    const node=doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(primitive)).setTranslation(position);
    parent.addChild(node);
    geometry.dispose();
    return node;
  }
  function box(name,w,h,d,x,y,z,mat,parent) {
    return part(name,new BoxGeometry(w,h,d),mat,[x,y,z],parent);
  }
  function section(name, rows, mat, parent) {
    const positions=[], indices=[];
    for(const [z,half,low,high,shoulder] of rows) {
      const inset=shoulder??.89;
      positions.push(-half*.89,low,z,-half,high-(high-low)*.34,z,-half*inset,high,z,half*inset,high,z,half,high-(high-low)*.34,z,half*.89,low,z);
    }
    for(let k=0;k<rows.length-1;k++)for(let i=0;i<6;i++) {
      const a=k*6+i,b=k*6+(i+1)%6,c=a+6,d=b+6;
      indices.push(a,b,c,b,d,c);
    }
    for(let i=1;i<5;i++) {indices.push(0,i+1,i);const b=(rows.length-1)*6;indices.push(b,b+i,b+i+1);}
    const g=new BufferGeometry();
    g.setAttribute("position",new Float32BufferAttribute(positions,3));g.setIndex(indices);
    // The sweep winds clockwise from the front.
    g.setIndex(indices.map((_,i)=>indices[i%3===1?i+1:i%3===2?i-1:i]));
    g.computeVertexNormals();
    return part(name,g,mat,[0,0,0],parent);
  }
  function wheel(index,x,z,r,width) {
    const group=doc.createNode(`wheel-${index}`).setTranslation([x,r,z]);scene.addChild(group);
    const disk=(name,radius,depth,mat,px=0)=>{
      const g=new CylinderGeometry(radius,radius,depth,24,1);g.rotateZ(Math.PI/2);
      return part(name,g,mat,[px,0,0],group);
    };
    disk("tyre",r,width*.83,"rubber");
    disk("sidewall",r*.91,width,"rubber");
    disk("brake rotor",r*.51,width+.005,"brushed");
    disk("rim",r*.67,width+.013,"trim");
    for (const side of [-1,1]) {
      disk("hub",r*.22,.026,"alloy",side*(width/2+.018));
      for(let i=0;i<5;i++) {
        const a=i*Math.PI*2/5;
        const n=box("spoke",.024,r*.50,r*.13,side*(width/2+.013),Math.cos(a)*r*.40,Math.sin(a)*r*.40,"alloy",group);
        n.setRotation([Math.sin(a/2),0,0,Math.cos(a/2)]);
      }
    }
  }

  const {length:l,width:w,height:h,wheel:r,style}=spec;
  const a=l/2,b=w/2;
  if(style==="bike"||style==="scooter") {
    wheel(0,0,a*.72,r,.17);wheel(1,0,-a*.69,r,.19);
    const scooter=style==="scooter";
    box("frame",w*.32,.24,l*.69,0,scooter?.35:.49,0,"trim");
    if(scooter){
      section("rear body",[[-a*.90,w*.24,.36,.68],[-a*.53,w*.40,.36,.83],[-a*.14,w*.31,.36,.75]],"paint");
      section("leg shield",[[a*.25,w*.38,.32,.77],[a*.50,w*.46,.36,.94],[a*.68,w*.29,.45,.89]],"paint");
      box("step-through floor",w*.78,.075,l*.39,0,.36,a*.08,"rubber");
    } else section("fairing",[[-a*.71,w*.18,.54,.78],[-a*.33,w*.29,.42,.89],[a*.28,w*.39,.48,.94],[a*.63,w*.30,.55,.83]],"paint");
    box("seat",w*(scooter?.76:.47),.11,l*(scooter?.43:.35),0,scooter?.79:.89,-a*.33,"seat");
    box("bar",w,.045,.07,0,h-.12,a*.34,"trim");
    box("instrument cowl",w*.42,.10,.12,0,h-.08,a*.46,"darkglass");
    box("radiator",w*.33,.24,.094,0,.44,a*.44,"brushed");
    const tank=new SphereGeometry(1,16,9);tank.scale(w*.33,.17,l*.19);
    if(!scooter)part("tank",tank,"highlight",[0,.77,a*.13]);
    else tank.dispose();
    for(const side of [-1,1]){
      const stalk=box("mirror stalk",.019,.127,.021,side*w*.39,h-.12,a*.39,"trim");
      stalk.setRotation([0,0,-side*.15,.9887]);
      box("mirror glass",w*.16,.044,.035,side*w*.41,h-.047,a*.39,"glass");
      box("side turn lamp",w*.10,.032,.06,side*w*.32,scooter?.72:.83,a*.57,"indicator");
    }
    box("fork-left",.045,.63,.055,-.13,.57,a*.69,"alloy");
    box("fork-right",.045,.63,.055,.13,.57,a*.69,"alloy");
    box("headlamp",.26,.10,.07,0,.88,a*.62,"head");
    box("rear lamp",.22,.08,.06,0,.71,-a*.81,"tail");
    box("exhaust",.10,.10,l*.38,w*.32,.41,-a*.32,"alloy");
  } else {
    const bus=style==="bus", suv=style==="suv", auto=style==="auto", sport=style==="sport", hatch=style==="hatchback";
    const sill=bus?.38:Math.max(.17,r*.60), deck=bus?1.02:suv?.99:auto?.65:sport?.68:.81;
    const bodyName=bus?"Coachwork":"Lower body";
    const track=b*(bus?.76:.84), axle=l*(bus?.32:.33);
    if(auto)wheel(0,0,axle,r,.22);
    else {wheel(0,-track,axle,r,bus?.32:.25);wheel(1,track,axle,r,bus?.32:.25);}
    wheel(2,-track,-axle,r,bus?.32:.25);wheel(3,track,-axle,r,bus?.32:.25);
    section(bodyName,[[-a,b*.84,sill,deck*.93],[-a*.86,b,sill,deck],[-a*.54,b,sill,deck*.94],[a*.55,b,sill,deck*.93],[a*.86,b*.98,sill,deck*.87],[a,b*.76,sill,deck*.76]],"paint");
    if(auto){
      section("Textile roof",[[-a*.88,b*.81,h-.20,h-.10],[-a*.67,b*.90,h-.08,h],[a*.56,b*.83,h-.10,h],[a*.85,b*.71,h-.23,h-.13]],"canopy");
      for(const side of [-1,1]){
        box("rear pillar",.051,h-deck-.12,.105,side*b*.76,(h+deck)*.5,-a*.72,"canopy");
        box("front screen post",.036,h-deck-.22,.071,side*b*.58,(h+deck)*.5,a*.72,"trim");
        box("cab lower sill",.105,.21,l*.79,side*b*.84,deck-.09,-a*.04,"paint");
      }
      box("rear passenger bench",w*.70,.16,.37,0,deck+.20,-a*.51,"seat");
      box("bench back",w*.70,.41,.10,0,deck+.34,-a*.68,"seat");
      box("driver saddle",w*.38,.12,.34,0,deck+.095,a*.18,"seat");
      box("windscreen",w*.73,.64,.034,0,deck+.47,a*.72,"glass");
    }else if(bus) {
      section("Upper coach", [[-a,b*.95,deck-.05,h-.21],[-a*.87,b*.99,deck,h],[a*.83,b*.99,deck,h],[a,b*.88,deck-.05,h-.18]],bus?"paint":"trim");
      const panes=bus?7:2;
      for(const s of [-1,1])for(let i=0;i<panes;i++) {
        const z=-a*.74+(i+.5)*(a*1.48/panes);
        box("side window",.028,bus?.72:.47,a*1.24/panes,s*b*.995,deck+(h-deck)*.61,z,"glass");
      }
      box("screen",w*.75,bus?.83:.50,.027,0,deck+(h-deck)*.55,a*.991,"glass");
      box("destination",w*.76,.19,.035,0,h-.24,a*.981,"trim");
      for(const side of [-1,1]){
        box("waist trim",.022,.065,l*.89,side*b*.972,deck*.93,0,"canopy");
        box("beltline",.024,.044,l*.80,side*b*.974,deck+.16,-a*.05,"trim");
      }
      for(const z of [a*.53,-a*.17]){
        box("passenger door",.029,1.58,.72,b*.993,deck*.92+.67,z,"darkglass");
        box("door split",.032,1.49,.037,b*.997,deck*.92+.67,z,"trim");
        box("boarding step",.16,.08,.71,b*.92,deck*.53,z,"alloy");
      }
    } else {
      const rear=sport?-.68:suv?-.79:hatch?-.94:-.73, front=sport?.59:suv?.65:.64;
      section("Canopy glass",[[a*rear,b*.89,deck*.92,deck*.98],[-a*(hatch?.66:.36),b*.80,deck*.97,h],[a*.20,b*.80,deck*.96,h*.995],[a*front,b*.88,deck*.93,deck*.99]],"glass");
      section("Roof", [[-a*(hatch?.73:.40),b*.64,h-.065,h-.025],[-a*(hatch?.61:.31),b*.65,h-.06,h+.015],[a*.16,b*.65,h-.06,h+.01],[a*.24,b*.62,h-.055,h-.037]],"paint");
      for(const side of [-1,1]) {
        box("rocker",.047,.075,l*.65,b*side,sill+.15,0,"trim");
        box("mirror",.19,.09,.20,side*b*1.03,deck+.09,a*.43,"trim");
        box("mirror face",.15,.068,.025,side*b*1.05,deck+.097,a*.334,"glass");
        box("door grip",.027,.036,.15,side*b,deck*.86,-a*.18,"alloy");
        if(!sport)box("rear door grip",.024,.033,.125,side*b,deck*.855,-a*.46,"alloy");
        box("window belt",.022,.03,l*.46,side*b*.918,deck*.996,-a*.04,"alloy");
        if(suv)box("roof rail",.052,.034,l*.42,side*b*.56,h+.006,-a*.06,"trim");
        if(hatch){
          box("rear light pillar",.092,.24,.081,side*b*.77,deck+.105,-a*.932,"tail");
          box("rear wheel arch trim",.043,.045,.44,side*b*.972,sill+.24,-axle,"trim");
        }
      }
      if(hatch){
        box("tailgate pull",.26,.033,.041,0,deck-.072,-a*.998,"trim");
        box("rear wiper",.30,.019,.025,0,deck+.25,-a*.92,"rubber");
      }
      if(sport) {
        box("spoiler",w*1.01,.066,.23,0,.94,-a*.88,"trim");
        for(const s of [-1,1])box("wing stay",.065,.22,.10,s*b*.54,.826,-a*.87,"trim");
        box("rear diffuser",w*.91,.17,.17,0,sill+.055,-a*.956,"trim");
      }
    }
    const tailY=bus?.84:deck*.77, frontY=bus?.75:deck*.66;
    box("front air inlet",w*.54,.12,.04,0,sill+.16,a*.991,"trim");
    if(!auto){
      box("front plate bracket",w*.24,.101,.031,0,sill+.094,a*.999,"plate");
      for(const side of [-1,1])box("headlamp lens edge",w*.16,.023,.044,side*b*.61,frontY+.042,a*.998,"lens");
    }
    for(let j=0;j<3;j++)box("grille slat",w*.48,.017,.026,0,sill+.122+j*.038,a*1.003,"brushed");
    box("bumper protection",w*.69,.078,.10,0,sill+.077,-a*.977,"trim");
    box("rear light bar",w*.67,.025,.048,0,deck*.79,-a*.995,"tail");
    if(!auto&& !bus)for(const side of [-1,1]){
      box("reverse lamp",w*.077,.041,.044,side*w*.18,deck*.69,-a*.988,"head");
      box("exhaust tip",w*.069,.078,.103,side*w*.28,sill+.069,-a*.996,"brushed");
    }
    box("rear registration",w*.24,.12,.036,0,tailY-.15,-a-.01,"plate");
    for(const side of [-1,1]) {
      box("headlamp",w*.21,bus?.21:.085,.072,side*b*.60,frontY,a*.99,"head");
      box("taillight",w*.24,bus?.22:.078,.058,side*b*.59,tailY,-a-.004,"tail");
      box("turn signal",w*.048,.065,.062,side*b*.86,tailY,-a*.954,"indicator");
    }
  }
  await io.write(`public/models/${id}.glb`,doc);
}

const rate=22050;
function sound(name,seconds,fn) {
  const count=Math.round(rate*seconds);
  const data=Buffer.alloc(44+count*2);
  data.write("RIFF");data.writeUInt32LE(data.length-8,4);data.write("WAVEfmt ",8);data.writeUInt32LE(16,16);
  data.writeUInt16LE(1,20);data.writeUInt16LE(1,22);data.writeUInt32LE(rate,24);
  data.writeUInt32LE(rate*2,28);data.writeUInt16LE(2,32);data.writeUInt16LE(16,34);
  data.write("data",36);data.writeUInt32LE(count*2,40);
  let seed=71;
  for(let i=0;i<count;i++) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    data.writeInt16LE(Math.round(Math.max(-1,Math.min(1,fn(i/rate,seed/2**31-1)))*32767),44+i*2);
  }
  return writeFile(`public/audio/${name}.wav`,data);
}
const sine=(t,hz)=>Math.sin(t*Math.PI*2*hz);
const engineProfiles={ sports:[48,2,.48],motorcycle:[57,1,.62],suv:[39,2,.40],sedan:[44,2,.31],hatchback:[42,2,.36],scooter:[32,1,.56],rickshaw:[27,1,.55],bus:[29,3,.60] };
await Promise.all([
  ...selected.map(([id])=>{const [f,order,edge]=engineProfiles[id];return sound(`engine-${id}`,1,(t,n)=>{
    const pulsing=.61+.28*sine(t,f)+.11*sine(t,2*f);
    return pulsing*(sine(t,f*order)*.35+sine(t,f*(order+1))*.13+sine(t,f*(order+3))*.082*edge)+n*.032*edge;
  });}),
  ...(requested?[]:[
  sound("tyre",2,(t,n)=>n*(.14+.12*sine(t,9))+.082*sine(t,540)+.026*sine(t,774)),
  sound("shift",.24,(t,n)=>Math.exp(-19*t)*(n*.28+sine(t,110)*.32)),
  sound("monsoon",2,(t,n)=>n*(.30+sine(t,5)*.06)+sine(t,25)*.06+sine(t,41)*.018),
  sound("horn",.66,(t)=>Math.min(t*45,1)*Math.min((.66-t)*15,1)*(sine(t,391)*.38+sine(t,493)*.29+sine(t,782)*.06)),
  sound("ambience",3,(t,n)=>(n*.055+sine(t,43)*.026+sine(t,71)*.016)*(.74+sine(t,1)*.14)+Math.max(0,sine(t,1))*sine(t,1490)*.01),
  sound("rain",3,(t,n)=>n*(.24+sine(t,7)*.035)+sine(t,38)*.023),
  ]),
]);
console.log(`Wrote ${selected.length} Meshopt-compressed vehicle assets and engine loops.`);
