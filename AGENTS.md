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
