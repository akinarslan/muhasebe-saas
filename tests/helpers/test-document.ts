import {
  initialPricingCatalog,
  updateMaterialCost,
  pricingSnapshot,
} from "../../src/lib/pricing";
import {
  snapshotDocument,
  snapshotCost,
} from "../../src/lib/document-adapters";
export function sampleDocument() {
  const catalog = updateMaterialCost(
    initialPricingCatalog(),
    "mat-folyo",
    "folyo-152",
    5,
    { id: "synthetic", name: "Sentetik kullanıcı" },
  );
  const snapshot = pricingSnapshot(
    {
      materials: [
        {
          id: "use1",
          materialId: "mat-folyo",
          variantId: "folyo-152",
          widthCm: 135,
          heightCm: 200,
          quantity: 2,
          left: 2,
          right: 2,
          top: 2,
          bottom: 2,
          reusableM2: 0,
        },
      ],
      expenses: [
        {
          id: "labor",
          typeId: "labor",
          name: "SECRET-COST İşçilik",
          unit: "saat",
          quantity: 1,
          usdAmount: 10,
        },
      ],
      method: "margin",
      targetPercent: 30,
      manualNetUsd: null,
      vat: 20,
    },
    catalog,
    {
      source: "manual",
      value: 50,
      publishedAt: "2026-11-26",
      fetchedAt: "2026-11-26T12:00:00Z",
      authorizedBy: "Sentetik demo",
      reason: "Sadece sentetik test; gerçek kur değil",
    },
    "Sentetik kullanıcı",
  );
  const customer = {
    name: "Sentetik Teklif Müşterisi",
    contact: "Örnek İlgili",
    address: "Sentetik adres · İstanbul",
    phone: "",
    email: "ornek@example.invalid",
    taxOffice: "Sentetik",
    taxId: "0000000000",
  };
  const document = snapshotDocument(
    snapshot,
    {
      name: "Sentetik Baskı ve Yazılım",
      activity: "Reklam ve yazılım hizmetleri",
    },
    customer,
    "SENTETIK-TEKLIF",
  );
  document.lines[0].description = "Şeffaf folyo baskı · İğne, çığ, ölçü, ürün";
  return { snapshot, document, internal: snapshotCost(snapshot), customer };
}
