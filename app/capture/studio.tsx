"use client";

import {useEffect, useRef, useState, type PointerEvent} from "react";
import {ArrowLeft, Camera, Crosshair, Download, ImagePlus, Layers, MapPin, ScanLine, ShieldCheck} from "lucide-react";
import {captureGaps,captureLicences,captureMedia,readCaptureProject,validBox,validDate,type Box,type CapturePhoto,type CaptureProject,type Control,type Mask,type Triple} from "@/game/capture-project";
import styles from "./studio.module.css";

type Coordinate = [number,number];
type Corridor = {id:string;name:string;bbox:Box;metres:number;line:Coordinate[];source:{record:string};footprints:{key:string;center:Coordinate;outline:Coordinate[];heightSource:number}[]};
type Coverage = {observedAt:string;bounds:Box;mapillary:{status:string;requestedCells:number;cells:{bbox:Box;status:string;count:number}[];
  summary:null|{imageCount:number;sequenceCount:number;earliest:string|null;latest:string|null;facadeVisibility:{reviewed:number;visible:number;unknown:number};continuity:{longestMeters:number}[]}};
  kartaview:{samples:{lat:number;lng:number;radius:number;status:string;pageCount:number|null}[]};kartaviewObservedAt?:string;
  surveyedReconstructions:number;photoVerifiedFacades:number;verifiedStorefronts:number};

const defaultProject = (c:Corridor):CaptureProject => ({schema:1,id:c.id,title:c.name,bbox:c.bbox,medium:captureMedia[0],
  author:"",capturedAt:"",licence:captureLicences[0],reference:"",permissionConfirmed:false,datum:"",footprints:[],controls:[],checkpoints:[],photos:[]});

function suratDate(value:string|null) {
  if(!value)return "Unknown date";
  const date=new Date(value);
  return Number.isFinite(date.getTime())?new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeZone:"Asia/Kolkata"}).format(date):"Unknown date";
}

function download(blob:Blob,name:string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href=url; link.download=name; link.click();
  setTimeout(() => URL.revokeObjectURL(url),20_000);
}

function PrivacyEditor({photo,file,change,notice}:{photo:CapturePhoto;file:File;change:(photo:CapturePhoto)=>void;notice:(text:string)=>void}) {
  const canvas=useRef<HTMLCanvasElement>(null);
  const original=useRef<ImageBitmap|null>(null);
  const [ready,setReady]=useState(false);
  const [mode,setMode]=useState<Mask["mode"]>("cover");
  const [draft,setDraft]=useState<Mask|null>(null);
  const start=useRef<Coordinate|null>(null);
  useEffect(() => {
    let active=true;
    setReady(false);
    void createImageBitmap(file).then(bitmap=>{
      if (!active) {bitmap.close(); return;}
      original.current=bitmap;
      setReady(true);
    }).catch(()=>notice("This image could not be decoded."));
    return ()=>{active=false;original.current?.close();original.current=null;};
  },[file,notice]);
  function paint(target:HTMLCanvasElement, limit:number, masks:Mask[], preview=false) {
    const bitmap=original.current;
    if (!bitmap) return;
    const scale=Math.min(1,limit/Math.max(bitmap.width,bitmap.height));
    target.width=Math.round(bitmap.width*scale); target.height=Math.round(bitmap.height*scale);
    const ctx=target.getContext("2d")!;
    ctx.drawImage(bitmap,0,0,target.width,target.height);
    for (const mask of masks) {
      const x=Math.floor(mask.x*target.width),y=Math.floor(mask.y*target.height);
      const width=Math.ceil(mask.width*target.width)+1,height=Math.ceil(mask.height*target.height)+1;
      if (mask.mode==="blur" && "filter" in ctx) {
        const crop=document.createElement("canvas");
        crop.width=Math.min(8,width);crop.height=Math.min(8,height);
        crop.getContext("2d")!.drawImage(bitmap,mask.x*bitmap.width,mask.y*bitmap.height,mask.width*bitmap.width,mask.height*bitmap.height,0,0,crop.width,crop.height);
        ctx.fillStyle="#20252a";ctx.fillRect(x,y,width,height);
        ctx.save();ctx.beginPath();ctx.rect(x,y,width,height);ctx.clip();ctx.filter=`blur(${Math.max(12,Math.max(width,height)/7)}px)`;
        ctx.drawImage(crop,x-width*.35,y-height*.35,width*1.7,height*1.7);ctx.restore();
      } else {ctx.fillStyle="#20252a";ctx.fillRect(x,y,width,height);}
      if (preview) {ctx.strokeStyle="#f5b975";ctx.lineWidth=2;ctx.strokeRect(x+1,y+1,width-2,height-2);}
    }
  }
  useEffect(() => {if (ready&&canvas.current) paint(canvas.current,1140,draft?[...photo.masks,draft]:photo.masks,true);},[ready,photo.masks,draft]);
  function pointer(event:PointerEvent<HTMLCanvasElement>):Coordinate {
    const bounds=event.currentTarget.getBoundingClientRect();
    return [Math.min(1,Math.max(0,(event.clientX-bounds.left)/bounds.width)),Math.min(1,Math.max(0,(event.clientY-bounds.top)/bounds.height))];
  }
  function rectangle(from:Coordinate,to:Coordinate):Mask {
    return {x:Math.min(from[0],to[0]),y:Math.min(from[1],to[1]),width:Math.abs(from[0]-to[0]),height:Math.abs(from[1]-to[1]),mode};
  }
  function exportPhoto() {
    const target=document.createElement("canvas");
    paint(target,8192,photo.masks);
    target.toBlob(blob=>{
      if (blob) download(blob,`${photo.id.slice(0,12)}-reviewed.jpg`);
      else notice("Could not encode the reviewed JPEG.");
    },"image/jpeg",.95);
  }
  return <div className={styles.editor}>
    <div className={styles.row}><strong>{photo.name}</strong><span>{photo.width} × {photo.height}</span></div>
    <div className={styles.row}>
      <label>Mask style<select value={mode} onChange={e=>setMode(e.target.value as Mask["mode"])}><option value="cover">Opaque cover</option><option value="blur">Strong blur</option></select></label>
      <label>Capture date<input type="date" value={photo.capturedAt} onChange={e=>change({...photo,capturedAt:e.target.value})}/></label>
    </div>
    <p>Drag over faces and number plates. Use the opaque cover for irreversible masking.</p>
    <canvas ref={canvas} data-ready={ready} aria-label="Image privacy mask editor" onPointerDown={event=>{
      if (!ready||photo.masks.length>=100) return;
      start.current=pointer(event);event.currentTarget.setPointerCapture(event.pointerId);
    }} onPointerMove={event=>{if(start.current)setDraft(rectangle(start.current,pointer(event)));}} onPointerUp={event=>{
      if (start.current) {
        const mask=rectangle(start.current,pointer(event));
        if (mask.width>.003&&mask.height>.003) change({...photo,reviewed:false,masks:[...photo.masks,mask]});
      }
      start.current=null;setDraft(null);
    }} onPointerCancel={()=>{start.current=null;setDraft(null);}}/>
    <div className={styles.row}>
      <button type="button" disabled={!photo.masks.length} onClick={()=>change({...photo,reviewed:false,masks:photo.masks.slice(0,-1)})}>Undo last mask</button>
      <label className={styles.check}><input type="checkbox" checked={photo.reviewed} onChange={e=>change({...photo,reviewed:e.target.checked})}/> Privacy reviewed</label>
      <button type="button" disabled={!ready||!photo.reviewed} onClick={exportPhoto}><Download size={15}/> Export reviewed JPEG</button>
    </div>
  </div>;
}

function ObservationForm({add}:{add:(kind:"controls"|"checkpoints",point:Control)=>void}) {
  const [message,setMessage]=useState("");
  return <form onSubmit={event=>{
    event.preventDefault();
    const data=new FormData(event.currentTarget);
    const get=(key:string)=>Number(data.get(key));
    const local:Triple=[get("x"),get("y"),get("z")],geo:Triple=[get("longitude"),get("latitude"),get("height")];
    if (![...local,...geo].every(Number.isFinite)) {setMessage("Enter six finite coordinates.");return;}
    add(data.get("kind")==="fit"?"controls":"checkpoints",{id:crypto.randomUUID(),local,geo,evidence:String(data.get("evidence")).trim()});
    event.currentTarget.reset();setMessage("");
  }}>
    <div className={styles.fields}><label>Survey role<select name="kind"><option value="fit">Fit control</option><option value="check">Independent checkpoint</option></select></label>
      <label>Measurement evidence<input name="evidence" required maxLength={350} placeholder="Survey point and reference"/></label></div>
    <div className={styles.coordinates}>{[["x","Model X"],["y","Model Y"],["z","Model Z"],["longitude","Longitude"],["latitude","Latitude"],["height","Datum height (m)"]].map(([key,label])=>
      <label key={key}>{label}<input name={key} type="number" step="any" required/></label>)}</div>
    {message&&<p role="alert">{message}</p>}
    <button type="submit">Add observation</button>
  </form>;
}

export function CaptureStudio({city,corridor,initialReport}:{city:Box;corridor:Corridor;initialReport:Coverage}) {
  const [report,setReport]=useState(initialReport);
  const [project,setProject]=useState(()=>defaultProject(corridor));
  const [message,setMessage]=useState("");
  const [loading,setLoading]=useState(false);
  const [selected,setSelected]=useState<string>();
  const originals=useRef(new Map<string,File>());
  const pending=useRef(new Set<string>());
  const selectedPhoto=project.photos.find(photo=>photo.id===selected);
  const chosen=selectedPhoto&&originals.current.get(selectedPhoto.id);
  const [west,south,east,north]=corridor.bbox;
  const toSvg=([lon,lat]:Coordinate)=>[18+344*(lon-west)/(east-west),18+200*(north-lat)/(north-south)].join(",");
  const missing=captureGaps(project,city);
  const mapillary=report.mapillary.summary;
  const coverageX=(longitude:number)=>12+(longitude-city[0])/(city[2]-city[0])*356;
  const coverageY=(latitude:number)=>12+(city[3]-latitude)/(city[3]-city[1])*158;
  const update=<K extends keyof CaptureProject>(field:K,value:CaptureProject[K]) => setProject(state=>({...state,[field]:value}));
  const toggleFootprint=(id:string)=>setProject(state=>({...state,footprints:state.footprints.includes(id)?state.footprints.filter(key=>key!==id):[...state.footprints,id]}));
  async function importPhotos(files:File[]) {
    setLoading(true);
    const rejected:string[]=[];
    const photos:CapturePhoto[]=[];
    try {
      const {parse}=await import("exifr");
      for (const file of files) {
        try {
          if (project.photos.length+photos.length>=250||file.size>40_000_000||!/^image\/(jpeg|png|webp)$/.test(file.type)) throw Error("Image format or size");
          const id=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await file.arrayBuffer())),n=>n.toString(16).padStart(2,"0")).join("");
          if (originals.current.has(id)||pending.current.has(id)) continue;
          const bitmap=await createImageBitmap(file);
          const {width,height}=bitmap; bitmap.close();
          const exif=await parse(file,["DateTimeOriginal","CreateDate"]).catch(()=>null);
          const stamp=exif?.DateTimeOriginal??exif?.CreateDate;
          const date=stamp instanceof Date&&Number.isFinite(stamp.getTime())?stamp.toLocaleDateString("sv-SE"):"";
          originals.current.set(id,file);
          if (!project.photos.some(photo=>photo.id===id)) {
            photos.push({id,name:file.name,width,height,capturedAt:date,reviewed:false,masks:[]});
            pending.current.add(id);
          }
        } catch {rejected.push(file.name);}
      }
      setProject(state=>({...state,photos:[...state.photos,...photos]}));
      if (photos[0]) setSelected(photos[0].id);
      setMessage(rejected.length?`Skipped ${rejected.length} unsupported or oversized images.`:`${files.length} selected image${files.length===1?"":"s"} processed locally.`);
    } catch {setMessage("The local camera metadata reader could not start.");}
    finally {for(const photo of photos)pending.current.delete(photo.id);setLoading(false);}
  }
  function addControl(kind:"controls"|"checkpoints",point:Control) {
    const [lon,lat]=point.geo;
    if(lon<city[0]||lon>city[2]||lat<city[1]||lat>city[3]||!point.evidence) {setMessage("Use a location inside Surat and provide measurement evidence.");return;}
    setProject(state=>({...state,[kind]:[...state[kind],point]}));
    setMessage(`${kind==="controls"?"Fit control":"Independent checkpoint"} recorded.`);
  }
  async function importManifest(file:File) {
    try {
      if (file.size>2_000_000) throw Error("Capture manifest exceeds 2 MB.");
      setProject(readCaptureProject(JSON.parse(await file.text()),city));setSelected(undefined);setMessage("Manifest loaded. Re-select original images to edit privacy masks.");
    } catch (error) {setMessage(error instanceof Error?error.message:"Invalid capture manifest.");}
  }
  async function importCoverage(file:File) {
    try {
      if (file.size>10_000_000) throw Error();
      const data=JSON.parse(await file.text()) as Coverage&{schema:number};
      if (data.schema!==1||typeof data.observedAt!=="string"||!Array.isArray(data.mapillary?.cells)||
        !data.mapillary.cells.every(cell=>validBox(cell.bbox,city))||!Array.isArray(data.kartaview?.samples)||
        data.kartaview.samples.some(sample=>![sample.lat,sample.lng,sample.radius].every(Number.isFinite))) throw Error();
      setReport(data);setMessage("Coverage report loaded for this session.");
    } catch {setMessage("Choose a coverage report generated by the imagery inventory.");}
  }
  return <main className={styles.shell}>
    <header className={styles.header}><a href="/"><ArrowLeft size={17}/> Surat Open World</a><span><ShieldCheck size={16}/> Local workspace</span></header>
    <div className={styles.container}>
      <section className={styles.heading}><div><div className={styles.eyebrow}><ScanLine size={17}/> RECONSTRUCTION</div><h1>Capture workspace</h1><p>Review Surat imagery coverage and prepare surveyed street assets. Photographs stay on this device.</p></div>
        <a className={styles.jump} href="#capture"><Camera size={18}/> Prepare a capture</a></section>
      <section aria-label="Imagery coverage" className={styles.dashboard}>
        <article className={styles.card}><span><MapPin size={17}/> Mapillary</span><strong>{mapillary?mapillary.imageCount.toLocaleString("en-IN"):"Unmeasured"}</strong>
          <p>{mapillary?`${mapillary.sequenceCount} sequences · ${mapillary.facadeVisibility.visible} frames with visible facade detail`:report.mapillary.status==="credential-required"?"API credential required to query coverage.":"No verified inventory result."}</p>
          {mapillary&&<p>{suratDate(mapillary.earliest)} to {suratDate(mapillary.latest)}. {mapillary.facadeVisibility.unknown} images await facade review.</p>}
          {report.mapillary.cells.length>0&&<p>{report.mapillary.cells.filter(cell=>cell.status==="complete").length}/{report.mapillary.requestedCells} cells inventoried · longest sampled sequence {Math.max(0,...(mapillary?.continuity??[]).map(sequence=>sequence.longestMeters))} m</p>}
          <label className={styles.file}><span>Load coverage JSON</span><input aria-label="Load coverage JSON" type="file" accept=".json" onChange={e=>{const file=e.target.files?.[0];if(file)void importCoverage(file);e.target.value="";}}/></label></article>
        <article className={styles.card}><span><Camera size={17}/> KartaView samples</span><strong>{report.kartaview.samples.reduce((sum,sample)=>sum+(sample.pageCount??0),0)}</strong><p>Images returned on the first page in {report.kartaview.samples.filter(s=>s.status==="sampled").length} sampled 500 m radius areas on {suratDate(report.kartaviewObservedAt??report.observedAt)}.</p><a href="/coverage">Open published coverage data</a></article>
        <article className={styles.card}><span><Layers size={17}/> Surveyed reconstructions</span><strong>{report.surveyedReconstructions}</strong><p>{report.photoVerifiedFacades} photo-verified facades · {report.verifiedStorefronts} verified storefronts</p><p>Evidence collected {suratDate(report.observedAt)}</p></article>
      </section>
      <details className={`${styles.panel} ${styles.coverage}`}><summary>Geographic coverage and confidence</summary>
        <div className={styles.grid}>
          <svg className={styles.map} viewBox="0 0 380 182" role="img" aria-label="Surat imagery inventory sample locations">
            <rect x="12" y="12" width="356" height="158" rx="3" fill="#122530" stroke="#567780"/>
            {report.mapillary.cells.map((cell,i)=><rect key={i} x={coverageX(cell.bbox[0])} y={coverageY(cell.bbox[3])}
              width={coverageX(cell.bbox[2])-coverageX(cell.bbox[0])} height={coverageY(cell.bbox[1])-coverageY(cell.bbox[3])}
              fill={cell.status==="complete"?(cell.count?"#387b6a":"#394951"):"#7a5541"} stroke="#0e1c25"><title>{cell.status} · {cell.count} observed images</title></rect>)}
            {report.kartaview.samples.map((sample,i)=><ellipse key={i} cx={coverageX(sample.lng)} cy={coverageY(sample.lat)}
              rx={sample.radius/103500/(city[2]-city[0])*356} ry={sample.radius/111195/(city[3]-city[1])*158}
              fill={sample.pageCount?"#528779":"#dba67429"} stroke="#dba674"><title>KartaView sample · {sample.pageCount??"request failed"}</title></ellipse>)}
            <path d={`M${coverageX(corridor.line[0][0])},${coverageY(corridor.line[0][1])}L${coverageX(corridor.line.at(-1)![0])},${coverageY(corridor.line.at(-1)![1])}`} stroke="#fff7d8" strokeWidth="3"><title>Nanpura capture corridor</title></path>
          </svg>
          <div><p>Circles show KartaView sample areas. Rectangles show queried Mapillary cells. Unmarked areas await an imagery inventory.</p>
            <ul className={styles.gaps}><li>Surveyed reconstruction · measured fit and independent checkpoint evidence.</li>
              <li>Photo-verified facade · reviewed licensed imagery associated with a facade.</li>
              <li>Source-backed geographic geometry · mapped footprint or road.</li>
              <li>Estimated architecture · procedural facade, width or height without a matching observation.</li></ul></div>
        </div>
      </details>
      <section className={styles.grid} id="capture">
        <article className={styles.panel}><div className={styles.eyebrow}><MapPin size={16}/> CAPTURE AREA</div><h2>{corridor.name}</h2><p>{corridor.metres} m along a mapped at-grade street. Select the footprints your capture actually covers.</p>
          <svg className={styles.map} viewBox="0 0 380 236" aria-label="Nanpura corridor footprint selection">
            <rect width="380" height="236" fill="#0e1c25"/>
            {Array.from({length:15},(_,i)=><path key={i} d={`M ${i*28} 0 V 236 M 0 ${i*28} H 380`} stroke="#1f3441" fill="none"/>)}
            <polyline points={corridor.line.map(toSvg).join(" ")} fill="none" stroke="#79cfc4" strokeWidth="5"/>
            {corridor.footprints.map((f,i)=><polygon key={f.key} tabIndex={0} role="button" aria-label={`Mapped footprint ${i+1}`} aria-pressed={project.footprints.includes(f.key)} className={project.footprints.includes(f.key)?styles.selected:styles.footprint} points={f.outline.map(toSvg).join(" ")}
              onClick={()=>toggleFootprint(f.key)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();toggleFootprint(f.key);}}}/>)}
          </svg>
          <div className={styles.row}><span>{project.footprints.length} footprints selected</span><a href={corridor.source.record} target="_blank" rel="noreferrer">Open mapped street</a></div>
          <details><summary>Area bounds and footprint IDs</summary><div className={styles.coordinates}>
            {["West","South","East","North"].map((name,i)=><label key={name}>{name}<input type="number" step="any" value={project.bbox[i]} onChange={e=>{const bbox=[...project.bbox] as Box;bbox[i]=Number(e.target.value);update("bbox",bbox);}}/></label>)}
            </div><label>Additional mapped footprint ID<input placeholder="seed:x,z" onKeyDown={e=>{const id=e.currentTarget.value.trim();if(e.key==="Enter"&&/^-?\d+:-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(id)){toggleFootprint(id);e.currentTarget.value="";}}}/></label></details>
        </article>
        <article className={styles.panel}><div className={styles.eyebrow}><ShieldCheck size={16}/> PROVENANCE</div><h2>Capture manifest</h2>
          <div className={styles.fields}><label>Project name<input value={project.title} maxLength={120} onChange={e=>update("title",e.target.value)}/></label>
            <label>Capture ID<input value={project.id} maxLength={45} onChange={e=>update("id",e.target.value)}/></label>
            <label>Capture type<select value={project.medium} onChange={e=>update("medium",e.target.value)}>{captureMedia.map(item=><option key={item}>{item}</option>)}</select></label>
            <label>Rights holder<input value={project.author} maxLength={160} onChange={e=>update("author",e.target.value)}/></label>
            <label>Capture date<input type="date" value={project.capturedAt} onChange={e=>update("capturedAt",e.target.value)}/></label>
            <label>Licence<select value={project.licence} onChange={e=>update("licence",e.target.value)}>{captureLicences.map(item=><option key={item}>{item}</option>)}</select></label>
            <label>Permission or source reference<input value={project.reference} maxLength={600} onChange={e=>update("reference",e.target.value)}/></label></div>
          <label className={styles.check}><input type="checkbox" checked={project.permissionConfirmed} onChange={e=>update("permissionConfirmed",e.target.checked)}/> Permission covers processing and publishing derived assets</label>
          {missing.length>0?<ul className={styles.gaps}>{missing.map(item=><li key={item}>{item}</li>)}</ul>:<p>Capture metadata is complete. Validate alignment in the importer.</p>}
          <div className={styles.row}><label className={styles.file}><span>Import manifest</span><input aria-label="Import capture manifest" type="file" accept=".json" onChange={e=>{const file=e.target.files?.[0];if(file)void importManifest(file);e.target.value="";}}/></label>
            <button type="button" disabled={!validBox(project.bbox,city)||!/^[a-z0-9-]{2,45}$/.test(project.id)} onClick={()=>download(new Blob([JSON.stringify(project,null,2)+"\n"],{type:"application/json"}),`${project.id}-capture.json`)}><Download size={15}/> Export manifest</button></div>
        </article>
      </section>
      <section className={styles.grid}>
        <article className={styles.panel}><div className={styles.eyebrow}><ImagePlus size={16}/> PHOTOGRAPHS</div><h2>Image review</h2>
          <p>JPEG, PNG or WebP up to 40 MB per file. Import leaves original files in place. Reviewed exports contain re-encoded pixels.</p>
          <label className={styles.file}><span>{loading?"Reading images…":"Import photographs"}</span><input aria-label="Import photographs" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={loading} onChange={e=>{void importPhotos(Array.from(e.target.files??[]));e.target.value="";}}/></label>
          {project.photos.length>0&&<label>Choose a photograph<select aria-label="Choose a photograph" value={selected??""} onChange={e=>setSelected(e.target.value)}><option value="">Select image</option>
            {project.photos.map(photo=><option key={photo.id} value={photo.id}>{photo.name} · {photo.reviewed?"reviewed":validDate(photo.capturedAt)?"needs review":"date missing"}</option>)}</select></label>}
          {selectedPhoto&&chosen&&<PrivacyEditor key={selectedPhoto.id} file={chosen} photo={selectedPhoto} notice={setMessage} change={photo=>setProject(state=>({...state,photos:state.photos.map(candidate=>candidate.id===photo.id?photo:candidate)}))}/>}
          {selectedPhoto&&!chosen&&<p>Re-select the original file to open this image.</p>}
          {selectedPhoto&&<button type="button" onClick={()=>{originals.current.delete(selectedPhoto.id);setProject(state=>({...state,photos:state.photos.filter(photo=>photo.id!==selectedPhoto.id)}));setSelected(undefined);}}>Remove from manifest</button>}
        </article>
        <article className={styles.panel}><div className={styles.eyebrow}><Crosshair size={16}/> GEOREFERENCING</div><h2>Survey observations</h2>
          <p>Pair model coordinates with measured longitude, latitude and datum height. Reserve separately measured points for validation.</p>
          <label>Vertical datum and transfer<input value={project.datum} maxLength={600} onChange={e=>update("datum",e.target.value)} placeholder="Reference benchmark and conversion"/></label>
          <ObservationForm add={addControl}/>
          <ul className={styles.observations}>{(["controls","checkpoints"] as const).flatMap(kind=>project[kind].map((point,i)=><li key={point.id}>
            <span>{kind==="controls"?"Fit control":"Checkpoint"} {i+1} · {point.evidence}</span><button type="button" aria-label={`Remove ${kind} ${i+1}`} onClick={()=>setProject(state=>({...state,[kind]:state[kind].filter(item=>item.id!==point.id)}))}>Remove</button></li>))}</ul>
        </article>
      </section>
      {message&&<div role="status" className={styles.notice}>{message}</div>}
    </div>
  </main>;
}
