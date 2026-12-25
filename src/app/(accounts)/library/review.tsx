"use client";
import {useState,useTransition} from "react";
import {checkDrive} from "./check-drive";
import type {ReviewItem} from "@/lib/library-review";
import type {Locale} from "@/lib/i18n/config";

const copy={
  en:["Existing use by shop","No recorded use","Check Drive links on this page","Accessible","Unverified","No stored Drive links","Check next 20","Checking…","Check failed. Please retry.","Usage does not establish ownership. This check leaves files and assignments unchanged."],
  tr:["Mağazalara göre mevcut kullanım","Kayıtlı kullanım yok","Bu sayfadaki Drive bağlantılarını kontrol et","Erişilebilir","Doğrulanamadı","Kayıtlı Drive bağlantısı yok","Sonraki 20 kaydı kontrol et","Kontrol ediliyor…","Kontrol başarısız. Tekrar dene.","Kullanım tek başına sahipliği göstermez. Kontrol dosyaları ve atamaları değiştirmez."],
  de:["Nutzung nach Shop","Keine bekannte Nutzung","Drive-Verknüpfungen dieser Seite prüfen","Erreichbar","Nicht bestätigt","Keine gespeicherten Drive-Verknüpfungen","Nächste 20 prüfen","Wird geprüft…","Prüfung fehlgeschlagen. Erneut versuchen.","Nutzung allein belegt kein Eigentum. Dateien und Zuordnungen bleiben unverändert."],
};

export function Review({items,summary,unknown,locale}:{items:ReviewItem[];summary:[string,number][];unknown:number;locale:Locale}){
  const t=copy[locale];
  const [pending,start]=useTransition();
  const [status,setStatus]=useState<{ok:number;checked:number;total:number}>();
  const [failed,setFailed]=useState(false);
  const more=status && status.checked<status.total;
  function check(){
    start(async()=>{
      setFailed(false);
      try{
        const offset=more?status.checked:0;
        const response=await checkDrive({items,offset});
        if(more&&status.total!==response.total){setStatus(undefined);setFailed(true);return;}
        setStatus({...response,checked:offset+response.checked,ok:response.ok+(more?status.ok:0)});
      }catch{setFailed(true);}
    });
  }
  return <section className="space-y-2 rounded-xl border bg-card p-4">
    <h2 className="font-semibold">{t[0]}</h2>
    <div className="flex flex-wrap gap-x-6 gap-y-1">{[...summary,[t[1],unknown] as [string,number]].map(([name,count],index)=>
      <span key={index}>{name} · <strong>{count}</strong></span>)}</div>
    <p className="text-muted-foreground">{t[9]}</p>
    <button type="button" disabled={pending} onClick={check} className="rounded-md border px-3 py-2 hover:bg-muted">{pending?t[7]:more?t[6]:t[2]}</button>
    <p role="status">{failed?t[8]:status?(status.total?
      status.checked+" / "+status.total+" · "+t[3]+" "+status.ok+" · "+t[4]+" "+(status.checked-status.ok):t[5]):null}</p>
  </section>;
}
