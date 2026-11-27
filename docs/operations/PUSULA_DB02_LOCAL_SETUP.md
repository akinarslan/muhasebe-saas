# DB02 yerel kabul

Bu komutlar canlı Neon, R2 veya gerçek işletme verisi için kullanılmaz. Ön koşul mevcut paketler ve `.data/tools/postgresql18-fixture-server/bin` altındaki PostgreSQL 18.6 araçlarıdır. Yeni kurulum veya indirme yapmazlar.

```powershell
npm run db:generate:offline
node scripts/testing/validate-db02.mjs prepare
npm run db:people:acceptance -- --browser
node --require ./scripts/testing/local-network-only.cjs --import tsx scripts/db/verify-people-reentry.ts --approve-local-fixture
node scripts/testing/validate-db02.mjs test
node scripts/testing/validate-db02.mjs tsc
node scripts/testing/validate-db02.mjs lint
node scripts/testing/validate-db02.mjs build
```

Kabul yeni UUID dizinlerinde iki ayrı loopback cluster oluşturur; boş DB zinciri ile M017 yükseltmesini doğrular. Gerçek Better Auth oturumları ve bellek içindeki sentetik test bilgileri kullanılır. Tarayıcı testi yalnız kendi Next.js/Chrome süreçlerini açar ve kapatır. Clusterlar `finally` içinde durdurulur; veri ve kanıtlar inceleme için korunur. Uygulamaya giriş atlama eklenmez.

Varsayılan `db:local:setup -- <target.json>` M017 davranışını korur. Çalışan ve doğrulanmış **DB02 fixture** için M018 açıkça seçilir:

```powershell
npm run db:local:setup -- <target.json> --people
```

CLI uzak bağlantı URL'si almaz; marker dizini, host/port, veritabanı, minimum migration rolü ve gerçek data directory kimliğini kontrol eder. Başarısız veya checksum'u farklı geçmişte durur; `migrate resolve` kullanmaz. Duran fixture üzerinde CLI'yi doğrudan çalıştırmak sunucuyu başlatmaz. `verify-people-reentry.ts` yalnız son kabulün durdurulmuş fixture'ını kendisi başlatır, CLI tekrarını ve veri hash'lerini doğrular, sonra tekrar durdurur. Önceden çalışan fixture'a müdahale etmez.

Üretim build'i `.env` içermeyen ayrı kopyada doğrudan Next.js CLI ile yapılır. Standart `npm run build` içindeki ortam yükleyen generate adımı bu güvenli kabul yerine kullanılmaz. Test/build çocuklarına provider credential'ları geçirilmez; dış ağ engellenir. Demo ekranı tasarım önizlemesi olarak kalır. Canlı HR ve muhasebe kapıları kapalıdır; canlı migration/deploy ve insan kullanıcı kabulü ayrı onay gerektirir.
