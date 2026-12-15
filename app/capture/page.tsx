import {readFile} from "node:fs/promises";
import {join} from "node:path";
import {CaptureStudio} from "./studio";

export const metadata = {title:"Capture workspace · Surat Open World"};

export default async function CapturePage() {
  const root = process.cwd();
  const [city,corridor,report] = await Promise.all(["data/city.json","v4/corridor.json","v4/imagery-coverage.json"].map(file =>
    readFile(join(root,"public",file),"utf8").then(content => JSON.parse(content))));
  return <CaptureStudio city={city.bbox} corridor={corridor} initialReport={report}/>;
}
