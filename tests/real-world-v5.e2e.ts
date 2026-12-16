import {expect,test} from "@playwright/test";
import {readFileSync} from "node:fs";

const recordings=JSON.parse(readFileSync("public/v4/audio/manifest.json","utf8")) as {recordings:{id:string;duration:number}[]};

test("the road overlay shows numerical clearance and toggles live collision geometry",async({page})=>{
  const errors:string[]=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.goto("/");
  await expect(page.locator(".mode-tag .online")).toBeVisible();
  const toggle=page.getByRole("button",{name:"Data quality overlay"});
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed","true");
  const readout=page.getByRole("complementary",{name:"Road geometry diagnostics"});
  await expect(readout).toContainText(/Road width [\d.]+ m/);
  await expect(readout).toContainText(/Open width [\d.]+ m/);
  await readout.getByRole("checkbox",{name:"Live collision geometry"}).check();
  await expect(readout.getByRole("checkbox",{name:"Live collision geometry"})).toBeChecked();
  await toggle.click();
  await expect(readout).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the public coverage dashboard reports reviewed imagery, real terrain and denominators",async({page})=>{
  await page.goto("/coverage");
  await expect(page.getByRole("heading",{name:"Surat data coverage"})).toBeVisible();
  await expect(page.getByText(/4 returned frames · 4 reviewed · 0 usable/)).toBeVisible();
  await expect(page.getByText(/98,728 Copernicus GLO-30 surface samples/)).toBeVisible();
  await expect(page.getByText(/97 of 99 queried cells/)).toBeVisible();
  await expect(page.getByText(/0 of 10,519 citywide directory records/)).toBeVisible();
  const response=await page.request.get("/v5/coverage.json");
  const data=await response.json();
  expect(data.imagery.cells).toHaveLength(99);
  expect(data.usableFacadeFrames).toBe(0);
});

test("a real recording pack loads and plays via the horn and sedan controls",async({page})=>{
  const names:string[]=[];
  await page.addInitScript(()=>{
    const decoded=new WeakSet<AudioBuffer>(), used:number[]=[], retired:number[]=[];
    const NativeContext=window.AudioContext;
    const decode=NativeContext.prototype.decodeAudioData;
    const start=AudioBufferSourceNode.prototype.start;
    const stop=AudioBufferSourceNode.prototype.stop;
    let active:AudioContext|undefined;
    window.AudioContext=new Proxy(NativeContext,{
      construct(Context,[options]){
        active=Reflect.construct(Context,["setSinkId" in Context.prototype?{...options,sinkId:{type:"none"}}:options]) as AudioContext;
        return active;
      },
    });
    NativeContext.prototype.decodeAudioData=function(...args){return decode.apply(this,args).then(buffer=>{decoded.add(buffer);return buffer;});};
    AudioBufferSourceNode.prototype.start=function(...args){
      if(this.buffer&&decoded.has(this.buffer))used.push(this.buffer.duration);
      return start.apply(this,args);
    };
    AudioBufferSourceNode.prototype.stop=function(...args){
      if(this.buffer&&decoded.has(this.buffer))retired.push(this.buffer.duration);
      return stop.apply(this,args);
    };
    Object.defineProperty(window,"recordedPlayback",{value:used});
    Object.defineProperty(window,"retiredPlayback",{value:retired});
    Object.defineProperty(window,"recordedPlaybackState",{get:()=>active?.state});
  });
  const seen=async (id:string,list:"recordedPlayback"|"retiredPlayback"="recordedPlayback")=>{
    const duration=recordings.recordings.find(take=>take.id===id)!.duration;
    return page.evaluate(({duration,list})=>(Reflect.get(window,list) as number[]).some(value=>Math.abs(value-duration)<.014),{duration,list});
  };
  page.on("response",response=>{if(response.ok()&&response.url().includes("/v4/audio/"))names.push(response.url());});
  await page.goto("/");
  await expect(page.locator(".mode-tag .online")).toBeVisible();
  await page.mouse.click(250,171);
  await expect.poll(()=>names.some(url=>url.endsWith("/manifest.json"))).toBe(true);
  await expect.poll(()=>page.evaluate(()=>Reflect.get(window,"recordedPlaybackState"))).toBe("running");
  await page.keyboard.press("h");
  await expect.poll(()=>names.some(url=>url.includes("recorded-car-horn"))).toBe(true);
  await expect.poll(()=>seen("recorded-car-horn")).toBe(true);
  await page.getByRole("button",{name:/Metro S/}).click();
  await expect.poll(()=>names.some(url=>url.includes("peugeot-107-idle-reference"))).toBe(true);
  await page.keyboard.down("w");
  try{
    await expect.poll(()=>names.some(url=>url.includes("peugeot-107-driving-reference"))).toBe(true);
    await expect.poll(()=>seen("peugeot-107-driving-reference")).toBe(true);
  }
  finally{await page.keyboard.up("w");}
  await page.getByRole("button",{name:/Select Pulse GT/}).click();
  await expect.poll(()=>seen("peugeot-107-driving-reference","retiredPlayback")).toBe(true);
});
