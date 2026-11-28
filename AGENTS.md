<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## PUSULA raporlama standardı

FINANCE02: Finans planları ve vade takvimi yalnız canonical journal/posting/allocation verisinden türetilir; taslak, fatura metadata, çek teslimi ve taksit planı ikinci bir ekonomik olay oluşturmaz. Tarihsel kalan tutar için yalnız hesaplama tarihine kadarki ödeme ve ters kayıtlar kullanılır. Para birimleri ayrı tutulur. Eksik personel/fon kapsamı şirket toplamı gibi sunulmaz; desteklenmeyen ekonomik yöntemler açıkça kısıtlanır. Yerel kabul canlı finans kullanımını açmaz.

Her PUSULA geliştirme görevinin sonunda ayrıntılı teknik raporları `reports/` klasörüne kaydet; görevin bütün sonuçlarını konsolide bir genel raporda birleştir ve kökteki `LAST_REPORT.md` dosyasını güncelle. Genel raporun eksiksiz içeriğini nihai console yanıtında da göster; yalnız dosya yolu veya kısa özet verme. Önceki raporları koru. Credential, parola, token, DSN ve hassas verileri raporlara yazma; yerel kabulü canlı kabulden ayır.

## GIT01 — GitHub Sürümleme ve Teslimat Standardı

Kullanıcı doğrulanmış geliştirmelerin düzenli commit ve push teslimatını onaylamıştır. Depo: https://github.com/akinarslan/muhasebe-saas; remote: origin; hedef: main. Her işlemden önce gerçek remote ve branch durumunu doğrula. Önceki commit/push yasakları aşağıdaki koşulları karşılayan kaynak teslimatları için kaldırılmıştır; ayrıca kullanıcı onayı bekleme.

Her geliştirme sonunda değişiklikleri incele; TypeScript, ESLint, secretsiz build ve ilgili regresyonları doğrula; güvenlik/veri sızıntısı kontrolü yap; ROADMAP.md ve LAST_REPORT.md dosyalarını güncelle. Yalnız doğrulanmış kapsam dosyalarını açık adlarıyla stage et, açıklayıcı commit oluştur, origin/main hedefine güvenli push yap ve yerel/uzak SHA eşitliğini doğrula. Kontrolsüz `git add .` kullanma.

.env, credential, parola/token/bağlantı sırrı, gerçek müşteri/personel/finans verisi, PostgreSQL data directory, node_modules, .next, geçici test ortamı, hassas log ve büyük gereksiz test dosyalarını aktarma. .gitignore ile stage içeriğini kontrol et.

Push öncesinde GitHub Actions ve otomatik deployment bağlantılarını incele. Push canlı deployment, migration veya yetkisiz operasyon tetikliyorsa durdur ve raporla. Başarısız test, çözülemeyen kritik güvenlik sorunu, remote uyuşmazlığı veya merge çatışması varsa otomatik push yapma. Effect/Prisma açık güvenlik bulgusunu gizleme; teslimat kapsamına etkisini değerlendir.

Force push, git reset --hard, kullanıcı değişikliği silme, kontrolsüz merge/rebase, canlı Neon migration/deployment/credential değişikliği ve R2/backup/restore operasyonları yasaktır.

Genel raporda depo, branch, commit mesajı/SHA, push sonucu, uzak branch doğrulaması, aktarılan/hariç tutulan dosyalar, commit edilmemiş kalan değişiklikler ve otomatik deployment kontrolünü belirt. Başarısız push'u başarılı sayma. Sonraki geliştirme görevine kullanıcı onayı olmadan başlama.

## SOURCE01 ve FINANCE02-A kalıcı kuralları

Kirli ana dizini güncel main kabul etme. Her yeni işte gerçek remote/branch/HEAD ve worktree durumunu doğrula; kullanıcı değişikliklerini sınıflandırmadan silme veya taşıma. Güvenli eşleştirme yoksa doğrulanmış main worktree'sini kullan ve kullanıcıya VS Code/çalıştırma dizinini açık yaz. Node_modules, .next ve PostgreSQL cluster'larını gereksiz kopyalama.

Cari rapor ve bakiyeler yalnız FinanceJournal/Posting/Operation/Allocation otoritesinden türetilir. Kaynak, gelir/gider ve ödeme aynı ekonomik olay gibi tekrar sayılmaz. Tarihsel hesapta sonraki ödemeyi veya ters kaydı geçmiş kapanışa uygulama; dövizleri netleştirme. Tam ekstre bakiyeleri, görüntülenen satır filtrelerinden ve sayfa boyundan bağımsızdır. Ayrı sayfa isteklerinin sabit snapshot garantisi yoksa bunu açık göster.

Eksik OWN/DENY/personel/fon kapsamını genel toplam gibi sunma. Rapor ve export'ta oturum/üyelik/scope/izinleri sunucuda tekrar değerlendir; export step-up, no-store ve hassas state temizliğini koru. Güvenli okuma/çıktı sınırında sessiz kesme yapma. Gerçek M020, ekonomik servis ve Chrome kabulünü sentetik bileşen testleriyle eşitleme; başarısız tekrarları ve önceki kanıtları koru. M001–M020 migration byte'larını değiştirme.

FINANCE02-A/B/C/D, FIN01–FIN12 ve FINANCE02.1–02.16'nın tamamlayıcı iş paketleridir; aynı sonucu iki kez sayma. Yerel kabul cloud gate'i veya canlı finans kullanımını açmaz. Sonraki aşamayı kullanıcı onayı olmadan başlatma.

## HANDOVER01 — Devir ve Sonraki Aşama Protokolü

Her geliştirme teslimatının sonunda `TASK_STATE.md` güncel tutulur. Bu dosya; aktif görev, worktree yolu, branch, başlangıç/bitiş SHA'sı, tamamlanan ve kalan kapsam, değişen dosyalar, test/kabul sonuçları ve önerilen sonraki adımı içerir. Devir alan ajan önce gerçek `git remote -v`, `git ls-remote origin refs/heads/main`, `git status`, `git rev-parse HEAD` ve worktree durumunu doğrular; önceki rapor ve kanıtları silmez veya yeniden adlandırmaz.

Devirde kaynak kabulü yalnız doğrulanmış worktree ve uzak `main` SHA'sına dayanır; kirli ana dizin veya eski `.data` kopyası kaynak sayılmaz. Yeni aşama (FINANCE02-B/C/D) kullanıcı açık onayı olmadan başlatılmaz. Devir raporunda en az şunlar bulunur: teslim edilen commit/SHA ve push sonucu, yerel/uzak SHA eşitliği, aktarılan ve hariç tutulan dosyalar, commit edilmemiş kalan değişiklikler, bilinen sınırlamalar (ör. PDF export süresi, pg8 eşzamanlılık uyarısı, canlı/human kabul NOT_RUN), migration byte bütünlüğü ve otomatik deployment tetikleyici kontrolü. Yerel kabul canlı finans, üretim performansı veya PUSULA'nın bütünüyle tamamlandığı anlamına gelmez; bu ayrım devir metninde açıkça korunur.

## HANDOVER03 — FINANCE02-A güncel kabul kaydı (28.11.2026)

- Doğrulanmış çalışma dizini `.data/finance02`, branch `feat/finance02-a-20261128`; devralma öncesi HEAD `6cafbdef593e802efb3f62bbc0cad5c6767d038e` ve `origin/main` eşitti. Kirli ana checkout `feat/pusula-v030-neon-cloud` ayrı bırakıldı; `.data/finance02` bağımlılık junction'ı dışında kopya oluşturulmadı.
- FINANCE02-A.0–A.12 sonuç ve kanıtları `TASK_STATE.md`, `ROADMAP.md`, `LAST_REPORT.md` ve `reports/PUSULA_FINANCE02_A_IMPLEMENTATION_20261128.md` içinde ayrıdır. Kod teslimatı 6cafbde'de mevcuttur; güncel tekrar kabulü geçmiş test loglarına değil, bu devir çalıştırmalarına dayanır.
- Güncel yerel M020 reentry: 42/42 kontrol PASS, M001–M020 checksum eşleşmesi, test sonunda PostgreSQL durduruldu. Gerçek Chrome: 19 işlevsel kontrol, 128 responsive görünüm, 0 hata/0 retry; PostgreSQL ve Next restart kalıcılığı PASS.
- Güncel TypeScript, ESLint, 57 dosya/427 test, offline Prisma generate, secretsiz Next production build ve tam/production npm audit PASS; iki audit'te de bulgu 0. `tests/document-system.test.ts` 413 regresyonu geçti. GET bütçeleri açılış/refresh/şirket değişimi için 1/1/1.
- Güncel loopback sentetik performans production ölçümü değildir; PDF aralığı ve pg8 `client.query()` deprecation uyarısı raporda korunur. Canlı Neon, deployment, gerçek işletme verisi, R2/backup/restore ve insan/WCAG kabulü çalıştırılmaz.
- `TASK_STATE.md` bu worktree'deki kalan değişiklikleri ve son commit/push SHA doğrulamasını izler. FINANCE02-B/C/D kullanıcı onayı olmadan başlatılmaz.
