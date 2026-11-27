import "server-only";
import type { Tx } from "../catalog";
import { AccessError } from "@/server/authorization/context";
import { employeeCashHistory } from "./employee-reads";

// Until FINANCE01-C adds payroll-specific permissions, new detailed AP/summary
// screens fail closed when scoped personnel records could be included.
export async function requireNonPersonnelScope(tx: Tx) {
  const rows = await tx.$queryRaw<
    { found: boolean }[]
  >`SELECT EXISTS(SELECT 1 FROM "FinanceExpense" WHERE category='STAFF') found`;
  if (rows[0]?.found)
    throw new AccessError(403, "PERSONNEL_FINANCE_REVIEW_REQUIRED");
}

export async function financeHistory(
  tx: Tx,
  kind: "COLLECT" | "PAY",
  from: string,
  through: string,
) {
  if (kind === "PAY") await requireNonPersonnelScope(tx);
  const rows = await tx.$queryRaw<
    {
      id: string;
      journalId: string;
      bookedOn: string;
      kind: string;
      amount: string;
      method: string | null;
      reason: string;
      reference: string;
      party: string | null;
      accountId: string;
      sourceJournalId: string | null;
      fund: string;
      reversesId: string | null;
      reversalId: string | null;
    }[]
  >`
    SELECT o.id,o."journalId",o."bookedOn"::text "bookedOn",o.kind,o.amount::text amount,
      o.method,o.reason,o."externalRef" reference,coalesce(c.name,s.name) party,
      o."accountId",o."sourceJournalId",f.label fund,o."reversesId",r.id "reversalId"
    FROM "FinanceOperation" o
    LEFT JOIN "FinanceOperation" original ON original.id=o."reversesId"
    LEFT JOIN "FinanceOperation" r ON r."reversesId"=o.id AND r."bookedOn"<=${through}::date
    JOIN "FinanceAccount" a ON a.id=o."accountId"
    JOIN "FinanceAccount" f ON f.id=o."fundAccountId"
    LEFT JOIN "Customer" c ON c.id=a."customerId" AND c."tenantId"=a."tenantId" AND c."legalEntityId"=a."legalEntityId"
    LEFT JOIN "Supplier" s ON s.id=a."supplierId" AND s."tenantId"=a."tenantId" AND s."legalEntityId"=a."legalEntityId"
    WHERE o."bookedOn" BETWEEN ${from}::date AND ${through}::date
      AND (coalesce(original.kind,o.kind)=${kind}
        OR (${kind}='PAY' AND coalesce(original.kind,o.kind)='EXPENSE'))
    ORDER BY o."bookedOn" DESC,o."createdAt" DESC,o.id DESC LIMIT 201`;
  const personnel=await employeeCashHistory(tx,from,through,kind);
  if(!personnel.length)return {items:rows.slice(0,200),limited:rows.length>200};
  const combined=[...rows,...personnel].sort((a,b)=>b.bookedOn.localeCompare(a.bookedOn)||b.id.localeCompare(a.id));
  return { items: combined.slice(0, 200), limited: combined.length > 200 };
}

export async function cashActivity(tx: Tx, from: string, through: string) {
  const rows = await tx.$queryRaw<{ cashIn: string; cashOut: string }[]>`
    SELECT coalesce(sum(p.debit),0)::text "cashIn",coalesce(sum(p.credit),0)::text "cashOut"
    FROM "FinancePosting" p JOIN "FinanceJournal" j ON j.id=p."journalId"
    JOIN "FinanceAccount" a ON a.id=p."accountId"
    WHERE a.kind IN ('CASH','BANK') AND j."bookedOn" BETWEEN ${from}::date AND ${through}::date
    AND NOT EXISTS(SELECT 1 FROM "FinanceOperation" o LEFT JOIN "FinanceOperation" original ON original.id=o."reversesId"
      WHERE o."journalId"=j.id AND coalesce(original.kind,o.kind)='OPEN')`;
  return rows[0];
}
