# PUSULA — URUN YOL HARITASI

## 15.10.2026 — v0.2.1 / v0.2.2 uygulama notu

Yerel uygulama ve GitHub geçmişi force-push olmadan birleştirildi. Stabilizasyon (sayı girişi, müşteri uyumluluğu, ID fallback, USD seed, Decimal ve Playwright) premium tasarımdan önce ayrı commit'te doğrulandı. v0.2.2 SVG/CSS/Motion pusula, demo giriş, dashboard ve işlem ekranlarını kapsar. [Tasarım belgeleri](docs/design/DESIGN_SYSTEM.md) ve [son doğrulama](LAST_REPORT.md) uygulama durumunu açıklar. Uzun vadeli sıra korunur: v0.3 bulut PostgreSQL/kimlik/Master Admin, v0.4 stok/tedarik, v0.5 üretim, v0.6 operasyonel finans, v0.7 iç kullanım, v0.8 SaaS. Bu sürüm gerçek tenant yetkilendirmesi sağlamaz.
Surum: Plan v1.0 | Tarih: 2026-10-15 | Durum: Urun hedefleri ve gelistirme plani

## Vizyon

Pusula ilk etapta ZY Reklam ve yazilim faaliyetlerini yoneten, daha sonra reklam ajanslari, dijital baski atolyesi, tabelaci ve benzeri isletmelere abonelikle satilacak, cok kiracili (multi-tenant) SaaS isletme yonetim platformudur.
Moduller: CRM, satis/teklif, USD tabanli malzeme ve is maliyeti, rulo/plaka optimizasyonu, stok, tedarik, uretim is emirleri, cari hesap, alacak/borc, tahsilat/odeme, nakit akisi ve raporlar. Ticari e-belge/genel muhasebe entegrasyonlari ayri fazdir.

## Degismeyen urun ilkeleri

- Oncelik sirasi: veri dogrulugu > finansal tutarlilik > kullanilabilirlik > gorsellik.
- Malzemenin ana (otoritatif) alis birim maliyeti **kullanicinin girdigi USD fiyatidir**; kullanici degistirmedikce kur degisimi USD fiyati degistirmez.
- TCMB'nin son yayinlanan USD doviz satis kuru ile TL karsilik hesaplanir; TCMB anlik piyasa veri servisi degildir. Kur kaynagi/tarihi gorunur, eski kur uyarisiz kullanilmaz; gecmis islemlerde kur snapshot'i korunur.
- Kaynak TL/EUR fiyatlari varsa yalnizca bilincli ilk iceri aktarimda secilen/tarihli kurla USD'ye normalize edilir; sonra USD ana maliyet kalir. Tedarikci fiyati otomatik olarak guncelmis gibi sayilmaz.
- Malzeme, malzeme varyanti, stok kalemi, satilabilir urun/hizmet ve satis fiyat listesi ayri kavramlardir.
- Musteri segmenti (resmi kurum, reklamci, magaza/isyeri) ve faaliyet (reklam/yazilim) bagimsiz boyutlardir. Il/ilce filtreleri bulunur.
- Teklif/satis fiyatina malzeme tuketimi + fire politikasi + isçilik/murekkep/elektrik/makine/kesim/laminasyon/montaj/nakliye gibi ozel giderler + marj/markup etki eder; KDV ayridir.
- Gecmis satis maliyeti ve kur degisikliklerle geriye donuk sessizce degistirilmez.
- Gercek finansal islem localStorage'da tutulmaz; prototipte localStorage yalnizca demo/taslak icindir.
- Her tenant kendi musteri, fiyat, satis, banka ve kullanici verilerine yalnizca yetkileri olcusunde ulasir.
- Ticari defter/belgeler icin ilgili mevzuattaki saklama suresi ve KVKK yukumlulukleri incelenir; 3 yillik yedek hedefi yasal saklamayi kisaltmaz.

## Gerceklesen (kullanici/Codex raporuna gore; bagimsiz kod dogrulamasi bekliyor)

- v0.1: dashboard, satis, musteri listesi, musteri drawer, localStorage taslaklar. Build/lint/12 test gectigi bildirildi.
- v0.2: USD malzeme/varyant maliyetleri, fiyat gecmisi, ozel giderler, rulo tuketimi, marj/markup, manuel fiyat, TCMB sunucu servis ve fallback, snapshot, yeni UI. Build/lint/46 test gectigi bildirildi.
- Bilinen ciddi sorunlar: yeni musteri butonu uygulamayi cokertiyor; malzeme fiyatlari hesaplayiciya otomatik dusmuyor veya seed eksik; sayisal inputlarda 1000 yazarken baslangictaki 0 kalabiliyor; gercek tarayici E2E kontrolu henuz yapilmadi.

## Fazlar ve cikis kriterleri

### v0.2.1 — Kritik stabilizasyon [SIMDI]

- Yeni musteri drawer'inin cokme nedenini reprodükse et, gercek kok nedeni gider, mevcut satis taslagini ve secilen urunu koru; eklenen musteri otomatik secilsin.
- Malzeme katalogu ile maliyet hesaplayicisini tek kaynaga bagla; USD/m2 ve diger birimler gorunsun; eksik fiyat varsa 0 kabul etme ve kesin fiyat uretme.
- Idempotent seed/migrasyon: kullanicinin fiyatini ezmeden eksik baslangic malzemelerini ekle, cift kayit olusturma. Eski ZY Reklam TL listesi eski satis referansidir, aktif fiyat degildir.
- Sayisal form alanlarinda bos deger/tus girisi sorununu coz: giris aninda string-state, kaydet/blur aninda dogrulama, sayisal alanlara gereksiz '0' prepend etme. 0, 1000, 0.5, negatif, bos, silme, yapistirma ve Turkce ayiraclarini test et.
- Rulo ornekleri: Oracal 135 + 2+2 cm -> 137 reddedilir, 152 uygundur; 135x200 her kenar 2 cm icin 3.1008 m2 tuketim. Vinil 140 cm rulo icin 2.856 m2 ve 1.20 USD/m2 ile 3.4272 USD.
- Playwright ile drawer ac/kaydet, malzeme->maliyet, taslak koruma, input girisi testleri. Build/lint/unit/E2E raporu ve LAST_REPORT.md.
- Tamamlanma kosulu: tarayici akislari calisiyor, hesap tutarli, mevcut 46 test gerilemiyor.

### v0.3 — Operasyonel finans

- Satis/teklif durum modeli; musteri cari hesap hareketleri; alacak, borc, vade, kismi tahsilat, odeme plani.
- Nakit, EFT/havale, kredi karti, mail order, cek, senet; cek/senet teslimi tahsilat degildir.
- Kasa/banka/POS ve odeme hareketleri; duzeltme/ters kayit; musteri cari ekstresi.
- Demo otesine gecmeden once guvenilir sunucu verisi ve yetki altyapisini hazirla.

### v0.4 — Stok ve tedarik

- Tedarikci kartlari, alimlar, stok, depo/raf, parti/lot, rulo/levha olculeri, alis maliyet gecmisi.
- Satis/uretim sonrasi stok dusumu, yeniden kullanilabilir parca kaydi, stok uyarilari.
- Urun-malzeme recetesi (BOM), varyant/birim donusumleri, tedarikci fiyat gecerliligi.

### v0.5 — Uretim ve optimizasyon

- Is emri: teklif -> siparis -> tasarim onayi -> baski/kesim -> kalite -> teslimat -> fatura/tahsilat.
- Rulo/plaka secimi: teknik uygunluk, yon/rotasyon, makine kenar payi, birim maliyet, stok ve parca optimizasyonu.
- Tekrar kullanilabilir kalan malzeme ile gercek fireyi ayir; coklu is nesting sonraki optimizasyon.
- Baskes, laminasyon, lazer, lightbox, tabela, kompozit ve pleksi icin ayri receteler.

### v0.6 — Satis ve yonetim olgunlasmasi

- Teklif PDF, fiyat listeleri, musteri bazli fiyat, onay akisi, revizyon gecmisi.
- Il/ilce/segment/faaliyet bazli satis ve karlilik, stok, nakit akis, tahsilat tahmini.
- Rapor disari aktarimi, gelismis arama, rol bazli ekranlar.

### v0.7 — Bulut, finans guvenilirligi ve uyum

- PostgreSQL + Prisma, migrasyon, sunucu otoritesi, kimlik dogrulama/MFA, yetki ve denetim izi.
- Para hesaplarinda decimal, transaksiyonlar, tekillik ve idempotency, tenant scoping.
- Sifreli yedek + geri yukleme tatbikati, saklama politikasi, KVKK, hukuki e-belge/geneI muhasebe sinirlari.

### v0.8 — SaaS ticarilestirme

- Tenant kaydi/onboarding, planlar (Baslangic/Profesyonel/Kurumsal), abonelik dongusu, faturalama/odeme kurulusu entegrasyonu.
- Paket yetenek/limitleri, deneme, surekli odeme, iptal, gecikme ve veri tasima politikalari.
- Platform yoneticisi ve tenant yoneticisi yetkilerini kesin olarak ayir.

### v0.9 — Pilot ve entegrasyonlar

- Secilmis reklam firmalariyla pilot; destek, kullanim analitigi, guvenlik/performans ve yedek kurtarma testleri.
- E-fatura/e-arsiv, banka/POS ve e-ticaret entegrasyonlari gerekiyorsa belgeli API'lerle; gercek dis servisler ayrica onaylanir.

### v1.0 — Ticari yayin

- Ucretli SaaS, guvenli onboarding, veri ayrimi, izleme, destek, yasal metinler, is surekliligi ve SLA hedefleri.
- Gercek islem once guvenlik, denetim ve veri kurtarma kabul kapilarindan gecer.

## Is akislari

1. Segment + il/ilce filtrele -> musteri ara / drawer'dan ekle -> otomatik sec.
2. Faaliyet sec (reklam/yazilim) -> urun/hizmet sec -> urun recetesi/malzeme ve olcu -> uygun rulo/plaka -> USD malzeme tuketim maliyeti -> ozel giderler -> hedef marj veya markup -> TCMB TL karsiligi -> KDV -> teklif/satis.
3. Satis -> odeme plani -> alacak/cari kayit -> kismi veya tam tahsilat -> nakit/banka hareketi -> rapor.
4. Tedarikci alimi -> stok ve alis maliyet kaydi -> uretimde malzeme kullanimi -> stok dusumu ve fire/kalinti.
5. Tenant onboarding -> sirket kurulumu -> kullanici yetkileri -> paket/abonelik -> izleme/raporlama.

## Sürüm disiplini

Her faz icin issue/PR, kabul kriteri, otomatik test, gerektiginde gercek browser testi, migrasyon ve rollback notu, LAST_REPORT.md. Onemsiz kozmetik talepler temel finans/guvenlik hatalarinin onune gecmez.

## REVIZE SURUM KAPISI — ONCE KENDI FIRMAMIZDA CANLI KULLANIM (2026-10-15)

Bu bolum onceki faz aciklamalarindaki zamanlama celiskilerinin yerine gecer. **v0.8 SaaS'a kadar beklenmez**: Pusula **v0.7 ile ZY Reklam ve kendi yazilim faaliyetlerimiz icin gercek, gunluk kullanima alinmis olmalidir**. v0.8 ve sonrasi, halihazirda calisan urunun harici firmalara satisina odaklanir.

### Yeni kesin sira

- v0.2.1: mevcut UI hatalari, musteri drawer cokmesi, malzeme fiyat baglantisi, oncu 0 input sorunu, kur/rulo hesaplama dogrulamasi.
- v0.3: **Kimlik dogrulama ve rol/yetki temeli ile gercek kalici veri altyapisini one cek**. PostgreSQL, sunucu kontrollu CRUD, guvenli oturum, admin/muhasebe/satis/uretim rolleri, denetim logu; finansal hareket modeli. Demo localStorage gercek veri icin kullanilmaz.
- v0.4: tedarikci, stok, alim, malzeme varyantlari/price version, gercek satin alma ve stok hareketleri; yetki testleri.
- v0.5: uretim/is emri, maliyet receteleri, fire ve stok tuketimi; maliyet onay/duzenleme yetkileri.
- v0.6: gunluk satis, teklif, alacak/borc, tahsilat/odeme, kasa/banka, cek/senet, cari ekstre; rapor ve yazdirma/disari aktarma; yetkili onaylari. v0.3 finans temeli uzerine tam is akislari.
- **v0.7 — KENDI FIRMAMIZ ICIN CANLI KULLANIM / GO-LIVE**: test edilmis guvenli tek-isletme kurulum; reklam ve yazilim faaliyetleri icin gerekiyorsa ayri legal entity kayitlari; login/RBAC; uretim maliyeti, stok, cari, satis, tahsilat, finans raporlari; kur/tarih snapshot; sifreli bulut yedek, geri yukleme tatbikati, kullanici egitimi ve veri tasima. Demo verisi ayri; gercek veri kalici ve yedekli. Pilot gercek islemler basariyla tamamlanmali.
- v0.8: mevcut canli urune dis firma self-service tenant onboarding, guclu tenant izolasyonu, paketler/abonelik, deneme, tahsilat ve paket limitleri; ic kullanimi aksatmadan.
- v0.9: baska firmalarla pilot, entegrasyon, olcek/performance/siber guvenlik ve destek.
- v1.0: ucretli ticari SaaS yayini.

### Rol/yetkilendirme (v0.3'ten itibaren, v0.7 oncesi zorunlu)

- **Sistem yoneticisi / isletme sahibi**: kullanici davet etme, rol/izin atama, firma ayarlari, finans raporlari, hassas fiyat/maliyet duzenleme ve denetim.
- **Muhasebe**: cari, tahsilat/odeme, kasa/banka, cek/senet, rapor; kritik iptal ve duzeltmeler icin onay mekanizmasi.
- **Satis**: musteri, teklif, siparis ve yetkili fiyatlandirma; diger kullanicilarin kritik maliyet/fiyat tanimlarini degistiremez.
- **Uretim**: is emirleri, sarf malzeme, stok dusumu, is ilerleme; finansal tahsilat yetkisi yok.
- **Depo/satin alma**: tedarikci, giris, stok hareketi, fiyat oneri/onayi; yetkiye gore sinirli.
- Izinler yalnizca menu gizleme degil, **sunucu API ve veri katmaninda** enforcement; kullanici/member, legal entity ve faaliyet kapsamiyla yetki kontrolu. Yetki degisikligi, hassas fiyat degisikligi, iptal, manuel kur, disari aktarma audit'e yazilir. En az yetki, MFA (ozellikle yonetici), oturum sonlandirma, kullanici pasiflestirme, sifre sifirlama, servis anahtari guvenligi; negatif yetki testleri.

### v0.7 gercek kullanim kabul kontrol listesi

- Yonetici, muhasebe, satis, uretim farkli hesaplarla girip yalnizca yetkili islemleri yapabiliyor.
- Yeni musteri/tedarikci/urun/malzeme/gider guncellemesi uygulamayi cokertmiyor; kalici kaydediliyor.
- USD malzeme ana fiyatlari manual belirlenip saklaniyor; TCMB sadece kurla TL karsilik sunuyor; fiyat/kur gecmisi islemde degismiyor.
- 135 cm + 2 cm yan pay Oracal 137 cm rulo reddedilip 152 cm seciliyor; maliyetler dogru stok varyantindan okunuyor.
- Teklif -> satis/siparis -> uretim -> stok -> alacak -> kismi tahsilat -> cari ekstre -> rapor zinciri gercek veriyle uyumlu.
- Tum para hareketlerinin degisikligi/kismi tahsilat/iptali tutar ve denetim acisindan tutarli; tekrar islemle cift kayit olusmaz.
- Gercek firma verisiyle calisma, rol testleri, kabul testleri, tarayici E2E, yedekten geri donus denemesi, temel guvenlik testi ve operasyon kilavuzu tamam.
- Hukuki e-belge/genel muhasebe zorunluluklari sinirlari belgeli; desteklenmeyen resmi muhasebe fonksiyonlari varmis gibi pazarlanmaz.

### Acik tasarim kararlari

Kendi isletmesinin reklam/yazilim faaliyetleri iki farkli tuzel kisilige aitse vergi/fatura/cari defterleri ayri tutulur. Tenant kavrami hedef mimaride tanimli olabilir, ancak harici tenant self-servis ve faturalama v0.8'e kadar gerekli degildir.

## ZORUNLU BULUT VERI GUVENLIGI KARARI — 2026-10-15

**Bulut veri saklama v0.7'den sonra degil, v0.3 ile baslar.** v0.7'ye kadar gercek isletme verilerinin tamami guvenli bulut ortaminda kalici, erisim kontrollu, sifreli, yedekli ve geri yuklenebilir olmalidir.

- **v0.3**: Yonetilen bulut PostgreSQL (prod/staging ayri), sunucu tarafli kullanici kimligi ve yetkiler, TLS, at-rest sifreleme, otomatik gunluk yedek ve point-in-time recovery (saglayici destekliyorsa), erisim anahtari/secret yonetimi, ayrik yedek hedefi ve ilk geri yukleme testi. localStorage yalnizca gecici kullanici taslaklari icindir; gercek fiyat, musteri, finans, stok orada ana kaynak olarak tutulamaz.
- **v0.4–v0.6**: Alim, stok, satis, musteri, tedarik, cari, tahsilat, maliyet, is emirleri ve kullanici islemleri bulut PostgreSQL'e islenir; migrasyonlar geri donus planli, islemler audit loglu ve testli; otomatik yedek izleme ve geri yukleme tatbikatlari tekrarlanir.
- **v0.7**: Kendi firmamiz icin canli kullanim oncesi veri tasima ve mutabakat; gercek personel yetkileri; RPO/RTO hedefleri; otomatik yedek basari alarmlari; baska hesaba/bolgeye sifreli ikincil yedek; noktasal kurtarma veya esdeger; belgeli/veri kaybi senaryosu testli restore; felaket kurtarma proseduru. Bu kapilar basarilmazsa canli kullanim onayi verilmez.
- Bulut hizmetinde saglayici, barindirma bolgesi, KVKK/yurt disina aktarim, sifreleme anahtarinin kimin kontrolunde oldugu, yedek saklama sureleri, maliyet ve veri disari aktarilabilirligi go-live oncesi karara baglanir.
- 3 yillik yedekleme istegi gunluk yedeklerin tamamini 3 yil saklamak demek degildir: gunluk/kisa sureli teknik kurtarma, aylik/yillik arsiv ve yasal kayit saklama planlari ayridir; gereken ticari kayit saklama sureleri ayrica uygulanir.

## MASTER ADMIN OZEL YETKI MATRISI (2026-10-15)

v0.3'ten itibaren Master Admin her kullanicinin izinlerini tek tek ayarlar; v0.7 canli kullanim oncesi zorunludur. Hazir roller (muhasebe, satis, uretim, depo) yalnizca baslangic sablonudur; kullanici bazli izin ekleme/kaldirma ve kapsam belirleme esastir.
Her modul icin goruntuleme, ekleme, duzenleme, fiyat/maliyet gorme, fiyat degistirme, onaylama, ters kayit, tahsilat/odeme, rapor disari aktarma ve kullanici yonetimi gibi bagimsiz izinler bulunur. Kapsam kullanicinin kendi kaydi, departmani, faaliyet alani, legal entity veya tum sirket olabilir; tutar limiti/onay kosulu tanimlanabilir.
Master Admin kullanici davet eder, pasiflestirir, rol sablonu uygular ve ozellestirir. Diger kullanicilar kendine izin veya Master Admin rolu atayamaz.
Yetki kontrolu yalniz UI gizleme degildir: sunucu API ve veri erisiminde default deny, tenant/legal entity siniri ve ozel izinler uygulanir. Hassas alanlar yetkisiz API yanitina dahil edilmez. Degisiklikler AuditEvent'e yazilir, oturumlar gerektiğinde iptal edilir, kritik degisiklik MFA ister.
v0.7 kabul testleri: yetkisiz API erisimi reddi, izin iptali sonrasi erisim kaybi, USD maliyet ve banka bilgilerinin gizliligi, faaliyet/sirket ayrimi, izinsiz yetki artirma engeli ve master hesap kurtarma yolu.

## YETKILENDIRME UYGULAMA PLANI — KESIN TEKNIK KABUL KRITERLERI

Bu bolum v0.3-v0.7 arasinda Codex'in uygulayacagi zorunlu is paketidir; onceki genel rol aciklamalarini somutlastirir.

**v0.3 temel teslimat:**

1. Yonetilen bulut PostgreSQL uzerinde users, memberships, roles, permissions, role_permissions, user_permission_overrides, audit_events ve sessions semalari; migrasyonlar ve seed.
2. Master Admin kurulum/bootstrap akisi: ilk sahip guvenli ortamda olusturulur; istemciden self-assign edilemez. Aktif tek Master Admin'in kaybolmasini engelleyen kurtarma proseduru.
3. Kullanici daveti, devre disi birakma, oturum iptal etme; MFA ozellikle Master Admin icin. Oturum secure, httpOnly cookie ile yonetilir.
4. Kullanici detayinda izin matrisi: her kaynak icin Gor/Ekle/Duzenle/Onayla/Iptal-TersKayit/DisaAktar, fiyat ve finans icin ozel aksiyonlar. Rol sablonu secilir, kisiye ozel allow/deny override yapilir, izinlerin etkili ozeti gosterilir.
5. Backend merkezi authorize(user, action, resource, scope) politikasi. Istemciden gelen userId, role, tenantId otorite kabul edilmez; default deny. Yetkisiz API istekleri reddedilir, hassas alanlar response'dan cikarilir.
6. Tum izin atama/geri alma, kritik maliyet duzenleme, manuel kur degisikligi ve finansal onaylar append-only audit event'e kaydolur.
7. Negatif guvenlik testleri: kendine yetki verememe; dogrudan API cagrisiyla kisitli islem yapamama; URL degistirerek baska kayda erisememe; revoke sonrasi yetkinin kalkmasi.

**v0.4-v0.6:** Yeni modullerin her endpoint ve server action'i izin kontrolunden gecer; stok duzeltme, fiyat goruntuleme/degistirme, cari hareket, tahsilat, banka, rapor ihraci ayri izinlere ayrilir. Gerektiginde tutar limiti/onay sureci.

**v0.7 canli kullanim kapisi:** Master Admin'in sifirdan personel olusturup yetki verebilmesi; tum personelin gorevlerine gore erisimi; izin degisikliginin oturumda uygulanmasi; yetkili onay ve islem denetimi; Playwright senaryolari ve API negatif testlerinin gectigini kanitlayan rapor. Izin testi basarisizsa canliya cikma.

**v0.8:** Her harici tenant kendi Master Admin'ini yonetir; baska tenantin kaydina/rolune/izinlerine erişemez; platform operatoru ile tenant yoneticisi ayridir.


## v0.2.3 — MUSTERI DEGISTIRME VE MUSTERI/CARI STABILIZASYONU (2026-10-16)
Bu ara surum, v0.3 bulut/veritabani gecisinden once tamamlanacak kritik kullanim duzeltmesidir.

1. **Satis ekraninda musteri degistirme onayi:** Mevcut satis formunda onceki musteriye ait satirlar, olculer, malzeme/gider hesaplari veya tahsilat plani varsa yeni musteri seciminde bilgi kaybi olasiligini aciklayan onay penceresi goster. Onay verilmeden hicbir veri silinmesin ve musteri degismesin. "Vazgec" onceki musteri ve tum taslagi aynen korusun. "Devam et ve temizle" mevcut isleme ait onceki musteriye bagli gecici satis bilgilerini temizleyip yeni musteriyi secsin. **Kaydedilmis gecmis satislar ve cari hareketler kesinlikle silinmesin.**
2. Yeni musteri drawer'i araciligiyla satis icinde musteri ekleme de ayni veri-koruma/onay ilkesine uysun: yeni kayit basarili olunca yeni musteriyi secmek taslagi temizleyecekse onay iste; iptal edilirse satis taslagi korunsun. Kayitli yeni musterinin kendisi kaybolmasin.
3. **Musteri ve Cari > Yeni Musteri cokmesi:** Ayni paylasilan, dogrulanmis musteri form/drawer mantigini farkli cagri baglamlarinda dogru kullan; runtime hatasinin kok nedenini bul, kapatma/olusturma/yenileme ve eski localStorage veri semalarini browser E2E ile test et.
4. **Malzeme maliyet dogrulamasi:** Elle kaydedilen otoritatif USD birim fiyat secilen malzemeden hesaplayiciya otomatik gelsin; TCMB'nin son yayinlanan USD/TRY kuru sadece TL karsiligi etkilesin, USD ana maliyeti degistirmesin; eksik birim/fiyat uyarilsin. Ilgili rulo genisligi/fire hesaplari dogrulansin.
5. **Tedarikci ve finans modulu durumu:** Mevcut tamamlanmamis Alacaklar, Borclar, Tedarikciler ekranlari gercek islemler yapiliyormus gibi sunulmasin. Tedarikci kartlari, hangi tedarikciden hangi malzeme/varyantin hangi tarihte, miktar ve USD birim fiyatla alindigi, alis gecmisi, odeme ve tedarikci borcu baglantisi v0.4/v0.6 planinda acik kabul kriterleri olarak kalsin.
6. **Test/kabul:** Playwright satis taslagi doluyken musteri degistirme: Vazgec -> tamamı korunur; Devam et -> yalniz aktif form temizlenir; kayitli satislar kalir. Musteri/Cari drawer ac-kaydet uygulamayi cokertmez. UI'deki secili musteri ile gosterilen aktif satis taslagi tutarlidir. Build/lint/unit/E2E raporla; LAST_REPORT.md guncelle.

### v0.3 Sprint C geliştirme teslimi

Better Auth + TOTP, server session, güvenli bootstrap CLI, Master kullanıcı yönetimi, scoped rol/override, sınırlı cloud API/RLS ve audit uygulanmıştır; [son rapor](LAST_REPORT.md) gerçek doğrulama ve kalanları belirtir. C6.1 salt okunur denetiminde development operatörü/MFA mevcuttur; gerçek Resend kabulü/domain ve production onayı ayrı kalır. Sprint D çalışan satış/teklif/müşteri ekranlarının onaylı bulut veri geçişi; Sprint E bağımsız şifreli yedek/restore ve operasyon kabulü bekler. v0.4–v0.6 işlem modülleri erkenden açılmadı.

## URETIM ANALITIGI VE URUN BAZLI PERFORMANS (Karar: 2026-10-17)
Pusula yalnizca finansal satislari degil, ZY Reklam'in gercekte hangi isi ne miktarda urettigini de takip edecektir. Bu is, v0.5 is emri/uretim akisinda veri toplamaya baslayacak; v0.6'da raporlama ve yonetim dashboard'u tamamlanacak; **v0.7 kendi firmamizda canli kullanim kapisinda zorunlu** olacaktir.

- Is/hizmet kategorileri: lightbox, folyo baski, vinil/branda baski, one-way vision, tabela/kutu harf, UV/dijital baski, lazer kesim, promosyon ve kullanici tarafindan tanimlanan yeni kategoriler. Isim farkliliklari/alias'lar tek rapor kategorisine eslenebilir; urunler sabit kod listesiyle sinirli degildir.
- Her uretim is emrinde: tenant/legal entity, reklam faaliyet alani, musteri, urun/hizmet ve kategori, secilen malzeme/varyant, recete, makine/uretim yontemi, birim, planlanan ve gercek adet/m2/metretul, olculer, gider, toplam USD maliyet, satis/net gelir, fire, yeniden kullanilabilir artik, tahmini/gercek sure ve is tarihleri.
- Is durumlari: planlandi, uretimde, tamamlandi, teslim edildi, iptal/iadeli. **Uretim hacmi yalniz tamamlanmis islerden sayilir**; teklifler veya iptaller uretim olarak sayilmaz. Satis geliri ve tahsilat ayri metriklerdir. Gec tamamlanan islerde siparis tarihi ile uretim tamamlanma tarihi ayri raporlanir.
- Gunluk/haftalik/aylik/ceyreklik/yillik aralik ve ozel tarih secimi; urun tipi, kategori, musteri segmenti, il/ilce, faaliyet, makine ve malzeme bazinda filtreler.
- Olculecek KPI'lar: is emri sayisi, uretilen adet/m2/metretul (birimlere gore ayri), is basina ortalama alan, toplam satis ve net satis, USD/TL malzeme/uretim maliyeti, brut kar ve brut marj, fire miktari/orani, teslim suresi, donemsel trend ve bir onceki donem/yil karsilastirmasi.
- Ilgili raporlar: en cok uretilen ilk 10 is turu, en yuksek ciro, en yuksek brut kar, en dusuk marj, artan/azalan talep, makine yuklenmesi ve kapasite ihtiyaci, sezonluk egilimler, yil sonu ozet ve indirilebilir CSV/Excel/PDF (uygulama asamalarina gore).
- Stratejik karar destegi: talep yuksek fakat dusuk marjli, karli fakat dusuk hacimli, fazla fireli ve artis trendindeki kategorileri ayri goster; 'hangi ise agirlik verelim' onerisi veri dayanaklariyla aciklansin, otomatik kesin tahmin gibi sunulmasin.
- Para metrikleri hem tarihsel islem kur snapshot'ina gore TL/USD hem de gerektiginde net dogru karsilastirma metoduyla raporlanir; sadece farkli tarihli TL nominal tutarlari toplayip kur degisiminden kaynaklanan buyumeyi gercek uretim artisi sanma.
- Veri kaynagi: WorkOrder/ProductionEvent, ProductionOutput ve MaterialConsumption (sonrasinda SaleLine/CostSnapshot). Tek uretim olayi iki kez sayilmaz; versiyonlu/audit kayitli duzeltmeler desteklenir. Rapor yalniz fatura satirindan uretim hacmi tahmin etmez.
- v0.5 kabul: uretim tamamlanma kaydi, urun kategorisi, miktar/birim, malzeme, fire, maliyet, makine ve zaman bilgisi guvenli sekilde Neon'a kaydedilir.
- v0.6 kabul: gun/hafta/ay/yil filtreleri, urun/malzeme bazli tablo ve grafikler, ciro-kar-fire karsilastirmalari, drill-down ve disari aktarma; yeni veri girisiyle raporlar tutarli guncellenir.
- v0.7 kabul: ZY Reklam'in gercek islerinden en az birkac kategoride uçtan uca kontrol, uretim-satis-cari verilerinin mutabakati, kullanici yetkileri ve yedek/restore kontrolu; Master Admin uretim analitigi goruntuleme/disari aktarma izinlerini belirler.


## SATIN ALMA–TUKETIM–STOK ANALITIGI (2026-10-17)
Amac: Tedarikciden alinan malzeme/varyantlarin stokta birikip birikmedigini, hangilerinin tukendigini ve hangi alislarin fazla/eksik oldugunu gunluk, haftalik, aylik, 3/6/12 aylik ve yillik donemler icin gostermek. v0.4 stok/alis verisi toplanir; v0.5 uretim sarf kaydi baglanir; v0.6 rapor, uyari ve yeniden siparis onerisi gelistirilir; v0.7 kendi isletmemizde gercek veriyle kabul edilir.
- **Kayit**: tedarikci, alis belgesi, tarih, malzeme/varyant, rulo en veya levha ebatlari, miktar ve olcu birimi, USD birim maliyet ve kur snapshot'i, depo/lot, iade; gercek uretim sarfi, dogrudan malzeme satisi, fire, yeniden kullanilabilir parca ve stok duzeltmeleri ayridir.
- **Hesap**: donem basi stok + alis/giris + musteri iadesi - uretim tuketimi - dogrudan malzeme satisi - tedarikciye iade - fire ve diger belgeli cikis = donem sonu teorik stok. Fiziki sayim farklari ayrica duzeltme hareketiyle tutulur. Satilan mamul miktari, bire bir malzeme tuketimine esdeger sayilmaz; recete/BOM veya gercek sarf zorunludur.
- **KPI ve filtreler**: kategori, malzeme, varyant, tedarikci, depo, is/emir, gun/hafta/ay/ceyrek/3 ay/6 ay/12 ay/yil/ozel tarih; alinan miktar, tuketilen miktar, elde kalan, donem basi/sonu stok, stok degeri, stok devir hizi, gunluk ortalama tuketim, tahmini stok yeterlilik gunu, sifir stok, minimum stok alti, uzun suredir hareketsiz/elde birikmis stok, fire ve iade orani, tedarikci bazli alis hacmi.
- **Karar destegi**: yavas donen/gereksiz fazla alinan malzemeler, kritik azalanlar, gercek kullanim hizina gore yeniden siparis noktasi; tedarik suresi/lead time, guvenlik stogu, minimum siparis miktari, mevsimsellik ve tahmini talep parametreleri sonradan ayarlanabilir. Oneriler belirsizlik gostermeli; otomatik siparis verilmeyecek.
- **Raporlar**: Alis vs Tuketim grafigi, kategori/tedarikci bazli elde kalan, stok yaslandirma, 3/6/12 aylik trend, sayim mutabakati, malzeme bazli detay hareket dokumu ve CSV/Excel disari aktarimi. USD bazli fiyat gecmisi, TL karsilik ve stok degerleme yontemi (orn. hareketli agirlikli ortalama/FIFO) uygulamadan once secilip tarihsel olarak tutarli korunmali.
- **Kabul**: Ayni folyo farkli en/lot/tedarikciden gelirse varyant ve lot karismayacak; 152 cm malzeme tuketimi 137 cm'den dusulmeyecek; stoğu eksiye dusurecek islemler yetki/politikaya gore engellenip isaretlenecek. Tarih ve birim donusumleri tutarli; cift giris/idempotency ve iade testleri var. Master Admin stok raporu/alis maliyeti gorme/rapor disari aktarma izinlerini tek tek verecek.


## BASKI HATASI, URETIM KAYBI VE FIRE YONETIMI (2026-10-17)
ZY Reklam'da baski yarida kalmasi, murekkep dagilmasi, baski kafasinin surtmesi, medya burusmasi/kaymasi, elektrik veya makine kaynakli durus ve operator hatalari sebebiyle kaybedilen malzemeler normal kenar payi ve kesim firesinden **ayri** izlenir. Bu veriler stoktan gercek tuketim olarak dusulur; kaybolmus malzeme stokta mevcut gozukmez.
- v0.4 stok hareket modeline `production_scrap` / `damaged_material` turleri, fire nedeni ve onay/duzeltme izleri eklenir. Stok negatif olmaz; lot, malzeme varyanti, rulo eni, depo ve kullanilan olcu birimi korunur.
- v0.5 is emrinde **Fire / Baskı Hatası Kaydet** islemi: tarih/saat, makine, operator, musteri/is emri, malzeme/lot/rulo, baslangic ve kalan en-boy/metretul/m2, gercek kaybedilen miktar, USD birim maliyet ve toplam zarar snapshot'i, neden kodu, aciklama ve istege bagli fotograf. Kismi baski hatasinda yalniz gercek harcanan kisim yazilir; tekrar baski ayrica maliyetlendirilir. Makine/murekkep gibi ek zayiatlar malzeme zayiatindan ayrilir.
- Fire nedenleri kullanici tarafindan duzenlenebilir: kafa surtmesi, murekkep dagilmasi, yarida kalan baski, medya kaymasi, kurutma/renk/kalibrasyon hatasi, elektrik kesintisi, operator hatasi, diger. Her olayda duzeltme veya geri alma ters stok hareketi ve audit ile yapilir; silerek iz kaybettirilmez.
- Normal/planli teknik fire (kesim artigi, kenar payi) ile **anormal hata firesi** ayri raporlanir. Tek bir kayip iki kez dusulmez: tuketim ve fire stok hareketleri baglantili ve idempotent olmalidir. Kurtarilabilir parca/yeniden kullanilabilir remnant kaydi desteklenir.
- v0.6 gun, hafta, ay, 3/6/12 ay ve yil bazli rapor: malzeme, kategori, makine, operator, tedarikci ve fire nedeni filtresi; kaybedilen m2/metretul/adet (birimler ayridir), USD/TL tarihsel maliyet, siparis basina hata orani, yeniden baski sayisi, en cok zayiat sebebi, aylik trend ve yil sonu toplam zarari. Kritik yuksek hata orani icin uyarilar.
- v0.7 kendi firmamizda kabul: gercek bir baski kaybi stoktan dogru varyant/lot uzerinden dusulur, gercek uretim maliyetine yansir, raporlarda gorunur, Master Admin izinleri ve Neon bulut/backup ile korunur. Fire olayi yetkileri: production.scrap.create/view/approve/reverse, production.scrap.analytics.view/export ve hassas USD maliyet goruntuleme ayri kontrol edilir.


## MAKINE–URETIM TURU–URUN/MALZEME ESLESTIRME VE MAKINE BAZLI FIYATLANDIRMA (2026-10-17)
- Tek bir makinede farkli hizmetler uretilir: Roll UV -> UV folyo/vinil baski, arkadan aydinlatmali lightbox filmi, duratrans/translucent film, gergi tavan baskisi (yalniz cihaz+malzeme uyumuyla), diger roll UV uyumlu medya. Lightbox urunu tamamlanmis kutu/armatür/montaj da icerebilir; yalnız basilan film ile ayni kategoride toplanmaz.
- Hiyerarsi: Machine -> PrintProcess/Capability -> ProductCategory -> ProductOrService -> MaterialVariant/Recipe -> WorkOrderLine. Machine ile Product/Process arasinda MANY-TO-MANY MachineCapability (genislik, medya uyumu, kalite modlari, hiz, aktiflik, diger kisitlar); otomatik eslesme ve yetkili manuel secim.
- Fiyat ve maliyet: makineye ozel calisma saati veya m2 isletme gideri, murekkep/UV lamba/elektrik/amortisman/hiz/fire varsayimlari ve kategori/urun/kalite moduna ozel gider/fiyatlandirma kuralı. Malzemenin elle girilen USD birim alis maliyeti bagimsiz korunur. Ek makine gideri + recete malzeme + diger iscilik/giderler -> USD toplam maliyet -> secilen hedef marj/markup -> TCMB TL teklifi. Farkli kaynaklardan gelen giderleri cift sayma; tarihsel hesap snapshot'i degistirme.
- Kullanici makine, islem, urun/hizmet, malzeme ve varyant ekleyebilir, eslesme tanimlayabilir; hardcoded UV turu listesi zorunlu degildir. Tek uretim emrinde birden cok asama/makine olabilir; hangi makinede hangi miktar basildigi dogru atfedilir.
- Rapor boyutlari birbirinden ayri: makine (Roll UV), baski teknolojisi (UV), ticari ürün kategorisi (lightbox/duratrans/gergi tavan/folyo), fiziksel cikti (m2/adet/metretul), malzeme ve musteri. 'UV baski toplam' ile 'UV baskinin alt turleri' hiyerarsik raporlanir; ayni is iki kez sayilmaz.
- Gun/hafta/ay/3 ay/6 ay/12 ay/yil raporlari: is adedi, basilmis net m2, faturalandirilan satis, USD maliyet, brut kar/marj, normal ve hata firesi, yeniden baski, makine doluluk/calisma suresi, ilk 10 urun, donem trendi. Ciro/satis ile tamamlanan uretim farkli tarihlerle raporlanir. Makineye ozel hata ve fire oranlari ayrica incelenir.
- v0.4: Machine, capability, kategori/urun/malzeme eslesmesi ve gider sablonlari; v0.5: Is emrine gercek makine/proses/urun turu ve miktar/maliyet/fire kaydi; v0.6: makine×urun turu karlilik, hacim, fire ve yil sonu analitigi; v0.7: ZY Reklam gercek isleriyle uyumlu, izin kontrollu, Neon'da kalici ve yedekli kabul.
- Master Admin izinleri: machines.manage, machine.cost.edit/view, machine.product_mapping.manage, production.analytics.view/export, production.analytics.financials.view; fiyat/maliyet goruntuleme kisitlari API seviyesinde zorunludur.


## CIFTE PARA BIRIMLI TARIHSEL FIYAT, UV VE LAZER URUN TAKSONOMISI (2026-10-17)
- Her teklif/satis/uretim isinde fiyat ve maliyet hem USD hem TRY olarak **islem aninda** snapshot'lanir: USD malzeme, makine ve diger gider toplam maliyeti; USD net satis fiyati; USD kar; USD/TRY kur degeri/kaynak/yayin tarihi; TRY net satis fiyati, TRY maliyet karsiligi, TRY kar, KDV ve vergili toplam. Bu tutarlar sonraki TCMB kuru veya tarife degisikliginden etkilenmez; geriye donuk fiyat guncellemesi YOK. Tarihsel tutar islemin kaydedilen orijinal fiyat para birimi ve kuruyla birlikte denetlenir.
- Her yeni is, gecerli USD malzeme fiyat versiyonlari + secilen makine/urun proses tarife versiyonu + guncel kullanilabilir TCMB doviz satis snapshot'i + ilgili giderler uzerinden USD/TRY yeni teklif hesaplar. Yeni teklif ekrani yan yana USD ve TRY fiyat gosterir. Duzeltme gerektiğinde gecmis islem yeniden yazilmaz, revizyon/iptal ve yeni snapshot olusturulur.
- UV makine aileleri ve capabilities: Roll UV icin **genel UV baski** ust kategorisi ile UV folyo, UV vinil, lightbox film, Duratrans, gergi tavan (yalniz gercek medya/makine uyumu dogrulaninca) alt kategorileri; flatbed UV icin ilgili levha/yuzey UV baski kategorileri. "UV baski" ust kategori ile alt kategori raporlari ayridir; uretim ayni anda iki kez sayilmaz.
- Lazer kesim makinesi capabilities: **ahsap kesim**, **pleksi kesim** (seffaf/beyaz/renkli, kalinliga gore), gerekiyorsa kazima/markalama ve diger malzemeler; her biri ayri ProductCategory ve urun/hizmet/recete olarak tanimlanir. Makine tipi (CO2, fiber vb.), guc, kalinlik, ebat ve malzeme uyumlulugu dogrulanmadan tum lazerlerin ayni malzemeyi kesebilecegi varsayilmaz.
- Lazer kesim maliyeti: USD levha/parca giris fiyati, gercek levha/parca yerlestirme/tuketim, kesim yolu uzunlugu, makine suresi/dk veya saat tarifesi, setup, enerji, operator, diger giderler; tekil USD + TRY teklif/satis snapshot'i. Makineye ve ahsap/pleksi kesim alt turune gore farkli ucret/kalite/hiz parametreleri atanabilir.
- **Lazer kesim firesi:** yanlis kesilen ahsap, pleksi; hatali olcu, catlama/kirilma, yanik/erime, hizalama/hareket, operator/makine hatasi ve diger nedenlerle malzeme kaybi, gercek levha/lot/kalinlik/malzeme varyanti bazinda stoktan dusulur. Planli kesim artigi, kurtarilabilir parca ve hata kaynakli anormal fire ayri kayit; cift stok dusumu yok. Yeniden kesim ayri is/gider kaydi.
- Gun/hafta/ay/3/6/12 ay/yil analitigi: UV baski toplam vs UV alt turleri; lazer kesim toplam vs ahsap/pleksi; adet, m2, metretul, kesim uzunlugu/sure (birimler ayri); makine, urun, malzeme, musteri, tedarikci, uretim hizi, maliyet USD+TRY tarihsel, ciro, kar, marj, planli/anormal fire ve yeniden uretim. Tarihsel TL raporlar islem kuru bazli nominal degerdir; USD toplam rapor ayridir.
- Surum kapilari: v0.4 makine/teknoloji/urun/malzeme eslesme ve USD tarife versiyonlari; v0.5 is emri bazli UV/lazer gercek uretim + lazer/UV fire/stok hareketleri + USD/TRY sabit snapshot; v0.6 alt tur bazinda raporlar; v0.7 canli ZY Reklam kabul. Master Admin makine tarifesi duzenleme, maliyet goruntuleme, fire onay ve analitik ihrac izinlerini ozel atar.


## REKLAM ATOLYESI MAKINE KATALOGU VE GENISLETILMIS UV URUN TURleri (2026-10-17)
Asagidaki liste desteklenebilecek makine/urun kategorileridir; ZY Reklam'in dogrulanmis aktif makine envanteri sayilmaz. Master Admin makine markasi/modeli, teknik kapasitesi ve aktif urun eslesmelerini kaydeder; kullanici yeni makine, proses ve urun ekleyebilir.
- Roll UV: standart UV folyo, UV vinil/branda, one-way vision, lightbox/backlit film, Duratrans, UV uyumlu gergi tavan, duvar kagidi, uygun tekstil/SEG, seffaf film/ters baski, beyaz murekkep katmanlari. Urunler/medyalar ve baski modlari ayri boyutlardir.
- Flatbed UV: pleksi/akrilik, ahsap/MDF, PVC/dekota, kompozit, cam, metal, dekoratif levha UV baskilari; beyaz murekkep, vernik, cok katmanli baski makine opsiyonu olarak.
- Solvent/eco-solvent: branda/vinil, folyo, one-way vision, arac giydirme gorselleri, uygun billboard malzemeleri.
- Lazer (tip/uyumluluk kontrolu): ahsap/MDF/kontrplak kesim ve oyma, uygun pleksi kesim, harita/harf/dekoratif urunler, markalama; lazer turu ve malzeme kalinlik siniri zorunlu.
- CNC router: MDF/ahsap, kompozit, uygun akrilik/PVC panel kesim, kanal/oyma; makine ve takim uyumlulugu kontrolu.
- Kesim plotteri: folyo harf/logo, baskes etiket, arac yazisi, sablon.
- Laminator: mat/parlak laminasyon, yuzey kaplama, montaj filmi; nihai urun yerine isleme/uretim asamasina baglanir.
- Sublimasyon/isi transfer: kupa, tekstil ve uygun promosyon urunleri; DTF ve UV DTF kendi teknoloji/ekipman opsiyonlariyla ayri proses.
- Kutu harf/tabela ekipmani: metal harf bukme/kaynak/montaj, isikli/isyksiz harf; birden fazla makine-asama iceren BOM/work order.
- Urun bazli gunluk/haftalik/aylik/3-6-12 aylik/yillik adet, m2, metretul, kesim uzunlugu, ciro, USD+TRY tarihsel fiyat ve maliyet, brut kar, makine suresi, fire/yeniden islem raporlari. Genel UV toplam ve alt UV kategorileri hiyerarsik raporlanir; ayni cikti iki kez sayilmaz.
- Her makine uyumlu malzeme, kalinlik/en, boya/murekkep, beyaz/vernik kapasitesi, kesim teknigi, uygulama kategorisi gibi yeteneklerle eslesir. UV DTF'nin yalniz Roll UV makinesiyle otomatik yapilabildigi varsayilmaz. Uyum dogrulanmayan gergi tavan/tekstil/ozel UV film pasif secenek olarak sunulur.
- v0.4 makine katalog ve uygunluk eslesmeleri; v0.5 gercek is emri/makine-asama, zaman, sarf, fire; v0.6 kategori ve makine istatistigi; v0.7 ZY Reklam canli kullanimi.


## SATILABILIR URUN – HAMMADDE – TEDARIKCI – STOK – FIYAT BAGLANTISI (2026-10-17)
- Pusula iki baglantili katalog sunar: (1) musteriye satilan ProductOrService/FinishedProduct (lightbox, duratrans baski, folyo baski, ahsap/pleksi lazer kesim, UV baski vb.), (2) bu urunlerin yapiminda tedarikciden satin alinan Material/MaterialVariant/StockItem (folyo, vinil, pleksi, LED, profil, ahsap, murekkep, diger sarf).
- Satis ekraninda bitmis urun/hizmet secilir; urun recetesi (BOM) secilince gerekli bir veya cok malzeme, makine/proses, birim ve miktar hesaplanir; o urune ozgu fiyat, maliyet, fire ve kar gorulur. Satilabilir urunlerin her biri ayri kimlik/kategori ve istatistige sahiptir; tek urun birden fazla malzeme gerektirebilir, ayni malzeme birden fazla urunde kullanilabilir.
- Satin alma ekraninda tedarikci secilir, o tedarikciden alinan malzeme/varyant, miktar, USD birim alis fiyati, fatura/tarih kaydedilir; teslim alindiginda stok girisi olusur. Tedarikci–malzeme iliskisi many-to-many, bir malzeme birden fazla tedarikciden alinabilir.
- Stokta hammadde/sarf ve gerekirse hazir mamul stoklari **ayri** izlenir; stok birimi (m2/metretul/adet/plaka/kg/litre), rulo eni/lot/depo, alis, uretimde tuketim, fire, iade, direkt malzeme satisi, hazir mamul uretim ve mamul teslimati farkli stok olaylaridir. Siparis veya fiyat hesaplamasi kendi basina stok dusmez; gercek hareket dusurur.
- Yetkili kullanicilar tum alis birim fiyatlarini (ana USD maliyetleri), makine gider tarifelerini, uretim recetelerini, hedef marj/markup kurallarini ve onerilen/musteriye ozel satis fiyatlarini arayuzden elle degistirebilir. Her kategori/urun/malzeme/varyant icin fiyat versiyonlari ve hangi kullanicinin degistirdigi tutulur. TCMB USD/TRY yalnizca yeni TL karsiligini uretir; gecmis islemde sabit USD+TRY fiyat ve kur snapshot'i degismez.
- Fiyatlar oncelikle kaydedilen manuel USD birim maliyetlerden hesaplanir; stok alis partilerinin gercek tarihsel maliyeti ayri izlenir. Yeni teklifin referans maliyeti ile fiilen tuketilen stok lotunun muhasebesel maliyeti karistirilmaz. Eksik maliyet/fiyat/birim varsa kesin rakam uretilmez.
- Master Admin materials.cost.view/edit, products.manage, recipes.manage, pricing.override, supplier.purchase, inventory.receive/adjust gibi izinleri kisiye ozel verir. Gelisime acik SaaS kiraci/firmalar kendi kataloglarini, tedarikci ve fiyatlarini yonetir.
- v0.4: birbiriyle bagli dinamik urun/malzeme/tedarikci katalogu, alis ve hammadde stogu, fiyat guncelleme ekranlari; v0.5: BOM/uretim emriyle malzeme sarfi, fire ve mamul stogu; v0.6: satis-tuketim-stok-kar raporlari; v0.7: ZY Reklam icin canli bulut kaydi ve yetkiyle uctan uca kabul.



## v0.4 UYGULAMA SOZLESMESI — TEDARIK, SATIN ALMA, STOK VE MAKINE KATALOGU (2026-10-18)

Bu bolum onceki v0.4 tasarimlarini **somut teslim sirasi** haline getirir; eski fazlarda gecen "satis/uretim sonrasi stok dusumu" ifadesi v0.5 is emri/gercek tuketim kapisina tabidir. v0.3 Sprint D bulut musteri/malzeme/urun/teklif/satis kayitlari korunur. Sprint E'nin gercek Neon backup rolu, otomasyon ve R2 yukleme kapilari ACIKTIR; yerel sentetik restore basarisi canli yedek yerine gecmez. v0.4 development, production/go-live onayi degildir.

### Kullanici akislari ve modul sinirlari

1. **Tedarikciler:** tedarikci karti (ticari ad/unvan, irtibat, vergi ve adres, para birimleri, termin, durum), tedarikcinin birden fazla malzeme varyantina baglanmasi, ayni varyantin birden fazla tedarikciden alinabilmesi. Teklifler tarih, para birimi, orijinal fiyat, miktar esigi, gecerlik araligi ve tedarikci SKU ile surumlenir. Tedarikci teklifini kaydetmek Pusula'nin kullanici tarafindan belirlenen otoritatif USD malzeme maliyetini otomatik degistirmez.
2. **Satin alma:** taslak -> onayli siparis -> kismi/tam teslim alinmis -> kapandi/iptal durumlari; PurchaseOrder/Line ile GoodsReceipt/Line ayrilir. Bir siparis birden cok parcali teslim alabilir. Teslim almadan stok artmaz; sadece v0.6 finans modulu gercek borc/odeme olusturur. Tekrarlanan teslim istekleri cift stok yaratmaz; kismi teslim toplam siparis miktarini asamaz (acik over-receipt karari olmadan).
3. **Depo ve stok:** StockLocation (depo/raf), StockLot (rulo/levha/parti), append-only StockMovement. Giris, depolar arasi transfer, tedarikciye iade ve sayim duzeltmesi v0.4; uretim sarfi/fire/yeniden kullanilabilir parca v0.5; tahsilat-kasa/cari v0.6. Fiziksel stok, hareketlerden hesaplanir. Satis/teklif kaydi ve tahmini BOM miktari tek basina stok dusmez.
4. **Olcu ve fiziksel iz:** satin alma birimi ile stok temel birimi ayridir; donusum tanimli ve Decimal hassasiyetindedir. m2, metretul, adet, plaka, kg, litre asla birbiriyle otomatik toplanmaz. Ruloda en (cm), ilk uzunluk (m), kalan uzunluk, alan ve lot kimligi; levhada en/boy/kalinlik, adet ve kesim sonrasi izlenebilir parca icin v0.5'e uzanan model. Olcusu bilinmeyen ruloda hayali m2 uretme.
5. **Maliyet:** Material/Variant'taki yetkili kullanici kaynakli guncel **USD birim maliyet** ile PurchaseReceipt lotunun fiili orijinal doviz/kur/tarihli USD alis maliyeti ayri saklanir. Teklif ve satisin onceki USD/TRY/kur snapshot'i dokunulmazdir. Fiziksel giris USD maliyeti kur snapshot'i ve birim donusumu ile dondurulur; tedarikci teklifindeki fiyat tek basina fiili alim sayilmaz. Degerleme yontemi (FIFO veya hareketli ortalama) uygulamadan once belgeli secim karari; sessizce ikisi birden kullanilmaz.
6. **Urun/recete ve makineler:** ProductOrService, ProductCategory, MaterialVariant, Recipe/RecipeVersion/RecipeLine, PrintProcess, Machine, MachineCapability, MachineProductOption, MachineCostRateVersion ayridir. Coktan-coga uyumluluk, malzeme eni/kalinligi, baski/kesim alani, teknoloji ve modla dogrulanir. Marka/model/capability kullanici tanimli; seed, ZY Reklam'da bu makinenin mevcut oldugu iddiasi tasimaz. BOM maliyet onizlemesi v0.4; is emri/sarf/gercek fire/uretim cikisi v0.5.
7. **UI:** Bulut `/app` icinde Tedarikciler, Satin Alma, Depolar-Stok, Makine/Proses ve Recete kataloglari; arama/filtre/siralama, bos/hata/yukleniyor, yetkiye gore maskeli maliyet alanlari, kismi teslimat ve stok hareket detaylari. Demo `/` ayri kalir; localStorage asla gercek stok otoritesi olmaz.


### v0.4 sprint parcasi ve cikis kapilari

- **V4.1 — Denetim ve sema:** Sprint D CloudMaterial/CloudProduct modelleri ve E2/Neon izinlerini incele; yeni tenant/legalEntity/activity anahtarlari, PK/FK/index/unique, olcu donusumu, migration+rollback plani; gercek development data korunur.
- **V4.2 — Tedarikci ve teklif:** supplier CRUD, many-to-many supplier material ve tarihli coklu para birimli teklif surumleri; tedarikciyi pasife alma; fiyat yetkileri.
- **V4.3 — Satin alma/teslim alma:** siparis, satirlar, kismi teslim, idempotent receipt, tedarikci iadesi; receipt + lot + hareket tek transaction; haksiz/tasitmaz duplicate engeli.
- **V4.4 — Stok ledger ve sayim:** depo/raf, lot/rulo/levha, transferde iki bagli hareket, negatif stok ve concurrency kilidi, fiziksel sayim farki icin onayli duzeltme/ters hareket; lot miktari hareketten mutabik.
- **V4.5 — Recete/makine uygunlugu:** versiyonlu BOM, uretilen urun ve hammadde ayrimi, makina yetenek ve USD tarife versiyonlari; satisa etkisi yalniz yeni hesap onizlemesi, eski belge degismez.
- **V4.6 — UI/izin/test:** Master Admin action/field scope, RLS, hata ve timeout, Decimal/farkli birim/lot/satis ayrimi, mobil Playwright; build/lint/unit/DB/RLS/Auth/E2E ve migration belgeleri. Aksamayan akislari feature dalina commit/push; main merge ve production deployment ayrica onay.


### Kesin veri ve operasyon invariants

- Tenant ve legalEntity capraz kayit baglari composite FK ve sunucu oturumu/kapsam ile engellenir; activity ayrimi gerektiginde uygulanir. RLS + merkezi permission + explicit DENY birlikte kalir.
- PurchaseOrder yalniz yetkili/onayli; teslim alan kullanici farkli olabilir. Receipt hareketi append-only'dir; silme yerine iptal/ters belge ve audit. `(tenantId, sourceType, sourceId, lineId, movementKind)` gibi is olayi tekilligi; HTTP retry iki stok artisi yaratmaz.
- Depolar arasi transfer, ayni transaction'da kaynak cikisi ve hedef girisi; yarim transfer yok. Aynı lot/temel birimde stok eksiye inmez (acik backorder fiziksel eksi stok değildir). Rekabetli islemler DB lock/atomik kontrolle korunur.
- Fiziksel en/uzunluk/kalinlik immutable lot niteligi, kalan stok hareketlerden hesaplanir; tekrar kullanilabilir kesim artigi v0.5'te ayrica kimliklenir. Stokta m2 ile metretul degerleri ancak bilinen sabit rulo eniyle tutarli donusturulur.
- Aktif malzeme USD temel maliyetine degisim yalniz `materials.cost.edit` ile, tarih/aktor/version audit; SupplierOffer ya da GoodsReceipt otomatik fiyat override yapmaz. Kisisel maliyet goruntuleme izni yoksa API DTO'su USD birim, toplam, lot degerleme ve nested fiyatlari gondermez.
- Satilabilir urun satisi, satin alma siparisi veya teklif = uretim sarfi degildir. v0.5'te tek kaynak hareketi fiziksel tuketimi dusurur, planli fire ve anormal fire iki kez yazilmaz. v0.6 borc-alacak/odeme event'leri receipt ile ayni sayilmaz.
- Snapshot USD ve TRY / TCMB kur tarihi ve versiyonlar korunur; parasal hesap Decimal, acik yuvarlama kurali. Arayuz dusuk yetkili user'dan maliyet bilgisi sizdirmaz.
- Kabul icin asgari senaryo: bir varyant iki tedarikci, farkli tarihli teklifler; 152 cm x 50 m rulo parcali teslim; depolar arasi transfer; kismi tedarikci iadesi; ayni receipt'in yeniden gonderilmesi; iki eszamanli stok cikisi; sinirli izinli kullanicida fiyat gizleme; fiyat degisimiyle eski teklif degismez; yeniden giriste Neon kaliciligi. Gercek R2 otomatik yedek ve production go-live tamamlandi iddiasi yok.


## 7 Günlük Acil Ön Muhasebe MVP — ZY Reklam (22–29 Ekim 2026)

**Güncel iş önceliği:** 29 Ekim 2026 hedefiyle önce güvenli günlük ön muhasebe. [GAP ve 7 günlük paket planı](docs/planning/PUSULA_7_DAY_ACCOUNTING_MVP.md) ile [planlanan kabul matrisi](docs/validation/PUSULA_ACCOUNTING_MVP_ACCEPTANCE.md) esas alınır. Plan sonucu MVP_PLAN_READY; uygulama ve gerçek veri pilotu hazır değildir. Bağımsız şifreli yedek ve başarılı gerçek restore olmadan GO_LIVE_PASS verilmez.

- Mevcut bulut müşteri/ürün/malzeme/maliyet/teklif/satış, RBAC/MFA/explicit DENY ve audit yeniden kullanılır. CloudPaymentPlan gerçek tahsilat değildir; CloudExpenseType gerçek gider belgesi değildir; demo `/` finansı `/app` kalıcı muhasebesi yerine geçmez.
- Kritik yol: migration grafiği/ledger ve açılış → satıştan tek AR / tedarikçi borç belgesi → kısmi tahsilat/ödeme ve kasa/banka/POS → gerçek gider ve günlük rapor → iki tenant/şirket/izin/mutabakat → son şemada bağımsız backup/gerçek restore → ayrı onaylı pilot. İlk pilot yeni finans hareketleri TRY; USD maliyet snapshot'ı korunur, farklı para birimleri doğrulanmamış kurla birleştirilmez.
- 22 Ekim GAP/plan; 23 Ekim K1 ledger ve backup yol kararı; 24 Ekim satış/cari/AP; 25 Ekim tahsilat/ödeme/kasa/banka/kart; 26 Ekim gider/rapor; 27 Ekim entegrasyon/güvenlik; 28 Ekim özellik dondurma ve son şema restore; 29 Ekim yalnız kapılar geçerse kontrollü pilot. Bunlar plan, çalıştırılmış paket veya yetişme garantisi değil.
- Migration 016, ileri stok/sayım/transfer, üretim/reçete/sarf, sesli asistan, gelişmiş AI/optimizasyon ve haricî SaaS ikinci öncelikte korunur. Mevcut v0.3 geliştirmeleri, v0.4 tedarik/stok, v0.5 üretim, v0.6 finans, v0.7 geniş iç kullanım kabulü ve v0.8 SaaS hedefleri silinmez. Seçili v0.6 işleri acil öne alınır; dar muhasebe pilotu tüm v0.7 ERP kabulünü kapatmaz. Tam üretim/stok yokken sahte hareket üretilmez.
- V4.3b.12 ACL_FIX_PASS ve GitHub teslimi tamamlandı;016 Neon'da pending. Yeni finans migration'ı sıradan deploy ile016'yı da uygulamaya zorlamamalı; ilk paket güvenli migration hattını kanıtlar. Eski checksum/history değiştirme, sahte resolve veya cloud guard kaldırma çözüm değildir. Gerçek migration ayrı açık onay ister.
- Backup hattı ilk günden paraleldir. R2 rol/izin/35–21 kapsam/restore engeli ve ROLE_DELTA_UNRESOLVED açıktır; gerçek kaynak son kanıt40/26, finansla kapsam değişecektir. R2 yetişmezse mevcut şifreleme + bağımsız operatör yedeği/topoloji ancak aynı tam restore ve güvenlik kabulüyle değerlendirilebilir; bugün kabul edilmiş gerçek-kaynak alternatif yoktur. Yedek veya migration kapısı yetişmezse 29 Ekim çıktısı sentetik MVP gösterimi olur, gerçek işletme pilotu ertelenir.

Bu dokümantasyon ilk teslimdir; yeni muhasebe kodu/migration/DB/R2/commit/push işlemi yapılmadı. Zorunlu günlük işlerde çoklu döviz veya çek/senet gerekiyorsa kapsam ve takvim ayrıca onaylanır; desteklenmeyen finans hareketleri gizlenmez.

## ROAD01 — Güncel kontrol kaydı (26.11.2026)

Bu ek, önceki metni, görevleri, kodları ve sürüm numaralarını değiştirmez. **Ana kontrol belgesi ROADMAP.md'dir.** İlk faz başlıklarıyla çelişen zamanlamada yukarıdaki “REVIZE SURUM KAPISI / Yeni kesin sira” geçerlidir: v0.3 bulut/kimlik/finans temeli → v0.4 tedarik/stok → v0.5 üretim → v0.6 tam operasyonel finans/rapor → v0.7 kendi işletmemizde canlı kabul → v0.8 SaaS → v0.9 dış pilot/entegrasyon → v1.0 ticari yayın. v0.2.1/.2/.3 geçmişi korunur. Yeni sürüm açılmadı.

22–29 Ekim MVP planı tarihsel hızlandırılmış v0.6 alt kapsamıdır; takvim taahhüdü ve canlı kabul sonucu değildir. K1–K5 uygulama/yerel test raporları, planın eski “eksik” tespitlerini dar kapsamda günceller; K/ V4 görev numaraları yeniden kullanılmaz. Finans017 kaynakta ve yerel fixture'da vardır; 26 Kasım önceki salt okunur denetiminde development DB'de Finance ve GoodsReceipt tabloları görülmemiştir. Bugün DB sorgusu veya migration yapılmadı. Yerel PASS, ticari kabul değildir.

İlişkili belgeler:

- [ROAD01 kaynak denetimi ve ayrıntılı kabul matrisi](reports/PUSULA_PRODUCT_ROADMAP_AUDIT_20261126.md): bu ekin kanıt ve kapsam kaydı.
- [7 günlük muhasebe MVP](docs/planning/PUSULA_7_DAY_ACCOUNTING_MVP.md) ve [kabul sözleşmesi](docs/validation/PUSULA_ACCOUNTING_MVP_ACCEPTANCE.md): K/B paketlerinin tarihsel planı; K1–K5 ve 017 sonuçları kendi verification belgelerinde.
- [Performans planı](reports/PUSULA_PERFORMANCE_PHASE1_PLAN_20261126.md): P00–P12 teknik kartları. Eski “P03–P11 uygulanmadı” cümlesi P04/P05'in sonraki teslimi için güncel değildir; [Faz 2 raporu](reports/PUSULA_PERFORMANCE_PHASE2_IMPLEMENTATION_20261126.md) esas alınır.
- [UI01 sonuçları](reports/PUSULA_UI01_APPEARANCE_IMPLEMENTATION_20261126.md): UI01_PARTIAL; görsel kabul açık.
- `research/PUSULA_ACCOUNTING_K1_REPORT.md` … `K5_REPORT.md`, `docs/validation/PUSULA_ACCOUNTING_017_VERIFICATION.md`: yerel finans kanıtı. Git teslim raporları dağıtım/işletme kabulü değildir.
- Mimari draft'lar ve operasyon planları alt belgedir; eski plan tarihleri veya backup/closer uygulama talimatları bu ROAD01 ile operasyon yetkisi vermez.

### Durum sözlüğü ve ortak kabul kapısı

PLANLANDI: henüz uygulanmamış kapsam. KISMEN TAMAMLANDI: alt kapsam mevcut, açık kabul var. GELİŞTİRİLDİ: kaynak hazır, yeterli doğrulama yok. TEST EDİLDİ: belirtilen ortam/kapsam testli, canlı kabul yok. TAMAMLANDI: görevin kendi bütün kabul koşulları ve gerekiyorsa işletme kabulü belgeli. ENGELLENDİ: bağımlılık mevcut teslimi durduruyor. ERTELENDİ: kullanıcı kararıyla yürütme bekliyor. Bir görevin yerel alt paketi TEST EDİLDİ iken ürünün tüm kapsamı KISMEN TAMAMLANDI olabilir.

Her aşağıdaki kartın ortak koşulu: Decimal, immutable tarihsel kur/maliyet, tek ledger, transaction+idempotency, RLS+tenant/firma/faaliyet, explicit DENY, MFA/step-up korunur; yetki iptali test edilir. Yerel test → development dağıtım kanıtı → ayrı işletme kabulü ayrıdır. Yeni finans/raporlar ihtiyaca göre yüklenir; başlangıç bootstrap GET=1 ve basit müşteri yenileme GET=1 bütçesi korunur. Migration, canlı ölçüm, dış servis ve yedek operasyonları ayrıca yetkilendirilir.

### Görev kaydı — yeni kodlar mevcut kapsamın izleme anahtarıdır

Aşağıdaki kodlar eski görevlerle çakışmaz; aynı özelliğin ikinci implementasyonu değildir. Her satırdaki testler gelecekteki kabul gereğidir; sonuç kanıtı ayrıca belirtilmiştir. Tüm canlı kabul açık; BCK01 yürütmesi ertelenmiş olsa da v0.7/ticari kullanım kapısından çıkarılamaz.

| Kod / özellik ve açıklama | Hedef sürüm / eski kapsam | Öncelik | Durum | Bağımlılıklar | Kabul koşulları | İlgili testler | Kanıt / sonuç |
|---|---|---|---|---|---|---|---|
| UI01 — Okunabilirlik, bağımsız font/ölçek, yoğunluk ve tema | Mevcut v0.2.2/.3 UI genişlemesi; v0.7 öncesi kabul | Yüksek | KISMEN TAMAMLANDI | Ortak görünüm altyapısı | 3 px mobil taşma sıfır; bulut/modal/dar menü/kontrast/klavye/hydration kabulü | appearance, responsive Chrome, tüm ekran matrisi, API bütçeleri | UI01 raporu; 283 test, gerçek görsel matris eksik |
| SEC01 — Next.js güvenlik patch güncellemesi | Mevcut v0.3 tabanı; v0.7 öncesi zorunlu | Çok yüksek | TEST EDİLDİ; SEC01_STABLE | Framework bağımlılığı kapandı; kalan payroll/DB/restore ayrı | Next16.4.1→16.4.6; exact config16.4.6; auth/MFA/RLS/finans aynı; GET1/1 | 36 dosya289 test; TS/ESLint/build; Chrome28 görünüm kombinasyonu;10 tekrar bütçe | [SEC01 raporu](reports/PUSULA_SEC01_SECURITY_UPDATE_20261126.md); production deploy yok; dev cold ilk istek110,6s sınırlaması |
| FX01 — Otomatik TCMB USD/EUR, cache, hata ve manuel akış | v0.2.3 kur doğrulaması + v0.3 bulut + v0.6 snapshot | Çok yüksek | KISMEN TAMAMLANDI | Kamu HTTP doğrulaması, depolama topolojisi, yetkili manuel akış | Tetikleyiciler tutarlı; 5 dk cache ve kaynak tarihi ayrı; eski kur reddi/snapshot korunur; kullanıcı hatayı görür | TCMB/parser, rate-route, supplier/purchase pricing, editor seçim/fallback | ROAD01 §9; kamu GET timeout, sentetik parser başarılı; kesin production neden belirsiz |
| USR01 — Kullanıcı adları/profil, davet ve izin yönetimi | v0.3 Sprint C ve Master Admin matrisi; v0.7 kabul | Yüksek | KISMEN TAMAMLANDI | Better Auth/MFA, mevcut memberships/permissions/audit | name ile giriş username'i ayrılır; login yöntemi değişmez; isim düzenleme/işlem drilldown; revoke ve son master korunur | auth/security-ux/authorization; users API/UI, izin iptali | users.ts, user-administration; ROAD01 §8; canlı tam kabul yok |
| FIN01 — Alacak, açılış, satış/fatura bağları, kısmi/taksit, ekstre/yaşlandırma, TRY/USD/EUR | v0.3 temel → v0.6; mevcut K1/K2/K3 | Çok yüksek | KISMEN TAMAMLANDI | Ledger ve FIN04; 017 sağlayıcı kabulü | Müşteri toplam/ödenen/kalan mutabık; taksit kaynakları tek; dövizler ayrı; aging ve fatura bağları | accounting-ledger/sale-source/tracked-sale/treasury; F01–F10/S/T | K1–K5 yerel; cloud guard kapalı; ROAD01 §5 |
| FIN02 — Tedarikçi/diğer cari borç, alış/gider, kısmi ödeme ve yaşlandırma | v0.4 alış bağı → v0.6; mevcut K3/K4 | Çok yüksek | KISMEN TAMAMLANDI | FIN03, ledger; onaylı borç kaynağı | PO/receipt ödeme sayılmaz; AP ve gider tek; diğer alacaklı/taksit/aging; döviz ayrımı | treasury/expenses; AP/concurrency/reversal | K3/K4 yerel; diğer alacaklı ve otomatik alış bağı eksik |
| FIN03 — İzlenebilir ödeme geçmişi | v0.6; mevcut K3/K4 fon hareketi | Çok yüksek | KISMEN TAMAMLANDI | FIN02/FIN09, tek operation/allocation | ROAD01 alan matrisi; actor/tarih/kur/belge/son bakiye/ters kayıt; sayfalama; tek ekonomik olay | accounting-treasury/expenses; replay/lost response/limit | Finans operation mevcut; birleşik zengin UI ve çoklu tahsis eksik |
| FIN04 — İzlenebilir tahsilat geçmişi | v0.6; mevcut K2/K3 | Çok yüksek | KISMEN TAMAMLANDI | FIN01/FIN09 | FIN03 izlenebilirliği; çek/senet nakit sayılmaz; allocation ve kaynak kalan eşit | treasury, sale-source, pending recovery ve concurrency | K2–K5 yerel; çek/senet/mail order ve zengin geçmiş eksik |
| FIN05 — Günlük beklenen/gerçekleşen ödeme-tahsilat ve gün sonu paneli | v0.6 rapor; mevcut K4 summary | Çok yüksek | KISMEN TAMAMLANDI | FIN01–04/09, RPT01 | Bugün/dün/hafta/ay/yıl/özel; giriş/çıkış/net ve hesaplar; plan/beklenen/geciken/gerçek ayrı | Gün sınırı/İstanbul, journal mutabakatı, R01/R02, API bütçe | summary + ExpenseDesk tarih aralığı mevcut; tam günlük panel yok |
| FIN06 — Gün/hafta/ay vade ve ödeme takvimi | v0.6 ödeme planı kapsamı | Çok yüksek | PLANLANDI | FIN01/02/08 vade kaynakları | Tek kaynak vadeler; tamamlanan geçmiş; çek/senet/taksit; yetkili lazy aralık | Tarih/saat dilimi, taksit/reversal, scoped calendar | dueOn ve CloudPaymentPlan var; takvim motoru/UI yok |
| FIN07 — Gecikme ve uygulama içi hatırlatmalar | v0.6 vade kapsamı | Yüksek | KISMEN TAMAMLANDI | FIN06, yetkili bildirim tasarımı | AP/AR gecikme, tamamlanma/iptal; hatırlatma yeni finans kaydı üretmez | Tekrar bildirim, yetki iptali, tatil/gün sınırı, journal sayısı sabit | AR overdue summary var; reminder/scheduler modeli ve kanıt yok |
| FIN08 — Çek/senet portföyü ve taksit yaşam döngüsü | v0.6 çek/senet/ödeme planı | Yüksek | KISMEN TAMAMLANDI | Ledger, FIN01–04/09 | Alınan/verilen/banka/vade/tahsil/ödeme/karşılıksız/iade/iptal; teslim nakit değildir | Durum geçişleri, kısmi/tam, ters kayıt, duplicate | CloudPaymentPlan yalnız plan; çek/senet domain modeli yok |
| FIN09 — Çoklu kasa/banka, hareket, transfer ve mutabakat | v0.6; mevcut K3 | Çok yüksek | KISMEN TAMAMLANDI | Ledger, fund access, 017 | Hesap açılış/kapanış, aktör, currency bakiye; transfer iki bacak tek transaction ve gelir/gider değil; mutabakat | Fon erişimi, settlement, transfer atomicity/replay, gün sonu | CASH/BANK/POS ve settlement yerelde var; genel transfer/çoklu döviz/mutabakat eksik |
| FIN10 — Gerçek/beklenen nakit akışı ve 7/30/90 tahmin | v0.6 nakit akış kapsamı | Yüksek | KISMEN TAMAMLANDI | FIN05/06/09 ve açık kaynaklar | Gerçekleşmiş/tahmini ayrı; tahmini açık ve yükümlülükler açıklanabilir; currency ayrı | Deterministik tarih, finans mutabakatı, senaryo ve scope | cashMovement summary var; forecast/horizon yok |
| RPT01 — Finans ve işletme raporları, filtre/çıktı | v0.6; v0.4/5 veri kaynakları korunur | Çok yüksek | KISMEN TAMAMLANDI | FIN01–10; stok/üretim kabulü; export izinleri | ROAD01 §7 bütün rapor satırları, journal mutabakatı; gerçek kâr/ciro/tahsilat ayrımı; PDF/Excel güvenli | R01/R02, currency/cost redaction, export, pagination/aggregation | K4 summary + demo dashboard var; birleşik bulut rapor modülü yok |
| RPT02 — Yönetici günlük finans ve işletme kontrol paneli | Mevcut dashboard → v0.6 yönetim | Yüksek | KISMEN TAMAMLANDI | FIN05/10, RPT01 | Satış/kârlılık/AR/AP/nakit tek ekran; yetkiye göre; tüm veriyi açılışta çekmez | Tenant/MFA/redaction, özet eşitliği, başlangıç GET=1 | Demo dashboard ve dar finans özeti; gerçek bulut yönetici dashboard'u eksik |
| PERF02 — Ücretsiz Neon gerçek performans ölçümü | Mevcut performans planı; v0.7 öncesi | Yüksek | PLANLANDI | Ayrı güvenli ölçüm kapsamı, gerçek backend konumu/telemetri | Yük testi olmadan izinli 10 tekrar, ölçülen/tahmin ayrı, auth/SQL/pool/region; 1/1 korunur | Önce/sonra fixture ve izinli gerçek ölçüm | İlk cloud audit var; Faz 2 sonrası üretim uçtan uca ölçümü yok |
| BCK01 — Bağımsız şifreli R2 backup/restore kabulü | v0.3 Sprint E → v0.7 zorunlu kapı | Ertelendi; canlı öncesi zorunlu | ERTELENDİ | Son gerçek şema, ayrı kaynak/rol/anahtar/offsite/restore onayı | Güncel kapsam, scheduler/freshness, ayrı hedef gerçek restore, finans/RLS/ACL mutabakatı, ölçülü RPO/RTO | Mevcut B01–B04; ayrıca yetkili gerçek kabul | P12 ve backup raporları; yerel prova canlı kabul değildir; operasyon başlatılmaz |

### Korunan performans ve stabilizasyon görevleri

Bu tablo kodları değiştirmez. Ortak hedef mevcut uygulama ve v0.7 öncesi kabul; ayrıntılı dosya/test/rollback kartları performans planında kalır.

| Kod / açıklama | Hedef / öncelik | Durum | Bağımlılık | Kabul / test / sonuç kanıtı |
|---|---|---|---|---|
| P00 — Güvenli ölçüm tabanı | Mevcut; yüksek | TEST EDİLDİ | Salt okunur/izole ölçüm | Ölçülen-tahmini ayrımı, 10 tekrar; Faz 1 raporu; canlı kapsam eksikliği saklanmaz |
| P01 — Görünen ekrana göre veri | Mevcut; yüksek | TEST EDİLDİ | P00 | Eski 8→3, P04 sonrası 1; cloud-desk-performance; Faz 1/2 |
| P02 — Dar yenileme ve eski GET iptali | Mevcut; yüksek | TEST EDİLDİ | P01 | Müşteri 7→1, firma verisi temizliği; scoped-fetch ve Faz 1/2 |
| P03 — Request-scoped oturum dedup | Mevcut; orta | PLANLANDI | P04 sonrası yeni tekrar kanıtı | Revoke/step-up/tenant eşdeğerliği, hassas ortak cache yok; eski plan kartı korunur |
| P04 A/B — Dar bootstrap | Mevcut; yüksek | TEST EDİLDİ | P05 | Başlangıç 1; context/RLS negatifleri; Faz 2 raporu |
| P05 — Metadata faaliyet lazy yükleme | Mevcut; yüksek | TEST EDİLDİ | P00/P01 | Seçili firma okuma, izin iptali, metadata testleri; Faz 2 |
| P06 — Materials/supplier batch N+1 | Mevcut; orta | PLANLANDI | Güncel kullanılan yol ölçümü | Aynı DTO/field redaction/SQL sayısı ve scope; plan P06 |
| P07 — Receipt/lot batch | v0.4 dağıtımına bağlı; yüksek risk | ENGELLENDİ | İlgili dağıtım kanıtı ve P00 | Transaction/quantity/cost/RLS eşdeğerliği; plan P07 |
| P08 — Cursor/sunucu arama/liste-detay | Mevcut/v0.6; yüksek | PLANLANDI | Tutarlı sıralama + filtre sözleşmesi | Sayfa/toplam/arama, izinli DTO, tarihsel hesap; plan P08 |
| P09 — Pool ayarı | Mevcut; orta | PLANLANDI | PERF02 | Ölçülmüş queue/churn ve mevcut kapasite; rol/parola değişmez; plan P09 |
| P10 — İndeks adayları | Mevcut; orta, yüksek operasyon riski | PLANLANDI | PERF02 ve gerçek sorgu planı | RLS altında plan/constraint/yazma maliyeti; ayrı migration onayı; plan P10 |
| P11 — SSR DTO / transaction-JOIN | Mevcut; düşük, yüksek risk | ERTELENDİ | PERF02 ve P04 sonrası ihtiyaç | SSR guard/session/alan gizleme ve hydration eşdeğerliği; plan P11 |
| P12 — Neon/R2 salt okunur performans araştırması | Mevcut; yüksek | TEST EDİLDİ | Mevcut kod/yapılandırma kanıtı | P12 raporu; yedek çalıştırılmaz; aktiflik/telemetri belirsizlikleri korunur |
| P13 — Genel stabilizasyon | Mevcut; yüksek | TEST EDİLDİ | P00/01/02/12 | P13 raporu PHASE1_STABLE; yerel TS/lint/test/build, ticari kabul değil |

### Eski görevlerin kimliği ve sıralaması

- v0.2.1 tüm maddeler ve v0.2.3 1–6 aynen korunur; UI01/FX01 bunların görünüm/kur kapsamını genişletir, tamamlandı etiketiyle kapatmaz.
- v0.3 Sprint C, Sprint D ve Sprint E; Master Admin ve yetkilendirme 1–7 değişmez. USR01 bu matrise bağlıdır; SEC01 mevcut altyapının güvenlik bakım işidir.
- V4.1–V4.6, makine/UV/lazer/ürün/malzeme/lot/fire ve rapor boyutları aynen kalır. FIN02/09 ve RPT01 entegrasyonları bunların yerine geçmez. Fiziksel sarf v0.5 kapısındadır.
- K1 ledger, K2 satış→AR, K3 treasury, K4 gider/özet, K5 entegre kabul, K6 Git teslim adları korunur. İlk MVP planındaki gün/paket kapsamı ile son uygulama raporları farklı ayrıntı düzeyindedir; uygulama kanıtında ilgili K raporu esas alınır. B0–B2 ve F/S/T/R/Q/B kabul kodları korunur.
- Üretim analitiği, stok/satın alma analitiği, fire, makine ve çift döviz snapshot maddeleri RPT01'in veri bağımlılıklarıdır. v0.8 onboarding/paket/abonelik, v0.9 entegrasyon/pilot ve v1.0 yayın kapsamı silinmedi veya öne alınmadı.
- Kod verilmemiş tarihsel maddeler kendi mevcut bölüm başlığı ve madde sırasıyla kimliklenir; yeniden numara verilmez. Hedef sürüm üst başlıktan, açıklama/kabul mevcut maddeden gelir; ROAD01'in ortak test/güvenlik/canlı kanıt kapıları tümüne uygulanır. Kanıt atanmamış tarihsel madde PLANLANDI, canlı kabulü doğrulanmadı; öncelik kaynak bölümün bağımlılık sırasıdır. Bu, kodu okunmamış her eski özelliğe tamamlandı sonucu vermez.

### Uygulama sırası ve güncel karar

Önce ayrı onayla SEC01 güvenlik bakımı ve FX01 doğrulanan akış/erişim sorunu; ardından UI01 görsel kabulü ve USR01 profil boşlukları. PERF02 salt okunur ölçüm kapsamı belirlenir. Mevcut K ledger otoritesi üzerinden FIN01/02/03/04/09 eksikleri, sonra FIN05+RPT01 günlük özet, FIN06/07 takvim/hatırlatma, FIN08 çek/senet-taksit, FIN10+RPT02 tahmin/yönetim geliştirilir. P03/P06–P11 yalnız ölçüm ve ayrı yetkilendirmeyle; v0.4/v0.5 kapsam ve sıralaması korunur. BCK01/R2/scheduler/restore/closer/V4 operasyonları kullanıcı kararıyla son kabul aşamasına ertelenmiştir; bağımsız geri kurtarma kabulünden önce gerçek ticari kullanım yoktur. Bu sıra aynı sürüm içi iş önceliğidir, sürüm numarası değişikliği değildir.

ROAD01 yalnız belge güncellemesidir; hiçbir uygulama, migration, güvenlik yaması veya sonraki geliştirme başlatmaz.
## FINANCE01 — Kurum içi gider ve hızlı finans tasarımı (26.11.2026)

[FINANCE01 tasarım, bağımlılık ve doğrulama raporu](reports/PUSULA_FINANCE01_INTERNAL_EXPENSES_20261126.md). Önceki ROAD01 ve bütün eski görevler/baytlar korunur. Sürüm sırası değişmez; aşağıdaki sekiz kart mevcut v0.6 kapsamının ayrıntısıdır. FIN11, FIN02/FIN03 ve K4 gerçek gider; RPT03, RPT01; FIN12, FIN03/FIN04/FIN05 akışlarıyla eşleştirilir. Yeni ledger veya mükerrer ödeme servisi oluşturulmaz.

**Aşama A tasarımı tamamlandı. Aşama B ENGELLENDİ / BAŞLATILMADI:** SEC01 güvenlik değerlendirmesi açık; kurulu Next16.4.1 ve resmî güvenlik yaması bağımlılığı bu finans genişlemesinden önce ayrı görevde kapatılmalıdır. Bu, üretimde saldırı doğrulandığı iddiası değildir. Ayrıca STAFF giderinde maaşa özel satır/alan/rapor yetki ayrımı yoktur. Bu ayrım olmadan personel maaş ekranı açılmaz. Kullanıcının Aşama B güvenlik koşulu uygulanır; bu görev Next sürümünü veya RLS/permission kataloğunu değiştirmez. Aşama C yalnız tasarımdır.

| Kod / özellik ve açıklama | Hedef | Öncelik | Durum | Bağımlılıklar | Kabul koşulları | İlgili testler | Sonuç / kanıt |
|---|---|---|---|---|---|---|---|
| FIN11 — Kurum içi gider, tahakkuk ve ödeme ayrımı | v0.6 | Çok yüksek | KISMEN TAMAMLANDI (K4 temel); yeni UI ENGELLENDİ | SEC01; K4/017; FIN02/03/09 | Tek ledger; peşin tek intent/atomik işlem; vadeli AP ve sonraki ödeme ayrı; kalan/vade/reversal doğru | expense/treasury sözleşmeleri + ileride gerçek yerel transaction/dedup/RLS | FINANCE01 raporu; bu görev uygulama yok |
| FIN11.1 — Büro giderleri | v0.6 | Çok yüksek | KISMEN TAMAMLANDI | FIN11; SEC01 | Kira/elektrik mevcut; su/ısınma/telefon/internet/kırtasiye/temizlik/ekipman/bakım/diğer sınıflaması kanıtlı; ekipman yatırımı otomatik gider olmaz | Kategori kabul/red, tahakkuk/nakit ve toplam mutabakatı | Mevcut RENT/ELECTRICITY; tam alt kategori modeli yok |
| FIN11.2 — Mutfak giderleri | v0.6 | Çok yüksek | PLANLANDI; UI uygulaması ENGELLENDİ | FIN11; kategori tasarımı | Çay/kahve/şeker/içme suyu/yemek/market/içecek/malzeme/diğer ayrı filtrelenebilir; OTHER altında gizli serbest metin tam kategori sayılmaz | Kategori persistence/filtre/sunucu aggregate/RLS | Mutfak kategorisi kaynakta yok; schema CHECK ayrı onay ister |
| FIN11.3 — Personel giderleri | v0.6 | Çok yüksek | KISMEN TAMAMLANDI (genel STAFF); yeni kapsam ENGELLENDİ | SEC01; özel personel yetkisi; FIN11.5 | Maaş/SGK/fazla mesai/prim/ikramiye/yol/harcırah ayrı; avans gider değil; kullanıcı olmayan personel; hassas API/rapor/audit gizliliği | Yetkisiz doğrudan API/export/aggregate maaş reddi; scope/revoke | STAFF var; Employee/period/maaş özel izni yok |
| FIN11.4 — Özelleştirilebilir gider kategorileri | v0.6 | Yüksek | PLANLANDI | FIN11; ayrı schema/RLS onayı | Tenant/firma ana-alt kategori; rename/version/audit; kullanılan kategori silinmez; pasife alma, geçmiş snapshot rapor politikası | Cross-tenant FK, rename/history, deactivate/race, field redaction | 8 sabit enum+SQL CHECK var; kategori CRUD modeli yok |
| FIN11.5 — Maaş, avans ve mahsuplaşma | v0.6 | Çok yüksek | ENGELLENDİ | Personel/payroll özel yetki ve ayrı ledger operasyonu/onay; FIN11 | 40.000 tahakkuk/10.000 avans/30.000 kalan; gider40.000; ayrı avans varlığı ve mahsup; kullanıcı bağı opsiyonel; tam bordro dışı | Dönem duplicate/concurrency, avans-aşım/ters sıra/reversal ve maaş gizliliği | Aşama C tasarımı; operasyon/migration yok |
| RPT03 — Kategori ve personel gider raporları | v0.6 | Yüksek | KISMEN TAMAMLANDI (K4 dönem toplamı); genişleme ENGELLENDİ | SEC01; FIN11/11.4/11.5; RPT01/FIN05 | Ledger tam dataset özet; ana/alt/personel/dönem/paid/unpaid/account/method/company/activity; PDF/Excel kapsamı korunur; payroll yetkisiz aggregate sızmaz | Bağımsız posting eşitliği, ters kayıt/tarih/limit/denominator/export redaksiyonu | Mevcut summary kategori/personel aggregate sunmuyor |
| FIN12 — Tahsilat Al / Ödeme Yap / Gider Ekle hızlı paneli | v0.6 | Çok yüksek | KISMEN TAMAMLANDI (FinanceDesk akışı); yeni panel ENGELLENDİ | SEC01; FIN01–05/09/11, ortak scoped servis | Ana/müşteri/tedarikçi/finans aynı intent/source/outcome; ön/son bakiye sunucu otoritesi; sadece ilgili refresh; GET1/1; UI01 tokenları | Çok giriş noktası aynı olay dedup, pending recovery, revoke/firma switch, gerçek tarayıcı | Mevcut form var; yeni buton/panel geliştirilmedi |

### Hedef finans menüsü — tasarım, çalışan özellik beyanı değil

Finansal Genel Bakış; Alacaklar; Borçlar; Tahsilatlar; **Ödemeler → Tedarikçi ödemeleri / Kurum içi giderler (Büro / Mutfak / Personel) / Diğer ödemeler**; Kasa Yönetimi; Banka Hesapları; Çek ve Senetler; Ödeme ve Vade Takvimi; Cari Hesap Ekstreleri; Nakit Akışı. Çalışmayan backend'e aktif işlem düğmesi konmaz; planlanan ve engelli durum açık gösterilir. Mevcut bulut Cari ve Finans, FinanceDesk ve ExpenseDesk yeniden kullanılacak; demo localStorage muhasebe otoritesi olmaz.

FIN05 genişlemesi: bugün gerçekleşen tahsilat/ödeme/kurum gideri ve büro/mutfak/personel/tedarikçi kırılımları; tahakkuk, açık borç, beklenen vade ve plan ayrı; giriş/çıkış/net ve kasa/banka mutabık. Giderin tahakkuk tarihi, ödeme tarihi ve gider dönemi ayrı kavramdır. RPT03 mevcut RPT01 PDF/Excel/filtre/sunucu aggregate kabulünü genişletir; limitli client listesinden işletme toplamı hesaplanmaz. Personel toplamı da hassas veridir.

### Korunan işler ve ayrı onay sınırı

SEC01, FX01, USR01, UI01, FIN01–FIN10, RPT01–02, PERF02, P03/P06–P11 ve BCK01 kapanmadı/silinmedi. FX01 bu görevde düzeltilmez. ACCOUNTING_CLOUD_REVIEW_REQUIRED aynen kalır. Next sürümü, gerçek M016/M017 apply, yeni modeller/migration, personel avans ledger operasyonu, çoklu döviz, çok borca tahsis, çek/senet ve kalıcı belge deposu bu görevin uygulama yetkisi dışında; yalnız tasarım/kabul planıdır. BCK01/R2/backup/restore/closer/V4 ertelenmiştir; canlı kabulde bağımsız geri kurtarma kapısı korunur.

Not: K3 fund komutu mevcut scope'ta aynı CASH/BANK/POS türünü yeniden oluşturmak yerine mevcut hesabı döndürür; şemada çoklu hesap yapısına alan olması tam çoklu kasa/banka ürününün uygulanmış olduğu anlamına gelmez. FIN09 bu nedenle açık kalır.
### SEC01 kapanış kaydı — 26.11.2026

SEC01_STABLE: Next16.4.1→16.4.6 ve eşleşen ESLint config/plugin/env/SWC patch ailesi; React19.3.1, Node24.14.1 ve mevcut iş bağımlılıkları korundu. Resmî npm/GitHub/React advisory ve 16.4 Active LTS kaynakları [SEC01 raporunda](reports/PUSULA_SEC01_SECURITY_UPDATE_20261126.md). 36 dosya/289 güvenli test, tam TS/ESLint ve secretsiz Webpack production build PASS; API bütçeleri10 tekrarda1/1/1, context1,metadata2; görünümAPI0. Kaynak auth/finans/RLS/guard hash'leri korundu; gerçek Neon/PostgreSQL/canlı auth/deploy testi yapılmadı. Turbopack hazır519ms, ilk HTTP110,6s; warm restart2,67s. Workspace uyarıları ve mevcut UI01_PARTIAL açık; performans yüzdesi/üretim kabulü iddiası yok.

FINANCE01_BLOCKED önceki görev sonucu olarak aynen kalır; yalnız framework bağımlılığı SEC01'in bu yerel kabulüyle kapandı. Maaş özel yetkisi, Employee/personel modeli, avans/mahsup, hiyerarşik kategori, finans cloud016/017 kabulü ve bağımsız backup/restore açık. FX01 veya başka görev tamamlanmadı; FINANCE01-B/C otomatik başlamaz. Geri dönüş yalnız güvenli yerel checkpoint'ten gözden geçirilmiş SEC01 manifest/test değişiklikleriyle; git reset/clean ve DB rollback yok. Eski patch'e dönüş güvenli kalıcı durum sayılmaz.
## FINANCE01-B uygulama kabulü — 2026-11-26

Durum: **FINANCE01_B_PARTIAL**. SEC01_STABLE ve Next.js 16.4.6 korunur. A aşamasındaki yeni UI engeli bu onaylı B kapsamı için aşılmıştır; önceki tablolar tarihsel tasarım durumudur. Sürüm sıralaması değişmez. Kanıt: [uygulama raporu](reports/PUSULA_FINANCE01_B_IMPLEMENTATION_20261126.md), 38 dosya/313 test, TypeScript/ESLint/build PASS.

Aşağıdaki bütün satırlarda canlı kabul **YOK**: ACCOUNTING_CLOUD_REVIEW_REQUIRED korunur; M016/M017 dağıtımı ve gerçek PostgreSQL transaction/RLS kabulü yapılmadı. Yeni migration yok. Mevcut K altyapısının sağlayıcı kabulü ortak bağımlılıktır. Yetkiler mevcut finance.accounts/receivables/payables/collect/pay/expenses/treasury ve step-up üzerinden uygulanır; yeni payroll yetkisi eklenmez.

| Görev | Uygulanan / test edilen kapsam | Eksik kapsam | Migration / yetki bağımlılığı | Canlı kabul / kanıt |
|---|---|---|---|---|
| FIN01 | Kaynak açık alacak, kısmi/tam COLLECT formu ve sunucudan yeniden okuma; fixture sözleşme testi | Yaşlandırma, taksit/döviz/fatura genişlemesi | Mevcut K; receivables+collect | Yok; B §4/11 |
| FIN02 | Kaynak borç, kısmi/tam PAY; fixture sözleşmesi | Diğer alacaklı, çoklu tahsis/aging | Mevcut K; payables+pay; STAFF kapsamı kapanır | Yok; B §5/11 |
| FIN03 | Ödeme geçmişi, tarih/ters kayıt/ref; 200+1 sınır testi | Cursor sayfalama, aktör/döviz/son bakiye genişlemesi | Yeni şema yok; payables; personel C | Yok; B §7 |
| FIN04 | Tahsilat geçmişi ve aynı sınırlı filtreler; fixture testi | Çek/senet/mail order ve kapsamlı izlenebilirlik | Yeni şema yok; accounts | Yok; B §7 |
| FIN05 | Günlük özet, nakit giriş/çıkış, eksik/engelli/sıfır ayrımı; fixture testi | Planlanan/beklenen veri; gerçek SQL mutabakatı | Yeni şema yok; tüm mevcut özet izinleri; STAFF fence | Yok; B §8 |
| FIN06 | Bu görevde uygulanmadı | Vade takvimi | Ayrı tasarım/kabul ve scoped yetki | Yok; eski ROAD01 korunur |
| FIN07 | Büro listesinde gecikme durumu; deterministik test | Hatırlatma/scheduler | Ayrı onay; scheduler başlatılmadı | Yok; B §2 |
| FIN08 | Bu görevde uygulanmadı | Çek/senet ve taksit yaşam döngüsü | Domain/migration ve yetki tasarımı | Yok; eski ROAD01 korunur |
| FIN09 | Mevcut fon, açılış, settlement akışları korunur; dar fon DTO testi | Çoklu hesap ürün kabulü, transfer/döviz/mutabakat | Mevcut K; treasury izinleri | Yok; B §9 |
| FIN10 | Gerçekleşen nakit hareketi görünümü | 7/30/90 tahmin ve beklenen nakit | Kaynak/takvim tasarımı | Yok; B §8 |
| FIN11 | Kurum içi gider navigasyonu; peşin/vadeli mevcut komutlara bağlı UI; fixture testi | Tam alt kategori sistemi ve gerçek DB atomiklik kabulü | Yeni migration yok; expenses; C kategorileri | Yok; B §2/3 |
| FIN11.1 | RENT/ELECTRICITY kayıt/liste/ters kayıt; net/KDV/brüt | Diğer büro türleri açıklamalı pasif | C hiyerarşik kategori; expenses | Yok; B §2/3 |
| FIN11.2 | Görünür fakat açıkça pasif mutfak ekranı; veri çekmez | Tüm mutfak kategorileri | C kalıcı kategori/RLS/izin | Yok; B §3/16 |
| FIN11.3 | Personel ekranı pasif; yeni karma AP/özet/ekstre STAFF varsa kapanır; mock ret testi | Özel maaş yetkisi, legacy endpoint redaksiyonu | C personel ve hassas alan izinleri | Yok; B §10/16 |
| FIN11.4 | Bu görevde kategori modeli oluşturulmadı | Tenant/firma ana-alt kategori yaşam döngüsü | C migration/RLS/version tasarımı | Yok; B §16 |
| FIN11.5 | Avans normal gider gibi sunulmaz; ekran kapalı | Maaş tahakkuk/avans/mahsup | C ayrı operasyon ve payroll yetkisi | Yok; B §16 |
| FIN12 | Ana/finans/müşteri/tedarikçi ortak form girişleri; lazy yükleme, pending/outcome testi | Gerçek korumalı uçtan uca tarayıcı kabulü | Yeni migration yok; mevcut eylem yetkileri | Yok; B §6/11 |
| RPT01 | Sınırlı günlük finans görünümü; eksik değer sıfır yapılmaz | Birleşik rapor, PDF/Excel/analitik | Önceki rapor/export izin bağımlılıkları | Yok; B §8 |
| RPT02 | Dar günlük panel; açılış GET1 korunur | Tam yönetici işletme paneli | Yetkili veri kaynakları; RPT01 | Yok; B §12 |
| RPT03 | Büro listesinin tarih/durum alanları; dönem özeti | Kategori/personel aggregate, export/period | C modelleri, payroll redaksiyonu ve RPT01 | Yok; B §16 |

FINANCE01-C açık kalır. FX01, USR01, UI01_PARTIAL, PERF02, P03/P06–P11 ve BCK01 silinmedi veya bu görevde uygulanmadı. R2/backup/restore/scheduler/closer/V4 ertelenmesi korunur. Sonraki göreve otomatik geçilmez.

## FINANCE01-C / FIX01-FIX03 / FX01 — 2026-11-26 uygulama güncellemesi

Önceki sürüm sırası ve görevler korunur. Kullanıcı görünüm ayarlarını bulduğunu ve yazı büyütme/küçültmenin çalıştığını doğruladı; UI01'in önceki mobil, klavye ve kapsamlı görsel kabul eksikleri kapanmadı.

| Görev | Son durum / uygulanan kapsam | Açık kabul ve bağımlılık |
|---|---|---|
| FIX01 / FIX03 | PARTIAL: `/` Workspace demo menüsüne Finans eklendi; `/app` CloudDesk aynı kategori keşfine bağlandı. Gerçek demo rota testi ayrı kanıtlanır. | Yetkili gerçek bulut oturumu ve kullanıcı kendi çalışan instance'ı kabulü yok; eski build olasılığı kesin kök neden ilan edilmez. |
| FINANCE01-C | PARTIAL: 8 grup ve alt seçenekler, kategori tasarım önizlemesi; bağımsız model/migration inceleme taslakları. | Kalıcı kategori CRUD, invoice ve payroll command/RLS/policy uygulaması tamamlanmadı. Guard kapalı. |
| FIN11.6 | PARTIAL: Faturalar grubu ve elektrik/su/doğalgaz seçenekleri görünür, dönem metadata modeli taslağı var. | Gerçek kalıcı fatura formu, service period backfill ve ledger bağının DB kabulü yok. |
| FIN11.7 | PARTIAL: Yıl/mod seçilen 12 aylık takip kabuğu; veri yok açıkça belirtilir. | Sunucu aggregate, drill-down ve önceki yıl gerçek karşılaştırması yok. |
| FIN11.8 | PARTIAL (tasarım): Düzenli gider model/hatırlatma kabulü hazırlandı. | Kalıcı template CRUD ve reminder üretimi yok; scheduler başlatılmadı. |
| FIN11.9 → FIN11.4 | PARTIAL: aynı kartta birleştirildi; kategori adı önizlemesi ve model taslağı. | Kaydetme, rename/reorder/deactivate/reactivate, audit/snapshot/RLS ve negatif DB testleri açık. Mükerrer bağımsız görev yok. |
| FIN11.3 / FIN11.5 | BLOCKED (çalışan payroll kapsamı): özel yetki ve avans modeli/negatif test planı hazır. | Employee/payroll/advance tahakkuk-mahsup komutları ve gerçek izin/RLS kabulü olmadan ekran kapalı. |
| RPT03 / RPT03.1 | PARTIAL: aylık görünüm kabuğu; sınırlı listeden toplam üretilmez. | Yetkili dönem aggregate, grafik/drill-down ve aylık karşılaştırma açık. |
| RPT03.2 | PLANLANDI: yıllık kategori analizi | Yeni kalıcı kategori/snapshot ve server aggregate gerekir. |
| RPT03.3 | PLANLANDI: fatura ödeme/kalan raporu | Invoice metadata + journal/allocation as-of mutabakatı gerekir. PDF/Excel görevleri korunur. |
| FX01 / FX01.1 | PARTIAL: non-blocking açılış, görünürken 15 dk/focus kontrolü; tek in-flight; cache/yayın saati/backoff. | Resmî tatil takvimiyle kapsamlı tarih kabulü ve gerçek bulut oturumu testi açık. Finansal stale kontrolü gevşetilmedi. |
| FX01.2 | UYGULANDI: cache bypass, eşzamanlı paylaşım, kontrollü başarısızlık backoff; demo yetkisiz manuel POST formu kaldırıldı. | Gerçek manuel TCMB yenileme sonucu uygulama raporunda. Yetkili manuel kur otomatik ezilmez. |
| FX01.3 | UYGULANDI: USD/EUR, kaynak/yayın/başarılı çekim/son deneme/otomatik durum/yükleme ve hata göstergeleri. | Tam yayın/tatil takvimi doğrulaması açık; TCMB gösterge kuru canlı piyasa değildir. |
| FX01.4 | PLANLANDI | Uygulama kapalıyken sunucu scheduler'ı bu görevde devreye alınmadı. |

Kanıt: [C/FX/UI uygulama raporu](reports/PUSULA_FINANCE01_C_FX01_UI_IMPLEMENTATION_20261126.md), [tasarım ve negatif kabul planı](docs/design/finance01c/ACCEPTANCE.md). Model/migration taslakları canonical migration dizini dışındadır; uygulanmadı. M016/M017 ve ACCOUNTING_CLOUD_REVIEW_REQUIRED korunur. SEC01_STABLE, FINANCE01_B_PARTIAL, FX01 kalan işleri, USR01, UI01_PARTIAL, PERF02, P03/P06–P11 ve BCK01 korunur. Yeni canlı kabul veya sonraki görev otomatik başlamaz.

## UI02 + DOC01–DOC10 — 2026-11-26 uygulama teslimi

Sürüm sırası korunur. Bu kartlar mevcut v0.6 FIN/RPT kapsamıyla ilişkilidir; UI/PDF ara teslimleri mevcut v0.2.x geliştirme ağacında yapılmıştır. Yeni sipariş/üretim domain'i v0.5 bağımlılığını atlamaz. Kalıcı finans C modelleri arayüz teslimiyle tamamlanmış sayılmaz.

| Kod / hedef | Öncelik | Durum | Bağımlılıklar | Uygulanan kapsam | Kabul koşulları | Test / kanıt | Kalan eksikler |
|---|---|---|---|---|---|---|---|
| UI02 · v0.6 arayüz ara teslimi | Çok yüksek | PARTIAL | UI01, mevcut finans servisleri | Premium finans çalışma alanları | Gerçek demo ve yetkili bulut; görünüm/responsive; gerçek veri durumu ayrımı | UI02_CHECKPOINT, uygulama raporu; 4 viewport Chrome | Yetkili gerçek bulut görsel kabulü yok |
| UI02.1 · aynı hedef | Çok yüksek | UYGULANDI | Workspace/CloudDesk | Bağımsız açılır Kurum İçi Finans; eski Finans alt menüsü kaldırıldı | Grup aç/kapat; alt sayfa ve yetki/draft güvenliği | Gerçek demo + cloud bileşen regresyonu | Bulut oturumuyla manuel kabul |
| UI02.2 · aynı hedef | Çok yüksek | UYGULANDI | FIN11 C sınırları | 8 ikonlu kart, ayrı detay | 1–4 sütun, gerçek olmayan toplam yok | 1366/1920/2560/390 görseller | Kalıcı kategoriler FIN11.4/11.9 |
| UI02.3 · aynı hedef | Çok yüksek | UYGULANDI | Tek mevcut FinanceDesk motoru | Ayrı sayfalar; ekstre/çek-senet erişimi korunur | Yeni ledger yok; yetkisiz veri yok | Mevcut322 + yeni nav testleri | Planlı takvim/nakit alanları kapalı |
| UI02.4 · aynı hedef | Yüksek | UYGULANDI | FX01 | Kompakt üst menü kur göstergesi ve açılır ayrıntı | Tek timer; yerel tarih; TLS/cache/backoff korunur | Kontrol noktası:39px; FX testleri | FX01 tatil/çok-process eksikleri korunur |
| UI02.5 · aynı hedef | Çok yüksek | PARTIAL | premium/appearance tokenları | Renk, kart, ikon, gölge, rem ve responsive tasarım | Tema/font/ölçek/klavye görsel matrisi | Gerçek tarayıcı + appearance testleri | Bütün kombinasyonların tam klavye ve bulut kabulü yok |
| DOC01 · v0.6, maliyet ara teslimi | Çok yüksek | PARTIAL | Mevcut quote/sale/snapshot | Müşteri formu, auto-fill, preview, kayıtlı belge okuma | Tek fiyatlandırma motoru; güvenli gerçek kayıt; A4 | Yeni belge testleri ve gerçek demo | Tam sipariş modeli ve kalıcı şablon açık |
| DOC02 · v0.6 | Çok yüksek | BLOCKED | Scoped counter/issue migration | UUID referans ve açık TASLAK etiketi | Eşzamanlı tekil server sıra; print GET numara üretmez | Tasarım:docs/design/doc01 | Sıra modeli/DDL ve gerçek concurrency kabulü |
| DOC03 · v0.6, PDF ara teslimi | Çok yüksek | PARTIAL | MIT PDF/fontkit, OFL Geist | İstenen anda gerçek PDF indirme; A4 iframe yazdırma | Türkçe seçilebilir metin, multi-page, header, gizlilik, fiziksel baskı | PDF metin çıkarma/A4/100 satır; demo indirme görselleri | Fiziksel yazıcı ve yetkili bulut uçtan uca yok |
| DOC04 · v0.6 | Çok yüksek | PARTIAL | Mevcut quote/sale store | Demo mevcut arşiv başlığı, arama/kopya/reprint; bulut yetkili salt-okunur belge yolu | Eski fiyat ve müşteri başlığı sessiz değişmez; yeniden açma yeni satış üretmez | Snapshot ve negatif route testleri; demo yeniden açma | Sınırsız bulut arşivi, tam kalıcı template/snapshot numarası |
| DOC05 · v0.6 | Çok yüksek | PARTIAL | materials.costView ve bütün costScopes | Ayrı iç maliyet DTO/HTML/PDF; tahmini kâr etiketi | Genel müşteri PDF'sine iç maliyet yok; DENY/tenant ret | Gerçek PDF negatif içerik + mock yetki testleri | Gerçek DB/korumalı oturum ve çok kalemli demo maliyet birleşimi |
| DOC06 · v0.6 | Yüksek | PARTIAL | Mevcut quote groupId/revision lock | Bulut revizyon motoru korunur; snapshot'tan reprint | Yeni hesap eski revizyonu değiştirmez | Mevcut sözleşme ve yeni snapshot testleri | Tam belge issue/template revizyon geçmişi |
| DOC07 · v0.6 | Yüksek | PARTIAL | DOC03; kullanıcı e-posta/WhatsApp istemcisi | PDF indir, güvenli mesaj/e-posta taslağı aç | Gönderim onaysız olmaz; public belge URL'si yok | UI/HTML paylaşım sınırı | Dosyanın istemciye otomatik eklenmesi/gerçek gönderim yok |
| DOC08 · v0.6; üretim v0.5 bağımlı | Çok yüksek | BLOCKED | Unique quote→sale source + mevcut intent/outcome | Mevcut satış oluşturma korunur; yeni güvensiz dönüşüm açılmaz | Aynı teklif farklı idempotency key ile ikinci satış üretemez | Tasarım/kabul planı | Model/migration ve gerçek concurrency kabulü |
| DOC09 · v0.6 | Yüksek | PARTIAL | Firma profili + template/storage modeli | Ayarlarda bölüm, mevcut firma adı, açık kapalı kalıcı düzenleme | SaaS firmaları ayrı; R2 backup kullanılmaz | Gerçek demo/sunucu allowlist | Logo yükleme/kalıcı iletişim/şablon CRUD ve yetkiler |
| DOC10 · v0.6; üretim v0.5 | Yüksek | PARTIAL | Order/delivery domain | PDF/HTML'de teslim alan/eden ad ve boş imza alanları | Teslimat olayı ve gerçek imza kaydı ayrı kabul | Örnek belgeler | Kalıcı teslimat statüsü ve e-imza yok |

Kanıt: [UI02 kontrol noktası](reports/PUSULA_UI02_CHECKPOINT_20261126.json), [UI02/DOC01 uygulama raporu](reports/PUSULA_UI02_DOC01_IMPLEMENTATION_20261126.md), [DOC ayrı onay tasarımı](docs/design/doc01/DEPENDENCIES.md). Nihai test/görsel sonuçları uygulama raporunda belirtilir; tasarım tabloları canlı kabul değildir.

FIN01–FIN12, FIN11 alt görevleri, RPT01–RPT03, FX01 (özellikle FX01.4 PLANLANDI), USR01, UI01_PARTIAL, PERF02, P03/P06–P11 ve BCK01 korunur. SEC01_STABLE/Next16.4.6 korunur. M016/M017, RLS/Neon bağlantı ve roller değişmez; migration/deploy/backup/closer/V4 çalıştırılmaz. Sonraki görev otomatik başlamaz.

## HR01–HR12 / UI02.6–02.8 / SEC02 — 2026-11-26

Mevcut sürüm sıralaması ve FIN11.3/11.5, FIN05, FIN09, RPT03 bağlantıları korunur. Tüm HR kayıt/finans işlemleri ayrı migration, özel yetki ve gerçek disposable PostgreSQL kabulüne bağlıdır; yalnız arayüz ve taslaklar çalışır. Kanıt: [HR/UI/SEC raporu](reports/PUSULA_HR01_UI02_SEC02_IMPLEMENTATION_20261126.md), [tasarım/kabul](docs/design/hr01/ACCEPTANCE.md), [SEC02](reports/PUSULA_SEC02_DEPENDENCY_AUDIT_20261126.md). Hedef sürüm HR/finans v0.6; iş/sipariş entegrasyonu mevcut v0.5 ve DOC08 sonrasıdır.

| Kod | Durum | Hedef / bağımlılık | Uygulanan / kabul kriteri | Test / kanıt ve eksik |
|---|---|---|---|---|
| HR01 | PARTIAL | v0.6, özel yetki | Ayrı açılır grup, ekranlar; veri servisi kapalı | Demo tarayıcı/izole test; bulut yetkili kabul açık |
| HR02 | BLOCKED kayıt / PARTIAL UI | employee modeli, HR12 | Alan önizlemesi; userId nullable tasarım | Form pasif; gerçek kaydetme/numara/maaş geçmişi yok |
| HR03 | PARTIAL | HR02/HR12 | Kart sekmeleri; veri yok | Fixture UI; gerçek employee detail ve ayrılış geçmişi yok |
| HR04 | BLOCKED | FIN11.3, FIN05, payroll ledger | Dönem/ödeme alan tasarımı | Gerçek transaction/RLS NOT_RUN |
| HR05 | BLOCKED | FIN11.5, HR12 | Avans varlık/mahsup tasarımı | 40000/10000/30000 gerçek ledger NOT_RUN |
| HR06 | BLOCKED | FIN09, emanet ledger | İş parası ayrı tasarlandı | Fund çıkışı/intent/atomicity NOT_RUN |
| HR07 | BLOCKED | HR06/RPT03/stok | Harcama/iade, asset/gider ayrımı tasarımı | 2000/1650/350 gerçek ledger NOT_RUN |
| HR08 | BLOCKED | HR12, scope history | Ayrı ekran ve tür açıklamaları | Gerçek filtre, paging, redaksiyon ve audit yok |
| HR09 | BLOCKED | HR04/HR12 | Prim/fazla mesai dönem tasarımı | Yasal bordro dışı; gerçek işlem yok |
| HR10 | BLOCKED | RPT03, HR12 | Rapor alanı ve hassas aggregate gereksinimi | Sunucu toplam/export ve gerçek DB yok |
| HR11 | BLOCKED | v0.5, DOC08, HR06 | Kaynak iş/sipariş referansı tasarımı | Gerçek maliyet ve sipariş modeli yok |
| HR12 | BLOCKED | merkezi policy, FORCE RLS | Yetki/negatif test planı | Catalog/grant değiştirilmedi; eski STAFF yüzeyleri açık sorun |
| UI02.6 | PARTIAL | UI01, sidebar ölçümü | Menü genişlik ve satır kırma düzeni | Gerçek sidebar scrollWidth/clientWidth ve font/ölçek matrisi raporda |
| UI02.7 | PARTIAL | UI02.6 | Tek dikey nav alanı, ince tema uyumlu scrollbar | Gerçek tarayıcı/klavye kabulü raporda; platform farkları açık |
| UI02.8 | PARTIAL | UI01, FX01 | Responsive sidebar/topbar | Ölçek/tema/viewport ve tarayıcı zoom kapsamı raporda |
| SEC02 | PARTIAL | npm audit, resmî GHSA | Bağımlılık/saldırı şartları ve ayrı patch planı | Paket değişmedi, uygulama onayı ve build/PG kabulü ayrı |

FINANCE01-C, FIN11.4/6–8, FIN05/09, DOC01–10/DOC02/DOC08/DOC09, FX01, USR01, RPT01–03, UI01, PERF02, P03/P06–P11 ve BCK01 açık kalan kapsamları silinmedi. ACCOUNTING_CLOUD_REVIEW_REQUIRED/SEC01 ve Next16.4.6 korunur. Ayrı onay aşamasına geçilmedi.

## UI03 / SEC02-A / DB01 — 2026-11-26

UI03, UI01 görünüm tercihleri ve UI02 gezinme/taşma çalışmalarını izler. Önceki sürüm sıralaması ve HR, FIN, DOC, RPT bağımlılıkları değişmez. Yerel kod, yerel veritabanı, canlı dağıtım ve kullanıcı kabulü ayrı aşamalardır; canlı dağıtım onayı yoktur.

| Kod | Öncelik | Durum | Kanıt / kalan bağımlılık |
|---|---|---|---|
| UI03 | Çok yüksek | PARTIAL | Ortak navigasyon tokenları; tüm gerçek görsel/erişilebilirlik kabulü açık. |
| UI03.1 | Çok yüksek | PARTIAL | Başlık ağırlığı, ikon, girinti; bulut menüsünün tüm grup hiyerarşisi açık. |
| UI03.2 | Yüksek | PARTIAL | Amber/turkuaz tokenları ve kontrast hesabı; görsel kabul açık. |
| UI03.3 | Çok yüksek | PARTIAL | Açık/kapalı, aktif grup ve ekran; kapsamlı klavye kabulü açık. |
| UI03.4 | Yüksek | PARTIAL | Her iki uygulama temasında koyu sidebar tokenları; tam tema matrisi açık. |
| UI03.5 | Çok yüksek | PARTIAL | Hesaplanan metin kontrastları; ekran okuyucu ve WCAG kabulü yapılmadı. |
| UI03.6 | Yüksek | PARTIAL | Kart tutarı satır kırma düzeltmesi; tüm görsel kombinasyonların kabulü açık. |
| SEC02-A | Acil | PARTIAL | fast-uri patch izole denendi, projeye aktarılmadı; Effect sabit sürüm ve yeni minimatch bulgusu açık. |
| DB01 | Çok yüksek | BLOCKED | HR02/HR12, FIN11.4 ve gerçek güvenlik kabulü; kalıcı servisler açılmadı. |
| DB01.1 | Zorunlu | PARTIAL | Yeni loopback PostgreSQL 18.6; tam migration ve uygulama kabulü açık. |
| DB01.2 | Çok yüksek | BLOCKED | Canonical employee/departman, kapsam FK, güvenli CRUD ve audit gerekli. |
| DB01.3 | Çok yüksek | BLOCKED | Maaş dönemi çakışması, özel izin ve redaksiyon kabulü gerekli. |
| DB01.4 | Çok yüksek | BLOCKED | Hiyerarşi, döngü/snapshot ve STAFF hassasiyet kabulü gerekli. |
| DB01.5 | Çok yüksek | BLOCKED | Mevcut ledger ile dönem/ödeme bağlantısının gerçek kabulü gerekli. |
| DB01.6 | Zorunlu | BLOCKED | Merkezi izin kataloğu, açık DENY ve maaş izolasyonu gerekli. |
| DB01.7 | Zorunlu | PARTIAL | M001/M002 tenant RLS ve transaction-local scope gerçek PG'de geçti; yeni tablolar ve diğer negatifler yok. |
| DB01.8 | Zorunlu | BLOCKED | M001–M015 yerelde doğrudan SQL; M016 başlangıç rol verisi eksikliğinde geri döndü, Prisma geçmişi/M017/yükseltme kabulü eksik. |

HR-LEDGER01; HR04–HR07 maaş/avans ve iş parası senaryolarının mevcut ledger üzerinde ayrı ekonomik operasyon kabulüdür; DB01 tamamlanması bu işlemlerin tamamlandığı anlamına gelmez. FIN01–FIN12, FIN11.6–11.8, DOC02/08/09, RPT01–03, FX01, USR01, UI01/UI02, PERF02, P03/P06–P11 ve BCK01 açık kalır.

## DB01-R / UI03.7–UI03.8 — 2026-11-26

| Kod | Durum | Yerel uygulama / ayrı kabul |
|---|---|---|
| UI03.7 | PARTIAL | Demo sidebar'daki yinelenen firma kutusu ve çalışma alanı etiketi kaldırıldı; üst bardaki seçim korundu. Görsel kabul raporda. |
| UI03.8 | PARTIAL | CloudDesk mevcut modülleri demo ile aynı beş ana grup altında; yetkili gerçek bulut oturumunda görsel kabul ayrıca gereklidir. |
| DB01-R | PARTIAL | Gerçek Prisma M001–M017 geçmişi, sentetik seed sırası ve yerel RLS/DENY denemesi; üretim kurulum otomasyonu ve kapsamlı yükseltme/kullanıcı kabulü ayrı. |

M016 öncesi rol şablonları M011 öncesinde eklenir; eksik `MASTER`, M016 RolePermission FK hatasına neden olur. Tam izin kataloğunun M016 öncesinde seed edilmesi ise M016 Permission benzersizliğini bozar; bu görevde izole testte tam katalog M016 sonrasında idempotent biçimde yeniden dolduruldu. Bu adım canlıya uygulanmış veya genel kurulum otomasyonuna entegre edilmiş değildir. SEC02-A altında Effect, Prisma/@prisma/config, fast-uri ve minimatch açık tutulur. HR, FIN, DOC, RPT, FX, UI01/02 ve diğer bağımlılıklar ve sürüm sıralaması korunur.

## SEC02-A / DB01-R2 / UI03.9 / DEV01 / REP01 — 26–27 Kasım 2026

Bu bölüm güncel yerel kabulü gösterir; önceki bölümler tarihsel kanıt olarak korunur. Canlı Neon ve kullanıcı kabulü ayrı ve tamamlanmamış aşamalardır.

| Kod | Güncel durum | Uygulama ve kanıt |
|---|---|---|
| UI03.9 | STABLE — yerel | Beş grup ilk açılış/yenilemede kapalı; grup durumu saklanmaz. Allowlist ekran kimliği URL'de korunur. Gerçek Chrome ve 347 regresyon testi. |
| SEC02-A | PARTIAL | fast-uri ve minimatch yamaları ana lockfile'a aktarıldı; Effect engeli sürer. |
| SEC02-A.1 | BLOCKED | Prisma/@prisma/config 7.10.1 exact Effect 3.20.0 ister; doğrulanmış upstream çözüm veya override kabulü yok. |
| SEC02-A.2 | STABLE — yerel | fast-uri 3.1.9; kurulum, audit, regresyon ve entegrasyon kabulü. |
| SEC02-A.3 | STABLE — yerel | Next16.4.6 semver aralığında typescript-eslint8.74.0 → minimatch11.0.9; override yok. |
| SEC02-A.4 | PARTIAL | Yerel test/CLI/generate/build; tek Effect advisory ve önce de bulunan altı optional WASM extraneous bildirimi açıkça raporlanır. |
| DB01-R2.1 | STABLE — yerel | `db:local:acceptance` ve marker ile `db:local:setup`; gerçek history, doğru seed sırası, idempotent tekrar ve fail-closed doğrulama. |
| DB01-R2.2 | STABLE — yerel | Ayrı cluster admin/migration/runtime; migration NOSUPERUSER/NOBYPASSRLS/NOCREATEDB, canonical executor oluşturma için CREATEROLE. |
| DB01-R2.3 | STABLE — yerel | Dört bağımsız disposable kümede boş/M015/M016/M017 başlangıçları; sentetik veri ve tutar bütünlüğü. |
| DB01-R2.4 | STABLE — yerel | Gerçek RLS, DENY, revocation, scope FK, pool, rollback ve ledger bütünlüğü; kanıt raporda. |
| DB01-R2.5 | STABLE — yerel | Generated Prisma Client ile gerçek runtime rolü, okuma/yazma redleri, Decimal, pool ve rollback. |
| DEV01 | PARTIAL | EPERM/unlink olayı kayıtlı; yeni izole dizinde tekrar geçti. Avast karantina nedeni doğrulanmadı; koruma ayarı değiştirilmedi. |
| REP01 | STABLE | AGENTS.md raporlama standardı; ayrıntılı reports raporu ve konsolide LAST_REPORT.md. |

DB01.2–DB01.8 kalıcı personel/departman/maaş/kategori/dönem modellerinin kabulü tamamlanmış sayılmaz. Canonical M001–M017 yerel kabulünün düzelmesi bu ürün görevlerini, HR04–HR12 ekonomik işlemlerini veya canlı migration'ı açmaz. FIN01–FIN12, FIN11 alt görevleri, RPT01–RPT03, DOC02/DOC08/DOC09, FX01, USR01, UI01/UI02, PERF02, P03/P06–P11 ve BCK01 korunur. Kanıt: `reports/PUSULA_SEC02_A_DB01_R2_UI03_9_IMPLEMENTATION_20261126.md`.

## DB02 / HR02 / FIN11 — 27 Kasım 2026

Bu bölüm güncel yerel kabulü gösterir. Önceki DB01 BLOCKED satırları tarihsel durumdur; aşağıdaki eşlemeler aynı teslimi ikinci kez saymaz. **Genel PARTIAL; DB02 STABLE — yerel.** Gerçek yerel PostgreSQL/uygulama kabulü tamamlandı; canlı dağıtım ve iş kullanıcısı onayı yapılmadı.

| Kod | Durum | Güncel kanıt / sınır |
|---|---|---|
| DB02.1 | STABLE — yerel | Canonical personel/departman, composite scope FK ve gerçek CRUD. |
| DB02.2 | STABLE — yerel | Firma sayacı, sekiz eşzamanlı kayıt ve idempotency. |
| DB02.3 | STABLE — yerel | Maaş geçmişi, çakışma, rollback; bordro/ödeme değildir. |
| DB02.4 | STABLE — yerel | Hiyerarşik kategori, döngü/snapshot ve hassas sınıflama. |
| DB02.5 | STABLE — yerel | Metadata, hizmet dönemi, mevcut ledger ödeme bağlantısı. |
| DB02.6 | STABLE — yerel | Personel/maaş/özel bilgi izinleri; DTO redaksiyonu ve DENY. |
| DB02.7 | STABLE — yerel | M018, FORCE RLS, gerçek kısıtlı runtime ve güvenlik negatifleri. |
| DB02.8 | STABLE — yerel | Gerçek servis/Chrome, Next restart, PG kalıcılığı ve CLI tekrar. |
| HR02 | STABLE — yerel | Ekle/düzenle/listele, arama, sayfalama ve departman. |
| HR03 | STABLE — yerel | Gerçek detay ve yetkili maaş geçmişi; ekonomik sekmeler bekler. |
| FIN11.4 | STABLE — yerel | Kalıcı kullanıcı kategorileri ve idempotent varsayılanlar. |
| FIN11.6 | STABLE — yerel altyapı | Fatura metadata ve ledger bağlantısı; canlı/ürün kabulü açık. |
| FIN11.7 | STABLE — yerel altyapı | Hizmet ayı filtreleri; ödeme toplamı tüm kayıtlı allocation'lar, as-of kapanış değil. |
| UI03.9 | STABLE — yerel | 16 gerçek Chrome durumunda reload sonrası beş grup kapalı. |
| SEC02-A | PARTIAL | Effect bulgusu sürer; bu görev bağımlılık değiştirmedi. |
| SEC02-A.1 | BLOCKED | @prisma/config7.10.1 exact Effect3.20.0; upstream çözüm kabulü yok. |
| DEV01 | PARTIAL | Build/test geçti; görev fixture temizliği sonrası disk sınırlı; Avast nedeni kanıtlanmadı. |
| REP01 | STABLE | Arşiv, teknik rapor ve tam konsolide LAST_REPORT. |

| Eski kapsam | Yeni takip |
|---|---|
| DB01.2 | DB02.1/DB02.2, HR02/HR03 |
| DB01.3 | DB02.3; ekonomik maaş/avans HR-LEDGER01'de açık |
| DB01.4 | DB02.4, FIN11.4 |
| DB01.5 | DB02.5, FIN11.6/FIN11.7 yerel altyapı |
| DB01.6 | DB02.6 |
| DB01.7 | DB02.7 |
| DB01.8 | Önceki DB01-R2 zinciri + DB02.8/M018 kabulü |

Kanıt: `reports/PUSULA_DB02_HR02_FIN11_IMPLEMENTATION_20261127.md`. 46 dosya/363 test, eski 108 gerçek PG kontrolü, yeni 122 PG/servis + 14 Chrome kontrolü ve CLI tekrar kabulü geçti; TypeScript/ESLint/secretsiz production build PASS. Bütçeler 1/1/1. Dev StrictMode açılışında iki başlangıç/bir iptal/bir tamamlanan GET ayrıca kaydedildi. Canlı gate'ler kaldırılmadı.

HR04–HR12, HR-LEDGER01, FIN01–FIN12 kalan kapsamları, FIN11.6–FIN11.8 canlı/ürün kabulü, DOC02 kalıcı belge numarası, DOC08 tekliften satışa dönüşüm, DOC09 logo/belge ayarları, FX01 kalan kabul, USR01, RPT01–RPT03, UI01/UI02/UI03 kullanıcı kabulü, PERF02, P03/P06–P11, BCK01, Neon canlı dağıtım ve R2 backup/restore açık kalır. Rapor/export izin kaydı çalışan rapor/export özelliği değildir. Maaş/avans/iş parası mahsup-iade ekonomik operasyonları uygulanmadı. Sonraki geliştirme otomatik başlatılmadı.

## Ortak rapor — 27 Kasım 2026

Tüm raporlar için ortak okuma noktası `reports/PUSULA_MASTER_REPORT_20261127.md` ve aynı içerikteki `LAST_REPORT.md` dosyasıdır. 72 Markdown + 59 JSON = 131 kaynak, `reports/PUSULA_MASTER_REPORT_SOURCES_20261127.json` içinde yol/bayt/SHA-256 ile envantere alındı. Tarihsel kaynaklar korunmuştur. Bu belge birleştirmesi yeni test, kod teslimi, canlı kabul, güvenlik taraması veya operasyon onayı değildir; yukarıdaki görev durumlarını genişletmez. Genel durum PARTIAL, DB02 STABLE — yerel, SEC02-A.1 BLOCKED ve mevcut açık görevler korunur.

## 27.11.2026 — HR-LEDGER01 yerel ekonomik kabul

Genel: **PARTIAL**. Ayrıntılı ve güncel konsolide sonuç LAST_REPORT.md; teknik kanıt reports/PUSULA_HR_LEDGER01_IMPLEMENTATION_20261127.md. Tarihsel üstteki BLOCKED/NOT_RUN satırları geçmiş durumu anlatır; aşağıdaki yerel kapsam bunları yalnız belirtilen işlevler için günceller.

| Görev | Sonuç | Kapsam / kalan |
|---|---|---|
| HR-LEDGER01.1 | STABLE — yerel | Tek canonical ledger, iki domain modeli. |
| HR-LEDGER01.2 | PARTIAL | Tahakkuk/kısmi ödeme/düzeltme çalışır; dönem kartında toplam ödenen ve mahsup edilen tutarların ayrı dökümü eksik. |
| HR-LEDGER01.3 | STABLE — yerel temel kabul | Avans, mahsup, iade; bağımsız hesap ve çift mahsup koruması. |
| HR-LEDGER01.4 | STABLE — yerel | İş parası verme; gider oluşturmaz. |
| HR-LEDGER01.5 | STABLE — yerel | Harcama, iade, açık onayla aşan kısmın personel alacağına ayrılması. |
| HR-LEDGER01.6 | STABLE — yerel | Kendi cebinden masraf ve geri ödeme; ikinci gider yok. |
| HR-LEDGER01.7 | STABLE — yerel temel kabul | Prim/fazla mesai; onaylı ek kazanç komutu. Yasal bordro yok. |
| HR-LEDGER01.8 | STABLE — yerel | Mevcut CASH/BANK, günlük finans ve gider entegrasyonu. |
| HR-LEDGER01.9 | PARTIAL | Sayfalı geçmiş, filtreler, açılış/kapanış ve kategori toplamları, özet CSV; HR PDF/XLSX yok. |
| HR-LEDGER01.10 | PARTIAL | Yeni domain RLS/DENY/MFA kabulü geçti; tüm OWN ve legacy STAFF/export yüzeyi matrisi tamamlanmadı. |
| HR-LEDGER01.11 | STABLE — yerel | İki temiz M019 yükseltmesi ve gerçek ekonomik kabul. |
| HR-LEDGER01.12 | STABLE — otomatik yerel | Gerçek Chrome, MFA, restart, 16 görünüm; insan kullanıcı kabulü NOT_RUN. |

| Ürün görevi | Sonuç | Eşleme |
|---|---|---|
| HR04 | PARTIAL | HR-LEDGER01.2; dönem özeti kalan iş. |
| HR05 | STABLE — yerel temel kabul | HR-LEDGER01.3; avans/mahsup/iade. |
| HR06 | STABLE — yerel | HR-LEDGER01.4; iş parası. |
| HR07 | STABLE — yerel | HR-LEDGER01.5–6; harcama/iade/alacak. |
| HR08 | STABLE — yerel temel kabul | Tarih/tür/dönem/durum/fon/satış filtresi, paging, aktör/ref; WorkOrder ayrı engel. |
| HR09 | STABLE — yerel temel kabul | HR-LEDGER01.7; manuel onaylı tutarlar. |
| HR10 | PARTIAL | HR-LEDGER01.9; ayrıntılı dışa aktarım eksik. |
| HR11 | BLOCKED — güvenli kapalı | WorkOrder/stok/demirbaş maliyet modeli/aktarım kabulü yok. CloudSale bağlantısı yalnız referans. |
| HR12 | PARTIAL | HR-LEDGER01.10; geniş güvenlik matrisi açık. |

M001–M018 18/18 aynı; M019 iki temiz yerel yolda kabul edildi. 48/377 regresyon, önceki 108 PG, 124+101 güncel PG/kapsanan Chrome, 14 DB02 Chrome, 9 HR Chrome ve 46 tekrar giriş kontrolü PASS; sayılar örtüşen kabul zincirleridir, bağımsız toplam yapılmaz. TSC/lint PASS; secretsiz build PASS. GET bütçeleri 1/1/1. İnsan ve canlı kabul NOT_RUN.

SEC02-A.1 BLOCKED, legacy STAFF/OWN matrisi, HR dönem özeti ve ayrıntılı export, HR11 WorkOrder/stok/demirbaş, FIN01–12 kalanları, FIN11 canlı kabulü, DOC02/08/09, RPT01–03, FX01, USR01, UI kullanıcı kabulü, PERF02, P03/P06–P11, BCK01 ve Neon/R2 canlı işleri açık kalır. Sonraki iş otomatik başlamaz.


## 27.11.2026 — HR-LEDGER02 tamamlama ve güvenlik kabulü

Durum: STABLE — yerel. Son kaynak 53 dosya/397 test, TypeScript, ESLint, generate ve secretsiz build ile kabul edildi. İki temiz PostgreSQL yolu 191/166 kontrol kaydı (153/128 farklı etiket), aynı fixture tekrar girişi 62 kontrol ve gerçek HR02 Chrome 25 kontrol/16 görünüm PASS. Canlı ve insan kabulü değildir.

| Kod | Görev | Eşleme | Durum |
|---|---|---|---|
| HR-LEDGER02.1 | Ayrıntılı maaş dönem özeti | HR04 | STABLE — yerel |
| HR-LEDGER02.2 | Dönem iş akışı ve hazırlık | HR04 | STABLE — yerel |
| HR-LEDGER02.3 | Tarihsel bakiye ve hesap ekstresi | HR04/HR10 | STABLE — yerel |
| HR-LEDGER02.4 | Aylık/yıllık raporlar | HR10 | STABLE — yerel |
| HR-LEDGER02.5 | Gerçek PDF | HR10 | STABLE — yerel |
| HR-LEDGER02.6 | Gerçek XLSX | HR10 | STABLE — yerel |
| HR-LEDGER02.7 | OWN ve özel yetki matrisi | HR12 | STABLE — yerel |
| HR-LEDGER02.8 | Legacy STAFF güvenliği | HR12 | STABLE — yerel |
| HR-LEDGER02.9 | Dolaylı sızıntı kontrolü | HR12 | STABLE — yerel |
| HR-LEDGER02.10 | PG/Chrome/regresyon kabulü | HR04/HR10/HR12 | STABLE — yerel |

HR11, genel FIN/RPT/DOC/USR/FX/PERF/UI/backup ve canlı kabul açıkları korunur. Bu görev mevcut canonical ledger üzerinde ilerler; M001–M019 değiştirilmez. Yeni M020 yalnız yerel inceleme adayıdır. Canlı migration, gerçek veriler, deploy, R2/closer/V4 ve otomatik ödeme bu görevde yoktur. Kaynak commit/push teslimatı GIT01 koşullarına tabidir.

Güncel SEC02-A.1 sonucu: STABLE — kontrollü yerel override kabulü. Prisma 7.10.1 korunarak Effect 3.22.1 sabitlendi; saldırı girdisi regresyonu, generate/build ve gerçek migration yolları PASS; production ve tam audit 0 bulgu. Önceki tarihli BLOCKED kayıtları tarihsel sonuçlardır. Upstream override onayı ve canlı uyum iddiası yoktur. Ayrıntı: reports/PUSULA_HR_LEDGER02_IMPLEMENTATION_20261127.md. HR04/HR10 ve HR12'nin bu görevdeki yerel kapsamı kabul edildi; yasal bordro/otomatik kıst/HR11/canlı kapsamlar açılmadı.

## 27.11.2026 — GIT01 — GitHub Sürümleme ve Teslimat Standardı

Durum: STABLE (origin/main delivery verified: 84664db). Kalıcı kural AGENTS.md içine eklendi. Depo `akinarslan/muhasebe-saas`, remote `origin`, hedef `main`. Doğrulanmış kaynak teslimatları ek onay beklemeden açık dosya listesiyle commit/push edilir; TypeScript, ESLint, build, ilgili regresyon, güvenlik/veri sızıntısı, deployment tetikleyicileri ve uzak SHA kontrolü zorunludur. Başarısız kabul veya güvenli olmayan aktarımda push yapılmaz. Force push ve kontrolsüz merge/rebase yasaktır. Önce HR-LEDGER02 kurtarma/kabulü, ardından birikmiş çalışmaların incelemesi ve uygun commit ayrımı tamamlanır. Sonraki geliştirme kendiliğinden başlatılmaz.


## FINANCE02 — 28 Kasım 2026

Genel sonuç PARTIAL. Doğrulanmış main başlangıcından izole geliştirme; eski FIN01–FIN12 görevleri korunur ve aşağıdaki eşleştirmeler ikinci bağımsız başarı sayılmaz. Kanıt: reports/PUSULA_FINANCE02_IMPLEMENTATION_20261128.md ve FINANCE02_VALIDATION/POSTGRES/PERFORMANCE_20261128.json.

| Kod | Görev / mevcut bağlantı | Sonuç |
|---|---|---|
| FINANCE02.1 | Müşteri alacakları → FIN01 | PARTIAL; satış kaynakları mevcut, zengin filtreler açık. |
| FINANCE02.2 | Tedarikçi/işletme borçları → FIN02 | PARTIAL; DEBT/EXPENSE mevcut, otomatik alış bağı açık. |
| FINANCE02.3 | Ödeme/geçmiş → FIN03 | PARTIAL; mevcut PAY, zengin geçmiş açık. |
| FINANCE02.4 | Tahsilat/geçmiş → FIN04 | PARTIAL; mevcut COLLECT/POS, yeni gerçek satış kabulü açık. |
| FINANCE02.5 | Günlük finans → FIN05 | PARTIAL; mevcut özet ve yeni tarihsel fon okuması, tam kırılımlar açık. |
| FINANCE02.6 | Vade takvimi → FIN06 | PARTIAL; yeni ticari gün/hafta/ay + keyset; HR/instrument/taksit açık. |
| FINANCE02.7 | Finansal uyarılar → FIN07 | PARTIAL; yeni gecikmiş/bekleyen/vadesiz durumları; 3/7/30 kısayolları açık. |
| FINANCE02.8 | Çek/senet/taksit → FIN08 | PARTIAL; güvenli ekonomik yaşam döngüsü uygulanmadı. |
| FINANCE02.9 | Kasa/banka → FIN09 | PARTIAL; tarihsel posting bakiyesi; genel transfer/çoklu fon açık. |
| FINANCE02.10 | Nakit akışı → FIN10 | PARTIAL; yeni sınırlı ticari senaryo, tam şirket tahmini değil. |
| FINANCE02.11 | Gider/fatura → FIN11 | PARTIAL; DB02/K4 korunur; ekonomik onay/dönem/tekrarlayan kapsam açık. |
| FINANCE02.12 | Hızlı işlemler → FIN12 | PARTIAL; mevcut ortak panel, bütün kısayollar açık. |
| FINANCE02.13 | Cari ekstre → FIN01/02/RPT01 | PARTIAL; mevcut ekstre, genel finans export/sayfalama açık. |
| FINANCE02.14 | Yetkilendirme → HR-LEDGER02/SEC | PARTIAL; kapsam geneli guard/revoke testleri; yeni tam gerçek HR020 matrisi açık. |
| FINANCE02.15 | Ekonomik mutabakat/PG → DB02 | PARTIAL; yeni 34 kontrol PASS/M017; tüm FINANCE02 senaryoları açık. |
| FINANCE02.16 | Tarayıcı/performans/regresyon → PERF02/UI | PARTIAL; 55 dosya/413 test PASS; Chrome/restart/16 görünüm NOT_RUN. |

Yeni modeller/migration yok; 20 canonical migration byte'ları korunur. Önceki HR-LEDGER02 yerel STABLE kabulü genişletilmedi. Canlı kapılar kapalıdır; hesaplama para birimleri ayrıdır. İnsan/WCAG, canlı Neon/deployment, R2 ve v0.7–v1.0 kapıları açık kalır.

GIT02 önerisi: main branch protection, zorunlu PR incelemesi ve secretsiz tsc/lint/build/regresyon CI tasarımı. Bu görevde depo ayarı değiştirilmedi. Tek manuel workflow ve 0 deployment kaydı kontrol edildi. GIT01 kaynak teslimatı cf8efb6ee8133dcdd41284059cf51d4738c4a5db ile doğrulandı; FINANCE02 bütünü tamamlandı sayılmaz.

## FINANCE02-A — 28 Kasım 2026 — Yerel kabul STABLE (canlı kabul kapalı)

Devir HANDOVER03 ile yeniden doğrulandı. Worktree `.data/finance02`, branch `feat/finance02-a-20261128`; devralma anında HEAD ve `origin/main` `6cafbdef593e802efb3f62bbc0cad5c6767d038e` idi. FINANCE02-A, FINANCE02.1–02.16'nın tamamlayıcı alt paketidir; aynı sonucu ikinci kez saymaz ve FINANCE02 bütününü tamamlandı saymaz. Kanıt: `reports/PUSULA_FINANCE02_A_IMPLEMENTATION_20261128.md`, `reports/PUSULA_FINANCE02_A_REENTRY_20261128.json`, `reports/PUSULA_FINANCE02_A_BROWSER_20261128.json`, `reports/PUSULA_FINANCE02_A_PERFORMANCE_20261128.json`, `reports/PUSULA_FINANCE02_A_VALIDATION_20261128.json` ve yeni HANDOVER03 tekrar çalıştırmasının `.data/finance02/.data/finance02-a/` altındaki yerel logları.

| Kod | Kapsam | Sonuç |
|---|---|---|
| FINANCE02-A.0 | Kaynak dizini tutarlılığı; finance worktree, branch/HEAD, kirli ana checkout izolasyonu, tek node_modules junction | PASS |
| FINANCE02-A.1 | Müşteri alacakları; canonical satış kaynağı, segment/şehir/ilçe filtreleri, tarihsel kalan | PASS — yerel |
| FINANCE02-A.2 | Tedarikçi borçları; DEBT/EXPENSE, tarihsel kalan ve vade | PASS — yerel |
| FINANCE02-A.3 | Tahsilat; gerçek kısmi/tam tahsilat, allocation, idempotency, eşzamanlılık ve reversal | PASS — yerel |
| FINANCE02-A.4 | Ödeme; gerçek kısmi/tam ödeme, allocation, idempotency, eşzamanlılık ve reversal | PASS — yerel |
| FINANCE02-A.5 | Tahsilat/ödeme işlem geçmişleri; actor/operation, server pagination | PASS — yerel |
| FINANCE02-A.6 | Cari hesap kartları; müşteri ve tedarikçi, açık/kapalı kaynaklar, işlem ve belge geçişleri | PASS — yerel |
| FINANCE02-A.7 | Tarihsel ve sayfalı ekstre; 205+ hareket, carried balance, filtre/sayfadan bağımsız tam bakiye | PASS — yerel |
| FINANCE02-A.8 | Gerçek PDF/XLSX/CSV; altı rapor türü, yetkili tam kapsam, step-up/no-store | PASS — yerel |
| FINANCE02-A.9 | OWN/DENY/revoke, RLS/MFA, legacy STAFF ve HR hassas kapsamı | PASS — yerel |
| FINANCE02-A.10 | Disposable gerçek M020 PostgreSQL; canonical ledger mutabakatı, checksum ve test sonunda stop | PASS — 42/42 |
| FINANCE02-A.11 | Gerçek Chrome; ekonomik akışlar, dosya indirme, 128 responsive görünüm, PostgreSQL/Next restart | PASS — 19 kontrol, 0 hata/retry |
| FINANCE02-A.12 | Performans/regresyon/GitHub teslimatı; GET bütçesi, 413 regresyonu, tsc/lint/test/generate/build/audit ve güvenli push | PASS — kaynak commit 6cafbde; HANDOVER03 commit 839fef0 fast-forward ile origin/main'e push edilip eşitliği doğrulandı |

Güncel doğrulama: TypeScript, ESLint, 57 dosya/427 test, offline Prisma generate 7.10.1, Next 16.4.6 webpack production build ve tam/production dependency audit PASS; audit bulgusu 0. `tests/document-system.test.ts` 413 regresyonu PASS. GET açılış/refresh/şirket değişimi bütçeleri 1/1/1. Güncel loopback-sentetik performans 10 örnek/görünüm: alacak 1,44–1,50 sn; borç 1,62–1,66 sn; ekstre 1,43–1,62 sn; tahsilat 1,43–1,46 sn; ödeme 1,63–1,72 sn; XLSX 1,50–1,83 sn; PDF 20,11–22,42 sn. Bu production ölçümü değildir; `internalStoredFunctionSql` ölçülmedi. pg8 `client.query()` deprecation uyarısı raporlanır.

M001–M020 migration byte'ları değişmedi (20 migration; `git diff origin/main -- prisma/migrations` boş). GitHub'da tek aktif workflow `workflow_dispatch`; push trigger yok. Public GitHub deployments API boş liste döndürdü. Yerel kabul canlı Neon/deployment, gerçek işletme verisi, R2/backup/restore, production performansı ve insan/WCAG kabulini kapsamaz; bunlar NOT_RUN'dır.

HANDOVER01 kaydı: devir `TASK_STATE.md` ile yapılır. Sonraki ajan önce gerçek remote/branch/HEAD/worktree durumunu doğrular; FINANCE02-B/C/D'yi kullanıcı onayı olmadan başlatmaz. Yerel STABLE sonucu canlı finans kullanımı veya PUSULA bütünüyle tamamlanma anlamına gelmez. Açık kalan ana kapılar: FINANCE02-B/C/D, fatura/gider ekonomik onayı, genel fon transferi, çek/senet/taksit, yeni POS/mail order, avans, çoklu borç allocation, tam şirket tahmini; HR11, DOC02/08/09, USR01, RPT01–03, FX01, PERF02, GIT02, BCK01 ve canlı Neon/R2 kabulü.

## FINANCE02-B continuation — 29 Kasım 2026 — PARTIAL

DEV01 local startup issue and one restricted expense increment are implemented in `.data/finance02` on `feat/finance02-a-20261128`. Standard `npm run dev` uses Next.js 16.4.6 Webpack for the worktree dependency-junction layout; `dev:turbopack` remains explicit. The local browser smoke test returned HTTP 200 for `/` and `/api/exchange-rate`; it is not login, database, or live financial acceptance.

The “other operating expenses” view accepts only existing K4 categories `TRANSPORT`, `MAINTENANCE`, `CONSUMABLES`, `INSTALLATION`, and unclassified `OTHER`; office categories and `STAFF` are excluded. Writes call the existing canonical K4 expense command, with no second PAY or ledger event. Category linkage to dynamic `ExpenseCategory` metadata and draft-invoice economic approval are still open; no migration was added.

Current targeted tests (52), `security-ux` (3), and the final full Vitest suite (57 files / 435 tests) passed; the full run includes the HTTP 413 oversized-input regression. TypeScript, full repository ESLint, offline Prisma Client 7.10.1 generation, secrets-free production build, and full/production dependency audits (0 findings each) passed. The first post-change M020 re-entry failed at real Chrome login (`input[name=code]` timeout); the login form's native GET fallback was unsafe before hydration, so it now uses POST and the browser harness waits for client readiness. Its generated local log was redacted. The second M020 rerun passed 42/42, including real Chrome (19 checks, 128 views, 0 errors/retries), restart, checksum verification, and fixture stop. B-specific PostgreSQL and new-view Chrome acceptance remain NOT_RUN. Do not mark FINANCE02-B complete or advance to C/D. Live Neon, production deployment, R2/backup/restore, and real business data remain out of scope.

## FINANCE02-B package map — 29 Kasım 2026

The user explicitly authorizes FINANCE02-B1 only. Preserve the existing FINANCE02 and FINANCE02-A roadmap entries; do not mark a whole B package complete from a partial subtask.

| Package | Scope | Status |
|---|---|---|
| FINANCE02-B1 | Dynamic expense categories, canonical expense economics, invoice draft/edit/approval/payment, security, and local economic acceptance | IN_PROGRESS — M021 and 192-check local PostgreSQL acceptance pass; B1 Chrome/restart and full UI/payment matrix remain open |
| FINANCE02-B2 | Monthly/yearly expense reporting and recurring expenses | NOT_STARTED — do not begin in this task |
| FINANCE02-B3 | Cash/bank/fund transfers and historical fund balances | NOT_STARTED — do not begin in this task |
| FINANCE02-B4 | Daily finance, quick actions, export, security, integrated acceptance | NOT_STARTED — do not begin in this task |

FINANCE02-B1 subcriteria: B1.1 dynamic category linkage and immutable history; B1.2 expense entry and cash/credit economics; B1.3 editable invoice drafts; B1.4 idempotent, atomic, step-up invoice approval; B1.5 canonical partial/full supplier payments and debt status; B1.6 real PostgreSQL economic/security scenarios; B1.7 additive migration and RLS verification; B1.8 finance UI with personnel separation; B1.9 real Chrome/restart acceptance; B1.10 regression, build, audits, budgets, and performance baseline. Each criterion is reported independently; NOT_RUN is not PASS.

PERF03 remains an approved roadmap item. For B1, record only a reproducible baseline for expense and invoice operations. Do not rebuild the general PDF performance system. The existing P2028/503, pg8 `client.query()` deprecation, and PDF latency limitations remain visible and are not represented as fixed by B1.

### FINANCE02-B1 verification update — 29.11.2026

The local disposable PostgreSQL candidate M021 and the tested invoice lifecycle are **PASS** (192 checks; fixture stopped). The B1 checks exercised TOTP step-up, draft edit/idempotency and stale-version rejection, concurrent approval creating one canonical K4 expense, one K3 payment allocation, and reversal restoring the historical balance. M001–M020 migration bytes remain unchanged.

| B1 criterion | Current status |
|---|---|
| B1.1 Category revision and immutable snapshot | PASS for exercised API scenarios |
| B1.2 Cash/credit expense economics | PARTIAL — credit invoice exercised; full cash/credit UI matrix NOT_RUN |
| B1.3 Draft create/edit/replay | PASS |
| B1.4 Step-up and concurrent idempotent approval | PASS |
| B1.5 Supplier payments/debt status | PARTIAL — one full payment and reversal; partial-payment variations NOT_RUN |
| B1.6 Disposable PostgreSQL economic/security scenarios | PASS — 192 checks |
| B1.7 M021 additive migration and RLS | PASS for local candidate; no production migration |
| B1.8 Finance UI/personnel separation | PARTIAL — regression tests passed; B1 Chrome interaction NOT_RUN |
| B1.9 Real Chrome and restart | NOT_RUN for B1 |
| B1.10 Regression/build/audits/performance | PARTIAL — 77 files/792 tests, TypeScript, ESLint, offline Prisma, production build and audits PASS; B1-specific performance NOT_RUN |

The first acceptance retry found a second opening attempt on an already-open fund; the test was corrected to use the existing canonical fund. The next retry found a hard-coded December query against a current-period synthetic invoice; the test now queries the actual service period. A full-suite run then exposed unregistered M018–M021 migration inventory; exact successor hashes were added without widening the stock scope or backup source release profiles. Focused safeguards passed 49/49 and the final full suite passed 77/77 files, 792/792 tests.

No live Neon, production migration/deployment, actual business data, backup/restore, or closer operation was used. B1 remains **PARTIAL / IN_PROGRESS**. Do not begin B2/B3/B4/C/D without the relevant authorization.

### FINANCE02-B1 source delivery — 29.11.2026

The verified 27-file source/schema/test/report package was committed as
`d279ccd723615ea037655c5ae461a6fac7d0fab2`
(`feat(finance02-b1): add invoice lifecycle candidate`) and pushed by
fast-forward to `origin/main`; local and remote SHA equality passed immediately
after the push. The package remains PARTIAL: B1 Chrome/restart, complete
cash/credit UI, partial-payment variants, B1 performance, and human acceptance
are NOT_RUN. The source push preflight found no GitHub push-trigger workflow or
repository deployment configuration; the public deployments API was empty.
External provider settings are not visible. The two modified A budget JSONs
and six untracked archive/report files remain excluded and preserved. No live
deployment, migration, or Neon operation was invoked.

The accompanying handoff/report synchronization commit,
`15ba9a7ed12bb5902d2859f67d35ad9d429d6f30`
(`docs(pusula): record FINANCE02-B1 delivery`), was also pushed to `origin/main`;
post-push local/remote SHA equality passed.

## FINANCE02-B1-CLOSE — 29.11.2026 — PARTIAL

The close task did not turn the existing baseline package into STABLE. Existing dynamic category/API and M021 invoice lifecycle coverage remain intact, but close-specific real Chrome, 3000 TRY cash expense, 6000 TRY credit expense, 6100 TRY invoice, 4000 plus 2100 partial payment, close-specific restart, 16 view combinations, screenshots, and close performance baseline remain NOT_RUN or PARTIAL. Close fixture attempts were diagnostic and removed; no failed attempt is counted as PASS.

## FINANCE02-B1-CLOSE MASTER — 30.11.2026 — STABLE — LOCAL

FINANCE02-B1-CLOSE gerçek servis, gerçek PostgreSQL ve gerçek Chrome ile tamamlandı: dinamik kategori yaşam döngüsü (alt kategori, döngü reddi, rename geçmişi, pasif reddi), 3.000 TRY peşin gider, 6.000 TRY vadeli gider (net 5.000 + KDV 1.000), 6.100 TRY Kasım faturası (taslak → ekonomik onay → 4.000 + 2.100 ödeme → mutabakat) ve dönem ayrımı (Kasım kapanış 6.100 / Aralık nakit -6.100 / kapanış 0). Geçersiz ödeme matrisi (sıfır, negatif, fazla, yanlış fon, yanlış para birimi), idempotent replay, eşzamanlı onay tek gideri ve cross-tenant reddi doğrulandı. Kabul kanıtları: `verify-r2-local.ts --approve-local-fixture --finance02-b1` → 207 kontrol PASS; `--browser` → 221 kontrol PASS (16 viewport/tema/font kombinasyonu, gerçek TOTP/step-up, gerçek restart); vitest 88/988; tsc/lint/build/audit 0; DEV01 HTTP 200. M021 SHA-256 `E891AEF10DA71AE093BF209BE53FB4B851934FB3663E204C5B55E94230618966` doğrulandı; M001–M021 byte'ları değişmedi.

Kalanlar (açık): close-specific gider/ödeme UI akışlarının Chrome adım sürümü (CLOSE.11 tamamlama), close operasyon performans örnekleri (CLOSE.15, PERF03 açık), insan/WCAG kabulü ve canlı üretim kabulü NOT_RUN. FINANCE02-B2/B3/B4/C/D, HR11, DOC02/08/09, USR01, RPT01–03, BCK01 kullanıcı onayı olmadan başlamaz. Konsolide rapor: `reports/PUSULA_FINANCE02_B1_CLOSE_MASTER_IMPLEMENTATION_20261130.md` (+ UTF-8 TXT ikizi).

## SOURCE02 — Tek Çalışma Dizini Standardı — 29.11.2026

Kullanıcı kararı: tek aktif geliştirme dizini `C:\Users\tb\Desktop\muhasebe-saas`. Kullanıcı açık onayı olmadan yeni worktree veya ikinci fiziksel geliştirme klasörü oluşturulamaz; bu kural bütün ajanlar için geçerlidir ve `AGENTS.md` içinde kalıcıdır.

## REP02 — İndirilebilir Rapor Standardı — 30.11.2026

Her geliştirme görevi sonunda `LAST_REPORT.md` güncellenir; göreve özel tarihli teknik rapor `reports/` altında Markdown ve aynı içeriği taşıyan UTF-8 TXT olarak kaydedilir, GIT01 kapsamında commit/push edilir. Nihai yanıtta tıklanabilir dosya bağlantıları, tam Windows yolları, GitHub rapor bağlantısı, commit/push sonucu, uzak SHA doğrulaması ve `LAST_REPORT.md` içeriğinin tamamı bulunur. Önceki raporlar arşivlenir; tamamlanan/eksik/başarısız görevler ayrı gösterilir. Hassas veriler rapora girmez. Kural `AGENTS.md` içinde de kalıcıdır.

Kaynak uzlaştırması tamamlandı: ana klasör `feat/pusula-v030-neon-cloud` HEAD `eb8cec8bf702f163a8f8036bb24c8826888f2e9f` → `e7ef47c1591b6d7f9c30f39b92e942686ca989b1` (origin/main) güvenli fast-forward. Yedek dal `backup/source02-premerge-20261129`; arşiv `.data/source02-preserve-20261129/`. Yerel kullanıcı değişiklikleri korunmuş, hiçbir dosya veya commit kaybedilmemiştir; `prisma/migrations` M001–M021 byte'ları `origin/main` ile birebirdir. `.data/finance02` worktree'si silinmemiştir. FINANCE02-B1-CLOSE ana klasörden devam eder; B2/B3/B4/C/D açık kalır.
