import { NextResponse } from "next/server";
import { latestRate } from "@/lib/tcmb";
import { needsRateCheck, expectedPublication } from "@/lib/rate-policy";
import { readRateStore, writeRateStore } from "@/lib/rate-store";
import type { RateSnapshot } from "@/lib/pricing-types";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const json = (body: unknown, status = 200) => NextResponse.json(body, {status,headers:{"Cache-Control":"no-store"}});
let pending: Promise<Response> | null = null;
let lastAttempt: string | null = null;
let failures = 0, nextAttempt = 0;
async function load(force: boolean) {
  let cached: RateSnapshot | null = null, storageError = "";
  try { cached=(await readRateStore()).tcmb; }
  catch { storageError="Kur cache'i okunamadı; resmi kaynaktan yeniden deneniyor."; }
  const metadata=()=>({manualEnabled:false,lastAttempt,nextAttempt:new Date(nextAttempt || Date.now()).toISOString()});
  if (cached && ((!force && !needsRateCheck(cached)) || Date.now()<nextAttempt))
    return json({rate:cached,stale:cached.publishedAt<expectedPublication(),cached:true,...metadata(),...(failures?{error:'TCMB bağlantısı başarısız; kontrollü tekrar bekleniyor.'}:{})});
  // Manual refresh bypasses successful cache, not the failure backoff.
  if (Date.now()<nextAttempt) return json({rate:null,stale:true,error:'TCMB tekrar denemesi için bekleyin.',...metadata()},503);
  lastAttempt=new Date().toISOString();
  const result=await latestRate(cached);
  if(result.stale){failures++;nextAttempt=Date.now()+Math.min(900000,30000*2**Math.min(failures-1,5));}
  else {failures=0;nextAttempt=0;try{await writeRateStore(result.rate!);}catch{storageError='Kur alındı fakat disk cache yazılamadı; kalıcılık garanti değil.';}}
  return json({...result,...metadata(),...(storageError?{storageError}: {})},result.rate?200:503);
}
export async function GET(request: Request) {
  // A single public-data fetch is shared across concurrent clients in this process.
  if(!pending){pending=load(!!request && new URL(request.url).searchParams.get('refresh')==='1').finally(()=>{pending=null;});}
  return (await pending).clone();
}
export async function POST(){return json({error:'Manuel kur yalnız doğrulanmış bulut oturumu ve yetkilerle /api/cloud/exchange-rate üzerinden kaydedilebilir.'},403);}
