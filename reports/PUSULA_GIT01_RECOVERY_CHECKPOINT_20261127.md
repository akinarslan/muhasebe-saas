# PUSULA — GIT01 / HR-LEDGER02 kurtarma ara kaydı

27.11.2026. Bu ara kayıt nihai kabul veya push kanıtı değildir.

## Kurtarma

Kesinti notu, AGENTS/ROADMAP/LAST_REPORT, staged/unstaged farklar, migration kaynakları, test araçları ve yerel fixture kayıtları incelendi. Eski raporlar arşivlenerek korundu. M001–M019 checksum değerleri 19/19 değişmedi. M018–M020 LF biçimindedir. Eski geliştirme fixture'ındaki M020 checksum'u güncel adayla farklıdır; migration geçmişi değiştirilmedi veya resolve/reset yapılmadı. Fixture temiz açıldı ve kapandı; crash recovery hatası görülmedi. Temiz migration kabulü ayrı işaretli disposable PostgreSQL 18.6 / loopback hedeflerde yeniden çalıştırılıyor.

Kaynakta kesinti nedeniyle bozuk olduğu kanıtlanan dosya bulunmadı. TypeScript, lint ve build güncel kaynakta geçti. Büyük işlemler sıralı çalıştırıldı; tam node_modules kopyası oluşturulmadı. C:/D: başlangıç boş alanı yaklaşık 22,1/7,6 GB idi; ölçümler `.data/hr-ledger02/resources-current.json` içinde yenileniyor. Avast, pagefile, sistem TEMP veya canlı servis ayarları değiştirilmedi.

## Bu kurtarmadaki düzeltmeler

- Geçersiz boş belge referansları nedeniyle güvenlik testinin şema katmanında 400 dönmesi giderildi; test artık geçerli gider sözleşmesi kullanıyor.
- Tekrar girişlerde firma düzeyindeki belge benzersizliğine takılan sentetik referanslar koşunun activity kimliğiyle ayrıldı.
- Yerel HR fixture'ına gerçek `scripts/auth/setup-authorization.ts` kurulumundaki sınırlı AuditEvent SELECT/INSERT grant'i eklendi. FORCE RLS ve immutable audit trigger korunuyor; canlı grant uygulanmadı.
- Dışa aktarım izin açıklaması PDF/XLSX/CSV kapsamını yansıtıyor.
- GIT01 kalıcı kuralı AGENTS.md ve ROADMAP.md içine eklendi. Yerel credential paket dizini ve hassas dosya türleri .gitignore ile dışlandı.

## Güvenlik yaması ve doğrulama

Prisma 7.10.1 korunarak Effect 3.22.1 dar override ile sabitlendi. İlk kurulumda yalnız Effect paketi değişti. D: runner'daki 2.715 Effect dosyası kaynakla eşleştirildi. Sonrasında origin/main üzerinde zaten bulunan js-yaml 4.3.2 ve tip paketi 4.0.9 korunarak teslimat birleştirmesi hazırlandı. Lifecycle scriptleri çalıştırılmadı.

TypeScript PASS; ESLint PASS; offline Prisma generate PASS; secretsiz Next.js production build PASS. Tek worker regresyonu **53 dosya / 396 test PASS**. Advisory'nin 5.000 karakterlik saldırı girdisini ayrı worker'da sınayan yeni Effect regresyonu PASS. Production audit ve tüm bağımlılıkları içeren audit **0 bulgu**. Bunlar yerel uyumluluk kanıtıdır; upstream Prisma'nın bu override için resmî onay verdiği iddia edilmez. [Effect advisory](https://github.com/Effect-TS/effect/security/advisories/GHSA-7589-6fvf-x4pw).

Önceki başarısız koşular gizlenmedi: eski fixture checksum farkı; FUND_ORACLE_400; tekrar giriş belge çakışması; fixture AuditEvent grant eksikliği. Sonuncusu iki temiz yolda da görüldü ve fixture kaynağında düzeltildi. Bu başarısız koşular nihai PASS sayılmaz.

## Devam eden kabul

`node scripts/testing/run-hr-acceptance.mjs acceptance02 --hr02-browser` son kaynak ve yamalı bağımlılıkla iki temiz migration yolunu çalıştırıyor. Bu komutun bitiş kaydı görülmeden PostgreSQL veya HR02 Chrome tamamlandı denemez. Önceki güncel DB02 ve HR-LEDGER01 Chrome kontrolleri ayrı HR02 ad alanındaki raporlarda PASS; son HR02 akışı ve tekrar giriş/legacy SQL regresyonu ayrıca tamamlanacak. Auth rate limitleri korunuyor; gerçek TOTP profilleri gerektiğinde Retry-After bekliyor.

## GitHub teslimat durumu

Depo https://github.com/akinarslan/muhasebe-saas; origin doğrulandı. Kaynak branch `feat/pusula-v030-neon-cloud`; HEAD `a487d0b`. Hedef `main`; gözlenen uzak SHA `bee8c0c8464fa18f59d0d5e6f5671a779aa08ee8`. Geçmişler 16 uzak / 60 yerel ayrı commit içeriyor. İzole `.data/git01/delivery` worktree'si `delivery/git01-20261127` branch'iyle origin/main üzerinden oluşturuldu. Henüz merge, yeni commit veya push yapılmadı; stage boş.

Uzak tek workflow yalnız workflow_dispatch ile çalışır; push tetikleyicisi ve deployment kaydı görülmedi. Kullanıcı harici otomatik deployment olmadığını açıkça doğruladı. Workflow dispatch, canlı migration, credential değişikliği veya R2/backup/restore işlemi yapılmadı. Yönetim kapsamındaki tüm webhook entegrasyonlarının listelendiği iddia edilmez.

Credential paket dizininde sır kalıbına uyan dosyalar bulundu; değerleri raporlanmadı ve dizin aktarım dışında bırakıldı. Heuristik taramada kalan eşleşmeler test/fixture kaynak dosyalarıdır; teslimat adayları ayrıca gözden geçirilecek. .env, .data, PostgreSQL cluster'ları, node_modules, .next, hassas loglar ve incelenmemiş operasyon dosyaları teslimata alınmayacak. Tam dosya envanteri `PUSULA_GIT01_RECOVERY_INVENTORY_20261127.json` içindedir.

HR-LEDGER02 ve GIT01 tamamlanmadan sonraki ürün geliştirmesine başlanmayacak. Canlı kabul ve insan kullanıcı kabulü bu yerel kontrollerle kapanmış sayılmaz.
