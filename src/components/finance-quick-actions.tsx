"use client";
import type { FinanceEntry } from "@/lib/cloud/finance-ui";
import { Button } from "./ui/button";
export function FinanceQuickActions({
  actions,
  open,
}: {
  actions: string[];
  open: (entry: FinanceEntry) => void;
}) {
  const has = (...permissions: string[]) =>
    permissions.every((p) => actions.includes(p));
  if (!has("finance.accounts")) return null;
  return (
    <div className="finance-quick-actions" aria-label="Hızlı finans işlemleri">
      <Button
        className="finance-collect"
        disabled={!has("finance.collect")}
        onClick={() => open({ view: "collect", compose: true })}
      >
        + Tahsilat Al
      </Button>
      <Button
        className="finance-pay"
        disabled={!has("finance.pay", "finance.payables")}
        onClick={() => open({ view: "pay", compose: true })}
      >
        + Ödeme Yap
      </Button>
      <Button
        className="finance-expense"
        disabled={!has("finance.approve", "finance.payables")}
        onClick={() => open({ view: "expenses" })}
      >
        + Gider Ekle
      </Button>
    </div>
  );
}
