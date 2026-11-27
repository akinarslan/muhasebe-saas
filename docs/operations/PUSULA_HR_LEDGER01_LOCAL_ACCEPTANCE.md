# HR-LEDGER01 — yalnız izole yerel kabul

Bu belge canlı etkinleştirme onayı değildir. `ACCOUNTING_CLOUD_REVIEW_REQUIRED` ve `PEOPLE_CLOUD_REVIEW_REQUIRED` korunur. Yeni M019 sadece PostgreSQL 18.6, `pusula_r2_db02`, kabul edilmiş 18 migration geçmişi ve yerel inceleme bayrağıyla uygulanabilir. Neon'a uygulanmamalıdır.

## Çalışma alanı

`.data/hr-ledger01/local-workspace.json` ve seçilmiş D: dizinindeki `hr-ledger01-workspace.json` aynı olmalıdır. Kaynak kökü, görev amacı, namespace ve gerçek yol doğrulanır. Fixture ve Next/TEMP çıktıları bu işaretli alana gider. Başka çalışma alanı veya mevcut sunucuya otomatik geçilmez.

Windows'ta C: kaynak bağımlılıklarına D: üzerinden junction kullanmak Next webpack başlangıç yollarını bozdu. `scripts/testing/copy-hr-dependencies.mjs` mevcut kurulu paketleri yeni D: dependencies dizinine kopyalar; paket kurmaz, sürüm çözmez, kaynak node_modules'u değiştirmez. Bir kez çalıştırılır; mevcut hedefi ezmez. `prepare` sadece bu görevin junction'ını doğrulanmış D: kopyasına yönlendirir.

## Sıralı doğrulama

Komutları proje kökünden, aynı anda yalnız bir ağır kontrol çalışacak şekilde yürütün:

```powershell
node scripts/db/generate-offline.mjs
node scripts/testing/validate-hr-ledger.mjs prepare
node scripts/testing/validate-hr-ledger.mjs tsc
node scripts/testing/validate-hr-ledger.mjs lint
node scripts/testing/validate-hr-ledger.mjs test
node scripts/testing/run-hr-acceptance.mjs regression
node scripts/testing/run-hr-acceptance.mjs acceptance
node scripts/testing/run-hr-acceptance.mjs reentry
node scripts/testing/validate-hr-ledger.mjs build
```

Regresyon tek Vitest worker'ı kullanır. Build için kurulu Next sürümünün CPU varsayılanını tek worker'a indiren yalnız yerel `CIRCLE_NODE_TOTAL=2` ve 1536 MB V8 heap sınırı aktarılır. Ürün `next.config.ts` dosyası değiştirilmez. Build ve tarayıcı derlemesini paralel çalıştırmayın. Disk ve sistem commit belleği yetersizse yeni ağır koşu başlatmayın. `reentry`, durdurulmuş kabul fixture'ının 19 kaynak checksum'ını doğrular; migration çalıştırmadan yeni sentetik ekonomik ve Chrome akışını yürütür, sonra sunucuyu durdurur.

## Güvenlik ve kanıt

- `.env` kopyalanmaz; test çocuklarına gerçek servis ortam değişkenleri aktarılmaz. Node ağ ön yükleyicisi ve Chrome route kontrolü dış ağı engeller.
- Gerçek Better Auth, MFA/TOTP ve step-up yalnız sentetik hesaplar ve disposable PostgreSQL üzerinde kullanılır. Parolalar ve oturum cookie'leri rapora yazılmaz.
- `regression`: M017 için dört fixture yolunda 108 eski kontrol. `acceptance`: M017→M018→M019 ve M018→M019 yolları, DB02 servisleri, HR ekonomik servisleri; Chrome ilk senaryoda çalışır.
- Koşular gerçek `_prisma_migrations` checksum'larını, 14 mevcut tabloyu, runtime/executor katalog bayraklarını ve ekonomik mutabakatı doğrular. Her fixture `finally` içinde durdurulur.
- Sonuçlar HR adını taşıyan JSON dosyalarına yazılır. Ortam hatalı denemelerin logları `.data/hr-ledger01/` altında ayrıca korunur. DB02 yeniden kabulünün ekran görüntüleri ayrı `reports/screenshots/hr-ledger01-db02/` dizinindedir.
- `check-hr-candidate.ts` yalnız geliştirme teşhis aracıdır; SQL patch veya debug kurulumu canonical Prisma migration kabulü yerine geçmez. Son kabul temiz fixture üzerinden yapılır.

## Geri dönüş

Canlı kurulum yapılmadığı için canlı rollback yoktur. Mevcut ilgisiz çalışma ağacını reset/clean yapmayın. Yerel kaynak değişiklikleri dosya bazında gözden geçirilir. Kalıcı ekonomik kayıtlar fiziksel silinmez; uygun domain ters kaydı, bağımlılık kontrolü ve audit kullanılır. Kabul fixture'ları kanıt olarak durdurulmuş halde korunur. Kaynakları silme veya eski migration'ları düzeltme talimatı verilmez.

WorkOrder/stok/demirbaş aktarımları, yasal bordro, SGK/vergi ve HR PDF/XLSX bu kabul komutlarıyla etkinleşmez. Canlı migration, rol/credential işlemi, backup/restore, closer/V4, deploy, commit ve push bu iş akışında yoktur.
