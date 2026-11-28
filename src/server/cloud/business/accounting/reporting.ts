import "server-only";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { database } from "@/server/db/client";
import { identity } from "@/server/auth/core";
import {
  AccessError,
  authorize,
  contextFor,
  requireStepUp,
  scoped,
} from "@/server/authorization/context";
import { resource, validateScope, type Tx } from "../catalog";
import { requireLocalAccounting } from "./accounts";
import { requireCompleteEmployeeFinanceScope } from "../employee-finance";
import { requireNonPersonnelScope } from "./ui-reads";
import {
  buildFinanceReport,
  financeReportQuery,
  type FinanceParty,
  type FinanceEntry,
  type FinanceReportQuery,
} from "@/lib/finance-reports";
import { renderPersonnelPdf } from "@/server/documents/personnel-pdf";
import {
  renderPersonnelXlsx,
  renderPersonnelCsv,
} from "@/server/documents/personnel-xlsx";

export async function financeReportSnapshot(tx: Tx, q: FinanceReportQuery) {
  await requireCompleteEmployeeFinanceScope(tx);
  if (q.party === "SUPPLIER") await requireNonPersonnelScope(tx);
  const companies = await tx.$queryRaw<
    { name: string }[]
  >`SELECT name FROM "LegalEntity" WHERE id=nullif(current_setting('app.legal_entity_id',true),'')::uuid`;
  const accounts = await tx.$queryRaw<FinanceParty[]>`
    SELECT a.id,coalesce(a."customerId",a."supplierId")::text "partyId",a.kind,a.currency,coalesce(c.name,s.name) name,
      coalesce(c."sourceId",s.id::text) number,coalesce(c.segment,'') segment,coalesce(c.city,s.city,'') city,coalesce(c.district,s.district,'') district
    FROM "FinanceAccount" a LEFT JOIN "Customer" c ON c.id=a."customerId" AND c."tenantId"=a."tenantId" AND c."legalEntityId"=a."legalEntityId"
    LEFT JOIN "Supplier" s ON s.id=a."supplierId" AND s."tenantId"=a."tenantId" AND s."legalEntityId"=a."legalEntityId"
    WHERE a.kind=${q.party} AND (${q.account ?? null}::uuid IS NULL OR a.id=${q.account ?? null}::uuid)
      AND (${q.partyId ?? null}::uuid IS NULL OR coalesce(a."customerId",a."supplierId")=${q.partyId ?? null}::uuid)
    ORDER BY a.id LIMIT 2001`;
  if (accounts.length > 2000)
    throw new AccessError(422, "RESULT_LIMIT_NARROW_FILTER");
  if ((q.account || q.partyId) && !accounts.length)
    throw new AccessError(404, "ACCOUNT_NOT_FOUND");
  if (!accounts.length)
    return {
      company: companies[0]?.name ?? "",
      accounts,
      entries: [],
      settlements: [],
    };
  const accountIds = Prisma.join(
    accounts.map((a) => Prisma.sql`${a.id}::uuid`),
  );
  // Batch the RLS-protected relations. Joining operation, source, reversal,
  // posting and allocations repeatedly multiplies policy evaluation cost.
  const journals = await tx.$queryRaw<
    Pick<
      FinanceEntry,
      | "id"
      | "accountId"
      | "bookedOn"
      | "recordedAt"
      | "dueOn"
      | "debit"
      | "credit"
      | "saleId"
      | "reason"
      | "actor"
      | "reversesId"
    >[]
  >`
    SELECT j.id,p."accountId",j."bookedOn"::text "bookedOn",j."createdAt"::text "recordedAt",j."dueOn"::text "dueOn",p.debit::text debit,p.credit::text credit,j."saleId",j.reason,j."createdById" actor,j."reversesId"
    FROM "FinancePosting" p JOIN "FinanceJournal" j ON j.id=p."journalId"
    WHERE p."accountId" IN (${accountIds}) AND j."bookedOn"<=${q.through}::date
    ORDER BY j."bookedOn",j."createdAt",j.id LIMIT 10001`;
  type Operation = {
    id: string;
    journalId: string;
    kind: string;
    bookedOn: string;
    sourceJournalId: string | null;
    fundAccountId: string | null;
    externalRef: string;
    amount: string;
    method: string | null;
    reversesId: string | null;
  };
  const operations = await tx.$queryRaw<
    Operation[]
  >`SELECT id,"journalId",kind,"bookedOn"::text "bookedOn","sourceJournalId","fundAccountId","externalRef",amount::text amount,method,"reversesId" FROM "FinanceOperation" WHERE "accountId" IN (${accountIds}) AND "bookedOn"<=${q.through}::date ORDER BY "bookedOn",id LIMIT 10001`;
  if (journals.length > 10000 || operations.length > 10000)
    throw new AccessError(422, "RESULT_LIMIT_SELECT_ACCOUNT");
  const allocations = operations.length
    ? await tx.$queryRaw<
        { operationId: string; sourceJournalId: string; amount: string }[]
      >`SELECT "operationId","sourceJournalId",amount::text amount FROM "FinanceAllocation" WHERE "operationId" IN (${Prisma.join(operations.map((o) => Prisma.sql`${o.id}::uuid`))}) ORDER BY id LIMIT 10001`
    : [];
  if (allocations.length > 10000)
    throw new AccessError(422, "RESULT_LIMIT_SELECT_ACCOUNT");
  const fundIds = [
    ...new Set(
      operations.map((o) => o.fundAccountId).filter((v): v is string => !!v),
    ),
  ];
  const funds = fundIds.length
    ? await tx.$queryRaw<
        { id: string; label: string }[]
      >`SELECT id,label FROM "FinanceAccount" WHERE id IN (${Prisma.join(fundIds.map((id) => Prisma.sql`${id}::uuid`))})`
    : [];
  const opById = new Map(operations.map((o) => [o.id, o])),
    opByJournal = new Map(operations.map((o) => [o.journalId, o])),
    journalById = new Map(journals.map((j) => [j.id, j]));
  const reverseOp = new Map(
      operations.filter((o) => o.reversesId).map((o) => [o.reversesId!, o]),
    ),
    reverseJournal = new Map(
      journals.filter((j) => j.reversesId).map((j) => [j.reversesId!, j]),
    );
  const fundNames = new Map(funds.map((f) => [f.id, f.label]));
  const settlements = allocations.map((a) => {
    const op = opById.get(a.operationId)!;
    return { ...a, bookedOn: op.bookedOn, reversed: reverseOp.has(op.id) };
  });
  const byOperation = new Map<string, typeof settlements>();
  for (const a of settlements) {
    const list = byOperation.get(a.operationId) ?? [];
    list.push(a);
    byOperation.set(a.operationId, list);
  }
  const entries: FinanceEntry[] = journals.map((j) => {
    const op = opByJournal.get(j.id),
      original = op?.reversesId ? opById.get(op.reversesId) : undefined;
    const sourceJournalId =
        op?.sourceJournalId ?? original?.sourceJournalId ?? null,
      sourceJournal = sourceJournalId
        ? journalById.get(sourceJournalId)
        : undefined,
      sourceOp = sourceJournalId ? opByJournal.get(sourceJournalId) : undefined;
    const fundId = op?.fundAccountId ?? original?.fundAccountId ?? null;
    return {
      ...j,
      kind: op?.kind ?? (j.saleId ? "SALE" : "OPENING"),
      effectiveKind: original?.kind ?? op?.kind ?? "SALE",
      reference: op?.externalRef || j.saleId || j.id,
      fundId,
      fund: fundId ? (fundNames.get(fundId) ?? null) : null,
      method: op?.method ?? original?.method ?? null,
      reversalId: reverseJournal.get(j.id)?.id ?? null,
      sourceJournalId,
      amount: op?.amount ?? null,
      sourceKind: sourceJournal?.saleId ? "SALE" : (sourceOp?.kind ?? null),
      sourceReference:
        sourceOp?.externalRef || sourceJournal?.saleId || sourceJournalId,
      allocations: op ? (byOperation.get(op.id) ?? []) : [],
    };
  });
  return { company: companies[0]?.name ?? "", accounts, entries, settlements };
}

export async function financeReportingRequest(
  headers: Headers,
  path: string[],
  method: string,
  query: URLSearchParams,
  db = database(),
  source = identity(),
) {
  requireLocalAccounting();
  if (
    method !== "GET" ||
    path.length !== 3 ||
    !["view", "download"].includes(path[2])
  )
    throw new AccessError(404, "NOT_FOUND");
  const q = financeReportQuery.parse(
    Object.fromEntries([...query].filter(([, v]) => v !== "")),
  );
  const selectionOnly = ["statement", "card"].includes(q.report) && !q.account;
  if (selectionOnly && path[2] === "download")
    throw new AccessError(422, "ACCOUNT_REQUIRED");
  const s = z
    .object({ legalEntityId: z.uuid(), activityId: z.uuid().nullable() })
    .parse({
      legalEntityId: query.get("company"),
      activityId: query.get("activity") || null,
    });
  const c = await contextFor(headers, db, source),
    r = resource(c, s);
  // Full fund visibility is required to prove the account balance. An OWN-only
  // subset is rejected rather than exposing a misleading partial balance.
  const required = [
    "finance.accounts",
    "finance.approve",
    "finance.cash",
    "finance.bank",
    "reports.finance",
    ...(q.party === "SUPPLIER"
      ? ["finance.payables", "suppliers.view"]
      : ["sales.view", "customers.view"]),
    ...(path[2] === "download" ? ["reports.export"] : []),
  ];
  for (const permission of required) {
    authorize(c, permission, { ...r, createdById: undefined });
  }
  if (path[2] === "download") await requireStepUp(headers, source);
  const snapshot = await scoped(
    c,
    async (tx) => {
      await tx.$queryRaw`SELECT set_config('app.activity_id',${s.activityId ?? ""},true),set_config('statement_timeout','10s',true)`;
      const [permissionCheck] = await tx.$queryRaw<
        { complete: boolean }[]
      >`SELECT coalesce(bool_and(public.pusula_can(p.permission,nullif(current_setting('app.tenant_id',true),'')::uuid,nullif(current_setting('app.legal_entity_id',true),'')::uuid,nullif(current_setting('app.activity_id',true),'')::uuid,NULL::text)),false)
      AND NOT EXISTS(SELECT 1 FROM "UserPermissionOverride" deny JOIN "Membership" member ON member.id=deny."membershipId" JOIN "PermissionScope" ds ON ds.id=deny."scopeId"
        WHERE member."userId"=current_setting('app.user_id',true) AND deny.effect='DENY' AND deny."tenantId"=nullif(current_setting('app.tenant_id',true),'')::uuid
          AND deny."permissionId" IN (SELECT jsonb_array_elements_text(${JSON.stringify(required)}::jsonb))
          AND (ds."legalEntityId" IS NULL OR ds."legalEntityId"=nullif(current_setting('app.legal_entity_id',true),'')::uuid)
          AND (nullif(current_setting('app.activity_id',true),'')::uuid IS NULL OR ds."activityId" IS NULL OR ds."activityId"=nullif(current_setting('app.activity_id',true),'')::uuid)) complete
      FROM jsonb_array_elements_text(${JSON.stringify(required)}::jsonb) p(permission)`;
      if (!permissionCheck?.complete)
        throw new AccessError(403, "FINANCE_REPORT_COMPLETE_SCOPE_REQUIRED");
      await validateScope(tx, c, s);
      return financeReportSnapshot(tx, q);
    },
    db,
    s.legalEntityId,
    { isolationLevel: "RepeatableRead" },
  );
  let bundle: ReturnType<typeof buildFinanceReport>;
  try {
    bundle = buildFinanceReport(
      snapshot,
      selectionOnly ? { ...q, report: "card" } : q,
    );
  } catch (e) {
    if (e instanceof Error && e.message === "ACCOUNT_REQUIRED")
      throw new AccessError(422, e.message);
    throw e;
  }
  if (selectionOnly)
    return {
      accounts: bundle.accounts,
      rows: [],
      columns: [],
      total: 0,
      generalCount: 0,
      page: 0,
      pageSize: 50,
      hasMore: false,
      needsAccount: true,
      document: { ...bundle.document, title: "Cari hesap seçimi", sheets: [] },
    };
  if (path[2] === "view")
    return {
      ...bundle,
      document: {
        ...bundle.document,
        sheets: bundle.document.sheets.map((sheet, i) =>
          i ? { ...sheet, rows: bundle.rows } : sheet,
        ),
      },
    };
  if (bundle.total > 2000)
    throw new AccessError(422, "REPORT_EXPORT_LIMIT_NARROW_FILTER");
  const format = z.enum(["pdf", "xlsx", "csv"]).parse(query.get("format"));
  let bytes: Uint8Array | string;
  try {
    bytes =
      format === "pdf"
        ? await renderPersonnelPdf(bundle.document)
        : format === "xlsx"
          ? renderPersonnelXlsx(bundle.document)
          : renderPersonnelCsv(bundle.document);
  } catch (error) {
    if (
      error instanceof Error &&
      [
        "XLSX_PRECISION_LIMIT",
        "REPORT_EXPORT_LIMIT",
        "PDF_ROW_TOO_LARGE",
      ].includes(error.message)
    )
      throw new AccessError(422, error.message);
    throw error;
  }
  return new Response(
    typeof bytes === "string" ? bytes : new Uint8Array(bytes),
    {
      headers: {
        "Content-Type":
          format === "pdf"
            ? "application/pdf"
            : format === "xlsx"
              ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              : "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="PUSULA-Finance-${q.party}-${q.report}-${q.from}-${q.through}.${format}"`,
        "Cache-Control": "private, no-store, max-age=0",
        Pragma: "no-cache",
        "X-Content-Type-Options": "nosniff",
        Vary: "Cookie",
      },
    },
  );
}
