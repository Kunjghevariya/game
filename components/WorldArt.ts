import * as T from "three";

export function randomFor(seed: number) {
  let n=seed|0;
  return ()=>{n=(Math.imul(n,1664525)+1013904223)|0;return (n>>>0)/4294967296;};
}

function texture(canvas:HTMLCanvasElement,repeat=1,srgb=true) {
  const result=new T.CanvasTexture(canvas);
  if(srgb)result.colorSpace=T.SRGBColorSpace;
  result.wrapS=result.wrapT=T.RepeatWrapping;
  result.repeat.setScalar(repeat);
  result.anisotropy=4;
  return result;
}

function atlas() {
  const c=document.createElement("canvas"), tile=128;
  const styleCount=13;
  c.width=tile*styleCount;c.height=tile;
  const g=c.getContext("2d")!;
  const random=randomFor(481);
  const walls=["#e2c5a6","#c6d2cf","#c4a398","#d9bea5","#b68164","#9ca69f","#eee0bb","#d4ae87"];
  for(let style=0;style<styleCount;style++){
    g.save();
    g.translate(tile*style,0);
    const base=g.createLinearGradient(0,0,0,tile);
    base.addColorStop(0,style>=8?"#fafafa":walls[style]);base.addColorStop(1,style>=8?"#d7d7d7":"#968e83");
    g.fillStyle=base;g.fillRect(0,0,tile,tile);
    if(style===2||style===4||style===9){
      for(let row=0;row<17;row++){
        g.fillStyle=style>=8?"#42424238":"#55483a38";g.fillRect(0,row*8,128,1);
        for(let x=-16;x<128;x+=28)g.fillRect(x+row%2*14,row*8,1,8);
      }
    }
    if(style===10||style===11){
      g.fillStyle=style===10?"#77777738":"#55555555";
      if(style===10){for(let y=32;y<128;y+=32)g.fillRect(0,y,128,1);}
      else{for(let x=0;x<128;x+=8)g.fillRect(x,0,1,128);}
    }
    for(let i=0;i<1300;i++){
      g.fillStyle=i%2===0?"#130d111a":"#faeee921";
      g.fillRect(random()*tile,random()*tile,1+random()*3,1+random()*2);
    }
    if(style>=6&&style<8){
      g.fillStyle="#26272f";g.fillRect(11,37,106,88);
      g.fillStyle=style===6?"#8e5740":"#356c68";g.fillRect(1,16,126,28);
      g.fillStyle="#ddd3b9";g.fillRect(6,20,115,2);
      g.fillStyle="#1f3439";g.fillRect(15,51,98,57);
      g.fillStyle="#92a99b";
      for(let i=0;i<4;i++){g.fillRect(23+i*21,66,14,4);g.fillRect(24+i*21,78,11,3);}
      g.fillStyle="#b2a184";g.fillRect(12,107,105,5);
      g.fillStyle="#685e55";g.fillRect(0,123,128,5);
    }else if(style===12){
      // Generic curtain-wall pattern for a recorded glass material; not a measured window layout.
      const glazing=g.createLinearGradient(0,0,128,128);
      glazing.addColorStop(0,"#d5d5d5");glazing.addColorStop(.45,"#a9a9a9");glazing.addColorStop(1,"#5e5e5e");
      g.fillStyle=glazing;g.fillRect(3,3,122,122);
      g.fillStyle="#7c7c7c";g.fillRect(0,0,128,4);g.fillRect(0,124,128,4);g.fillRect(0,0,4,128);g.fillRect(124,0,4,128);
      g.fillRect(62,0,4,128);g.fillRect(0,62,128,4);
    }else{
      const x=style===1?10:style===5?26:17, w=128-2*x;
      const y=style===1?7:13, h=style===1?98:63;
      g.fillStyle="#332b2b55";g.fillRect(x-5,y+6,w+13,h+11);
      g.fillStyle=style>=8?"#777777":style===1?"#545759":"#695d54";g.fillRect(x-2,y,w+4,h+5);
      const glass=g.createLinearGradient(0,y,0,y+h);
      glass.addColorStop(0,style>=8?"#a4a4a4":style===1?"#75999d":"#829195");glass.addColorStop(.47,style>=8?"#696969":"#516772");glass.addColorStop(1,style>=8?"#313131":"#222f39");
      g.fillStyle=glass;g.fillRect(x+2,y+3,w-4,h-1);
      g.fillStyle="#b4c6be44";
      g.beginPath();g.moveTo(x+3,y+5);g.lineTo(x+w-9,y+5);g.lineTo(x+8,y+h*.75);g.fill();
      g.fillStyle=style>=8?"#d4d4d4":"#d1c2aa";g.fillRect(x+w*.47,y+1,3,h+1);g.fillRect(x+3,y+h*.68,w-6,2);
      g.fillStyle=style>=8?"#dddddd":"#d8c2a4";g.fillRect(x-4,y+h+2,w+8,5);
      if(style===0||style===3||style===5) {
        g.fillStyle="#383733";g.fillRect(x-4,83,w+8,2);g.fillRect(x-4,105,w+8,2);
        for(let i=0;i<w+8;i+=8)g.fillRect(x-3+i,82,2,25);
        g.fillStyle="#d3bd9f";g.fillRect(x-8,106,w+16,6);
      }
      if(style===5){g.fillStyle="#d1bbaa";g.fillRect(7,72,19,14);g.fillStyle="#605f5c";for(let j=0;j<5;j++)g.fillRect(9,74+j*2,15,1);}
      g.fillStyle="#5c4a3b40";g.fillRect(0,121,128,1);
    }
    g.restore();
  }
  const t=texture(c);t.wrapS=t.wrapT=T.ClampToEdgeWrapping;
  return t;
}

function surface(kind:"asphalt"|"concrete"|"foliage") {
  const c=document.createElement("canvas");c.width=c.height=128;
  const g=c.getContext("2d")!, data=g.createImageData(128,128);
  const random=randomFor(kind==="asphalt"?61:kind==="concrete"?81:144);
  for(let y=0;y<128;y++)for(let x=0;x<128;x++){
    const speck=random(), n=kind==="asphalt"?164+speck*64+(Math.sin(x*.14+y*.07)*6):kind==="concrete"?196+speck*44:164+speck*86;
    const i=(y*128+x)*4;
    data.data.set([n,n,n,255],i);
  }
  g.putImageData(data,0,0);
  if(kind==="concrete"){
    for(let row=0;row<4;row++){
      g.fillStyle="#4a43393c";g.fillRect(0,row*32,128,1);
      for(let x=(row%2)*16;x<128;x+=32)g.fillRect(x,row*32,1,32);
    }
  }else if(kind==="foliage"){
    for(let i=0;i<850;i++){
      g.fillStyle=i%3===0?"#34411759":"#eff2a23d";
      g.beginPath();g.ellipse(random()*128,random()*128,1+random()*2.7,1+random()*3,random()*6.3,0,6.3);g.fill();
    }
  }
  return texture(c,kind==="asphalt"?.53:kind==="concrete"?.48:1);
}

function shopSigns() {
  const canvas=document.createElement("canvas");canvas.width=1024;canvas.height=64;
  const g=canvas.getContext("2d")!;
  const labels=[
    ["ચા ઘર","CHAI HOUSE","#77533d"],["સુરત કાપડ","SURAT TEXTILES","#2c5d67"],
    ["નાસ્તો","SNACKS","#995a47"],["ફળ બજાર","FRUIT MARKET","#526447"],
  ];
  function draw(){
  for(let i=0;i<labels.length;i++){
    const [local,en,background]=labels[i],x=i*256;
    g.fillStyle=background;g.fillRect(x,0,256,64);
    g.fillStyle="#eee0b9";g.fillRect(x+3,3,250,1);g.fillRect(x+3,60,250,1);
    g.textAlign="center";g.textBaseline="middle";g.font='600 28px "Noto Sans Gujarati","Gujarati Sangam MN",sans-serif';g.fillText(local,x+128,23);
    g.font="600 13px Arial";g.fillText(en,x+128,49);
  }
  }
  draw();
  const result=texture(canvas);result.wrapS=result.wrapT=T.ClampToEdgeWrapping;
  if(document.fonts)void document.fonts.load('600 28px "Noto Sans Gujarati"',"ચા ઘર").then(()=>{draw();result.needsUpdate=true;},()=>{});
  return result;
}
export function streetArt(){
  const facadeMap=atlas(), asphaltMap=surface("asphalt"), concreteMap=surface("concrete"), leaves=surface("foliage"), signMap=shopSigns();
  const signs=new T.MeshStandardMaterial({map:signMap,roughness:.72,side:T.DoubleSide});
  const facade=new T.MeshStandardMaterial({map:facadeMap,vertexColors:true,roughness:.84,side:T.DoubleSide,envMapIntensity:.6});
  const night={value:0};
  facade.onBeforeCompile=shader=>{
    shader.uniforms.facadeNight=night;
    shader.fragmentShader="uniform float facadeNight;\n"+shader.fragmentShader.replace("#include <map_fragment>",`
      float tileIndex=floor(vMapUv.x/1024.0);
      vec2 cell=fract(vec2(vMapUv.x,vMapUv.y));
      vec2 detailUv=vec2((tileIndex+mix(.014,.986,cell.x))/13.0,mix(.014,.986,cell.y));
      vec4 facadeTexel=texture2D(map,detailUv);
      diffuseColor*=facadeTexel;
    `).replace("#include <emissivemap_fragment>",`
      float room=step(.18,cell.x)*step(cell.x,.82)*step(.42,cell.y)*step(cell.y,.86);
      float roomId=fract(sin(dot(floor(vMapUv*vec2(1.,1.)),vec2(127.1,311.7)))*43758.5453);
      float shop=step(5.5,tileIndex)*(1.0-step(7.5,tileIndex))*step(.65,cell.y)*step(cell.y,.88);
      totalEmissiveRadiance+=vec3(1.35,.54,.18)*facadeNight*max(room*step(.79,roomId)*.51,shop*.7);
    `);
  };
  const wet={value:0};
  const road=new T.MeshStandardMaterial({map:asphaltMap,bumpMap:asphaltMap,bumpScale:.014,roughness:.89,vertexColors:true,side:T.DoubleSide,envMapIntensity:1.2});
  road.onBeforeCompile=shader=>{
    shader.uniforms.streetWet=wet;
    shader.fragmentShader="uniform float streetWet;\n"+shader.fragmentShader.replace("#include <roughnessmap_fragment>",`
      #include <roughnessmap_fragment>
      vec2 surface=vMapUv*.29;
      float puddle=sin(surface.x*3.2+sin(surface.y*1.71))*sin(surface.y*2.4+cos(surface.x));
      float standing=smoothstep(.42,.68,puddle)*streetWet;
      roughnessFactor=mix(roughnessFactor,.32,streetWet*.69);
      roughnessFactor=mix(roughnessFactor,.105,standing);
      diffuseColor.rgb*=1.0-.34*streetWet-.12*standing;
    `);
  };
  const concrete=new T.MeshStandardMaterial({map:concreteMap,bumpMap:concreteMap,bumpScale:.027,vertexColors:true,roughness:.96,side:T.DoubleSide});
  return {facade,road,concrete,leaves,signs,night,wet,dispose(){
    for(const resource of [facade,road,concrete,facadeMap,asphaltMap,concreteMap,leaves,signMap,signs])resource.dispose();
  }};
}

const lightPatterns=[
  {sky:[.37,.56,.93],ground:[.14,.10,.078],sun:[1.95,1.53,1.13],h:.82},
  {sky:[.28,.32,.65],ground:[.13,.081,.060],sun:[2.8,.95,.37],h:.19},
  {sky:[.025,.051,.12],ground:[.027,.019,.025],sun:[.16,.23,.56],h:.52},
  {sky:[.21,.27,.34],ground:[.078,.083,.084],sun:[.61,.68,.73],h:.77},
] as const;

export function hdrEnvironments(){
  return lightPatterns.map(({sky,ground,sun,h})=>{
    const w=128,height=64;
    const data=new Float32Array(w*height*4);
    const dir=new T.Vector3(.64,h,-.76).normalize();
    for(let y=0;y<height;y++){
      const polar=Math.PI*(y+.5)/height, elevation=-Math.cos(polar);
      for(let x=0;x<w;x++){
        const azimuth=(x+.5)/w*Math.PI*2;
        const alignment=Math.sin(polar)*(Math.cos(azimuth)*dir.x+Math.sin(azimuth)*dir.z)+elevation*dir.y;
        const hotspot=Math.max(0,alignment)**72*4.5+Math.max(0,alignment)**9*.27;
        const blend=T.MathUtils.smoothstep(elevation,-.15,.49);
        const horizon=1+Math.exp(-Math.abs(elevation)*6.1)*.62;
        const offset=(y*w+x)*4;
        for(let channel=0;channel<3;channel++)data[offset+channel]=T.MathUtils.lerp(ground[channel],sky[channel],blend)*horizon+sun[channel]*hotspot;
        data[offset+3]=1;
      }
    }
    const map=new T.DataTexture(data,w,height,T.RGBAFormat,T.FloatType);
    map.mapping=T.EquirectangularReflectionMapping;map.needsUpdate=true;
    return map;
  });
}
