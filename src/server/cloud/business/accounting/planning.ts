import "server-only";
import type { Tx } from "../catalog";
import type { PlanningQuery, PlanningReport } from "@/lib/finance-planning";
import { requireNonPersonnelScope } from "./ui-reads";
import { requireCompleteEmployeeFinanceScope } from "../employee-finance";

// Read-only projection. One source journal is one obligation; metadata and plans
// never add amounts. Settlement and reversal are evaluated at the requested date.
export async function financePlanning(
  tx: Tx,
  q: PlanningQuery,
): Promise<PlanningReport> {
  await requireCompleteEmployeeFinanceScope(tx);
  await requireNonPersonnelScope(tx);
  const [row] = await tx.$queryRaw<
    { result: Omit<PlanningReport, "asOf" | "from" | "through"> }[]
  >`
    WITH sources AS (
      SELECT j.id,j."bookedOn",j."dueOn",a.currency,
        CASE WHEN a.kind='CUSTOMER' THEN 'IN' ELSE 'OUT' END direction,
        coalesce(c.name,s.name,a.label) party,coalesce(o."externalRef",j."saleId"::text,j.id::text) reference,
        abs(sum(p.debit-p.credit)) gross,
        coalesce((SELECT sum(x.amount) FROM "FinanceAllocation" x
          JOIN "FinanceOperation" pay ON pay.id=x."operationId"
          WHERE x."sourceJournalId"=j.id AND pay."bookedOn"<=${q.asOf}::date),0) settled
      FROM "FinanceJournal" j JOIN "FinanceAccount" a ON a.id=j."accountId"
      JOIN "FinancePosting" p ON p."journalId"=j.id AND p."accountId"=a.id
      LEFT JOIN "FinanceOperation" o ON o."journalId"=j.id AND o."reversesId" IS NULL
      LEFT JOIN "Customer" c ON c.id=a."customerId" AND c."tenantId"=a."tenantId" AND c."legalEntityId"=a."legalEntityId"
      LEFT JOIN "Supplier" s ON s.id=a."supplierId" AND s."tenantId"=a."tenantId" AND s."legalEntityId"=a."legalEntityId"
      WHERE j."bookedOn"<=${q.asOf}::date AND j."reversesId" IS NULL
        AND NOT EXISTS(SELECT 1 FROM "FinanceJournal" r WHERE r."reversesId"=j.id AND r."bookedOn"<=${q.asOf}::date)
        AND ((a.kind='CUSTOMER' AND j."saleId" IS NOT NULL) OR (a.kind='SUPPLIER' AND o.kind IN ('DEBT','EXPENSE')))
      GROUP BY j.id,a.id,c.name,s.name,o."externalRef"
    ), obligations AS (
      SELECT *,gross-settled outstanding FROM sources WHERE gross-settled>0
    ), selected AS (
      SELECT * FROM obligations WHERE (${q.direction}='ALL' OR direction=${q.direction})
        AND ((${q.status}='UNDATED' AND "dueOn" IS NULL)
          OR (${q.status}='OVERDUE' AND "dueOn"<${q.asOf}::date)
          OR (${q.status}='DATED' AND "dueOn" BETWEEN ${q.from}::date AND ${q.through}::date)
          OR (${q.status}='ALL' AND ("dueOn" IS NULL OR "dueOn"<=${q.through}::date)))
    ), page AS (SELECT * FROM selected WHERE (${q.after}::uuid IS NULL OR id>${q.after}::uuid) ORDER BY id LIMIT 101),
    totals AS (
      SELECT currency,
        coalesce(sum(outstanding) FILTER(WHERE direction='IN' AND "dueOn" BETWEEN greatest(${q.from}::date,${q.asOf}::date) AND ${q.through}::date),0)::text incoming,
        coalesce(sum(outstanding) FILTER(WHERE direction='OUT' AND "dueOn" BETWEEN greatest(${q.from}::date,${q.asOf}::date) AND ${q.through}::date),0)::text outgoing,
        coalesce(sum(outstanding) FILTER(WHERE direction='IN' AND "dueOn"<${q.asOf}::date),0)::text "overdueIn",
        coalesce(sum(outstanding) FILTER(WHERE direction='OUT' AND "dueOn"<${q.asOf}::date),0)::text "overdueOut",
        coalesce(sum(outstanding) FILTER(WHERE direction='IN' AND "dueOn" IS NULL),0)::text "undatedIn",
        coalesce(sum(outstanding) FILTER(WHERE direction='OUT' AND "dueOn" IS NULL),0)::text "undatedOut"
      FROM obligations GROUP BY currency
    ), funds AS (
      SELECT a.id,a.label,a.currency,
        coalesce(sum(p.debit-p.credit) FILTER(WHERE j."bookedOn"<least(${q.from}::date,${q.asOf}::date)),0)::text opening,
        coalesce(sum(p.debit) FILTER(WHERE j."bookedOn" BETWEEN least(${q.from}::date,${q.asOf}::date) AND ${q.asOf}::date),0)::text "cashIn",
        coalesce(sum(p.credit) FILTER(WHERE j."bookedOn" BETWEEN least(${q.from}::date,${q.asOf}::date) AND ${q.asOf}::date),0)::text "cashOut",
        coalesce(sum(p.debit-p.credit) FILTER(WHERE j."bookedOn"<=${q.asOf}::date),0)::text closing
      FROM "FinanceAccount" a LEFT JOIN "FinancePosting" p ON p."accountId"=a.id
      LEFT JOIN "FinanceJournal" j ON j.id=p."journalId"
      WHERE a.kind IN ('CASH','BANK') GROUP BY a.id
    ) SELECT jsonb_build_object(
      'items',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'bookedOn',"bookedOn"::text,'dueOn',"dueOn"::text,'currency',currency,'direction',direction,'party',party,'reference',reference,'gross',gross::text,'settled',settled::text,'outstanding',outstanding::text) ORDER BY id) FROM (SELECT * FROM page ORDER BY id LIMIT 100) items),'[]'::jsonb),
      'next',CASE WHEN (SELECT count(*) FROM page)>100 THEN (SELECT id::text FROM page ORDER BY id OFFSET 99 LIMIT 1) END,
      'totals',coalesce((SELECT jsonb_agg(to_jsonb(totals) ORDER BY currency) FROM totals),'[]'::jsonb),
      'funds',coalesce((SELECT jsonb_agg(to_jsonb(funds) ORDER BY id) FROM funds),'[]'::jsonb)
    ) result`;
  return { ...row.result, asOf: q.asOf, from: q.from, through: q.through };
}
