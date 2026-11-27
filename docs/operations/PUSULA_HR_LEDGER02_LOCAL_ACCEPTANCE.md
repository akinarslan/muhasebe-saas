# HR-LEDGER02 yerel kabul sınırı

M020 yalnız işaretli disposable PostgreSQL 18.6 / `pusula_r2_db02` içindir. SQL içindeki onay, M019 checksum ve 19 migration geçmişi kapıları canlı kullanım için kaldırılmadı. Canlı Neon dağıtımı ayrı inceleme gerektirir.

`scripts/testing/validate-hr-ledger.mjs prepare --hr-ledger02` doğrulanmış D: çalışma alanını yeniden kullanır. Kaynak `.env` dosyaları veya gerçek servis ortamı aktarılmaz. `tsc`, `lint`, `test`, `build` modları ayrı ve sıralı çalıştırılır. Build bir worker ve 1536 MB V8 heap ile sınırlıdır. Sistem TEMP, pagefile veya antivirüs ayarı değiştirilmez.

`scripts/testing/run-hr-acceptance.mjs acceptance02 --hr02-browser --legacy-browser` iki PostgreSQL kurulum yolunu, önceki DB02/HR tarayıcı akışlarını ve ilk senaryoda yeni HR02 akışlarını çalıştırır. `--smoke` yalnız ilk senaryoyu çalıştırır; tam iki senaryo kabulü yerine geçmez. `regression02` önceki 108 PostgreSQL kontrolünü ayrı kanıta yazar. `reentry02 --hr02-browser` durdurulmuş aynı M020 kaynağıyla geliştirme tekrar girişidir; temiz migration kabulü değildir.

İşaretçi, gerçek klasör, loopback hedef, database adı, sürüm ve checksum doğrulanır. PostgreSQL finally bloğunda durdurulur. Test kimlikleri ve TOTP sırları yalnız süreç belleğindedir. R2 ismi geçmiş yerel test altyapısından gelir; Cloudflare R2, backup, restore veya closer çağrılmaz.

`reentry02 --hr02-browser --hr02-browser-smoke` yalnız tarayıcı hata ayıklaması içindir. Gerçek parola/TOTP ve iki gerçek izin profili kullanır; kapsamlı rapor/güvenlik matrisini çalıştırmaz. Sonuç ayrı BROWSER_SMOKE dosyasına SMOKE_PASS olarak yazılır; temiz migration veya tam tekrar giriş kabulü yerine geçmez. Bu bayrak acceptance02 için reddedilir.

## Finans ve erişim sözleşmesi

- Bakiye otoritesi mevcut canonical posting defteridir. Yeni bakiye tablosu yoktur.
- Tarih filtreleri akımları sınırlar; açılış/satır/kapanış bakiyesi önceki geçerli hareketleri içerir. Hesap sınıfları ayrı tutulur. Seçilmeyen sınıf sıfır olarak sunulmaz.
- Birleşik maaş hazırlığı açık avans bilgisi de içerdiğinden payroll ve advance görüntüleme izni ister. Yalnız maaş için hesap sınıfı seçilmiş ekstre kullanılabilir.
- OWN, `Employee.createdById` sahipliğidir; AuthUser ile Employee kimlik eşitliği değildir. Ortak fonda görünmeyen personel hareketleri varsa fonla işlem kapalıdır. Tam yetkili izole fon pozitif senaryosu ayrıca sınanır.
- Fon bütünlüğü tam canonical hareketlerden doğrulanır. Yeni NOLOGIN/NOBYPASS rapor rolü yalnız SELECT yetkilidir; runtime bu role üye olamaz. Global tam-kapsam kontrolü yalnız SQL statement initplan'ında değerlendirilir; kullanıcılar arası cache değildir. İlgili her DENY, OWN dahil, kısa yolu kapatır.
- PDF/XLSX/CSV güncel oturum, üyelik, kapsam, özel rapor/export izni ve step-up ile sunucuda üretilir. Ortak hassas cache veya public çıktı URL'si yoktur. İndirilmiş dosya uzaktan geri alınamaz.
- Excel'in 15 anlamlı basamak sınırında kuruş kaybı oluşacak değerler sessiz yuvarlanmaz; XLSX açık hata ile reddedilir.

Geçmiş departman ataması mevcut modellerde tutulmadığından departman kırılımı güncel personel kartına göredir. Otomatik kıst maaş, otomatik ödeme, yasal bordro ve HR11 maliyet aktarımı bu kapsamda yoktur.
