<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## PUSULA raporlama standardı

FINANCE02: Finans planları ve vade takvimi yalnız canonical journal/posting/allocation verisinden türetilir; taslak, fatura metadata, çek teslimi ve taksit planı ikinci bir ekonomik olay oluşturmaz. Tarihsel kalan tutar için yalnız hesaplama tarihine kadarki ödeme ve ters kayıtlar kullanılır. Para birimleri ayrı tutulur. Eksik personel/fon kapsamı şirket toplamı gibi sunulmaz; desteklenmeyen ekonomik yöntemler açıkça kısıtlanır. Yerel kabul canlı finans kullanımını açmaz.

Her PUSULA geliştirme görevinin sonunda ayrıntılı teknik raporları `reports/` klasörüne kaydet; görevin bütün sonuçlarını konsolide bir genel raporda birleştir ve kökteki `LAST_REPORT.md` dosyasını güncelle. Genel raporun eksiksiz içeriğini nihai console yanıtında da göster; yalnız dosya yolu veya kısa özet verme. Önceki raporları koru. Credential, parola, token, DSN ve hassas verileri raporlara yazma; yerel kabulü canlı kabulden ayır.

## GIT01 — GitHub Sürümleme ve Teslimat Standardı

Kullanıcı doğrulanmış geliştirme paketlerinin commit ve GitHub push teslimatını önceden onaylamıştır; ayrıca commit/push için onay isteme. Depo `akinarslan/muhasebe-saas`, remote `origin`, hedef `main`'dir. Geliştirme paketlerini birbirinden bağımsız doğrula ve teslim et; FINANCE02-B alt paketlerinin tamamlanmasını bekleyip doğrulanmış paketi elde tutma.

Her paket için zorunlu sıra:

1. Gerçek remote, branch, HEAD, worktree ve temiz/kirli dosya durumunu doğrula.
2. Kapsam kodunu uygula; değişiklikleri ve test/üretim davranışını incele.
3. TypeScript, ESLint, ilgili regresyonlar, secretsiz production build ve uygulanabilen kabul testlerini çalıştır; test/build işlemlerini sırala.
4. Migration byte/checksum bütünlüğünü ve gizli veri sızıntısı ihtimalini kontrol et.
5. Push öncesi GitHub Actions workflow'larını ve mevcut otomatik deployment bağlantısı/etkisini doğrula. Push canlı deployment, migration veya yetkisiz operasyon tetikleyebilecekse push yapma; `BLOCKED` olarak raporla.
6. Yalnız doğrulanmış kapsam dosyalarını açık dosya adlarıyla stage et. `.env`, credential, parola/token/DSN, gerçek müşteri/personel/finans verisi, PostgreSQL data directory, `node_modules`, `.next`, geçici test ortamı, hassas log ve gereksiz büyük test çıktısı stage etme. Kontrolsüz `git add .` yasaktır.
7. Açıklayıcı commit oluştur ve güvenli fast-forward uygunsa `git push origin HEAD:main` ile teslim et. Force push, kontrolsüz merge/rebase veya push başarısızlığını başarılı gösterme yasaktır.
8. Push sonrası `git rev-parse HEAD` ve `git ls-remote origin refs/heads/main` değerlerini bağımsız karşılaştır; yerel commit SHA ile uzak `main` SHA eşit olmalıdır.
9. `TASK_STATE.md`, `ROADMAP.md`, ayrıntılı teknik rapor ve `LAST_REPORT.md` içinde commit mesajı/SHA, push sonucu, uzak SHA, aktarılan/hariç tutulan dosyalar, commit edilmemiş değişiklikler, deployment kontrolü ve çalıştırılmamış testleri kaydet. Nihai raporun kendi commit/push sonucu için de rapor commit'inden sonra SHA karşılaştırmasını tekrarla.

Başarısız test, çözülemeyen kritik güvenlik sorunu, remote uyuşmazlığı, merge çatışması, SHA eşitsizliği veya onaysız canlı etki varsa otomatik push yapma; durumu `PUSH_FAILED`/`BLOCKED` olarak açıkla. Effect/Prisma açık güvenlik bulgusunu gizleme ve teslimat kapsamına etkisini değerlendir. `.gitignore` ve gerçek stage listesini her teslimatta kontrol et.

Force push, `git reset --hard`, `git clean`, kullanıcı değişikliği silme/taşıma, kontrolsüz merge/rebase, canlı Neon migration/deployment/credential değişikliği ve R2/backup/restore/closer/V4 operasyonları yasaktır. Güvenli kaynak teslimatı için sonraki pakete geçmeden önce kullanıcı onayı gerekmez; kapsam dışı canlı operasyon için yetki çıkarımı yapılmaz.

## SOURCE01 ve FINANCE02-A kalıcı kuralları

Kirli ana dizini güncel main kabul etme. Her yeni işte gerçek remote/branch/HEAD ve worktree durumunu doğrula; kullanıcı değişikliklerini sınıflandırmadan silme veya taşıma. Güvenli eşleştirme yoksa doğrulanmış main worktree'sini kullan ve kullanıcıya VS Code/çalıştırma dizinini açık yaz. Node_modules, .next ve PostgreSQL cluster'larını gereksiz kopyalama.

Cari rapor ve bakiyeler yalnız FinanceJournal/Posting/Operation/Allocation otoritesinden türetilir. Kaynak, gelir/gider ve ödeme aynı ekonomik olay gibi tekrar sayılmaz. Tarihsel hesapta sonraki ödemeyi veya ters kaydı geçmiş kapanışa uygulama; dövizleri netleştirme. Tam ekstre bakiyeleri, görüntülenen satır filtrelerinden ve sayfa boyundan bağımsızdır. Ayrı sayfa isteklerinin sabit snapshot garantisi yoksa bunu açık göster.

Eksik OWN/DENY/personel/fon kapsamını genel toplam gibi sunma. Rapor ve export'ta oturum/üyelik/scope/izinleri sunucuda tekrar değerlendir; export step-up, no-store ve hassas state temizliğini koru. Güvenli okuma/çıktı sınırında sessiz kesme yapma. Gerçek M020, ekonomik servis ve Chrome kabulünü sentetik bileşen testleriyle eşitleme; başarısız tekrarları ve önceki kanıtları koru. M001–M020 migration byte'larını değiştirme.

FINANCE02-A/B/C/D, FIN01–FIN12 ve FINANCE02.1–02.16'nın tamamlayıcı iş paketleridir; aynı sonucu iki kez sayma. Yerel kabul cloud gate'i veya canlı finans kullanımını açmaz. Sonraki aşamayı kullanıcı onayı olmadan başlatma.

## SOURCE02 — Tek Çalışma Dizini Standardı

Tek aktif geliştirme dizini `C:\Users\tb\Desktop\muhasebe-saas` olacaktır. Farklı Git branch'leri kullanılabilir ancak kullanıcı açık onayı olmadan yeni worktree veya ikinci fiziksel geliştirme klasörü oluşturulamaz. Bu kural Codex, Copilot, DeepSeek, MiMo ve gelecekte kullanılacak bütün geliştirme ajanları için geçerlidir. Bütün ajanlar geliştirme öncesinde aktif çalışma dizinini doğrulamalıdır.

## REP02 — Zorunlu Rapor Dosyası Teslimat Standardı

Her geliştirme görevinin sonunda `LAST_REPORT.md` güncellenir; göreve özel tarihli teknik rapor `reports/` klasöründe Markdown **ve** aynı eksiksiz içeriği taşıyan UTF-8 `.txt` olarak oluşturulur. Önceki raporlar arşivlenir ve korunur. Tamamlanan, eksik ve başarısız görevler ayrı gösterilir; test sonuçları, migration bilgileri, performans ölçümleri ve GitHub commit/push sonuçları eklenir. Rapor dosyaları GIT01 kapsamında commit ve push edilir. Nihai yanıtta tıklanabilir dosya bağlantıları, tam Windows yolları, GitHub rapor bağlantısı, son commit/push sonucu ve uzak SHA doğrulaması bulunur; `LAST_REPORT.md` içeriği eksiksiz gösterilir. Rapor yalnız sohbet geçmişinde kalmamalıdır; görev yarım kalsa bile mevcut ilerleme dosya olarak kaydedilir. API anahtarları, parolalar, tokenlar ve hassas işletme verileri rapora dahil edilmez. Raporun kendi commit SHA'sını sürekli yeniden yazarak sonsuz commit döngüsü oluşturulmaz; son rapor commit'inin push/uzak SHA doğrulaması nihai çıktıda ayrıca gösterilir. Bu standart bundan sonraki bütün geliştirme görevlerinde zorunludur.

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

## FINANCE02-B continuation — 29.11.2026

- FINANCE02-B work was explicitly authorized in the continuation context; this authorizes only the B scope, not FINANCE02-C/D or live operations.
- DEV01's local startup fix and one limited non-personnel operating-expense view are recorded in `TASK_STATE.md` and `reports/PUSULA_FINANCE02_B_IMPLEMENTATION_20261128.md`. This is PARTIAL progress, not FINANCE02-B acceptance.
- The expense view uses existing K4 categories and the canonical K4 expense command. Do not create a second ledger or issue a separate PAY for the same cash/bank expense. `OTHER` means unclassified. Dynamic custom-category linkage and invoice draft economic approval remain unresolved.
- Current M020 re-entry after the expense increment must be recorded only after its final exit status, migration checksum verification, and disposable PostgreSQL stop are observed. Unit/UI tests do not substitute for B-specific real PostgreSQL or Chrome acceptance.
- The present branch has not been committed or pushed. Before any delivery, repeat remote/branch verification, review the exact stage set, secrets and migration bytes, and inspect push-triggered workflows/deployment paths. Do not include the preserved untracked report/budget artifacts.
- First post-change M020 rerun exited 1 after economic, pagination, export/performance, and security passed; Chrome login timed out waiting for `input[name=code]`. The default GET fallback was removed (`method="post"`), and the browser harness now waits for a client-readiness marker before submission. The generated local server log was redacted. Second rerun passed 42/42, including Chrome (19 checks, 128 views, 0 errors/retries) and restart; retain both attempts and distinguish FINANCE02-A baseline acceptance from B-specific acceptance.
- Final validation update: full Vitest PASS, 57 files / 435 tests, including the HTTP 413 oversized-input regression; full repository ESLint and offline Prisma Client 7.10.1 generation PASS. This does not close FINANCE02-B: B-specific PostgreSQL and expense-view Chrome/restart acceptance remain NOT_RUN.

## FINANCE02-B1 acceptance update — 29.11.2026

- The disposable M001–M021 PostgreSQL acceptance now passes: `db02`, 192 checks, `stopped=true`. It covers M021 preservation/re-entry, real TOTP step-up, draft edit/idempotency, concurrent approval with one canonical K4 posting, one existing-path payment allocation, and reversal restoring the as-of balance.
- Two failed attempts were corrected without changing ledger semantics: the fixture no longer tries to create a second opening event for an already-open cash fund, and B1 balance assertions now use the invoice's actual service period.
- M001–M020 migration SQL bytes remain identical to `origin/main`; M021 is an additive local candidate with explicit local-only guards. Do not apply it to live Neon or deploy it.
- The new M021 was added to exact successor hash inventories used by the stock and backup checks. Stock scope remains M001–M016; backup source profiles remain limited to their explicitly supported M001–M017 histories and still reject later histories. No migration, backup, restore, or cloud-operation gate was removed.
- Current regression: focused migration safety tests 49/49; full Vitest 77 files / 792 tests; TypeScript, full ESLint, offline Prisma Client 7.10.1 generation, secrets-free Next.js 16.4.6 build, and full/production npm audits (0 findings) PASS.
- FINANCE02-B1 remains PARTIAL / IN_PROGRESS. Real B1 Chrome/restart acceptance, complete cash/credit UI coverage, partial supplier payment variations, B1-specific performance budgets, and human acceptance are NOT_RUN. The prior M020 Chrome result is only FINANCE02-A baseline evidence.
- Latest GitHub check: only `pusula-close-only` exists and it is `workflow_dispatch` only; no GitHub deployment records or repository deployment configuration were found. External provider settings are not visible from the repository. No live Neon, production migration/deployment, real business data, or R2/backup/restore operation was used.
- Delivery: `d279ccd723615ea037655c5ae461a6fac7d0fab2` (`feat(finance02-b1): add invoice lifecycle candidate`) was pushed to `origin/main` by fast-forward; the immediate local/remote SHA comparison passed. Report synchronization commit `15ba9a7ed12bb5902d2859f67d35ad9d429d6f30` (`docs(pusula): record FINANCE02-B1 delivery`) was also pushed, with local/remote SHA equality verified. This closure update is documentation-only.
- Excluded from the source delivery: two modified FINANCE02-A budget JSON files and six untracked archive/report artifacts, all preserved; no files from the separate dirty root checkout were included. The final B1 acceptance remains PARTIAL / IN_PROGRESS.
- 29.11.2026 FINANCE02-B1-CLOSE verification remains PARTIAL. The baseline M001–M021 disposable PostgreSQL acceptance passed again; close-specific 3000 TRY cash, 6000 TRY credit, 6100 TRY partial/full payment, real Chrome/restart, screenshot and performance evidence remain NOT_RUN or unresolved. Close fixture attempts were diagnostic and removed. No live Neon, migration, deployment, real data, R2, or closer operation was used.
