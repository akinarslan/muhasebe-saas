# PUSULA — HR-LEDGER01 Konsolide Sonuç Raporu

**27.11.2026 · Genel sonuç: PARTIAL.** Gerçek personel finans işlemleri yerel PostgreSQL üzerinde uygulandı ve kabul edildi. Bütün HR04–HR12 kapsamı veya canlı kullanım tamamlanmış sayılmıyor. Bu tablolar aynı işi iki başarı olarak saymaz.

Önceki genel rapor [arşivlendi](reports/PUSULA_LAST_REPORT_BEFORE_HR_LEDGER01_20261127.md). Tarihsel proje sonuçları [ana raporda](reports/PUSULA_MASTER_REPORT_20261127.md); bu görevin ayrıntıları [teknik raporda](reports/PUSULA_HR_LEDGER01_IMPLEMENTATION_20261127.md). PHASE1/PHASE2, DB01-R2/DB02 ve UI03.9 yerel kazanımları korunur; güvenlik ve canlı kabul açıkları kapanmış sayılmaz.

## Görev durumları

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

## Muhasebe ve kalıcılık

Yeni modeller **EmployeeFinanceAccount** ve **EmployeeFinanceEvent**. Bakiye otoritesi mevcut FinanceJournal/Posting/Operation/Allocation/FundMovement; domain tablolarında ikinci bakiye yok. Altı HR hesap sınıfı çalışan bazında mevcut hesap planına bağlandı. Mevcut hesap ve geçmiş finans kimlikleri korunur.

Yeni migration: prisma/migrations/202611270019_employee_finance/migration.sql. **M001–M018 checksum: 18/18 değişmedi.** M019 iki temiz fixture yolunda gerçek Prisma geçmişine işlendi; 14 mevcut tablonun canonical veri hash'leri korundu. FinanceAccount karşılaştırmasında yalnız yeni nullable employeeId alanı projeksiyondan çıkarıldı. Offline generate: 65 model / 73 dosya. Canlı migration yapılmadı.

| Gerçek ekonomik senaryo | Doğrulanan sonuç |
|---|---|
| Maaş 40.000 | Gider 40.000, borç 40.000, nakit 0. |
| Kısmi ödeme 15.000 | Borç 25.000; gider hâlâ 40.000. |
| Avans 10.000 → mahsup → ödeme 30.000 | Avans ve maaş borcu 0; gider ve toplam nakit çıkışı 40.000. |
| İş parası 2.000 → harcama 1.650 → iade 350 | Emanet 0; gider/net nakit çıkışı 1.650. |
| Kendi cebinden 750 → geri ödeme | Gider yalnız bir kez 750; borç kapanır. |
| İş parası 2.000 → harcama 2.300 | Açık onayla 300 personel alacağı; negatif emanet yok. |
| Prim 3.000 + fazla mesai 2.000 | Gider ve maaş borcu 5.000 artar; ödeme öncesi nakit 0. |
| Onaylı azaltma 500 → ters kayıt | Borç/gider birlikte azalır, geri alınır; nakit değişmez. |

Günlük finans temel senaryo mutabakatı: **89.700 TL gider, 79.800 TL net nakit çıkışı**. Bunlar sonraki yarış/düzeltme fixture kayıtlarından önceki kontrollü senaryonun sonuçlarıdır. Journal toplamları dengeli; posting sayıları ve fon hareketleri uyumlu. Başarılı ödeme/avans/iş parası/harcama/iade/masraf geri ödeme ters kayıtları ve bağımlı kaynağın kontrolsüz ters çevrilmesinin reddi doğrulandı.

## Test ve güvenlik

| Kontrol | Sonuç |
|---|---|
| Güvenli regresyon | 48 dosya / 377 test PASS; 0 başarısız. |
| Önceki M017 PostgreSQL | 108 kontrol PASS, dört fixture durduruldu. |
| M019 temiz kabul | 124 + 101 kontrol PASS; eski DB02 kontrolleri ve ilk yoldaki Chrome kontrolleri bu sayılara dahildir. |
| DB02 Chrome | 14 kontrol / 16 görünüm PASS. |
| HR Chrome | 9 kontrol / 16 görünüm PASS; 10 gerçek ekonomik işlem, gerçek TOTP/step-up. |
| Son kaynakla tekrar giriş | 46 kontrol PASS; aynı 19 migration, yeni migration yok, fixture durduruldu. |
| TypeScript / ESLint | PASS / PASS. |
| Secretsiz production build | PASS. |

Yarış testleri: aynı döneme çift tahakkuk, aşırı eşzamanlı maaş ödeme, aynı avansın çift mahsubu, aynı iş parasından çift harcama, harcama–iade yarışı ve çift masraf ödemesi. Her yarışta bir başarı ve bir ret doğrulandı. Aynı payload/request/intent ikinci hareket oluşturmaz; farklı payload çatışır. Havuz scope temizliği ve DB/Next restart sonrası kalıcılık geçti.

Yeni tablolar FORCE RLS kullanır; runtime non-super/non-bypass, yeni executor NOLOGIN ve runtime onun üyesi değil. Doğrudan DML reddedilir. API ve SQL üzerinde DENY, tenant/firma/faaliyet sınırları, üyelik iptali, süresi dolmuş step-up ve hassas maaş okuması kontrol edildi. Güvenli tamamı sunulamayan genel fon/toplamlar 403 ile kapanır; eksik toplam sıfır gösterilmez. Finansal veri tarayıcı depolarına yazılmaz. Mevcut auth/MFA çekirdeği değiştirilmedi.

Tam OWN/legacy STAFF ve her audit/arama/PDF/Excel yüzeyi matrisi **NOT_RUN / açık**. İnsan kullanıcı kabulü, canlı Neon, canlı trafik ve üretim yük testi **NOT_RUN**. Otomatik yerel kabul bunların yerine geçmez.

## Performans ve görünüm

Sentetik başlangıç / müşteri düzenleme GET / firma bootstrap bütçeleri **1 / 1 / 1**. Açılışta HR prefetch yok. Gerçek yerel handler ölçümleri (ms):

| Senaryo | n | Ortalama | Medyan | Min | Maks | p95 |
|---|---|---|---|---|---|---|
| db02 | 10 | 374.14 | 367.07 | 318.27 | 440.28 | 440.28 |
| db02fresh | 10 | 261.49 | 277.70 | 205.06 | 296.04 | 296.04 |

Her satır 10 gerçek çağrıdır; HTTP ağı/Neon/üretim ölçümü değildir. İlk fixture ölçümü tekrar girişte yenilendi. SQL sorgu sayısı **NOT_MEASURED**. Eski ölçümlerle kontrollü süre karşılaştırması yapılmadı; hızlanma yüzdesi verilmez. Büyük veri hacmi ve PERF02 açık.

Gerçek Chrome: 1366×768, 1920×1080, 2560×1440, 390×844; açık/koyu ve 16px/%100–20px/%150. Sayfa/menü taşması ve hydration hatası görülmedi. Tablolar kontrollü yatay kaydırılır. Görsel incelemede düzeltilenler: yanlış “Müşteriler” üst başlığı, eski “altyapı bağlı değil” metni, referansların uzattığı satırlar. [Masaüstü](reports/screenshots/hr-ledger01/finance-1366.png), [mobil](reports/screenshots/hr-ledger01/finance-390.png). Klavye sekmeleri ve onay odağı kontrol edildi; tam WCAG/insan kullanılabilirlik kabulü yapılmadı.

## Başarısız denemeler, ortam ve Effect

İlk geliştirme koşularındaki SQL yetki/DDL sırası, hesap benzersizliği ve TOTP çözümleme hataları düzeltildi; son temiz PostgreSQL kabulü geçti. Tarayıcı etiket/restart sorunları ve C:–D: webpack yol hatası giderildi. Karışık Vitest bağımlılık koşusunda 9 dosya başarısızdı; aynı D: runner kullanılarak giderildi. Paralel Vitest/Next sırasında gerçek **JavaScript heap allocation** ve Next worker hatası oluştu; kendi test Next süreci durduruldu. Son koşular sırayla ve regresyon tek worker ile geçti. Başarısız loglar korundu; bunlar PASS sayılmadı.

Başlangıç C: boş alanı **1.697.398.784 bayt**; süreçte **0 bayt** gözlendi, fakat gerçek ENOSPC exception kaydedilmedi. Yalnız bu görevin kullanılmayan temp/cache/cluster verileri sahiplik ve süreç kontrolünden sonra temizlendi. Önceki 10 fixture silinmedi. Yeni test alanı D: üzerinde oluşturuldu; mevcut paketlerin 54.711 dosya / 1.105.609.161 bayt kopyası alındı, paket kurulmadı. Son boş alan C: **524779520**, D: **11541278720 bayt**. C: alanı hâlâ sınırlı. EPERM sandbox/çocuk süreç kısıtı ayrı kaydedildi; Avast kaynaklı olduğu kanıtlanmadı. Avast ayarı/istisnası değiştirilmedi.

**SEC02-A.1 BLOCKED kalır.** Kurulu Effect 3.20.0; resmî advisory <=3.22.0 için Moderate ReDoS, düzeltme 3.22.1 bildiriyor. Prisma 7.10.1'in mevcut bağımlılık hattında Effect 3.20.0 görüldü; doğrulanmış uyumlu geçiş bulunmadı. Override/audit fix/major sürüm işlemi yapılmadı. [Effect advisory](https://github.com/Effect-TS/effect/security/advisories/GHSA-7589-6fvf-x4pw), [Prisma 7.10.1](https://github.com/prisma/orm/releases/tag/7.10.1).

## Teslimat ve kalan işler

Değişiklikler: M019/Prisma modelleri; HR kontrat ve izin kataloğu; HR servis/handler; mevcut finans okuma entegrasyonları; personel finans paneli, personel/gider ekranı, üst başlık ve people.css; yerel kabul/test araçları ve iki yeni test dosyası. Tam dosya listesi, kaynak/kopya hash'leri, kontroller ve ölçümler teknik rapor ve VALIDATION/PERFORMANCE JSON içindedir. İlgisiz mevcut çalışma ağacı değişiklikleri kapsam dışıdır; package.json/lock ve backup/closer dosyaları bu görevde değiştirilmedi.

ROADMAP güncellendi; AGENTS.md içindeki kalıcı REP01 standardı uygulandı. Bu görevin teknik/PG/Chrome/tekrar giriş/ölçüm sonuçları burada birleştirildi; eski raporlar silinmedi. Önceki envanterdeki 131 Markdown/JSON raporunun SHA-256 değerleri değişmedi. İlk DB02 tekrarında ortak ekran görüntüsü yolları yeniden üretildi; son HR kabulü için ayrı görüntü dizini kullanıldı.

Kalanlar: dönem bazında ayrı ödenen/mahsup dökümü ve tam dönem iş akışı; ayrıntılı HR dışa aktarım/PDF/XLSX; geniş OWN ve hassas yüzey matrisi; WorkOrder/stok/demirbaş aktarımı; büyük hacim ve insan kabulü. FIN01–FIN12 kalan kapsamı, RPT01–03, DOC02/08/09, FX01, USR01, UI kullanıcı kabulü, PERF02, P03/P06–P11, BCK01 ve canlı dağıtım açık kalır.

Neon ücretsiz paketinde kalındı. Canlı rol/parola/credential, Neon bağlantısı, R2 backup/restore, closer/V4, Firebase, ücretli kaynak, deploy, commit veya push işlemi yapılmadı. Yerel test için yalnız sentetik fixture kimlikleri kullanıldı. Canlı kullanım öncesi açık güvenlik bulgusu ve HR güvenlik matrisi, migration incelemesi, gerçek kullanıcı kabulü ve ayrı dağıtım onayı gerekir.

Kullanıcıdan şu an terminal/credential işlemi beklenmiyor. Önerilen sonraki adım: **HR dönem özeti ve yetki matrisi açıklarını kapatma**; WorkOrder aktarımı daha sonraki bağımsız kapsamdır. **Sonraki göreve başlanmadı; kullanıcı onayı beklenecek.**
