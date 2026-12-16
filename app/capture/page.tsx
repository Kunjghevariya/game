import {readFile} from "node:fs/promises";
import {join} from "node:path";
import {CaptureStudio} from "./studio";

export const metadata = {title:"Capture workspace · Surat Open World"};

export default async function CapturePage() {
  const root = process.cwd();
  const [city,corridor,historical,current] = await Promise.all(["data/city.json","v4/corridor.json","v4/imagery-coverage.json","v5/coverage.json"].map(file =>
    readFile(join(root,"public",file),"utf8").then(content => JSON.parse(content))));
  const report={observedAt:current.observedAt,bounds:current.bounds,mapillary:current.imagery,
    kartaview:historical.kartaview,kartaviewObservedAt:historical.observedAt,
    surveyedReconstructions:current.metrics.surveyedFootprints.count,
    photoVerifiedFacades:current.metrics.photographedFootprints.count,verifiedStorefronts:current.metrics.verifiedStorefronts.count};
  return <CaptureStudio city={city.bbox} corridor={corridor} initialReport={report}/>;
}
