# PUSULA — FINANCE02-A teknik uygulama raporu

28.11.2026 · Yerel sentetik kabul. Nihai durum, kontrol sayıları ve teslimat bilgileri LAST_REPORT.md ve bu görevin JSON manifestlerinde konsolide edilir. Önceki FINANCE02 raporu değiştirilmemiştir.

## Kaynak ve çalışma dizini

Başlangıç main: `07697c87f50abb8f1fcadf6f9e59b8723642b0f3`. Önceki FINANCE02 kaynak commit'i: `cf8efb6ee8133dcdd41284059cf51d4738c4a5db`. Güncel geliştirme: `C:\Users\tb\Desktop\muhasebe-saas\.data\finance02`, dal `feat/finance02-a-20261128`.

Ana dizin `feat/pusula-v030-neon-cloud`, `eb8cec8bf702f163a8f8036bb24c8826888f2e9f` üzerinde bırakıldı. Main'e göre 0 ileri/21 geri; 243 kısa status girdisi, genişletilmiş 328 dosya vardı. SOURCE01 envanteri dosya içeriklerini veya sırları toplamadan sınıflandırır: 14 zaten teslim edilmiş, 219 rapor/kanıt, 83 operasyonel inceleme, 7 kullanıcı çalışması incelemesi, 5 yerel test incelemesi. İnceleme sınıfı, dosyayı gereksiz veya silinebilir ilan etmez. Kaynak dosyaları ana dizine kopyalanmadı. Reset, clean, stash, merge veya rebase yapılmadı. Ana dizine yalnız rapor ve kalıcı kural/roadmap güncellemeleri yansıtılır.

AGENTS, önceki LAST_REPORT, ROADMAP, FINANCE01-A/B/C, FINANCE02, HR-LEDGER01/02 kanıtları; schema, canonical migration zinciri, servisler ve kurulu Next.js 16.4.6 use-client/Route Handlers belgeleri incelendi. Node_modules ve PG araçları junction ile kullanıldı; bağımlılık/cluster kopyası oluşturulmadı. Kök .env okunmadı veya taşınmadı.

## Uygulama

Yeni `finance/reports/view` ve `finance/reports/download` yolları mevcut accounting router, merkezi auth ve scope zincirine bağlanır. Görünümler: müşteri alacakları, tedarikçi borçları, tahsilat/ödeme geçmişi, tek hesap cari kartı ve tarihsel ekstre. Mevcut COLLECT/PAY/DEBT/onaylı satış servisleri kullanılır; ekonomik motor yeniden yazılmadı. Yeni tablo, bakiye otoritesi veya migration yoktur.

`finance-reports.ts` Decimal ile çalışan ortak rapor modelidir. AR kaynakları onaylı satış journal'ları, AP kaynakları DEBT/EXPENSE journal'larıdır. Taslak ve metadata borç/alacak oluşturmaz. Kaynak kalanları, seçilen hesaplama tarihine kadar gerçekleşen allocation ve ters kayıtlarla hesaplanır. Ters kaynaklar aktif ilk tutar/kalan toplamlarından ayrılır. Farklı dövizler ayrı gruplanır. Ekonomik komutların TRY sınırı korunur; kur snapshot'ları değiştirilmez.

Kaynak satırlarında mevcut cari kayıt kimliği, isim, segment, konum, kaynak/ref, tarih/vade, ilk/kapanan/kalan, döviz, son işlem, ödeme ve vade durumu bulunur. Yeni bağımsız segment veya seri numarası modeli kurulmadı. Müşteride canonical sourceId (örneğin cloud kimliği), tedarikçide kalıcı UUID gösterilir; bunlar yeni sayısal müşteri/tedarikçi numarası değildir. Bu ayrım arayüzde açıklanır.

Geçmişte operation/journal referansları, işlem ve kayıt zamanı, yöntem/fon, aktör kimliği, açıklama, allocation ve reversal bağları vardır. Aktör, değiştirilebilir görünür isim yerine canonical kimliğiyle izlenir. Para birimi, cari/kaynak, tarih/vade, segment/konum, durum, yöntem/fon, tür ve desteklenen tutar filtreleri sunucuda uygulanır.

Sunucu authorized account ID'leriyle sabit sayıda toplu account, posting/journal, operation, allocation ve fon okuması yapar; kayıt başına sorgu yoktur. İlk büyük RLS join'inin 10 saniye zaman aşımı bu ayrımla giderildi; timeout yükseltilmedi. Her rapor RepeatableRead transaction'ında tek tutarlı snapshot kullanır. Ortak `scoped` fonksiyonunun yeni isolation seçeneği opsiyoneldir; eski çağrıların varsayılanı değişmez.

UI sayfa boyu 50'dir. Sayfalama sunucudadır; önce izinli ve sınırlandırılmış canonical snapshot hesaplanıp ardından satır seçimi yapılır. Bu sınırsız hacimde DB keyset taraması değildir. Güvenli sınırlar: 2.000 hesap, 10.000 posting/operation/allocation; aşımlarda 422 ve dar kapsam isteği. Export 2.000 seçilmiş satırla sınırlıdır; sessiz kesme yapılmaz. Daha geç başlangıç tarihi tam tarihsel açılış için gereken eski kayıtları ortadan kaldırmaz; çok büyük hesapta hesaplama tarihini veya hesap kapsamını daraltmak gerekir.

Ekstre, müşteri için borç−alacak; tedarikçi için alacak−borç perspektifindedir. Sıra işlem tarihi, kayıt zamanı ve UUID ile kararlıdır. Açılış, dönem borç/alacak ve kapanış tüm hesaptan; sayfaya taşınan bakiye ilk görüntülenen satırdan önceki gerçek ledger bakiyesinden hesaplanır. İşlem türü gibi satır filtreleri tam hesap bakiyesini değiştirmez. Ayrı sayfa istekleri arasında sabit snapshot token'ı yoktur; eşzamanlı yeni kayıtlarla sayfalar kayabilir. Bu sınır UI ve çıktıda açıklanır.

Canonical M017/M019 finance RLS faaliyeti tam eşitlikle ayırır. Faaliyet seçilmemiş görünüm yalnız faaliyetsiz şirket kayıtlarıdır; bütün faaliyetlerin konsolide toplamı değildir. RLS veya migration değiştirilmedi; bu anlam UI/export bildiriminde açık yazılır. Cari kart toplamları başlangıç tarihinden bağımsız olarak hesaplama tarihine kadardır. Tam şirket konsolidasyonu FINANCE02-D kapsamında kalır.

Cari kart tek hesabı gösterir; açık kaynaklar, bütün kaynaklar, işlem geçmişi, ekstre ve belge referansları arasında geçiş sağlar. Belge referansı kalıcı belge dosyası/şablon yönetimi değildir. Müşteri ve tedarikçi hesapları netleştirilmez. Kaynak üzerinden mevcut tahsilat/ödeme formuna geçilir. İşlem sonrası operation referansı ve yeniden okunan kaynak kalanı gösterilir. Mevcut DEBT formuna borç ekranından ulaşılır; stok/alış ekonomik entegrasyonu eklenmedi.

Yeni panel lazy yüklenir. Principal, firma, faaliyet ve izin anahtarları state/istek sınırıdır. Server context'teki gerçek tenant/user kimliği istemciye taşınır; ek bootstrap GET'i eklenmez. Scope değişiminde hassas cari/form alanları temizlenir, yalnız açık ekran türü korunur. Geç okuma/export gövdeleri yeni kapsamı veya filtreyi ezmez. Yetkisiz export sonrasında eski rapor/önizleme temizlenir. Aynı filtreyi tekrar uygulamak yeni okuma yapar. Finans raporu tarayıcı depolamasına kaydedilmez; önceden mevcut pending-operation referansı sözleşmesi korunur.

## Export

HR-LEDGER02'nin mevcut pdf-lib/fontkit ve güvenli OOXML/CSV üreticileri yeniden kullanılır. Yeni spreadsheet paketi ve package/lock değişikliği yoktur. Finance raporu para birimi, CSV bildirimi ve tekrar eden kimlik sütunları için opsiyonel belge alanları kullanır; HR varsayılanları korunur.

PDF gerçek A4'tür; Türkçe font, firma/cari/rapor/dönem, sayfa numarası ve tekrar eden başlık kullanır. Çok geniş tablolar kimlik/ref sütunlarını koruyan A4 bantlarına ayrılır. Sığmayan aşırı uzun satır kesilmez; açık 422 döner. XLSX gerçek OOXML'dir; özet/detay, sayısal tutar/tarih hücreleri, format, filtre ve frozen header içerir. Excel'in güvenilir sayısal hassasiyet sınırını aşan tutar için açık hata vardır. CSV formül enjeksiyonuna karşı korunur. Üç format aynı sunucu modelini ve seçilmiş tüm izinli satırları kullanır; UI sayfasıyla sınırlandırılmaz.

Altı rapor türü × üç format = 18 gerçek dosya. Ekstrelerde API satır sayısı ve kapanış bağımsız PostgreSQL posting sorgusuyla; CSV satır bakiyeleri, XLSX sayısal hücreleri/totalleri ve PDF metin/A4/çok sayfa özellikleri gerçek dosyalardan kontrol edilir. Chrome indirilen dosyaları ayrıca aynı kesitte UI/API/ledger ile mutabıklaştırır. DOC09 kalıcı logo, iletişim ve şablon CRUD eksikliği devam eder; mevcut kurumsal temel tasarım kullanılır. İnsan baskı ve masaüstü Excel kabulü NOT_RUN.

## Güvenlik

View tam kapsamda finance.accounts/approve/cash/bank/reports.finance ve ilgili müşteri/satış veya tedarikçi/borç izinlerini gerektirir. `finance.approve` zorunluluğu fon ve kayıt bütünlüğünü kanıtlayabilmek için koruyucu bir sınırdır; sıradan kısıtlı okuyucuya eksik genel toplam sunulmaz. Export ayrıca reports.export ve gerçek beş dakikalık parola/TOTP step-up ister. Her istekte oturum, aktif üyelik ve izinler tekrar okunur; transaction içinde DB permission completeness kontrolü yapılır. OWN ve uygulanabilir alt kapsam DENY eksik snapshot doğurabilecekse fail-closed kalır. Master/MFA ve mevcut merkezi karar sistemi değiştirilmedi.

HR complete-scope ve legacy STAFF retleri korunur. Genel rapor personel hareketlerini görünmezce çıkarıp yanlış fon/özet sunmaz; güvenli olmayan kapsam bütünüyle reddedilir. No-store/private, Cookie Vary ve nosniff kullanılır. Public URL, ortak cache veya istemci rapor satırlarını otorite kabul etme yoktur. Cloud/local gate kaldırılmadı.

## Kabul düzeni ve başarısız denemeler

`validate-finance02-a.mjs` env allowlist ve loopback-only hook kullanır. Ağ, gerçek credential ve kök env dosyaları aktarılmaz. Test/build sıralıdır. Önceki iki PUSULA_PHASE raporu test öncesi saklanır ve test sonrası byte'ları geri konur; yeni ölçümler göreve özel isimle alınır. Her tekrarın rapor/logları arşivlenir; cluster ve kanıt silinmez.

Yeni boş fixture'da M001–M020 canonical zinciri ve 166 temel DB02/HR kontrolü geçti; aynı invocation yeni finans bölümü eksik Customer runtime grant'inde durduğu için genel sonucu FAIL'dir. Mevcut db/setup ve kabul fixture sözleşmesine uygun sınırlı Customer/Audit grants eklenerek aynı disposable M020 üzerinde devam edildi; owner/superuser/BYPASSRLS verilmedi. M017 tarihsel kabulü yeni M020 yerine sayılmaz.

Diğer başarısız denemeler: yanlış manuel kur yolu; RLS join timeout'u; uzun testte step-up süresinin dolması; OWN test scope'unda eksik firma; devam modunda tekrar fon açılışının güvenli reddi; Chrome'da scope değişimiyle ekran kaybı; seçim etiketlerinin exact erişimi; büyük font/ölçekte uzun unvan taşması. Her biri kanıtta FAIL/PARTIAL olarak korunur. Step-up testte gerçek parola/TOTP ile yenilenir; uygulamanın beş dakikalık süresi uzatılmaz. Sadece test ortamındaki sentetik firma unvanı doğrudan metadata güncellemesiyle uzatılır; finans kayıtları gerçek ekonomik servislerden üretilir.

Ekonomi, export/performance, güvenlik ve Chrome/görünüm/restart kanıtları ayrı çalıştırma aşamalarından konsolide edilebilir; başarısız invocation'ın tamamı PASS diye yeniden adlandırılmaz. Aynı kontroller tekrarlandığında sayıları toplanmaz. Fixture'larda yalnız sentetik kayıt vardır. Pg 8'in eşzamanlı client.query deprecation uyarısı görüldü; pg9 yükseltme konusu olarak kalır. Windows sandbox alt süreç izinleri, gh CLI yokluğu ve bir test hazırlama betiğinin yazılmadan kalan syntax denemesi de başarı olarak sayılmaz; uygun izinli araç/public API ile ilgili kontroller tamamlanır.

## Teslim ve sınırlar

Canonical 20 migration başlangıç main ve korunan kök dosyalarla byte düzeyinde eşittir. Effect 3.22.1 exact override ve Prisma 7.10.1 korunur. Tam ve production audit bu görevde yeniden 0 bulgu verdi; final doğrulama manifesti test/build sonuçlarını ve kaynak kapsamını listeler.

GIT01: açık dosya listesiyle stage, secrets/whitespace ve kapsam kontrolü, açıklayıcı commit, origin/main'e fast-forward push ve bağımsız ls-remote karşılaştırması. GitHub public API'de tek manuel workflow ve sıfır deployment; harici otomatik deploy olmadığına ilişkin önceki kullanıcı teyidi korunur. Bu API bütün harici hosting bağlantılarının envanteri değildir. Raporlardaki teslim sonucu gerçek push sonrası yazılır; SHA için LAST_REPORT ve delivery manifesti esas alınır.

FINANCE02-B/C/D otomatik başlatılmaz. Fatura/gider ekonomik onayı, genel fon transferi, çek/senet/taksit, yeni POS/mail order, avans, çoklu borç allocation, bütün şirket tahmini; HR11, DOC02/08/09, USR01, genel RPT01–03, FX01 kalan kabulü, PERF02, GIT02, BCK01 ve canlı Neon/R2 kabulü açık kalır. Yerel sonuç canlı finans kullanımı, üretim performansı veya bütün PUSULA tamamlanması değildir.

## Nihai kabul — 28.11.2026

Aşağıdaki sonuçlar, teslimattan hemen önce aynı worktree (`feat/finance02-a-20261128`, başlangıç `07697c87f50abb8f1fcadf6f9e59b8723642b0f3`) üzerinde sıralı olarak yeniden üretilmiştir. Önceki başarısız denemeler ve eski kanıtlar korunmuştur; sayılar toplanmaz.

| Kontrol | Komut | Sonuç |
|---|---|---|
| TypeScript | `validate-finance02-a.mjs tsc` | PASS (code 0) |
| ESLint | `validate-finance02-a.mjs lint` | PASS (code 0) |
| Regresyon | `validate-finance02-a.mjs test` | PASS — 57 dosya / 427 test |
| Prisma generate | `validate-finance02-a.mjs generate` | PASS — 7.10.1, env/datasource yok |
| Production build | `validate-finance02-a.mjs build` | PASS — Next 16.4.6 webpack |
| M020 PostgreSQL | `validate-finance02-a.mjs postgres-reentry` | PASS — 42/42, `stopped=true` |
| Gerçek Chrome | `verify-finance02-a-browser.ts` | PASS — 19 işlevsel, 128 görünüm, 0 hata/0 retry |
| Restart | Chrome harness | PASS — PostgreSQL + Next süreç restart kalıcılığı |
| Dependency audit | `npm audit [--omit=dev] --json` | 0 / 0 bulgu |
| Migration bütünlüğü | `git diff 07697c8 -- prisma/migrations` | boş; 20 migration byte-eşit |

Performans (loopback sentetik M020 handler, production değil): receivables ~1,92–2,09 sn; payables ~2,14–2,35 sn; statement ~1,96–2,09 sn; collections ~1,96–2,16 sn; payments ~2,24–2,42 sn; XLSX ~1,63–2,28 sn; whole-scope PDF ~30,48–32,74 sn. `internalStoredFunctionSql: NOT_MEASURED`. PDF süresi ve pg8 eşzamanlı `client.query` deprecation uyarısı bilinen sınırlama olarak korunur.

Kanıt dosyaları: `reports/PUSULA_FINANCE02_A_REENTRY_20261128.json`, `reports/PUSULA_FINANCE02_A_BROWSER_20261128.json`, `reports/PUSULA_FINANCE02_A_PERFORMANCE_20261128.json`, `reports/PUSULA_FINANCE02_A_SERVICE_20261128.json`, `reports/PUSULA_FINANCE02_A_SERVICE_PROGRESS_20261128.json`, `reports/PUSULA_FINANCE02_A_GET_BUDGETS_PHASE1_20261128.json`, `reports/PUSULA_FINANCE02_A_GET_BUDGETS_PHASE2_20261128.json`, `reports/PUSULA_FINANCE02_A_VALIDATION_20261128.json`, `reports/samples/finance02-a/`, `reports/screenshots/finance02-a/`.

Yerel kabul canlı finans kullanımını, üretim performansını, insan/WCAG kabulünü veya FINANCE02 bütününün tamamlandığını göstermez. FINANCE02-B/C/D kullanıcı onayı olmadan başlatılmaz.

## HANDOVER03 — güncel kabul ve çalışma dizini (28.11.2026)

Devir worktree'si `C:\Users\tb\Desktop\muhasebe-saas\.data\finance02`, branch `feat/finance02-a-20261128` olarak doğrulandı. Devralma anında HEAD `6cafbdef593e802efb3f62bbc0cad5c6767d038e` idi ve `origin/main` ile eşitti. Kirli ana checkout `feat/pusula-v030-neon-cloud` ayrı bırakıldı. Source01 izolasyon çıktısı kök checkout'ta 328 status girdisi ve staged değişiklik olmadığını kaydetti. `node_modules` yalnızca köke junction; yeni kopya yok.

| Kod | Handover03 kabulü | Güncel sonuç |
|---|---|---|
| FINANCE02-A.0 | Kaynak dizini / worktree tutarlılığı | PASS — worktree, branch ve remote HEAD doğrulandı; kirli ana checkout değiştirilmedi. |
| FINANCE02-A.1 | Müşteri alacakları | PASS — gerçek M020 canonical sales, filtreler ve tarihsel bakiye. |
| FINANCE02-A.2 | Tedarikçi borçları | PASS — gerçek DEBT/EXPENSE kaynağı, vade ve tarihsel bakiye. |
| FINANCE02-A.3 | Tahsilat | PASS — gerçek kısmi/tam, allocation, idempotency, concurrency/reversal; Chrome 5.000-1.000=4.000. |
| FINANCE02-A.4 | Ödeme | PASS — gerçek kısmi/tam, allocation, concurrency/reversal; Chrome 5.000-1.000=4.000. |
| FINANCE02-A.5 | Tahsilat/ödeme geçmişi | PASS — actor/operation ve sunucu sayfalaması. |
| FINANCE02-A.6 | Cari hesap kartı | PASS — gerçek Chrome müşteri/tedarikçi kartı ve kaynak geçişi. |
| FINANCE02-A.7 | Tarihsel sayfalı ekstre | PASS — 205+ hareket, tekrar yok, tam bakiye filtre/sayfa boyundan bağımsız. |
| FINANCE02-A.8 | PDF/XLSX/CSV | PASS — altı rapor türü × üç gerçek format; API/UI/ledger mutabakatı. |
| FINANCE02-A.9 | Yetki ve hassasiyet | PASS — OWN/DENY/revoke, RLS/MFA, legacy STAFF ve HR hassas veri fail-closed. |
| FINANCE02-A.10 | M020 PostgreSQL | PASS — `postgres-reentry`, 42/42; M001–M020 checksum eşleşti; `stopped=true`. |
| FINANCE02-A.11 | Chrome/restart | PASS — 19 işlevsel kontrol, 128 responsive görünüm, 0 hata/0 retry; PostgreSQL ve Next restart kalıcılığı. |
| FINANCE02-A.12 | Performans, regresyon, GitHub | PASS — güncel yerel test/audit/perf kanıtı; push SHA teslimat kaydında doğrulanır. |

Güncel worktree üzerinde seri doğrulama:

| Kontrol | Sonuç |
|---|---|
| TypeScript / ESLint | PASS / PASS |
| Regresyon | PASS — 57 test dosyası, 427 test |
| 413 regresyonu | PASS — `tests/document-system.test.ts`, oversized request 413 |
| Prisma generate | PASS — 7.10.1, offline, env/datasource yüklenmedi |
| Production build | PASS — Next 16.4.6 webpack; `.env*` içinde yalnız `.env.example` bulundu |
| Dependency audit | PASS — full 0 bulgu; production 0 bulgu |
| Migrations | PASS — 20 migration; `git diff origin/main -- prisma/migrations` boş |
| GET bütçeleri | PASS — opening/refresh/company switch GET = 1/1/1 |

Taze loopback-synthetic M020 handler ölçümü (10 örnek/görünüm; SQL/production değil): receivables 1.440–1.495 ms; payables 1.623–1.664 ms; statement 1.433–1.623 ms; collections 1.432–1.461 ms; payments 1.626–1.716 ms; PDF 20.108–22.416 ms; XLSX 1.497–1.831 ms. `internalStoredFunctionSql` ölçülmedi. pg8 `client.query()` nested/concurrent kullanım deprecation uyarısı görünür ve açık kalır.

GitHub kontrolü: aktif workflow sayısı 1 (`pusula-close-only`), yalnız `workflow_dispatch`; push trigger yok. Public `GET /repos/akinarslan/muhasebe-saas/deployments` boş liste döndürdü. Bu, harici hosting hesaplarının tam envanteri değildir. Canlı Neon/deployment/migration, gerçek işletme verisi, R2/backup/restore ve insan/WCAG testleri çalıştırılmadı.

Doğrulama komutlarının ürettiği yerel loglar ve M020/Chrome raw raporları ignore edilen `.data/finance02-a/` altındadır; hassas credential raporlanmadı. İki GET budget JSON'u yeni ölçümle güncellendi. Önceki raporlar ve başarısız denemeler korundu.
