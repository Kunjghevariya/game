"use client";

import { useState } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { useGame } from "@/game/store";
import { useLocale } from "@/game/locale";

const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
let client:SupabaseClient|undefined;

export default function CloudSave(){
  const t=useLocale();
  const [busy,setBusy]=useState(false),[message,setMessage]=useState("");
  if(!url||!key)return <div className="setting"><div><strong>{t("Progress")}</strong><small>{t("Saved in this browser as you explore.")}</small></div></div>;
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
      const local=useGame.getState().progress;
      const result=await supabase.rpc("merge_surat_progress",{
        incoming_completed:local.completed,incoming_discovered:local.discovered,
      }).single();
      if(result.error)throw result.error;
      const merged=result.data as {completed:number;discovered:string[]};
      const latest=useGame.getState().progress;
      useGame.setState({progress:{completed:Math.max(latest.completed,merged.completed),discovered:[...new Set([...latest.discovered,...merged.discovered])]}});
      setMessage("Progress synced");
    }catch {setMessage("Cloud backup failed. Local progress is saved.");}
    finally {setBusy(false);}
  }
  return <div className="setting"><div><strong>{t("Progress backup")}</strong><small aria-live="polite">{t(message||"Sync with your browser’s private save session.")}</small></div><button className="small-button" disabled={busy} onClick={()=>void sync()}>{t(busy?"Syncing…":"Sync progress")}</button></div>;
}
