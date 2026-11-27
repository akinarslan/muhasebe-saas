import {afterEach,it,expect,vi} from 'vitest';
vi.mock('../src/lib/rate-store',()=>({readRateStore:vi.fn(),writeRateStore:vi.fn()}));
const xml='<Tarih_Date Tarih="26.11.2026"><Currency Kod="USD"><Unit>1</Unit><ForexSelling>50.6777</ForexSelling></Currency><Currency Kod="EUR"><Unit>1</Unit><ForexSelling>55.5968</ForexSelling></Currency></Tarih_Date>';
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();vi.resetModules();});
it('forces fresh official fetch, coalesces concurrency and preserves immutable previous snapshot',async()=>{
 vi.useFakeTimers();vi.setSystemTime(new Date('2026-11-26T14:00:00Z'));
 const store=await import('../src/lib/rate-store');const previous={source:'tcmb',value:49,eurValue:54,publishedAt:'2026-11-26',fetchedAt:'2026-11-26T13:59:00Z'};
 vi.mocked(store.readRateStore).mockResolvedValue({tcmb:previous as never,manualHistory:[]});vi.mocked(store.writeRateStore).mockResolvedValue();
 const fetcher=vi.fn().mockResolvedValue(new Response(xml));vi.stubGlobal('fetch',fetcher);const {GET}=await import('../src/app/api/exchange-rate/route');
 await GET(new Request('http://localhost/api/exchange-rate'));expect(fetcher).not.toHaveBeenCalled();
 const [a,b]=await Promise.all([GET(new Request('http://localhost/api/exchange-rate?refresh=1')),GET(new Request('http://localhost/api/exchange-rate?refresh=1'))]);
 expect(fetcher).toHaveBeenCalledTimes(1);expect((await a.json()).rate.value).toBe(50.6777);expect((await b.json()).rate.value).toBe(50.6777);expect(previous.value).toBe(49);
});
it('recovers from disk read failure with official data and discloses persistence failure',async()=>{
 const store=await import('../src/lib/rate-store');vi.mocked(store.readRateStore).mockRejectedValue(Error('disk'));vi.mocked(store.writeRateStore).mockRejectedValue(Error('write'));vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(xml)));const {GET}=await import('../src/app/api/exchange-rate/route');const r=await(await GET(new Request('http://localhost/api/exchange-rate?refresh=1'))).json();expect(r.rate.value).toBe(50.6777);expect(r.storageError).toContain('disk');
});
it('does not let forced refresh circumvent failure backoff',async()=>{
 const store=await import('../src/lib/rate-store');vi.mocked(store.readRateStore).mockResolvedValue({tcmb:null,manualHistory:[]});const fetcher=vi.fn().mockRejectedValue(Error('offline'));vi.stubGlobal('fetch',fetcher);const {GET}=await import('../src/app/api/exchange-rate/route');expect((await GET(new Request('http://localhost/api/exchange-rate?refresh=1'))).status).toBe(503);expect((await GET(new Request('http://localhost/api/exchange-rate?refresh=1'))).status).toBe(503);expect(fetcher).toHaveBeenCalledTimes(1);
});
