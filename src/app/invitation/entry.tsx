"use client";

import {useEffect,useState} from "react";
import {rememberInvitation} from "./actions";

// Keep the secret out of HTTP URLs, analytics, referrers and login redirects.
export function Entry({children,loading,error}:{children:React.ReactNode;loading:string;error:string}) {
  const [status,setStatus] = useState<"loading"|"ready"|"error">("loading");
  useEffect(()=>{
    const token = window.location.hash.slice(1);
    if (!token) {
      if (window.history.state?.invitePending) return;
      const frame = requestAnimationFrame(()=>setStatus("ready"));
      return ()=>cancelAnimationFrame(frame);
    }
    window.history.replaceState({invitePending:true},"","/invitation");
    rememberInvitation(token).then(ok=>{
      if(ok) window.location.replace("/invitation");
      else setStatus("error");
    }).catch(()=>setStatus("error"));
  },[]);
  if(status === "ready") return children;
  return <p role="status">{status === "loading" ? loading : error}</p>;
}
