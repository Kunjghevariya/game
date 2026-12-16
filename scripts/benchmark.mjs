import {createRequire} from "node:module";
import {mkdir,writeFile} from "node:fs/promises";
const require=createRequire(process.cwd()+"/package.json");
const {chromium}=require("playwright");
const url=process.env.BENCH_URL||"http://localhost:3140";
const dir=process.env.BENCH_DIR||"/tmp/surat-v2-evidence/run";
const quality=process.env.BENCH_QUALITY||"";
const realism=process.env.BENCH_REAL_LIFE==="1";
const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||"chrome",args:["--enable-webgl","--ignore-gpu-blocklist","--enable-precise-memory-info"]});
await mkdir(dir,{recursive:true});
try{
 const mobile=process.env.BENCH_MOBILE==="1";
 const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:900},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1});
 const cdp=await page.context().newCDPSession(page);
 await cdp.send("Network.enable");await cdp.send("Network.setCacheDisabled",{cacheDisabled:true});
 let transferred=0;const errors=[];
 cdp.on("Network.loadingFinished", x=>transferred+=x.encodedDataLength);
 page.on("pageerror",e=>errors.push(e.message));
 page.on("console",message=>{if(message.type()==="error"&&message.text().includes("Shader Error"))errors.push(message.text());});
 if(quality)await page.addInitScript(value=>localStorage.setItem("surat-settings-v1",JSON.stringify({quality:value})),quality);
 await page.addInitScript(()=>{
  const probe=window.suratProbe={frames:[],draws:[],mark:0,renderer:"",size:[0,0],resources:{}};
  let count=0;
  const T=WebGL2RenderingContext.prototype;
  for(const name of ["drawArrays","drawElements","drawArraysInstanced","drawElementsInstanced","drawRangeElements"]){
    const draw=T[name];if(!draw)continue;
    T[name]=function(...args){
      if(this.canvas.closest(".scene")){
        count++;
        if(!probe.renderer){
          const debug=this.getExtension("WEBGL_debug_renderer_info");
          probe.renderer=debug?this.getParameter(debug.UNMASKED_RENDERER_WEBGL):this.getParameter(this.RENDERER);
          probe.size=[this.drawingBufferWidth,this.drawingBufferHeight];
        }
      }
      return draw.apply(this,args);
    };
  }
  for(const label of ["Texture","Buffer","Framebuffer","Renderbuffer","Program","VertexArray"]){
    const create=T["create"+label],remove=T["delete"+label],tracked=new WeakSet();
    if(!create||!remove)continue;
    T["create"+label]=function(...args){
      const value=create.apply(this,args);
      if(value&&this.canvas.closest(".scene")){tracked.add(value);probe.resources[label]=(probe.resources[label]||0)+1;}
      return value;
    };
    T["delete"+label]=function(value,...args){
      if(value&&tracked.delete(value))probe.resources[label]--;
      return remove.apply(this,[value,...args]);
    };
  }
  function sample(now){
    if(probe.mark&&probe.frames.length<700){probe.frames.push(now-probe.mark);probe.draws.push(count);}
    probe.mark=now;count=0;requestAnimationFrame(sample);
  }
  requestAnimationFrame(sample);
 });
 const start=Date.now();
 await page.goto(url,{waitUntil:"domcontentloaded"});
 await page.locator(".mode-tag .online").waitFor({timeout:30000});
 const readyMs=Date.now()-start;
 await page.waitForTimeout(Math.max(0,5000-readyMs));
 const initialBytes=transferred;
 const life=page.getByRole("button",{name:"Real Life Mode",exact:true});
 if(await life.count()&&((await life.getAttribute("aria-pressed"))==="true")!==realism){
   await life.click();
   await page.locator(".mode-tag").filter({hasText:realism?"Real Life Mode":"Free roam"}).waitFor();
 }
 async function setTime(hour,weather="Clear"){
   await page.getByRole("button",{name:"Settings",exact:true}).click();
   const dialog=page.getByRole("dialog",{name:"Settings"});
   await dialog.getByRole("button",{name:weather,exact:true}).click();
   const cycle=dialog.getByRole("switch",{name:"Day and night cycle"});
   if(await cycle.getAttribute("aria-checked")==="true")await cycle.click();
   await dialog.getByRole("slider",{name:/Time of day/i}).fill(String(hour));
   await dialog.getByRole("button",{name:"Close dialog"}).click();
   await page.waitForTimeout(300);
 }
 async function measurement(label){
   await page.evaluate(()=>{window.suratProbe.frames=[];window.suratProbe.draws=[];});
   await page.waitForTimeout(2400);
   const m=await page.evaluate(()=>{
     const p=window.suratProbe,a=p.frames.slice(2).sort((a,b)=>a-b), d=p.draws.slice(2).sort((a,b)=>a-b);
     const entries=performance.getEntriesByType("resource").filter(e=>e.name.includes("/data/chunks/")&&e.responseEnd<=5000);
     const dur=entries.map(e=>e.duration).sort((a,b)=>a-b);
     const median=a=>a[Math.floor(a.length*.5)]||0;
     return {fps:Math.round(1000*a.length/a.reduce((s,v)=>s+v,0)*10)/10,medianMs:median(a),p95Ms:a[Math.floor(a.length*.95)],drawsMedian:median(d),drawsP95:d[Math.floor(d.length*.95)],heapMiB:performance.memory?.usedJSHeapSize/1048576,renderer:p.renderer,drawingBuffer:p.size,webglResources:p.resources,sectors:dur.length,sectorMedianMs:median(dur),sectorP95Ms:dur[Math.floor(dur.length*.95)]};
   });
   console.log(label,JSON.stringify(m));
   return m;
 }
 await setTime(13);
 await page.screenshot({path:dir+"/spawn.png"});
 await page.keyboard.down("w");await page.waitForTimeout(820);await page.keyboard.up("w");
 await page.screenshot({path:dir+"/day.png"});
 const day=await measurement("day");
 let monsoon;
 if(process.env.BENCH_MONSOON==="1"){
   await setTime(17.35,"Monsoon");
   await page.keyboard.down("w");await page.waitForTimeout(800);await page.keyboard.up("w");
   await page.screenshot({path:dir+"/monsoon.png"});
   monsoon=await measurement("monsoon");
 }
 if(!mobile&&!quality&&!realism){
   await page.keyboard.press("r");await setTime(21);
   await page.keyboard.press("l");await page.keyboard.down("w");await page.waitForTimeout(850);await page.keyboard.up("w");
   await page.screenshot({path:dir+"/night.png"});
   await setTime(17.35);
   await page.getByRole("button",{name:"Select Apex 900, Motorcycle"}).click();
   await page.keyboard.down("w");await page.waitForTimeout(1100);await page.keyboard.up("w");
   await page.screenshot({path:dir+"/motorcycle.png"});
   await page.keyboard.down("Space");await page.waitForTimeout(1300);await page.keyboard.up("Space");
   await page.keyboard.press("e");
   await page.getByText("ON FOOT",{exact:true}).waitFor({timeout:6000});
   await page.keyboard.down("w");await page.waitForTimeout(450);await page.keyboard.up("w");
   await page.screenshot({path:dir+"/walking.png"});
   await page.keyboard.press("f");await page.keyboard.down("Space");await page.waitForTimeout(1750);await page.keyboard.up("Space");
   await page.screenshot({path:dir+"/drone.png"});
   await page.keyboard.press("m");const map=page.getByRole("dialog",{name:"City map"});
   await map.getByRole("button",{name:/Surat Castle.*Historic Site/i}).first().click();
   await map.locator(".map-pin").waitFor({state:"visible"});
   await page.waitForTimeout(600);await page.screenshot({path:dir+"/gps.png"});
 }
 const summary={url,quality:quality||"default",realLife:realism,viewport:mobile?"390x844 touch emulation":"1440x900",readyMs,initialBytes,day,monsoon,errors};
 await writeFile(dir+"/metrics.json",JSON.stringify(summary,null,2)+"\n");
 console.log(JSON.stringify(summary));
 if(errors.length)process.exitCode=1;
}finally{await browser.close();}
