"use client";

import { useState } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { useGame } from "@/game/store";

const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
let client:SupabaseClient|undefined;

export default function CloudSave(){
  const [busy,setBusy]=useState(false),[message,setMessage]=useState("");
  if(!url||!key)return <div className="setting"><div><strong>Progress</strong><small>Saved in this browser as you explore.</small></div></div>;
  async function sync(){
    setBusy(true);setMessage("");
    try{
      const supabase=client??=createClient(url!,key!);
      const session=await supabase.auth.getSession();
      if(session.error)throw session.error;
      let user=session.data.session?.user;
      if(!user){
        const auth=await supabase.auth.signInAnonymously();
        if(auth.error)throw auth.error;
        user=auth.data.user??undefined;
      }
      if(!user)throw Error("Could not start a save session");
      const existing=await supabase.from("surat_progress").select("completed,discovered").eq("user_id",user.id).maybeSingle();
      if(existing.error)throw existing.error;
      const local=useGame.getState().progress;
      const progress={
        completed:Math.max(local.completed,existing.data?.completed??0),
        discovered:[...new Set([...local.discovered,...(existing.data?.discovered??[])])],
      };
      const result=await supabase.from("surat_progress").upsert({user_id:user.id,...progress});
      if(result.error)throw result.error;
      useGame.setState({progress});setMessage("Progress synced");
    }catch {setMessage("Cloud backup failed. Local progress is saved.");}
    finally {setBusy(false);}
  }
  return <div className="setting"><div><strong>Progress backup</strong><small aria-live="polite">{message||"Sync with your browser’s private save session."}</small></div><button className="small-button" disabled={busy} onClick={()=>void sync()}>{busy?"Syncing…":"Sync progress"}</button></div>;
}
