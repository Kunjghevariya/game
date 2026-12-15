import { defineConfig } from "@playwright/test";

const channel=process.env.PLAYWRIGHT_CHANNEL;
const external=process.env.PLAYWRIGHT_BASE_URL;

export default defineConfig({
  testDir:"tests",
  testMatch:"**/*.e2e.ts",
  timeout:65_000,
  expect:{timeout:15_000},
  fullyParallel:false,
  workers:1,
  use:{
    baseURL:external||"http://localhost:3141",
    viewport:{width:1200,height:820},
    ...(channel?{channel}:{}),
    launchOptions:{args:["--enable-webgl","--ignore-gpu-blocklist","--enable-unsafe-swiftshader"]},
  },
  webServer:external?undefined:{command:"npm run start -- --port 3141",url:"http://localhost:3141",timeout:30_000},
});
