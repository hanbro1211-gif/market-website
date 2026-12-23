"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
export function ProcessingRefresh({active}:{active:boolean}) {
  const router=useRouter();
  useEffect(()=>{
    if (!active) return;
    const id=setInterval(()=>{if (document.visibilityState==="visible") router.refresh();},15000);
    return ()=>clearInterval(id);
  },[active,router]);
  return active ? <p className="text-xs text-navy-500">Processing status refreshes automatically every 15 seconds while this page is open.</p> : null;
}
