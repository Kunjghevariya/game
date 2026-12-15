import {readFile,realpath,writeFile} from "node:fs/promises";
import {dirname,join} from "node:path";
import {createHash} from "node:crypto";

const source=process.argv[2];
const reviewer=process.argv[3]?.trim();
if(!source||!reviewer)throw new Error("Usage: node scripts/prepare-capture-import.mjs CAPTURE-MANIFEST REVIEWER");
const raw=await readFile(source);
const manifest=JSON.parse(raw);
if(manifest.schema!==1||!/^[a-z0-9-]{2,45}$/.test(manifest.id)||!manifest.author?.trim()||!manifest.reference?.trim()||!manifest.permissionConfirmed||
  !/^\d{4}-\d{2}-\d{2}$/.test(manifest.capturedAt??"")||!manifest.datum?.trim()||!Array.isArray(manifest.controls)||manifest.controls.length<3||!Array.isArray(manifest.checkpoints)||manifest.checkpoints.length<2||
  !manifest.footprints?.length||!Array.isArray(manifest.photos))throw new Error("Complete the permissions, date, datum, survey and footprint fields first");
if((!manifest.photos.length&&manifest.medium!=="Licensed reconstruction dataset")||manifest.photos.some(photo=>!photo.reviewed||!/^\d{4}-\d{2}-\d{2}$/.test(photo.capturedAt??"")))throw new Error("All source photos require dates and a completed privacy review");
const folder=await realpath(dirname(source));
const checksum=createHash("sha256").update(raw).digest("hex");
const asset={id:manifest.id,type:"glb",file:"visual.glb",collision:"collision.glb",footprints:manifest.footprints,
  source:{author:manifest.author,license:manifest.licence,reference:manifest.reference,capturedAt:manifest.capturedAt,permissionConfirmed:true},
  controls:manifest.controls,checkpoints:manifest.checkpoints,
  evidence:{class:"surveyed-reconstruction",captureReference:`capture-manifest sha256:${checksum}`,reviewedBy:reviewer,datum:manifest.datum}};
const output=join(folder,`${manifest.id}-import.json`);
await writeFile(output,JSON.stringify({assets:[asset]},null,2)+"\n",{flag:"wx"});
console.log(output);
