export type Triple = [number,number,number];
export type Box = [number,number,number,number];
export type Control = {id:string; local:Triple; geo:Triple; evidence:string};
export type Mask = {x:number; y:number; width:number; height:number; mode:"cover"|"blur"};
export type CapturePhoto = {id:string; name:string; width:number; height:number; capturedAt:string; reviewed:boolean; masks:Mask[]};
export type CaptureProject = {
  schema:1; id:string; title:string; bbox:Box; medium:string; author:string; capturedAt:string;
  licence:string; reference:string; permissionConfirmed:boolean; datum:string; footprints:string[];
  controls:Control[]; checkpoints:Control[]; photos:CapturePhoto[];
};

export const captureLicences = ["owned-with-permission","CC0-1.0","CC-BY-4.0","CC-BY-SA-4.0"];
export const captureMedia = ["Smartphone photographs","Approved 360° imagery","Permitted drone photographs","Licensed reconstruction dataset"];
export const validDate = (date:string) => /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().slice(0,10) === date;
export const validBox = (bounds:Box,city:Box) => bounds?.length===4 && bounds.every(Number.isFinite) &&
  bounds[0]<bounds[2] && bounds[1]<bounds[3] && bounds[0]>=city[0] && bounds[1]>=city[1] && bounds[2]<=city[2] && bounds[3]<=city[3];

export function captureGaps(project:CaptureProject, city:Box) {
  const gaps:string[] = [];
  if (!/^[a-z0-9-]{2,45}$/.test(project.id)) gaps.push("Give the capture a short lowercase ID with hyphens.");
  if (!project.title.trim() || !validBox(project.bbox,city)) gaps.push("Give the capture a title and a valid area inside Surat.");
  if (!validDate(project.capturedAt)) gaps.push("Record the acquisition date.");
  if (!project.author.trim() || !project.reference.trim() || !captureLicences.includes(project.licence) || !project.permissionConfirmed) gaps.push("Record the rights holder, permission evidence and licence.");
  if (!project.datum.trim()) gaps.push("Record the vertical datum and how it was transferred to the simulator.");
  if (project.controls.length<3 || project.controls.some(point => !point.evidence.trim())) gaps.push("Add at least three measured fit controls with evidence.");
  if (project.checkpoints.length<2 || project.checkpoints.some(point => !point.evidence.trim())) gaps.push("Add at least two independent checkpoints with evidence.");
  if (!project.footprints.length) gaps.push("Select the mapped footprints present in the capture.");
  if (!project.photos.length && project.medium!==captureMedia.at(-1)) gaps.push("Import the original image set.");
  const missingDates = project.photos.filter(photo => !validDate(photo.capturedAt)).length;
  const unreviewed = project.photos.filter(photo => !photo.reviewed).length;
  if (missingDates) gaps.push(`${missingDates} photo${missingDates===1?" needs":"s need"} a capture date.`);
  if (unreviewed) gaps.push(`${unreviewed} photo${unreviewed===1?" needs":"s need"} a privacy review.`);
  return gaps;
}

function finiteTuple(input:unknown, length:number):input is number[] {
  return Array.isArray(input) && input.length===length && input.every(Number.isFinite);
}

export function readCaptureProject(input:unknown, city:Box):CaptureProject {
  if (!input || typeof input!=="object") throw Error("Invalid capture manifest.");
  const item = input as CaptureProject;
  if (item.schema!==1 || !/^[a-z0-9-]{2,50}$/.test(item.id) || !validBox(item.bbox,city) || typeof item.permissionConfirmed!=="boolean" ||
      [item.title,item.author,item.reference,item.datum,item.capturedAt,item.licence,item.medium].some(value => typeof value!=="string" || value.length>1200) ||
      !captureMedia.includes(item.medium) || !captureLicences.includes(item.licence) || !Array.isArray(item.footprints) || item.footprints.length>500 ||
      item.footprints.some(id => typeof id!=="string" || !/^-?\d+:-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(id))) throw Error("Invalid capture project fields.");
  for (const list of [item.controls,item.checkpoints]) {
    if (!Array.isArray(list) || list.length>120 || list.some(p => !p || typeof p.id!=="string" || typeof p.evidence!=="string" ||
        !finiteTuple(p.local,3) || !finiteTuple(p.geo,3) || p.geo[0]<city[0] || p.geo[0]>city[2] || p.geo[1]<city[1] || p.geo[1]>city[3])) throw Error("Invalid survey observation.");
  }
  if (!Array.isArray(item.photos) || item.photos.length>250 || item.photos.some(p => !p || !/^[a-f0-9]{64}$/.test(p.id) || typeof p.name!=="string" ||
      !Number.isInteger(p.width) || p.width<=0 || !Number.isInteger(p.height) || p.height<=0 || typeof p.capturedAt!=="string" || typeof p.reviewed!=="boolean" ||
      !Array.isArray(p.masks) || p.masks.length>100 || p.masks.some(m => !m || !finiteTuple([m.x,m.y,m.width,m.height],4) || m.width<=0 || m.height<=0 || m.x<0 || m.y<0 ||
        m.x+m.width>1.0001 || m.y+m.height>1.0001 || !["blur","cover"].includes(m.mode)))) throw Error("Invalid image or privacy mask metadata.");
  if (new Set(item.photos.map(photo => photo.id)).size!==item.photos.length) throw Error("Duplicate images in capture manifest.");
  return item;
}
