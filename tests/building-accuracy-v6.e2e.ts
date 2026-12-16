import {expect,test} from "@playwright/test";
import {readFileSync} from "node:fs";
const manifest=JSON.parse(readFileSync("public/v6/manifest.json","utf8"));

test("V6 serves real architectural coverage, streams the source records, and still drives",async({page},testInfo)=>{
  const errors:string[]=[], loaded:string[]=[];
  page.on("pageerror",error=>errors.push(error.message));
  page.on("response",response=>{if(response.ok()&&response.url().includes("/v6/architecture/"))loaded.push(response.url());});
  await page.goto("/coverage");
  await expect(page.getByRole("heading",{name:"Mapped building architecture (V6)"})).toBeVisible();
  const inventory=await page.request.get("/v6/manifest.json");
  expect(await inventory.json()).toMatchObject({coverage:manifest.coverage,surveyedBuildings:0,photoVerifiedFacades:0});
  await page.addInitScript(()=>{
    const key="surat-settings-v1";
    const settings=JSON.parse(localStorage.getItem(key)||"{}");
    localStorage.setItem(key,JSON.stringify({...settings,quality:"Low",realLife:true}));
  });
  await page.goto("/");
  await expect(page.locator(".mode-tag .online")).toBeVisible({timeout:45_000});
  await expect.poll(()=>loaded.length).toBeGreaterThan(0);
  await expect(page.locator("canvas").first()).toBeVisible();
  await page.screenshot({path:testInfo.outputPath("v6-nanpura.png")});
  await page.keyboard.down("w");
  try{await expect.poll(async()=>Number(await page.getByLabel("Speed in kilometres per hour",{exact:true}).textContent())).toBeGreaterThan(5);}
  finally{await page.keyboard.up("w");}
  expect(errors).toEqual([]);
});

test("missing optional architecture never blocks the original city's collision-safe startup",async({page})=>{
  let failed=0;
  const errors:string[]=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.route("**/v6/architecture/*.json",async route=>{failed++;await route.fulfill({status:503,body:"Unavailable"});});
  await page.addInitScript(()=>{
    localStorage.setItem("surat-settings-v1",JSON.stringify({quality:"Low",realLife:true}));
  });
  await page.goto("/");
  await expect(page.locator(".mode-tag .online")).toBeVisible({timeout:45_000});
  await expect.poll(()=>failed).toBeGreaterThan(0);
  await page.keyboard.down("w");
  try{await expect.poll(async()=>Number(await page.getByLabel("Speed in kilometres per hour",{exact:true}).textContent())).toBeGreaterThan(5);}
  finally{await page.keyboard.up("w");}
  expect(errors).toEqual([]);
});
