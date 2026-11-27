# PUSULA — HR-LEDGER02 / GIT01 teknik sonuç raporu

27.11.2026. Kaynak kabulü: PASS — LOCAL ONLY. Canlı kabul değildir.

## Kapsam ve durum

| Görev | Sonuç |
|---|---|
| HR-LEDGER02.1 — Ayrıntılı dönem özeti | STABLE — yerel |
| HR-LEDGER02.2 — Dönem iş akışı ve toplu hazırlık | STABLE — yerel |
| HR-LEDGER02.3 — Tarihsel bakiye ve ekstre | STABLE — yerel |
| HR-LEDGER02.4 — Aylık/yıllık rapor | STABLE — yerel |
| HR-LEDGER02.5 — Gerçek PDF | STABLE — yerel |
| HR-LEDGER02.6 — Gerçek XLSX | STABLE — yerel |
| HR-LEDGER02.7 — OWN ve özel izin matrisi | STABLE — yerel |
| HR-LEDGER02.8 — Legacy STAFF güvenliği | STABLE — yerel |
| HR-LEDGER02.9 — Dolaylı sızıntı kontrolleri | STABLE — yerel |
| HR-LEDGER02.10 — PostgreSQL/Chrome/regresyon | STABLE — yerel |

HR04 ve HR10'un dönem/ekstre/rapor yerel kapsamı, HR12'nin bu görevdeki izin/sızıntı matrisi kabul edildi. Yasal bordro veya bütün uygulamanın güvenlik sertifikasyonu iddiası yoktur.

## Muhasebe ve raporlama

- Bakiye otoritesi mevcut FinanceJournal/Posting/Operation/Allocation/FundMovement defteridir; ikinci bakiye tablosu eklenmedi. EmployeeFinanceAccount/Event önceki domain modelleridir. M020 yalnız Event.earningClass sınıflaması ve rapor/güvenlik yardımcılarını ekler.
- Dönem özeti temel maaş, prim, fazla mesai, ikramiye, diğer ek kazanç, yukarı/aşağı düzeltme, gerçek ödeme, ters ödeme, avans mahsubu, kalan borç ve vade/durum ayrımını gösterir. Hazırlık GET ile çalışır; ekonomik komutlar ayrı inceleme/onay ve gerçek step-up ister. Toplu hazırlık kayıt veya otomatik ödeme oluşturmaz.
- Tarihsel ekstre açılış/hareket/kapanış hesaplarını ayrı hesap sınıflarıyla korur. Seçilen tarih akımlarını ve gerçek bakiye kapsamını birbirine karıştırmaz. Eksik yetkili sınıf sıfır gösterilmez. Aylık/yıllık rapor ve güncel departman kırılımı aynı snapshot'tan üretilir.
- periods, statement, annual ve download sunucu yolları güncel üyelik/izin/scope ile hesaplar. PDF gerçek Türkçe A4, gömülü font, tekrarlanan başlık ve sayfa numaraları içerir. XLSX gerçek ZIP/OOXML'dir; CRC, hücre/tutar mutabakatı ve formül enjeksiyonu kontrolleri vardır. Excel kesinlik sınırında kuruş kaybı yaratacak değerler reddedilir. CSV de sunucudan, aynı yetkili kapsamla üretilir.
- Tarihsel tarife/geçerlilik, işten ayrılma, dönem geçişi, gelecekteki ödeme, ters kayıt, kısmi avans, iş parası ve masraf senaryoları gerçek PostgreSQL ile doğrulandı.

## Kesinti kurtarma ve tamamlanan düzeltmeler

Başlangıçta son genel rapor HR-LEDGER01'i anlatırken daha yeni HR02 JSON'ları başarısız kabulü gösteriyordu. Kaynak, staged/unstaged diff, untracked envanter, schema, migration, test logları ve fixture işaretçileri incelendi. Eski fixture'da uygulanmış M020 checksum'u güncel adayla farklıydı; bu kayda müdahale edilmedi. Temiz fixture'lar kullanıldı. M001–M019 değiştirilmedi; M018–M020 LF byte biçimi korundu. İki temiz M020 kurulumunda 11 domain/ledger tablosunun mevcut verileri korundu; 20 gerçek Prisma migration kaydı ve idempotent kurulum doğrulandı.

Düzeltmeler: boş gider belge referanslarının testte 400 üretmesi; tekrar girişlerde sentetik belge benzersizliği çakışması; fixture'da gerçek setup-authorization ile aynı AuditEvent SELECT/INSERT grant'inin eksik olması; tedarikçi cari ekstre işareti beklentisi (50 borç−25 ödeme=pozitif 25 kalan borç, canonical posting ile ayrıca sınandı); uzun auth matrisi sonrası gerçek parola/TOTP step-up yenilemesi; rapor seçim alanlarının açık erişilebilir adları; avans mahsubu için sayfalı ve yetkili seçim; asenkron seçenekler yenilenirken dönem kaynağının korunması; Playwright response/download promise hatalarının birlikte yakalanması; Next restart'ında HMR ile çakışmayan yeni sayfa.

Avans seçicisi yalnız OFFSET açıldığında çalışır, önceki dönemleri içerir, kapalı/ters/bilinmeyen bakiye seçimlerini engeller ve sayfalanır. Yeni test kaynak seçiminin asenkron yüklemede korunmasını, eski dönem avansını, kapalı/bilinmeyen seçenekleri ve otomatik POST olmamasını denetler. Sunucu limit/idempotency/çift mahsup kontrolleri korunur.

Bir Playwright bekleme promise'i süreç çıkışına neden olup fixture'ı açık bıraktı. Gerçek loopback hedef, database/version/data directory ve 20 checksum doğrulandıktan sonra yalnız bu fixture durduruldu; veri silinmedi. ABORT_RECOVERY kanıtı ayrı dosyadadır. Son tam koşular finally temizliğiyle durur. Bir ilk reentry çıktısı runner tarafından arşiv öncesi yenilendi; ilk okuma kaydı RECONSTRUCTED dosyasına açık provenance ile kaydedildi, orijinal byte hash'i iddia edilmedi. Diğer başarısız denemeler ayrı tarihsel JSON'larda korunur; PASS sayılmaz.

## Güvenlik kapsamı

On gerçek parola/TOTP profili; Master, genel muhasebe, personel yöneticisi, satış, üretim, OWN, export izni olmayan, explicit DENY, üyeliği pasif ve başka firma kapsamı. İşlem matrisi her senaryoda 22 operasyon/yüzey için ALLOW kanıtı, DENY, scope, revoke, gereken step-up ve master MFA retlerini birleştirir. Ek kazanç sınıfları ayrıca gerçek ekonomik senaryolarda sınanır. OWN, Employee.createdById sahipliğidir; AuthUser.id=Employee.id değildir. OWN okuma/üç export sınırları ve tam yetkili izole fonda gerçek tahakkuk/ödeme kabulü vardır.

Legacy STAFF gider, journal, posting, operation, fund movement, allocation, cari kısmi ödeme/ekstre, audit, arama/bootstrap ve tarih filtreleriyle dolaylı toplamlar denetlenir. Görünmeyen personel içeren ortak fonda küçük/büyük tutarlı yazma denemeleri aynı ret sözleşmesiyle kapanır; tam yetkili gerçek overdraft atomik reddedilir. Genel toplam güvenle sunulamıyorsa 403 döner; eksik toplam sıfırlaştırılmaz.

Yeni rapor executor NOLOGIN/NOBYPASS/NOSUPER/SELECT-only'dir; runtime üyesi değildir, geçici migrator membership kalmaz. HR domain doğrudan DML reddedilir. Audit append yetkisi yalnız fixture'da mevcut gerçek kurulumla eşlenmiştir. RLS/FORCE RLS, auth/MFA çekirdeği ve güvenlik kapıları zayıflatılmadı. HTTP session/MFA sunucu sorumluluğudur; SQL'in HTTP MFA uyguladığı iddia edilmez.

## Effect / Prisma

Prisma/client/adapter 7.10.1 korunarak Effect 3.20.0 yerine global, exact 3.22.1 override uygulandı. İlk yamada yalnız Effect lock entry'si değişti; 2.715 D: runner dosyası eşleşti. Daha sonra main'deki js-yaml 4.3.2 ve tip 4.0.9 korunarak birleşme hazırlandı. Lifecycle hook, audit fix, Prisma geri dönüşü veya major yükseltme yapılmadı. Advisory saldırı girdisi ayrı worker ile regresyona alındı. Güncel production ve tam audit 0 bulgudur; önceki audit aynı sorunu üç high bağımlılık kaydıyla saymıştı, upstream advisory Moderate olarak yayımlar. Bu kontrollü override için yerel generate/build/test/migration uyumu kanıtlandı; upstream'in resmî override onayı veya canlı uyum iddiası yoktur. [Effect advisory](https://github.com/Effect-TS/effect/security/advisories/GHSA-7589-6fvf-x4pw).

## Son doğrulama

| Kontrol | Sonuç |
|---|---|
| TypeScript / ESLint | PASS / PASS |
| Offline Prisma generate | PASS; Prisma 7.10.1, canlı bağlantı yok |
| Secretsiz production build | PASS; Next.js 16.4.6, tek worker |
| Güvenli regresyon | 53 dosya / 397 test PASS; 0 başarısız |
| Temiz PostgreSQL | db02: 191 kontrol kaydı (153 farklı etiket), 20 migration, PASS, stopped=true; db02fresh: 166 kontrol kaydı (128 farklı etiket), 20 migration, PASS, stopped=true |
| Önceki M017 regresyonu | 4 fixture / 108 kontrol PASS; tamamı durduruldu |
| Aynı M020 fixture tekrar girişi | 62 kontrol PASS; migration geçmişi değişmedi, fixture durduruldu |
| HR02 gerçek Chrome | 25 kontrol / 16 görünüm PASS; pageerror/hydration hatası yok |
| Önceki DB02 / HR01 Chrome | 14 / 9 kontrol, ayrı ayrı 16 görünüm PASS |
| Canonical M001–M019 | 19/19 checksum değişmedi |
| Production / tüm bağımlılık audit | 0 / 0 bulgu |

Kontrol grupları yollar arasında tekrar eder; toplamlar benzersiz test olarak toplanmaz. 229 kaynak/asset/config dosyası D: test kopyasıyla hash eşleşmiştir. Kaynak ağaç SHA-256: 3156b6c4e62f0d633e8da28e9f1126bb4502e871f14fa7b4cc8457c095a5d220. Lock SHA-256: 9cdcf2471e462af8e1fd9f535f7e4e8490f20e9ded0ba50605e6ea807f13fd4b.

## Performans

| Fixture | Rapor/format | n | Ortalama ms | Medyan ms | p95 ms | Ortalama driver çağrısı |
|---|---|---|---|---|---|---|
| db02 | periods/json | 10 | 154.85 | 151.24 | 188.07 | 25.0 |
| db02 | periods/pdf | 10 | 1417.70 | 1390.25 | 1649.76 | 30.0 |
| db02 | periods/xlsx | 10 | 177.95 | 182.92 | 202.42 | 30.0 |
| db02 | statement/json | 10 | 159.16 | 163.04 | 176.79 | 25.0 |
| db02 | statement/pdf | 10 | 1291.17 | 1260.65 | 1588.80 | 30.0 |
| db02 | statement/xlsx | 10 | 196.24 | 202.41 | 217.02 | 30.0 |
| db02 | annual/json | 10 | 179.26 | 184.40 | 232.60 | 25.0 |
| db02 | annual/pdf | 10 | 2282.43 | 2316.09 | 2778.61 | 30.0 |
| db02 | annual/xlsx | 10 | 193.39 | 195.05 | 230.30 | 30.0 |
| db02fresh | periods/json | 10 | 182.63 | 187.06 | 204.60 | 25.0 |
| db02fresh | periods/pdf | 10 | 1382.85 | 1403.33 | 1609.37 | 30.0 |
| db02fresh | periods/xlsx | 10 | 171.06 | 173.34 | 202.39 | 30.0 |
| db02fresh | statement/json | 10 | 145.27 | 141.56 | 169.46 | 25.0 |
| db02fresh | statement/pdf | 10 | 1198.28 | 1174.02 | 1379.94 | 30.0 |
| db02fresh | statement/xlsx | 10 | 179.69 | 179.63 | 206.35 | 30.0 |
| db02fresh | annual/json | 10 | 165.25 | 162.23 | 192.58 | 25.0 |
| db02fresh | annual/pdf | 10 | 2531.20 | 2426.57 | 3108.95 | 30.0 |
| db02fresh | annual/xlsx | 10 | 214.20 | 216.02 | 235.12 | 30.0 |

Her rapor/format için 10 gerçek yerel handler örneği vardır. Driver sayısı pg Client.query çağrılarını, auth ve transaction kontrolünü içerir; stored function içindeki SQL sorgularını saymaz. HTTP hop, Neon/üretim, soğuk başlangıç ve büyük hacim ölçümü değildir. Heap/RSS farkı GC kontrolsüzdür ve peak allocation değildir. Kontrollü önce/sonra hızlanma yüzdesi verilmez. Sentetik başlangıç/müşteri düzenleme/bootstrap GET bütçeleri 1/1/1 korunur; açılışta HR prefetch yoktur.

## Chrome ve ortam

Gerçek Chrome ve gerçek auth/MFA; 1366×768, 1920×1080, 2560×1440, 390×844; açık/koyu; 16px/%100 ve 20px/%150. Beş ekonomik işlem 45.000 tahakkuk, 20.000 ödeme, 10.000 mahsup, 15.000 kalan borçla mutabıktır. PDF iframe, XLSX/CSV download, refresh, gerçek Next restart, revoke, export-DENY ve firma değişiminde hassas state temizliği geçti. Masaüstü/mobil ekranlar incelendi; kontrollü tablo kaydırması korunur.

Son kaynak kabulü sonrası ölçüm (2026-11-27T19:22:25.345Z): C: 21895516160 bayt, D: 6704459776 bayt boş; RAM 2333155328/16911687680 bayt boş/toplam. Başlangıç C:/D: yaklaşık 22,1/7,6 GB, boş RAM yaklaşık 0,85 GB idi. Hiçbir disk 3 GB eşiğinin altına düşmedi. Test/build sıralı çalıştı; bu kurtarmada yeni tam node_modules kopyası yapılmadı. Yalnız Effect ve mevcut main YAML geliştirme bağımlılıkları D: runner'a eşitlendi. Sistem TEMP/pagefile/Avast ayarları değiştirilmedi.

PowerShell npm.ps1 policy engeli node npm-cli ile, audit TLS doğrulama engeli sistem CA deposuyla çözüldü; yürütme politikası/TLS kontrolü kapatılmadı. WMI bellek okuması reddedildi; Node os ölçümü kullanıldı.

## GitHub ve raporlar

Depo: https://github.com/akinarslan/muhasebe-saas. Remote origin, hedef main. Kaynak teslimat commit'i: 84664dbb9f559a806bd72eb7e94f3f2256029261. Commit mesajı: merge(pusula): deliver verified finance and personnel development to main. Push sonucu: PASS — fast-forward. Doğrulanan uzak main SHA: 84664dbb9f559a806bd72eb7e94f3f2256029261; teslimat worktree SHA ile eşleşti. Bu kayıt kaynak teslimatının doğrulamasıdır; raporun kendi commit SHA'sı final konsol teyidinde ayrıca verilir.

GIT01 AGENTS.md/ROADMAP.md içinde kalıcıdır. .gitignore yerel credential paketlerini ve hassas çıktıları dışlar; .gitattributes migration ve mevcut main workflow byte pinlerini korur. Uzak tek workflow yalnız workflow_dispatch; push trigger/deployment kaydı yok. Kullanıcı harici otomatik deployment olmadığını doğruladı. Tüm özel webhook yönetimi listelenmiş sayılmaz. Manual workflow dispatch yapılmadı.

Açık dosya manifesti GIT01 teslimat kaydında tutulur. Planlanan 183 kapsam dosyası ile 313 kalan dosya ayrı listelenmiştir; gerçek stage/commit sonucu teslimat kaydıyla kesinleşir. Credential dizinindeki sır kalıpları içerik yazdırılmadan saptandı ve dışlandı. Kalan tarama eşleşmeleri sentetik test kaynaklarıdır. Heuristik tarama tek başına sır yokluğunun ispatı değildir; açık stage incelemesi eklenir. Eski operasyon dosyaları, env, cluster'lar, node_modules, .next, loglar ve gereksiz büyük test çıktıları gönderilmez.

İnsan kullanıcı kabulü, tam WCAG denetimi, fiziksel yazdırma, Excel masaüstü uygulaması, büyük hacim/yük, soğuk başlangıç, canlı Neon/üretim trafik kabulü NOT_RUN. PDF byte/metin/çok sayfa ve sunucu mutabakatı doğrulandı; Chrome iframe açılışı sınandı. Headless gömülü PDF içeriğinin piksel okunurluğu insan kabulü yerine geçmez. Departman kırılımı güncel kartı kullanır; tarihsel departman ataması yoktur. Otomatik kıst maaş, otomatik ödeme, yasal bordro ve HR11 maliyet aktarımı bu kapsamda değildir.

HR11 WorkOrder/stok/demirbaş maliyet modeli ve aktarımı; FIN01–FIN12 kalan ürün/canlı kapsamları; RPT01–03; DOC02/08/09; FX01; USR01; UI insan kabulü; PERF02; P03/P06–P11; BCK01 ve canlı dağıtım açık kalır. Bu yerel kabul bunları kapatmaz. Sonraki geliştirme otomatik başlatılmadı.

Canlı Neon migration/rol/parola değişikliği, R2/backup/restore/closer/V4 işlemi, Firebase, ücretli kaynak veya deployment yapılmadı. Önceki raporlar korundu.

Teslimat sonrası doğrulama: birleşmiş main ağacında secretsiz production build PASS; mevcut manuel workflow için 2 dosyada 65 test PASS. 629 takipli dosya tarandı; gerçek env dosyası yok, .env.example sır alanları boş. Kaynak teslimatında 566 dosya main başlangıcından farklıdır; tam liste ve 316 korunmuş yerel dosya reports/PUSULA_GIT01_DELIVERY_MANIFEST_20261127.json dosyasındadır.

Git checkout checksum düzeltmesi: beş eski migration dosyasındaki tek CRLF dizisini Git text filtresi kaldırıyordu. Migration kuralı -text yapılarak kabul edilmiş kaynak byte'ları Git nesnelerine aynen kaydedildi. Çalışma kaynağı ve veritabanı geçmişi değiştirilmedi; M001–M019 checksum 19/19 korunuyor. Kanıt: reports/PUSULA_GIT01_CANONICAL_BYTES_20261127.json. Canlı checksum uyumluluğu sınanmadı.
