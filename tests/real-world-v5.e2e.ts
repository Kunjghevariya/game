import {expect,test} from "@playwright/test";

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
  await expect(page.getByText(/97 of 99 surveyed cells/)).toBeVisible();
  await expect(page.getByText(/0 of 10,519 citywide directory records/)).toBeVisible();
  const response=await page.request.get("/v5/coverage.json");
  const data=await response.json();
  expect(data.imagery.cells).toHaveLength(99);
  expect(data.usableFacadeFrames).toBe(0);
});

test("a real recording pack loads and plays via the horn and sedan controls",async({page})=>{
  const names:string[]=[];
  page.on("response",response=>{if(response.ok()&&response.url().includes("/v4/audio/"))names.push(response.url());});
  await page.goto("/");
  await expect(page.locator(".mode-tag .online")).toBeVisible();
  await page.mouse.click(250,171);
  await expect.poll(()=>names.some(url=>url.endsWith("/manifest.json"))).toBe(true);
  await page.keyboard.press("h");
  await expect.poll(()=>names.some(url=>url.includes("recorded-car-horn"))).toBe(true);
  await page.getByRole("button",{name:/Metro S/}).click();
  await expect.poll(()=>names.some(url=>url.includes("peugeot-107-idle-reference"))).toBe(true);
  await page.keyboard.down("w");
  try{await expect.poll(()=>names.some(url=>url.includes("peugeot-107-driving-reference"))).toBe(true);}
  finally{await page.keyboard.up("w");}
});
