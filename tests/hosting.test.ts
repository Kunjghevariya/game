import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { validatePublicSupabaseKey } from "../game/public-config";
import { resolveRegion } from "../scripts/city-regions.mjs";
import { verifyAssets } from "../scripts/verify-assets.mjs";

test("region plans retain the shipped extent and use isolated output directories for expansion",()=>{
  assert.deepEqual(resolveRegion([]).bbox,[72.774,21.153,72.869,21.232]);
  for(const region of ["vesu","dumas-road","diamond-bourse","municipal-envelope"]){
    const plan=resolveRegion([`--region=${region}`,"--dry-run"]);
    assert.equal(plan.output,`.gis/regions/${region}`);
    assert.ok(plan.dryRun);
  }
  assert.throws(()=>resolveRegion(["--bbox=1,2,3,4"]));
  assert.throws(()=>resolveRegion(["--spawn=1,1"]));
});

test("browser build guard accepts only publishable or legacy anon Supabase keys",()=>{
  const jwt=(r:string)=>"header."+Buffer.from(JSON.stringify({role:r})).toString("base64url")+".signature";
  for(const key of [undefined,"sb_publishable_example",jwt("anon")])assert.doesNotThrow(()=>validatePublicSupabaseKey(key));
  for(const key of ["sb_secret_example",jwt("service_role"),"unknown"])assert.throws(()=>validatePublicSupabaseKey(key),/publishable/);
});

test("asset checker enforces browser preflight, a real PMTiles byte range and caching",async()=>{
  const archive=await readFile("public/data/surat.pmtiles");
  const origin="https://example.test";
  let expires=true;
  const server=createServer((req,res)=>{
    res.setHeader("Access-Control-Allow-Origin",origin);
    res.setHeader("Access-Control-Allow-Methods","GET,HEAD");
    res.setHeader("Access-Control-Allow-Headers","Range,If-Match");
    res.setHeader("Access-Control-Expose-Headers","Content-Range,ETag");
    res.setHeader("Cache-Control",expires?"public, max-age=3600":"no-store");
    if(req.method==="OPTIONS"){res.writeHead(204).end();return;}
    if(req.method==="HEAD"){res.writeHead(200).end();return;}
    if(req.headers.range==="bytes=0-126"){
      res.writeHead(206,{"Content-Range":`bytes 0-126/${archive.length}`,ETag:'"local-range-test"'});
      res.end(archive.subarray(0,127));return;
    }
    res.writeHead(400).end();
  });
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
  try{
    const address=server.address();
    assert.ok(typeof address==="object"&&address);
    const url=`http://127.0.0.1:${address.port}`;
    const options={dataUrl:url,assetUrl:url,origin};
    assert.equal((await verifyAssets(options)).range,206);
    expires=false;
    await assert.rejects(verifyAssets(options),/cache policy/);
  }finally{
    await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
  }
});

test("actual PostgreSQL policies isolate anonymous Auth users and atomically preserve progress",async()=>{
  const db=new PGlite();
  try{
    await db.exec(`
      create schema auth;
      create role anon;
      create role authenticated;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      grant usage on schema auth to anon, authenticated;
      insert into auth.users values ('00000000-0000-0000-0000-000000000001'),
                                    ('00000000-0000-0000-0000-000000000002');
    `);
    const schema=await readFile("supabase/schema.sql","utf8"),rpc=await readFile("supabase/merge_progress.sql","utf8");
    await db.exec(schema);await db.exec(schema);await db.exec(rpc);
    await db.exec("set role anon");
    await assert.rejects(db.query("select * from public.merge_surat_progress(1,array['x'])"),/permission denied/);
    await db.exec(`reset role;set role authenticated;set request.jwt.claim.sub='00000000-0000-0000-0000-000000000001'`);
    await db.query("select * from public.merge_surat_progress(8,array['garden'])");
    const merged=await db.query("select * from public.merge_surat_progress(2,array['castle','garden'])");
    assert.deepEqual(merged.rows,[{completed:8,discovered:["castle","garden"]}]);
    await db.exec("set request.jwt.claim.sub='00000000-0000-0000-0000-000000000002'");
    assert.equal((await db.query("select * from public.surat_progress")).rows.length,0);
    await assert.rejects(db.query("insert into public.surat_progress(user_id) values ('00000000-0000-0000-0000-000000000001')"),/row-level security/);
    const own=await db.query("select * from public.merge_surat_progress(3,array['talav'])");
    assert.deepEqual(own.rows,[{completed:3,discovered:["talav"]}]);
  }finally{await db.close();}
});
