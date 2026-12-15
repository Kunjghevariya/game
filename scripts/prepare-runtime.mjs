import { mkdir, readFile, writeFile } from "node:fs/promises";

const worker=new URL("maplibre-gl-worker.mjs",import.meta.resolve("maplibre-gl"));
const bundle=await readFile(worker,"utf8");
await mkdir("public/workers",{recursive:true});
await writeFile("public/workers/maplibre.mjs",bundle.replace(/\n\/\/# sourceMappingURL=.*$/m,""));
