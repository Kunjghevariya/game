import { defineConfig } from "@playwright/test";

const channel=process.env.PLAYWRIGHT_CHANNEL;
const external=process.env.PLAYWRIGHT_BASE_URL;
const lowGraphics=process.env.SURAT_E2E_LOW_GRAPHICS==="1";

export default defineConfig({
  testDir:"tests",
  testMatch:"**/*.e2e.ts",
  timeout:lowGraphics?120_000:65_000,
  expect:{timeout:15_000},
  fullyParallel:false,
  workers:1,
  use:{
    baseURL:external||"http://localhost:3141",
    viewport:{width:1200,height:820},
    ...(channel?{channel}:{}),
    launchOptions:{...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{}),args:["--enable-webgl","--ignore-gpu-blocklist","--enable-unsafe-swiftshader"]},
  },
  webServer:external?undefined:{command:"npm run start -- --port 3141",url:"http://localhost:3141",timeout:30_000},
});
