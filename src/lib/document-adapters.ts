import Decimal from "decimal.js";
import type { CostSnapshot } from "./pricing-types";
import type {
  DocumentBase,
  DocumentParty,
  InternalCost,
} from "./document-types";
import type { SaleLine } from "./types";
import { lineAmounts } from "./finance";
const decimal = (n: Decimal.Value, places = 2) =>
  new Decimal(n).toDecimalPlaces(places, Decimal.ROUND_HALF_UP).toFixed(places);
export function snapshotDocument(
  snapshot: CostSnapshot,
  company: DocumentParty,
  customer: DocumentParty,
  reference = "TASLAK",
): DocumentBase {
  const net = decimal(
      new Decimal(snapshot.chosenNetUsd).mul(snapshot.rate.value),
    ),
    vat = decimal(new Decimal(net).mul(snapshot.input.vat).div(100));
  const first = snapshot.materials[0]?.use,
    quantity = first?.quantity ?? 1;
  return {
    reference,
    number: "TASLAK",
    date: snapshot.createdAt.slice(0, 10),
    revision: 0,
    demo: true,
    draft: true,
    company,
    customer,
    lines: [
      {
        description: "Ürün / hizmet",
        quantity: String(quantity),
        unit: "adet",
        width: String(first?.widthCm ?? 0),
        height: String(first?.heightCm ?? 0),
        unitPrice: decimal(new Decimal(net).div(quantity || 1), 6),
        discount: "0",
        net,
        vat,
        total: decimal(new Decimal(net).plus(vat)),
      },
    ],
    totals: {
      net,
      discount: "0.00",
      vat,
      total: decimal(new Decimal(net).plus(vat)),
      paid: null,
      remaining: null,
      currency: "TRY",
    },
    notes: "",
    paymentTerms: "",
    validUntil: "",
    deliveryOn: "",
    status: "Demo teklif taslağı",
    warnings: [
      "Yasal fatura değildir. Ödeme bilgisi doğrulanamadı.",
      "Demo belge; kesinleşmiş belge numarası yok.",
    ],
  };
}
export function snapshotCost(s: CostSnapshot): InternalCost {
  return {
    rows: [
      ...s.materials.map((m) => ({
        description: `${m.materialName} / ${m.variantName} · Fire ${m.wasteM2.toFixed(4)} m²`,
        quantity: String(m.consumedUnits),
        unitPrice: String(m.unitCostUsd),
        cost: decimal(m.costUsd, 6),
        currency: "USD",
      })),
      ...s.expenses.map((e) => ({
        description: e.name,
        quantity: String(e.quantity),
        unitPrice: String(e.usdAmount),
        cost: decimal(new Decimal(e.quantity).mul(e.usdAmount), 6),
        currency: "USD",
      })),
    ],
    totalCost: decimal(s.totalCostUsd, 6),
    salesNet: decimal(s.chosenNetUsd, 6),
    estimatedProfit: decimal(
      new Decimal(s.chosenNetUsd).minus(s.totalCostUsd),
      6,
    ),
    rate: String(s.rate.value),
    calculatedAt: s.createdAt,
    targetPercent: String(s.targetPercent),
  };
}
// Reuses the existing sale calculation; this is a presentation adapter, not a new ledger.
export function saleDocument(
  lines: SaleLine[],
  company: DocumentParty,
  customer: DocumentParty,
  date: string,
  currency: string,
  reference = "TASLAK",
): DocumentBase {
  const output = lines.map((l) => {
    const a = lineAmounts(l);
    return {
      description: l.description || "Ürün / hizmet",
      quantity: String(l.quantity),
      unit: "adet",
      width: String(l.width),
      height: String(l.height),
      unitPrice: decimal(new Decimal(a.net).div(l.quantity || 1), 6),
      discount: String(l.discount),
      net: decimal(a.net),
      vat: decimal(a.tax),
      total: decimal(a.total),
    };
  });
  const sum = (key: "net" | "vat" | "total") =>
    decimal(output.reduce((s, l) => s.plus(l[key]), new Decimal(0)));
  const discounts = decimal(
    lines.reduce(
      (sum, l) =>
        sum.plus(
          new Decimal(lineAmounts({ ...l, discount: 0 }).net).minus(
            lineAmounts(l).net,
          ),
        ),
      new Decimal(0),
    ),
  );
  return {
    reference,
    number: "TASLAK",
    date,
    revision: 0,
    demo: true,
    draft: true,
    company,
    customer,
    lines: output,
    totals: {
      net: sum("net"),
      discount: discounts,
      vat: sum("vat"),
      total: sum("total"),
      paid: null,
      remaining: null,
      currency,
    },
    notes: "",
    paymentTerms: "",
    validUntil: "",
    deliveryOn: "",
    status: "Demo satış / sipariş taslağı",
    warnings: [
      "Yasal fatura değildir. Ödeme planı tahsilat değildir; ödeme bilgisi doğrulanamadı.",
      "Satır netleri indirim sonrasıdır; indirim satırda yüzde olarak gösterilir.",
    ],
  };
}
