import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const request=(url,init)=>fetch(url,{...init,signal:AbortSignal.timeout(15_000)});
const list=value=>(value??"").toLowerCase().split(",").map(a=>a.trim());
function cors(response,origin){
  assert.ok([origin,"*"].includes(response.headers.get("access-control-allow-origin")),"Unexpected CORS origin");
}
function cache(response){
  const policy=response.headers.get("cache-control")??"", cdn=response.headers.get("cf-cache-status")??response.headers.get("x-vercel-cache");
  assert.ok(/(?:s-maxage|max-age)=[1-9]\d*/i.test(policy)&&!/(?:private|no-store)/i.test(policy),"Asset cache policy lacks a public positive TTL");
  return {policy,cdn:cdn??null};
}

export async function verifyAssets({dataUrl,assetUrl,origin}){
  const data=dataUrl.replace(/\/$/,""), assets=assetUrl.replace(/\/$/,"");
  const archive=`${data}/surat.pmtiles`;
  const headers={Origin:origin,Range:"bytes=0-126"};
  const preflight=await request(archive,{method:"OPTIONS",headers:{
    Origin:origin,"Access-Control-Request-Method":"GET","Access-Control-Request-Headers":"Range,If-Match",
  }});
  assert.ok(preflight.ok,"Asset preflight failed");
  cors(preflight,origin);
  assert.ok(list(preflight.headers.get("access-control-allow-methods")).includes("get"),"CORS blocks GET");
  const allow=list(preflight.headers.get("access-control-allow-headers"));
  assert.ok(allow.includes("*")||allow.includes("range")&&allow.includes("if-match"),"CORS blocks PMTiles range headers");
  const response=await request(archive,{headers});
  assert.equal(response.status,206);
  cors(response,origin);
  assert.match(response.headers.get("content-range")??"",/^bytes 0-126\/\d+$/);
  const exposed=list(response.headers.get("access-control-expose-headers"));
  assert.ok(exposed.includes("*")||exposed.includes("content-range")&&exposed.includes("etag"),"Browser cannot read key range headers");
  assert.ok(response.headers.has("etag"),"PMTiles archive lacks ETag");
  const bytes=await response.arrayBuffer();
  assert.equal(bytes.byteLength,127);
  assert.equal(Buffer.from(bytes).subarray(0,7).toString(),"PMTiles");
  const model=await request(`${assets}/models/sports.glb`,{method:"HEAD",headers:{Origin:origin}});
  assert.ok(model.ok,"Vehicle model is not reachable");
  cors(model,origin);
  return {range:response.status,archive:cache(response),model:cache(model)};
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const [, ,dataUrl,assetUrl,origin]=process.argv;
  if(!dataUrl||!assetUrl||!origin)throw Error("Usage: node scripts/verify-assets.mjs DATA_URL ASSET_URL APP_ORIGIN");
  console.log(await verifyAssets({dataUrl,assetUrl,origin}));
}
