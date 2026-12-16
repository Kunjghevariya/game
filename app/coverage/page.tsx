import Link from "next/link";
import type { Metadata } from "next";
import coverage from "@/public/v5/coverage.json";
import terrain from "@/public/v5/terrain.json";
import sound from "@/public/v4/audio/manifest.json";
import architecture from "@/public/v6/manifest.json";
import styles from "./coverage.module.css";

export const metadata:Metadata={title:"Surat data coverage"};

const number=new Intl.NumberFormat("en-IN",{maximumFractionDigits:2});
const date=new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeZone:"Asia/Kolkata"});
const metrics=[
  {key:"buildingFootprints",label:"Mapped building footprints",denominator:"bundled footprints"},
  {key:"sourceBackedHeights",label:"Source-backed building heights",denominator:"mapped footprints"},
  {key:"estimatedHeights",label:"Procedural height estimates",denominator:"mapped footprints"},
  {key:"surveyedFootprints",label:"Surveyed reconstructions",denominator:"mapped footprints"},
  {key:"photographedFootprints",label:"Photo-verified facades",denominator:"mapped footprints"},
  {key:"verifiedStorefronts",label:"Verified storefronts",denominator:"citywide directory records"},
  {key:"geographicallySourcedRoads",label:"Source-backed road locations",denominator:"bundled drivable segments"},
  {key:"inferredElevatedRoads",label:"Inferred elevated geometry",denominator:"bundled drivable segments"},
  {key:"unverifiedRoadElevations",label:"Unverified road elevations",denominator:"bundled drivable segments"},
  {key:"cellsWithoutFrames",label:"Mapillary cells without imagery",denominator:"queried cells in the extract"},
] as const;

type Metric={count:number;total:number;percent:number|null};

export default function Coverage(){
  const imagery=coverage.imagery;
  return <main className={styles.page}>
    <nav aria-label="Surat workspace"><Link href="/">← Explore Surat</Link><Link href="/capture">Capture workspace</Link></nav>
    <header>
      <h1>Surat data coverage</h1>
      <p>Mapped geography, field evidence and simulation estimates in the bundled Surat extract.</p>
    </header>
    <section aria-labelledby="geography">
      <h2 id="geography">Geography and verification</h2>
      <dl className={styles.metrics}>{metrics.map(({key,label,denominator})=>{
        const item:Metric|null=coverage.metrics[key];
        return <div key={key}><dt>{label}</dt><dd>{item?.percent!=null?`${number.format(item.percent)}%`:"Unmeasured"}</dd>
          <small>{item?`${number.format(item.count)} of ${number.format(item.total)} ${denominator}`:denominator}</small></div>;
      })}</dl>
    </section>
    <section aria-labelledby="architecture">
      <h2 id="architecture">Mapped building architecture (V6)</h2>
      <p>{number.format(architecture.coverage.matchedFootprints)} of {number.format(architecture.baselineCount)} original footprints matched to source records. {number.format(architecture.coverage.withArchitecturalAttributes)} carry supported architectural observations.</p>
      <dl className={styles.metrics}>{[
        ["Recorded facade colours",architecture.coverage.facadeColor],
        ["Recorded facade materials",architecture.coverage.facadeMaterial],
        ["Recorded floor counts",architecture.coverage.floors],
        ["Recorded roof colours",architecture.coverage.roofColor],
        ["Recorded roof materials",architecture.coverage.roofMaterial],
        ["Recorded roof shapes (metadata)",architecture.coverage.roofShape],
        ["Conflicting source records",architecture.coverage.withConflict],
        ["Unsupported / compound attributes",architecture.coverage.withUnsupported],
      ].map(([label,count])=><div key={label}><dt>{label}</dt><dd>{number.format(Number(count))}</dd><small>source-backed observations</small></div>)}</dl>
      <p>Building locations, heights and collisions remain unchanged. Mapped attributes are not surveyed or photo-verified; unknown and conflicting details retain an approximate appearance. Roof shapes are recorded as metadata; existing verified rendering rules remain in place.</p>
      <p><a href="/v6/manifest.json">Download architecture coverage and provenance</a> · <a href="/v6/geometry-review.json">Road and footprint review</a> · <a href="/v6/parts-review.json">Building parts review</a> · <a href="/v6/height-review.json">Height review</a> · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors (ODbL)</a> · <a href="https://docs.overturemaps.org/attribution/">Overture attribution</a></p>
    </section>
    <section aria-labelledby="terrain">
      <h2 id="terrain">Terrain context</h2>
      <p>{number.format(terrain.validSamples)} Copernicus GLO-30 surface samples at one arc-second spacing, converted from EGM2008 to WGS84 ellipsoidal heights.</p>
      <p>Provider vertical LE90 under {terrain.uncertainty.providerVerticalLE90M} m. Local accuracy and the tie to the simulation datum remain unmeasured.</p>
      <p><a href="/v5/terrain.json">Download terrain grid</a> · <a href={terrain.surface.source}>Copernicus data source</a></p>
      <p className={styles.attribution}>{terrain.surface.attribution} {terrain.surface.liability}</p>
    </section>
    <section aria-labelledby="imagery">
      <h2 id="imagery">Street imagery</h2>
      <p>{date.format(new Date(coverage.observedAt))} · {imagery.provider} · {imagery.status} query across {imagery.requestedCells} cells</p>
      {imagery.summary&&<>
        <p>{imagery.summary.imageCount} returned frames · {imagery.summary.facadeVisibility.reviewed} reviewed · {coverage.usableFacadeFrames} usable facade frames</p>
        <div className={styles.sequences}>{imagery.summary.continuity.map(sequence=><article key={sequence.id}>
          <h3>{sequence.location[1].toFixed(5)}° N, {sequence.location[0].toFixed(5)}° E</h3>
          <p>{date.format(new Date(sequence.latest))} · {sequence.frames} {sequence.frames===1?"frame":"frames"} · {sequence.usableFrames} usable</p>
          <ul>{sequence.images.map(image=><li key={image.id}>{image.review??"Review pending"} <a href={`https://www.mapillary.com/app/?pKey=${image.id}`} rel="noreferrer">{image.creator??"Mapillary frame"}</a></li>)}</ul>
        </article>)}</div>
      </>}
      <p>Nanpura pilot · {imagery.nanpura.images??"Unmeasured"} frames returned · {imagery.nanpura.ready?"verified":"awaiting overlapping images and survey controls"}</p>
      <p><a href="/v5/coverage.json">Download coverage JSON</a> · <a href="https://help.mapillary.com/hc/en-us/articles/115001770409-CC-BY-SA-license-for-open-data">Mapillary imagery licence</a></p>
    </section>
    <section aria-labelledby="recordings">
      <h2 id="recordings">Recorded reference audio</h2>
      <p>{coverage.recordedAssets} licensed reference clips. Surat field audio remains unverified.</p>
      <ul>{sound.recordings.map(take=><li key={take.id}><a href={take.reference}>{take.id.replaceAll("-"," ")}</a> · {take.author} · {take.licence}</li>)}</ul>
    </section>
  </main>;
}
