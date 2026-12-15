#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")/.."
npm ci
node scripts/prepare-runtime.mjs
node -e 'const fs=require("node:fs"); for(const file of ["public/data/city.json","public/data/roads.json","public/data/surat.pmtiles","public/models/sports.glb"]) if(!fs.existsSync(file)) throw Error("Missing packaged asset: "+file);'
printf '%s\n' 'Surat is ready. Run npm run dev to start the simulator.'
