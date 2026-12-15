export function validatePublicSupabaseKey(key:string|undefined){
  if(!key||key.startsWith("sb_publishable_"))return;
  try{
    const payload=key.split(".")[1];
    if(payload&&JSON.parse(Buffer.from(payload,"base64url").toString()).role==="anon")return;
  }catch{
    // Unknown or non-client JWTs cannot be included in public build configuration.
  }
  throw new Error("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY requires a publishable or legacy anon key");
}
