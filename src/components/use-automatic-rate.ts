"use client";
import {useCallback,useEffect,useRef,useState} from 'react';
import type {RateResponse,RateSnapshot} from '@/lib/pricing-types';
export function useAutomaticRate(onChange:(rate:RateSnapshot)=>void,enabled=true){
 const callback=useRef(onChange),busy=useRef(false),last=useRef(0),generation=useRef(0);
 const [status,setStatus]=useState<RateResponse>({rate:null,stale:false});
 const [loading,setLoading]=useState(false);
 useEffect(()=>{callback.current=onChange;},[onChange]);
 const refresh=useCallback(async(force=false)=>{
  if(!enabled || busy.current || (!force && Date.now()-last.current<60000))return;
  busy.current=true;const current=generation.current;last.current=Date.now();setLoading(true);
  try{const r:RateResponse=await(await fetch('/api/exchange-rate'+(force?'?refresh=1':''),{cache:'no-store'})).json();if(current===generation.current){setStatus(r);if(r.rate)callback.current(r.rate);}}
  catch{if(current===generation.current)setStatus(s=>({...s,stale:true,error:'TCMB bağlantısı kurulamadı; son başarılı kur korunuyor.'}));}
  finally{if(current===generation.current){busy.current=false;setLoading(false);}}
 },[enabled]);
 useEffect(()=>{
  const currentGeneration=++generation.current;busy.current=false;last.current=0;
  if(!enabled)return;
  const initial=setTimeout(()=>void refresh(),0);
  const check=()=>{if(document.visibilityState==='visible')void refresh();};
  const timer=setInterval(check,15*60*1000);
  document.addEventListener('visibilitychange',check);window.addEventListener('focus',check);
  return()=>{generation.current=currentGeneration+1;clearTimeout(initial);clearInterval(timer);document.removeEventListener('visibilitychange',check);window.removeEventListener('focus',check);};
 },[enabled,refresh]);
 return {status,loading,refresh};
}
