import {expect,test} from "@playwright/test";
import {readFile} from "node:fs/promises";

const jpegPath="public/garage/sports.webp";

test("fresh V4 sessions open in Real Life and remember field of view",async({page})=>{
  await page.goto("/");
  await expect(page.locator(".mode-tag")).toContainText("Real Life Mode");
  await expect(page.getByRole("button",{name:"Real Life Mode",exact:true})).toHaveAttribute("aria-pressed","true");
  await expect(page.getByRole("heading",{name:"City activities"})).toHaveCount(0);
  await page.getByRole("button",{name:"Settings",exact:true}).click();
  await page.getByRole("slider",{name:/Field of view/}).fill("73");
  await page.getByText("Spatial audio mixer",{exact:true}).click();
  await page.getByRole("checkbox",{name:"Wide dynamic range"}).check();
  await page.reload();
  await page.getByRole("button",{name:"Settings",exact:true}).click();
  await expect(page.getByRole("slider",{name:/Field of view/})).toHaveValue("73");
  await page.getByText("Spatial audio mixer",{exact:true}).click();
  await expect(page.getByRole("checkbox",{name:"Wide dynamic range"})).toBeChecked();
});

test("capture workspace maps footprints and exports a local reviewed image and draft",async({page,baseURL})=>{
  const external:string[]=[];
  page.on("request",request=>{if(!request.url().startsWith(new URL(baseURL!).origin))external.push(request.url());});
  await page.goto("/capture");
  await expect(page.getByRole("heading",{name:"Capture workspace"})).toBeVisible();
  await expect(page.getByText(/99\/99 cells inventoried/)).toBeVisible();
  await page.getByRole("button",{name:"Mapped footprint 1",exact:true}).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("1 footprints selected")).toBeVisible();
  await page.getByLabel("Import photographs").setInputFiles({name:"test-preview.webp",mimeType:"image/webp",buffer:await readFile(jpegPath)});
  await expect(page.getByLabel("Image privacy mask editor")).toHaveAttribute("data-ready","true");
  await page.getByLabel("Image privacy mask editor").scrollIntoViewIfNeeded();
  const box=(await page.getByLabel("Image privacy mask editor").boundingBox())!;
  await page.mouse.move(box.x+box.width*.25,box.y+box.height*.25);
  await page.mouse.down();
  await page.mouse.move(box.x+box.width*.45,box.y+box.height*.45,{steps:4});
  await page.mouse.up();
  await expect(page.getByRole("button",{name:"Undo last mask"})).toBeEnabled();
  await page.getByLabel("Privacy reviewed",{exact:true}).check();
  const [jpeg]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"Export reviewed JPEG"}).click()]);
  expect(jpeg.suggestedFilename()).toMatch(/-reviewed\.jpg$/);
  const [manifest]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"Export manifest"}).click()]);
  const data=JSON.parse(await readFile((await manifest.path())!,"utf8"));
  expect(data.photos[0].masks).toHaveLength(1);
  expect(data.footprints).toHaveLength(1);
  expect(data.permissionConfirmed).toBe(false);
  expect(external).toEqual([]);
});

test("invalid reconstruction collider leaves its footprint and simulator available",async({page})=>{
  const errors:string[]=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.route("**/pilot/reconstruction/manifest.json",route=>route.fulfill({json:{schema:1,assets:[{
    id:"invalid-collision-fixture",type:"glb",url:"fixture.glb",collision:"broken.json",footprints:["1:-490,174"],
    center:[-490,174],transform:{translation:[-490,2,174],yaw:0,scale:1},
  }]}}));
  await page.route("**/pilot/reconstruction/fixture.glb",async route=>route.fulfill({body:await readFile("public/models/sports.glb"),contentType:"model/gltf-binary"}));
  await page.route("**/pilot/reconstruction/broken.json",route=>route.fulfill({json:{vertices:[0,0,0,1,0,0,0,1,0],indices:[0,1,7]}}));
  const result=page.waitForResponse(response=>response.url().endsWith("/broken.json"));
  await page.goto("/");
  await result;
  await expect(page.locator(".mode-tag .online")).toBeVisible();
  await expect(page.locator(".capture-badge")).toHaveCount(0);
  await page.keyboard.down("w");
  await expect.poll(async()=>Number(await page.getByLabel("Speed in kilometres per hour").textContent())).toBeGreaterThan(9);
  await page.keyboard.up("w");
  expect(errors).toEqual([]);
});

test("a complete optical replacement publishes only after its independent collider is ready",async({page})=>{
  let releaseCollision:()=>void=()=>{};
  const hold=new Promise<void>(resolve=>{releaseCollision=resolve;});
  await page.route("**/pilot/reconstruction/manifest.json",route=>route.fulfill({json:{schema:1,assets:[{
    id:"collider-readiness-fixture",type:"glb",url:"finish.glb",collision:"pending.json",footprints:["1:-490,174"],
    center:[-490,174],transform:{translation:[-490,2,174],yaw:0,scale:1},evidence:{class:"synthetic"},
  }]}}));
  await page.route("**/pilot/reconstruction/finish.glb",async route=>route.fulfill({body:await readFile("public/models/sports.glb"),contentType:"model/gltf-binary"}));
  await page.route("**/pilot/reconstruction/pending.json",async route=>{
    await hold;
    await route.fulfill({json:{vertices:[-490,2,174,-489,2,174,-490,3,174],indices:[0,1,2]}});
  });
  try{
    const optical=page.waitForResponse(response=>response.url().endsWith("/finish.glb"));
    await page.goto("/");
    await optical;
    await expect(page.locator(".capture-badge")).toHaveCount(0);
    releaseCollision();
    await expect(page.locator(".capture-badge")).toContainText("1 captured models");
  }finally{releaseCollision();}
});
