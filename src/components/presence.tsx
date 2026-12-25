"use client";
import {useEffect} from "react";
import {usePathname,useRouter,useSearchParams} from "next/navigation";

// No background keep-alive. Only visits and interactions on a visible tab count.
export function Presence({shop=null}:{shop?:string|null}){
  const path=usePathname();
  const params=useSearchParams();
  useEffect(()=>{
    const personal=["/account","/account/browser","/account/sessions","/workspace","/shops","/groups","/settings/account","/settings/shops"].includes(path);
    const active=personal?null:shop;
    let dirty=true;
    const mark=()=>{if(document.visibilityState==="visible")dirty=true};
    const send=()=>{
      if(!dirty || document.visibilityState!=="visible" || !document.hasFocus())return;
      dirty=false;
      void fetch("/api/account/presence"+(active?"?shop="+encodeURIComponent(active):""),{
        method:"POST",headers:{"x-jvs-presence":"1"},keepalive:true,
      }).then(response=>{
        if(response.status===401)window.location.replace("/login");
      }).catch(()=>{dirty=true});
    };
    const events=["pointerdown","keydown","scroll","focus"];
    for(const event of events)window.addEventListener(event,mark,true);
    send();
    const timer=setInterval(send,45000);
    return ()=>{
      clearInterval(timer);
      for(const event of events)window.removeEventListener(event,mark,true);
    };
  },[shop,path,params]);
  return null;
}
export function AutoRefresh(){
  const router=useRouter();
  useEffect(()=>{
    const refresh=()=>{if(document.visibilityState==="visible")router.refresh()};
    const timer=setInterval(refresh,45000);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{clearInterval(timer);document.removeEventListener("visibilitychange",refresh)};
  },[router]);
  return null;
}
