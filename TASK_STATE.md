# PUSULA TASK_STATE — FINANCE02-A

Son güncelleme: 28.11.2026

## Aktif görev

- Görev: FINANCE02-A — müşteri alacakları, tedarikçi borçları, tahsilat/ödeme geçmişi, cari hesap kartı, tarihsel sayfalı ekstre, PDF/XLSX/CSV export, yetkilendirme, gerçek M020 PostgreSQL ve gerçek Chrome/restart kabulü.
- Durum: Yerel kapsam STABLE; canlı/human/production kabulü NOT_RUN. FINANCE02 bütünü PARTIAL.
- Sonraki aşama: FINANCE02-B/C/D kullanıcı onayı olmadan başlatılmaz.

## Kaynak ve çalışma ortamı

- Depo: https://github.com/akinarslan/muhasebe-saas
- Remote: origin; hedef: main
- Worktree: `C:\Users\tb\Desktop\muhasebe-saas\.data\finance02`
- Branch: `feat/finance02-a-20261128`
- Başlangıç SHA: `07697c87f50abb8f1fcadf6f9e59b8723642b0f3` (origin/main ile eşit)
- Teslimat commit SHA: commit sonrası `LAST_REPORT.md` ve `git log` ile doğrulanır (bu dosya kendi commit SHA'sını içeremez).
- Kirli ana dizin `C:\Users\tb\Desktop\muhasebe-saas` kaynak kabul edilmedi; değişiklikleri silinmedi.

## Tamamlanan kapsam

- FIN02-A.1 Müşteri alacakları ve canonical satış kaynakları; segment/şehir/ilçe filtreleri, tarihsel kalan.
- FIN02-A.2 Tedarikçi/işletme borçları; DEBT/EXPENSE, tarihsel kalan, vade.
- FIN02-A.3 Tahsilat geçmişi; allocation, actor, operation, sunucu sayfalaması.
- FIN02-A.4 Ödeme geçmişi; allocation, actor, operation, sunucu sayfalaması.
- FIN02-A.5 Cari hesap kartı; açık/kapalı kaynak, geçmiş, ekstre ve belge referansı geçişi.
- FIN02-A.6 Tarihsel sayfalı ekstre; tam hesap bakiyesi filtre/sayfa boyundan bağımsız.
- FIN02-A.7 PDF/XLSX/CSV export; altı rapor türü, tüm izinli kapsam, sunucu yetkisi, step-up, no-store.
- FIN02-A.8 Yetkilendirme; OWN/DENY fail-closed, legacy STAFF ret, HR hassas kapsam reddi, revoke.
- FIN02-A.9 M020 PostgreSQL, gerçek Chrome, PostgreSQL/Next restart, performans ve regresyon kabulü.

## Kalan / açık kapsam

- FINANCE02-B/C/D iş paketleri (kullanıcı onayı gerekir).
- Fatura/gider ekonomik onayı, genel fon transferi, çek/senet/taksit, yeni POS/mail order, avans, çoklu borç allocation, tam şirket nakit tahmini.
- HR11, DOC02/08/09, USR01, RPT01–03, FX01, PERF02, GIT02, BCK01.
- Canlı Neon/R2/deployment, gerçek müşteri verisi, üretim performansı, insan/WCAG kabulü.

## Değişen dosyalar (bu worktree)

Uygulama/kütüphane:
- `src/app/app/page.tsx`
- `src/app/appearance.css`
- `src/components/cloud-desk.tsx`
- `src/components/customer-drawer.tsx`
- `src/components/finance-desk.tsx`
- `src/components/supplier-desk.tsx`
- `src/components/finance-report-panel.tsx` (yeni)
- `src/lib/employee-finance-report.ts`
- `src/lib/internal-finance-navigation.ts`
- `src/lib/finance-reports.ts` (yeni)
- `src/server/authorization/context.ts`
- `src/server/cloud/business/accounting/accounts.ts`
- `src/server/cloud/business/accounting/reporting.ts` (yeni)
- `src/server/documents/personnel-pdf.ts`
- `src/server/documents/personnel-xlsx.ts`

Test ve doğrulama:
- `tests/finance-workspace.test.tsx`
- `tests/finance-report-panel.test.tsx` (yeni)
- `tests/finance-reports.test.ts` (yeni)
- `scripts/db/verify-r2-local.ts`
- `scripts/db/verify-finance02-a.ts` (yeni)
- `scripts/db/verify-finance02-a-browser.ts` (yeni)
- `scripts/db/verify-finance02-a-reentry.ts` (yeni)
- `scripts/db/finance02-a-export-checks.ts` (yeni)
- `scripts/testing/validate-finance02-a.mjs` (yeni)

Dokümantasyon/kanıt:
- `AGENTS.md`, `ROADMAP.md`, `TASK_STATE.md`, `LAST_REPORT.md`
- `reports/PUSULA_FINANCE02_A_*` (implementation, reentry, browser, performance, service, GET budgets, validation)
- `reports/samples/finance02-a/` (21 gerçek PDF/XLSX/CSV)
- `reports/screenshots/finance02-a/` (17 seçilmiş görünüm)
- `reports/PUSULA_LAST_REPORT_BEFORE_FINANCE02_A_FINAL_20261128.md` (arşiv)

## Test ve kabul sonuçları

- `node scripts/testing/validate-finance02-a.mjs postgres-reentry`: PASS, 42/42 kontrol, `stopped=true`, gerçek M020.
- Gerçek Chrome: PASS, 19 işlevsel kontrol, 128 responsive görünüm, 0 hata, 0 yeniden deneme.
- Restart: PostgreSQL ve Next süreç restart sonrası kalıcılık PASS.
- Regresyon: 57 dosya / 427 test PASS.
- TypeScript: PASS. ESLint: PASS. Offline Prisma generate 7.10.1: PASS. Production build (Next 16.4.6 webpack): PASS.
- Dependency audit: tam 0, production 0 bulgu.
- Migration: 20 canonical migration byte düzeyinde değişmedi; `git diff 07697c8 -- prisma/migrations` boş.
- Performans: receivables ~2,0 sn, payables ~2,2 sn, statement ~2,0 sn, collections ~2,1 sn, payments ~2,3 sn, XLSX ~2,0 sn; whole-scope PDF ~30,5–32,7 sn. `internalStoredFunctionSql: NOT_MEASURED`; production değildir.

## Bilinen sınırlamalar

- Whole-scope PDF export süresi yüksek (~30,5–32,7 sn).
- pg8 eşzamanlı `client.query` deprecation uyarısı; pg9 yükseltmesi açık konu.
- `src/server/db/client.ts` pool `max: 3`; ağır sentetik yük altında geçici Prisma `P2028` 503 görülebilir. Kabul harness'ı sınırlı ve şeffaf yeniden deneme yapar; kalıcı hata yine FAIL'dir.
- Ayrı sayfa istekleri arasında sabit snapshot garantisi yoktur; UI/export bunu açıkça belirtir.
- Canlı Neon, deployment, R2, gerçek veri, üretim performansı, insan/WCAG kabulü NOT_RUN.

## Sonraki adım

1. Teslimat commit'ini ve origin/main push sonucunu doğrula; yerel/uzak SHA eşitliğini kontrol et.
2. Kullanıcı onayı verirse FINANCE02-B kapsamını ayrı worktree/branch ve ayrı kabul ile başlat.
3. Onay yoksa yeni geliştirme başlatma; açık kapıları ve sınırlamaları raporlamakla kal.
