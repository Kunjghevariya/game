import {copyFile, mkdir, readFile, realpath, rename, stat, writeFile} from "node:fs/promises";
import {dirname, extname, resolve, sep} from "node:path";
import {createHash} from "node:crypto";
import {execFileSync,spawnSync} from "node:child_process";
import {validAssetPath} from "../game/reconstruction.mjs";

const project=process.argv[2];
if(!project)throw new Error("Usage: node scripts/import-recordings.mjs recordings.json [--dry-run]");
const base=await realpath(dirname(project));
const output=process.env.SURAT_RECORDINGS_OUT??"public/v4/audio";
const {recordings}=JSON.parse(await readFile(project,"utf8"));
if(!Array.isArray(recordings)||recordings.length>60)throw new Error("Provide up to 60 recordings");
const files=[],used=new Set();
for(const entry of recordings){
  const {id,file,slot,rpm,loadBand,author,licence,reference,capturedAt,publishedOn,permissionConfirmed}=entry;
  const validDate=value=>typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&
    !Number.isNaN(Date.parse(value))&&new Date(value).toISOString().startsWith(`${value}T`);
  if(!/^[a-z0-9][a-z0-9-]{1,45}$/.test(id)||!validAssetPath(file)||!/^\.(wav|ogg|mp3)$/.test(extname(file))||
    !/^(engine:(sports|motorcycle|suv|sedan|hatchback|scooter|rickshaw|bus)|effect:(horn|tyre)|ambience:(street|river))$/.test(slot)||
    !["CC0-1.0","CC-BY-4.0","CC-BY-SA-4.0","owned-with-permission"].includes(licence)||!author?.trim()||!reference?.trim()||
    (!validDate(capturedAt)&&!validDate(publishedOn))||permissionConfirmed!==true)throw new Error("Invalid recording, slot or dated publication permission");
  if(slot.startsWith("engine:")&&(!Number.isFinite(rpm)||rpm<0||rpm>1))throw new Error("Engine takes require normalized RPM in [0, 1]");
  if(loadBand!==undefined&&(!slot.startsWith("engine:")||!["light","loaded"].includes(loadBand)))throw new Error("Load banks apply to engine recordings only");
  const key=`${slot}:${rpm??"single"}:${loadBand??"default"}`;
  if(used.has(key)||used.has(id))throw new Error("Duplicate recording ID or RPM for slot");
  used.add(id);used.add(key);
  const path=await realpath(resolve(base,file));
  if(!path.startsWith(base+sep))throw new Error("Recording escapes its capture directory");
  const statInfo=await stat(path);
  if(!statInfo.isFile()||statInfo.size>4_000_000)throw new Error("Recording exceeds the 4 MB per-voice budget");
  const info=JSON.parse(execFileSync("ffprobe",["-v","error","-show_streams","-show_format","-of","json",path],{encoding:"utf8"}));
  if(info.streams.length!==1||info.streams[0].codec_type!=="audio"||info.streams[0].channels>2||+info.streams[0].sample_rate>48000||
    !Number.isFinite(+info.format.duration)||+info.format.duration<.1||+info.format.duration>45)throw new Error("Use a 0.1–45 second mono or stereo audio clip at up to 48 kHz");
  const analysis=spawnSync("ffmpeg",["-hide_banner","-i",path,"-af","volumedetect","-f","null","-"],{encoding:"utf8",maxBuffer:150_000});
  if(analysis.error||analysis.status!==0)throw new Error("Could not analyze recording peaks");
  const decoded=analysis.stderr;
  const measured=Number(decoded.match(/max_volume:\s*(-?\d+(\.\d+)?) dB/)?.[1]);
  if(!Number.isFinite(measured)||measured>-.8)throw new Error("Normalize each recording below -0.8 dBFS before import");
  const digest=createHash("sha256").update(await readFile(path)).digest("hex").slice(0,12);
  const level=Number.isFinite(entry.level)?Math.min(1,Math.max(.05,entry.level)): .8;
  files.push({path,metadata:{id,file:`${id}-${digest}${extname(file)}`,slot,rpm,loadBand,level,author,licence,reference,capturedAt,publishedOn,peakDb:measured,duration:+info.format.duration}});
}
if(!process.argv.includes("--dry-run")){
  await mkdir(output,{recursive:true});
  for(const {path,metadata} of files)await copyFile(path,resolve(output,metadata.file));
  const temporary=resolve(output,`.manifest-${process.pid}.json`);
  await writeFile(temporary,JSON.stringify({schema:1,recordings:files.map(item=>item.metadata)},null,2)+"\n");
  await rename(temporary,resolve(output,"manifest.json"));
}
console.log(`Validated ${files.length} approved recordings.`);
