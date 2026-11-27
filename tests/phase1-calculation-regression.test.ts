import { afterEach, expect, it, vi } from "vitest";
import {
  purchaseFx,
  purchaseLineMath,
  purchaseOrderTotal,
} from "../src/lib/cloud/purchase-pricing";

afterEach(() => vi.useRealTimers());

it("preserves dated FX normalization and Decimal purchase totals at the fixture date", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-19T12:00:00Z"));
  const fx = purchaseFx("TRY", "50", "2026-10-19", {
    source: "tcmb",
    value: 50,
    publishedAt: "2026-10-19",
    fetchedAt: "2026-10-19T10:00:00Z",
  });
  expect(fx.normalizedUsdUnitPrice).toBe("1.000000000");
  expect(purchaseLineMath("2", "1.52", fx.normalizedUsdUnitPrice)).toEqual({
    orderedBaseQty: "3.04",
    lineTotalUsd: "2.000000000",
  });
  expect(
    purchaseOrderTotal([
      { lineTotalUsd: "0.100000000" },
      { lineTotalUsd: "0.200000000" },
    ]).totalUsd,
  ).toBe("0.300000000");
});

it("still rejects the same FX fixture when its authoritative publication is stale", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-26T12:00:00Z"));
  expect(
    purchaseFx("TRY", "50", "2026-10-19", {
      source: "tcmb",
      value: 50,
      publishedAt: "2026-10-19",
      fetchedAt: "2026-10-19T10:00:00Z",
    }).normalizedUsdUnitPrice,
  ).toBeNull();
});
