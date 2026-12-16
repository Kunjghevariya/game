import { createServer } from "node:http";
import { readFile,writeFile,mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import sharp from "sharp";

const fleet=["sports","motorcycle","suv","sedan","hatchback","scooter","rickshaw","bus"];
const selected=process.argv[2]?[process.argv[2]]:fleet;
if(!selected.every(id=>fleet.includes(id)))throw Error("Unknown garage vehicle");

const html=`<!doctype html><html><body style="margin:0">
<script type="importmap">{"imports":{"three":"/lib/build/three.module.js","three/addons/":"/lib/examples/jsm/"}}</script>
<script type="module">
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
const scene=new T.Scene(), camera=new T.PerspectiveCamera(35,480/230,.1,70);
const gl=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
gl.setSize(480,230);
gl.setClearColor(0x000000,0);
gl.toneMapping=T.ACESFilmicToneMapping;gl.toneMappingExposure=1.67;
scene.add(new T.HemisphereLight(0xe9e6ff,0xbca1dc,3.1));
function light(c,p,strength){const l=new T.DirectionalLight(c,strength);l.position.set(...p);scene.add(l);}
light(0xffe3ff,[-3,6,5],3.3);light(0xb0acff,[5,4,0],2.0);light(0xffbfad,[2,3,-4],2.1);
document.body.append(gl.domElement);
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
let mesh;
window.draw=async(id)=>{
  if(mesh)scene.remove(mesh);
  mesh=(await loader.loadAsync("/models/"+id+".glb")).scene;
  scene.add(mesh);
  const box=new T.Box3().setFromObject(mesh), c=box.getCenter(new T.Vector3()), size=box.getSize(new T.Vector3());
  const fit=Math.max(size.z,size.y*1.5);
  camera.position.set(c.x-fit*1.09,c.y+fit*.50,c.z+fit*.83);
  camera.lookAt(c.x,c.y-.01,c.z);
  gl.render(scene,camera);
};
</script></body></html>`;

const server=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,"http://localhost");
    if(url.pathname==="/"){res.setHeader("Content-Type","text/html");res.end(html);return;}
    if(!/^\/(lib|models)\/[a-zA-Z0-9_./-]+$/.test(url.pathname)||url.pathname.includes("..")){res.writeHead(404).end();return;}
    const file=url.pathname.startsWith("/lib/")?join("node_modules/three",url.pathname.slice(5)):join("public",url.pathname.slice(1));
    res.setHeader("Content-Type",file.endsWith(".js")?"text/javascript":"model/gltf-binary");
    res.end(await readFile(file));
  }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
let browser;
try{
  browser=await chromium.launch({...(process.env.PLAYWRIGHT_CHANNEL?{channel:process.env.PLAYWRIGHT_CHANNEL}:{}),args:["--enable-webgl","--ignore-gpu-blocklist","--enable-unsafe-swiftshader"]});
  const page=await browser.newPage({viewport:{width:480,height:230}});
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.waitForFunction(()=>typeof window.draw==="function");
  await mkdir("public/garage",{recursive:true});
  for(const id of selected){
    await page.evaluate(id=>window.draw(id),id);
    const frame=await page.locator("canvas").screenshot({omitBackground:true});
    await writeFile(`public/garage/${id}.webp`,await sharp(frame).webp({quality:88}).toBuffer());
  }
  console.log(`Rendered ${selected.length} garage previews.`);
}finally{
  await browser?.close();
  server.close();
}
