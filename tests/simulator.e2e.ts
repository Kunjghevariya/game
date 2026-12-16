import { expect, test, type Page } from "@playwright/test";
import type { City } from "../game/geo";
import { serviceSites } from "../game/services";

test.beforeEach(async ({page})=>{
  await page.addInitScript(()=>{
    const key="surat-settings-v1";
    const settings=JSON.parse(localStorage.getItem(key)||"{}");
    if(settings.realLife===undefined)localStorage.setItem(key,JSON.stringify({...settings,realLife:false}));
  });
});

async function boot(page:Page,options?:{softwareGraphics:"Low"}) {
  if(options&&process.env.SURAT_E2E_LOW_GRAPHICS==="1"){
    // Keep rendering enabled on software-backed runners using the game's Low preset.
    await page.addInitScript(quality=>{
      const key="surat-settings-v1";
      const settings=JSON.parse(localStorage.getItem(key)||"{}");
      if(settings.quality===undefined)localStorage.setItem(key,JSON.stringify({...settings,quality}));
    },options.softwareGraphics);
  }
  await page.goto("/");
  await expect(page.getByRole("heading",{name:"Explore Surat."})).toBeVisible();
  await expect(page.locator(".mode-tag .online")).toBeVisible({timeout:40_000});
  await expect(page.getByText("Free roam",{exact:true})).toBeVisible();
}
async function accelerate(page:Page) {
  await page.keyboard.down("w");
  await expect.poll(async()=>Number(await page.getByLabel("Speed in kilometres per hour",{exact:true}).textContent())).toBeGreaterThan(12);
  await page.keyboard.up("w");
}
async function brake(page:Page) {
  await page.keyboard.down("Space");
  await expect.poll(async()=>Number(await page.getByLabel("Speed in kilometres per hour",{exact:true}).textContent())).toBeLessThan(5);
  await page.keyboard.up("Space");
}

async function useTestGamepad(page:Page){
  await page.addInitScript(()=>{
    const pad={id:"Surat gameplay test",index:0,mapping:"standard",connected:true,axes:[0,0,0,0],timestamp:0,
      buttons:Array.from({length:17},()=>({value:0,pressed:false,touched:false}))};
    Object.defineProperty(navigator,"getGamepads",{value:()=>[pad]});
  });
}

test("drive both prototype vehicle classes, switch cameras, walk and take off",async({page})=>{
  const faults:string[]=[];
  page.on("pageerror",e=>faults.push(e.message));
  await boot(page);
  await expect(page.getByRole("button",{name:"Select Pulse GT, Sports car"})).toHaveAttribute("aria-pressed","true");
  await accelerate(page);
  await brake(page);
  await page.keyboard.press("c");
  await expect(page.getByText("Cockpit camera",{exact:true})).toBeVisible();
  await page.keyboard.press("c");
  await expect(page.getByText("Cinematic camera",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Select Apex 900, Motorcycle"}).click();
  await expect(page.getByRole("button",{name:"Select Apex 900, Motorcycle"})).toHaveAttribute("aria-pressed","true");
  await accelerate(page);
  await brake(page);
  await page.keyboard.press("e");
  await expect(page.getByText("ON FOOT",{exact:true})).toBeVisible();
  await page.keyboard.down("w");
  await page.waitForTimeout(650);
  await page.keyboard.up("w");
  await page.keyboard.press("Space");
  await page.getByRole("button",{name:"Fly drone (F)"}).click();
  await expect(page.getByLabel("Drone altitude",{exact:true})).toBeVisible();
  const altitude=Number(await page.getByLabel("Drone altitude",{exact:true}).textContent());
  await page.keyboard.down("Space");
  await expect.poll(async()=>Number(await page.getByLabel("Drone altitude",{exact:true}).textContent())).toBeGreaterThan(altitude+2);
  await page.keyboard.up("Space");
  await expect(page.getByRole("button",{name:"Land drone (F)"})).toBeVisible();
  expect(faults).toEqual([]);
});

test("load real PMTiles, route from search, and start and stop mission activity",async({page})=>{
  const faults:string[]=[];
  page.on("pageerror",e=>faults.push(e.message));
  const range=page.waitForResponse(response=>response.url().includes("/surat.pmtiles")&&response.status()===206);
  await boot(page);
  await range;
  await page.keyboard.press("m");
  const dialog=page.getByRole("dialog",{name:"City map"});
  await expect(dialog).toBeVisible();
  await dialog.getByRole("textbox",{name:"Search locations"}).fill("Surat Castle");
  await dialog.getByRole("button",{name:/Surat Castle.*Historic Site/i}).first().click();
  await expect(dialog.locator(".destination-card")).toContainText(/km by road/i);
  await expect(dialog.locator(".map-pin")).toBeVisible();
  await expect.poll(async()=>Promise.all(page.workers().map(worker=>worker.evaluate(()=>self.name).catch(()=>"")))).toContain("Surat routing");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.locator(".route-hud")).toContainText("Surat Castle");
  await page.getByRole("button",{name:/Taxi shift Pick up/}).click();
  await expect(page.locator(".mode-tag")).toContainText("Taxi shift");
  await expect(page.locator(".route-hud")).toContainText("Stop 1/2");
  await expect(page.getByRole("button",{name:"Select Metro S, Sedan"})).toHaveAttribute("aria-pressed","true");
  await page.getByRole("button",{name:"End active mission"}).click();
  await expect(page.locator(".mode-tag")).toContainText("Free roam");
  expect(faults).toEqual([]);
});

test("pause resumes play and applies weather, time and quality controls",async({page})=>{
  await boot(page,{softwareGraphics:"Low"});
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog",{name:"Paused"})).toBeVisible();
  await page.getByRole("button",{name:"Resume exploration"}).click();
  await expect(page.getByRole("dialog",{name:"Paused"})).toBeHidden();
  await page.getByRole("button",{name:"Settings",exact:true}).click();
  const settings=page.getByRole("dialog",{name:"Settings"});
  const medium=settings.getByRole("button",{name:"Medium",exact:true});
  await medium.click();
  await expect(medium).toHaveAttribute("aria-pressed","true");
  await settings.getByRole("button",{name:"Low",exact:true}).click();
  await settings.getByRole("button",{name:"Rain",exact:true}).click();
  await expect(settings.getByRole("button",{name:"Rain",exact:true})).toHaveAttribute("aria-pressed","true");
  await settings.getByRole("switch",{name:"Day and night cycle"}).click();
  await expect(settings.getByRole("switch",{name:"Day and night cycle"})).toHaveAttribute("aria-checked","false");
  await settings.getByRole("slider",{name:/Time of day/i}).fill("21.5");
  await settings.getByRole("button",{name:"Close dialog"}).click();
  await expect(page.locator(".place-meta")).toContainText("21:30");
  await page.reload();
  await expect(page.getByText("Free roam",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Settings",exact:true}).click();
  await expect(settings.getByRole("button",{name:"Low",exact:true})).toHaveAttribute("aria-pressed","true");
});

test.describe("touch viewport",()=>{
  test.use({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  test("uses a compact layout, low default graphics and touch vehicle input",async({page})=>{
    await boot(page);
    await expect(page.getByRole("button",{name:"Steer left"})).toBeVisible();
    const throttle=page.getByRole("button",{name:"Accelerate"});
    await expect(throttle).toBeVisible();
    const bounds=await throttle.boundingBox();
    expect(bounds).toBeTruthy();
    const handbrake=await page.getByRole("button",{name:"Handbrake",exact:true}).boundingBox();
    const speedometer=await page.locator(".speedometer").boundingBox();
    expect(handbrake).toBeTruthy();
    expect(speedometer).toBeTruthy();
    expect(speedometer!.y+speedometer!.height).toBeLessThan(handbrake!.y);
    const client=await page.context().newCDPSession(page);
    const x=bounds!.x+bounds!.width/2,y=bounds!.y+bounds!.height/2;
    await client.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]});
    await expect.poll(async()=>Number(await page.getByLabel("Speed in kilometres per hour",{exact:true}).textContent())).toBeGreaterThan(6);
    await client.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    await page.getByRole("button",{name:"Settings",exact:true}).tap();
    await expect(page.getByRole("button",{name:"Low",exact:true})).toHaveAttribute("aria-pressed","true");
    const overflows=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);
    expect(overflows).toBe(false);
  });
});

test("finish a landmark hunt by flying to Dutch Garden and keep the discovery after reload",async({page})=>{
  test.setTimeout(110_000);
  const nearChunks=new Set<string>();
  page.on("response",r=>{
    if(r.ok()&&r.url().includes("/data/chunks/"))nearChunks.add(r.url());
  });
  await useTestGamepad(page);
  await boot(page);
  await page.getByRole("button",{name:/Landmark hunt Discover/}).click();
  await expect(page.locator(".route-hud")).toContainText("Dutch Garden");
  const initial=nearChunks.size;
  await page.keyboard.press("f");
  const altitude=page.getByLabel("Drone altitude",{exact:true});
  await expect(altitude).toBeVisible();
  await page.keyboard.down("Shift");
  await page.keyboard.down("Space");
  await expect.poll(async()=>Number(await altitude.textContent()),{timeout:25_000}).toBeGreaterThan(64);
  await page.keyboard.up("Space");
  const platform=await page.evaluate(async()=>{
    const city=await fetch("/data/city.json").then(response=>response.json());
    const garden=city.landmarks.find((item:{name:string})=>item.name.toLowerCase()==="dutch garden");
    return garden.point as [number,number];
  });
  await page.waitForFunction(([targetX,targetZ])=>{
    const node=document.querySelector<HTMLElement>(".place-hud")!;
    const {worldX,worldZ,worldYaw}=node.dataset;
    const dx=targetX-Number(worldX),dz=targetZ-Number(worldZ),yaw=Number(worldYaw),distance=Math.hypot(dx,dz);
    const axes=navigator.getGamepads()[0]!.axes as number[];
    if(distance<23){axes[0]=0;axes[1]=0;return true;}
    const axis=(value:number)=>Math.abs(value)<.001?0:-Math.sign(value)*(.19+.81*Math.abs(value));
    axes[0]=axis((dx*Math.cos(yaw)-dz*Math.sin(yaw))/distance);
    axes[1]=axis((dx*Math.sin(yaw)+dz*Math.cos(yaw))/distance);
    return false;
  },platform,{polling:"raf",timeout:52_000});
  await page.keyboard.up("Shift");
  await page.keyboard.down("q");
  await expect(page.locator(".mode-tag")).toContainText("Free roam",{timeout:20_000});
  await page.keyboard.up("q");
  expect(nearChunks.size).toBeGreaterThan(initial);
  await expect(page.locator(".notice")).toContainText("Landmark hunt completed");
  await page.getByRole("button",{name:"Progress",exact:true}).click();
  await expect(page.getByText("Missions completed")).toBeVisible();
  await expect(page.locator(".summary-row").filter({hasText:"Missions completed"})).toContainText("1");
  await page.reload();
  await expect(page.getByText("Free roam",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Progress",exact:true}).click();
  await expect(page.locator(".summary-row").filter({hasText:"Landmarks discovered"})).toContainText("1");
});

test("Gujarati and Hindi settings survive reload and photo mode downloads a PNG",async({page})=>{
  const faults:string[]=[];
  page.on("pageerror",e=>faults.push(e.message));
  page.on("console",message=>{if(message.type()==="error"&&message.text().includes("Shader Error"))faults.push(message.text());});
  await boot(page,{softwareGraphics:"Low"});
  await page.getByRole("button",{name:"Settings",exact:true}).click();
  await page.getByRole("button",{name:"ગુજરાતી",exact:true}).click();
  await expect(page.locator("html")).toHaveAttribute("lang","gu");
  await expect(page.getByRole("dialog",{name:"સેટિંગ્સ"})).toBeVisible();
  await page.getByRole("button",{name:"हिन्दी",exact:true}).click();
  await expect(page.locator("html")).toHaveAttribute("lang","hi");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang","hi");
  await page.getByRole("button",{name:"सेटिंग्स",exact:true}).click();
  await page.getByRole("button",{name:"English",exact:true}).click();
  await page.getByRole("button",{name:"High",exact:true}).click();
  await page.getByRole("button",{name:"Close dialog"}).click();
  await page.keyboard.press("p");
  const [,download]=await Promise.all([page.getByRole("button",{name:"Save photo"}).click(),page.waitForEvent("download")]);
  expect(download.suggestedFilename()).toMatch(/^surat-photo-\d+\.png$/);
  const file=await download.path();
  const {readFile}=await import("node:fs/promises");
  expect((await readFile(file!)).subarray(1,4).toString()).toBe("PNG");
  await page.getByRole("button",{name:"Leave photo mode"}).click();
  await expect(page.getByText("Free roam",{exact:true})).toBeVisible();
  expect(faults).toEqual([]);
});

test("fuel service charges credits and restores the correct vehicle at the station",async({page})=>{
  await page.addInitScript(()=>localStorage.setItem("surat-garage-v2",JSON.stringify({balance:250,fleet:{sports:{fuel:55,condition:88}}})));
  await useTestGamepad(page);
  await boot(page,{softwareGraphics:"Low"});
  await expect(page.locator(".vehicle-status button")).toContainText(/55%|56%/);
  const {readFile}=await import("node:fs/promises");
  const city=JSON.parse(await readFile("public/data/city.json","utf8")) as City;
  const fuelStop=serviceSites(city).find(site=>site.id==="nanpura-fuel");
  if(!fuelStop)throw new Error("The city data does not include the Nanpura fuel stop");
  // Stop on a browser frame so slow remote polling cannot keep the accelerator held past the station.
  const stopped=await page.waitForFunction(([x,z])=>{
    const hud=document.querySelector<HTMLElement>(".place-hud");
    if(!hud)return false;
    const {worldX,worldZ,speed}=hud.dataset;
    const distance=Math.hypot(Number(worldX)-x,Number(worldZ)-z);
    const {buttons}=navigator.getGamepads()[0]!;
    const handbrake=buttons[0]!,throttle=buttons[7]!;
    if(!handbrake.pressed&&distance>=17){
      Object.assign(throttle,{pressed:true,value:.55});
      return false;
    }
    Object.assign(throttle,{pressed:false,value:0});
    Object.assign(handbrake,{pressed:true,value:1});
    return Number(speed)<=5?distance:false;
  },fuelStop.point,{polling:"raf",timeout:35_000});
  expect(await stopped.jsonValue()).toBeLessThan(19);
  await page.getByRole("button",{name:"Open services"}).click();
  const service=page.getByRole("dialog",{name:"Services"});
  const station=service.locator(".service-row").filter({hasText:"Nanpura Fuel Stop"});
  await station.getByRole("button",{name:/Fuel · \d+/}).click();
  await expect(service.getByText("Fuel purchased",{exact:true})).toBeVisible();
  await expect(service.locator(".service-status")).toContainText("100%");
  await expect(service.locator(".service-status")).toContainText("213");
});

test("walk into Nanpura Motor Works, move in the room and return outside",async({page})=>{
  const faults:string[]=[];
  page.on("pageerror",e=>faults.push(e.message));
  await boot(page);
  await page.keyboard.press("e");
  await expect(page.getByText("ON FOOT",{exact:true})).toBeVisible();
  await page.keyboard.down("Shift");
  await page.keyboard.down("a");
  await page.keyboard.down("s");
  await page.waitForTimeout(2500);
  await page.keyboard.up("a");
  await page.waitForTimeout(1660);
  await page.keyboard.up("s");
  await page.keyboard.up("Shift");
  await page.keyboard.press("e");
  await expect(page.locator(".place-hud h2")).toContainText("Nanpura Motor Works");
  await page.keyboard.down("w");
  await page.waitForTimeout(380);
  await page.keyboard.up("w");
  await page.keyboard.press("e");
  await expect(page.locator(".place-hud h2")).not.toContainText("Nanpura Motor Works");
  expect(faults).toEqual([]);
});

test("optional weather applies a requested monsoon snapshot and standard gamepad throttle moves the car",async({page})=>{
  await useTestGamepad(page);
  let requested=0;
  await page.route("https://api.open-meteo.com/v1/forecast**",async route=>{
    requested++;
    await route.fulfill({json:{current:{time:"2026-12-15T18:45",rain:8,precipitation:8,weather_code:63}}});
  });
  await boot(page);
  expect(requested).toEqual(0);
  await expect(page.getByLabel("Gamepad connected")).toBeVisible();
  await page.getByRole("button",{name:"Settings",exact:true}).click();
  const dialog=page.getByRole("dialog",{name:"Settings"});
  await dialog.getByRole("button",{name:"Copy current conditions"}).click();
  await expect(dialog.getByRole("button",{name:"Monsoon",exact:true})).toHaveAttribute("aria-pressed","true");
  expect(requested).toEqual(1);
  await dialog.getByRole("button",{name:"Close dialog"}).click();
  await page.evaluate(()=>{
    const pad=navigator.getGamepads()[0]!;
    Object.assign(pad.buttons[7],{pressed:true,value:1});
  });
  await expect.poll(async()=>Number(await page.getByLabel("Speed in kilometres per hour").textContent())).toBeGreaterThan(12);
  await page.evaluate(()=>{
    const pad=navigator.getGamepads()[0]!;
    Object.assign(pad.buttons[7],{pressed:false,value:0});
  });
});

test("all eight vehicle assets load and move under their own power",async({page})=>{
  const faults:string[]=[];
  const requested=new Set<string>();
  page.on("pageerror",e=>faults.push(e.message));
  page.on("response",r=>{
    if(r.ok()&&r.url().includes("/models/"))requested.add(new URL(r.url()).pathname);
  });
  await boot(page,{softwareGraphics:"Low"});
  for(const [name,id] of [
    ["Pulse GT","sports"],["Apex 900","motorcycle"],["Terra X","suv"],["Metro S","sedan"],
    ["Metro H","hatchback"],["Tempo","scooter"],["Surat Auto","rickshaw"],["Tapi Transit","bus"],
  ]){
    const card=page.getByRole("button",{name:new RegExp(`^Select ${name},`)});
    await card.click();
    await expect(card).toHaveAttribute("aria-pressed","true");
    await page.keyboard.press("r");
    await accelerate(page);
    await brake(page);
    await expect.poll(()=>requested.has(`/models/${id}.glb`)).toBe(true);
  }
  expect(faults).toEqual([]);
});

test("independent mixer levels persist, mute stays muted, and reset restores defaults",async({page})=>{
  await boot(page,{softwareGraphics:"Low"});
  await page.getByRole("button",{name:"Settings",exact:true}).click();
  const settings=page.getByRole("dialog",{name:"Settings"});
  await settings.getByText("Spatial audio mixer",{exact:true}).click();
  const engine=settings.getByRole("slider",{name:"Engine volume"});
  const traffic=settings.getByRole("slider",{name:"Traffic volume"});
  await engine.fill(".26");
  await traffic.fill(".42");
  await settings.getByRole("button",{name:"Mute audio"}).click();
  await boot(page);
  await page.getByRole("button",{name:"Settings",exact:true}).click();
  await expect(settings.getByRole("button",{name:"Unmute audio"})).toBeVisible();
  await settings.getByText("Spatial audio mixer",{exact:true}).click();
  await expect(engine).toHaveValue("0.26");
  await expect(traffic).toHaveValue("0.42");
  await settings.getByRole("button",{name:"Reset audio levels"}).click();
  await expect(engine).toHaveValue("0.8");
  await expect(traffic).toHaveValue("0.6");
});

test("Real Life mode has a cockpit and lets players route to a source-backed business",async({page})=>{
  await boot(page);
  await page.getByRole("button",{name:"Real Life Mode",exact:true}).click();
  await expect(page.locator(".mode-tag")).toContainText("Real Life Mode");
  await expect(page.getByRole("button",{name:"Real Life Mode",exact:true})).toHaveAttribute("aria-pressed","true");
  await page.keyboard.press("c");
  await expect(page.getByText("Cinematic camera",{exact:true})).toBeVisible();
  await page.keyboard.press("c");
  await expect(page.getByText("Chase camera",{exact:true})).toBeVisible();
  await page.keyboard.press("m");
  const map=page.getByRole("dialog",{name:"City map"});
  await map.getByRole("textbox",{name:"Search locations"}).fill("Anand Hospital - Surat");
  await map.getByRole("button",{name:/Anand Hospital - Surat hospital/i}).click();
  await expect(map.locator(".destination-card")).toContainText("Anand Hospital - Surat");
  await expect(map.locator(".destination-card")).toContainText(/km by road/i);
  const evidence=map.getByLabel("Business source details");
  await expect(evidence).toContainText("Mapped by OpenStreetMap");
  await expect(evidence).toContainText("Entrance unconfirmed");
  await evidence.getByRole("button",{name:"Suggest a correction"}).click();
  await evidence.getByLabel("Correction note").fill("Survey fixture. Recheck the public-side entrance.");
  await evidence.getByRole("button",{name:"Save locally"}).click();
  await expect(evidence.getByRole("status")).toContainText("Correction saved on this device");
  await expect(evidence.getByRole("button",{name:"Route to suggested point"})).toBeVisible();
});

test("Real Life preview mounts a nearby licensed GLB fixture",async({page})=>{
  const files=await import("node:fs/promises");
  const model=await files.readFile("public/models/sports.glb");
  await page.route("**/pilot/reconstruction/manifest.json",route=>route.fulfill({json:{schema:1,assets:[{
    id:"synthetic-integration-fixture",type:"glb",url:"fixture.glb",collision:null,footprints:[],
    center:[-490,174],transform:{translation:[-490,2,174],yaw:0,scale:1},
    source:{author:"Surat Open World",license:"owned-with-permission",reference:"Bundled original test vehicle"},
  }]}}));
  await page.route("**/pilot/reconstruction/fixture.glb",route=>route.fulfill({body:model,contentType:"model/gltf-binary"}));
  await boot(page);
  await page.getByRole("button",{name:"Real Life Mode",exact:true}).click();
  await expect(page.getByText("1 captured models",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Real Life Mode",exact:true}).click();
  await expect(page.getByText("1 captured models",{exact:true})).toBeHidden();
});

test("the audio graph produces a signal and the master mute silences its output",async({page})=>{
  await page.addInitScript(()=>{
    const NativeContext=window.AudioContext;
    if("setSinkId" in NativeContext.prototype){
      window.AudioContext=new Proxy(NativeContext,{
        construct(Context,[options]){
          return Reflect.construct(Context,[{...options,sinkId:{type:"none"}}]);
        },
      });
    }
    const create=AudioContext.prototype.createDynamicsCompressor;
    AudioContext.prototype.createDynamicsCompressor=function(){
      const compressor=create.call(this);
      const analyser=this.createAnalyser();analyser.fftSize=256;
      compressor.connect(analyser);
      Object.assign(window,{suratAudioLevel:()=>{
        const data=new Float32Array(analyser.fftSize);
        analyser.getFloatTimeDomainData(data);
        return Math.sqrt(data.reduce((sum,value)=>sum+value*value,0)/data.length);
      }});
      return compressor;
    };
  });
  await boot(page);
  await page.keyboard.down("w");
  const level=()=>page.evaluate(()=>Reflect.get(window,"suratAudioLevel")?.()??0) as Promise<number>;
  await expect.poll(level).toBeGreaterThan(.001);
  await page.keyboard.up("w");
  await page.getByRole("button",{name:"Mute audio",exact:true}).click();
  await expect.poll(level).toBeLessThan(.00015);
});

for(const format of ["points","tiles","splat"] as const)test(`Real Life streams a local ${format} fixture`,async({page})=>{
  const extension={points:"ply",tiles:"json",splat:"splat"}[format];
  await page.route("**/pilot/reconstruction/manifest.json",route=>route.fulfill({json:{schema:1,assets:[{
    id:`survey-${format}-fixture`,type:format,url:`fixture.${extension}`,collision:null,footprints:[],
    center:[-492,174],transform:{translation:[-492,1.2,174],yaw:0,scale:1},
    source:{author:"Surat Open World",license:"owned-with-permission",reference:"Synthetic integration fixture"},
  }]}}));
  if(format==="points")await page.route("**/pilot/reconstruction/fixture.ply",route=>route.fulfill({body:[
    "ply","format ascii 1.0","element vertex 3","property float x","property float y","property float z",
    "end_header","0 1 0","1 1 0","0 2 0","",
  ].join("\n"),contentType:"application/octet-stream"}));
  if(format==="tiles"){
    const {readFile}=await import("node:fs/promises");
    const buffer=await readFile("public/models/sports.glb");
    await page.route("**/pilot/reconstruction/fixture.json",route=>route.fulfill({json:{asset:{version:"1.1"},geometricError:0,root:{
      content:{uri:"tile.glb"},boundingVolume:{box:[0,0,0,4,0,0,0,4,0,0,0,4]},geometricError:0,refine:"ADD",
    }}}));
    await page.route("**/pilot/reconstruction/tile.glb",route=>route.fulfill({body:buffer,contentType:"model/gltf-binary"}));
  }
  if(format==="splat"){
    const splat=Buffer.alloc(32);
    [0,1,0,.16,.16,.16].forEach((value,i)=>splat.writeFloatLE(value,i*4));
    Buffer.from([210,190,90,220,255,128,128,128]).copy(splat,24);
    await page.route("**/pilot/reconstruction/fixture.splat",route=>route.fulfill({body:splat,contentType:"application/octet-stream"}));
  }
  await boot(page);
  if(format==="splat"){
    await page.getByRole("button",{name:"Settings",exact:true}).click();
    const settings=page.getByRole("dialog",{name:"Settings"});
    await settings.getByRole("button",{name:"High",exact:true}).click();
    await settings.getByRole("button",{name:"Close dialog"}).click();
  }
  await page.getByRole("button",{name:"Real Life Mode",exact:true}).click();
  await expect(page.getByText("1 captured models",{exact:true})).toBeVisible();
});

test("quiet exploration turns off simulated traffic and persists the choice",async({page})=>{
  await boot(page);
  await page.getByRole("button",{name:"Settings",exact:true}).click();
  const settings=page.getByRole("dialog",{name:"Settings"});
  const traffic=settings.getByRole("switch",{name:"Traffic and pedestrians"});
  await expect(traffic).toHaveAttribute("aria-checked","true");
  await traffic.click();
  await settings.getByRole("button",{name:"Close dialog"}).click();
  await expect(page.getByText("Traffic off",{exact:true})).toBeVisible();
  await boot(page);
  await expect(page.getByText("Traffic off",{exact:true})).toBeVisible();
});
