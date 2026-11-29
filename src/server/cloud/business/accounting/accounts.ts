import "server-only";
import { z } from "zod";
import { database } from "@/server/db/client";
import { localFixtureTarget } from "@/server/db/local-fixture";
import { identity } from "@/server/auth/core";
import {
  contextFor,
  scoped,
  authorize,
  requireStepUp,
  AccessError,
} from "@/server/authorization/context";
import * as C from "@/lib/cloud/accounting-contracts";
import { resource, validateScope } from "../catalog";
import { command, statement } from "./ledger";
import { saleFinance } from "./sales";
import * as T from "@/lib/cloud/treasury-contracts";
import { treasuryCommand, treasuryRead } from "./treasury";
import { expenseCreate, financeRange } from "@/lib/cloud/expense-contracts";
import {
  createCategorizedExpense,
  createExpense,
  expenseList,
  financeSummary,
} from "./expenses";
import { cashActivity, financeHistory, requireNonPersonnelScope } from "./ui-reads";
import { requireCompleteEmployeeFinanceScope } from "../employee-finance";
import { planningQuery } from "@/lib/finance-planning";
import { financePlanning } from "./planning";
import { financeReportingRequest } from "./reporting";

export function requireLocalAccounting() {
  try {
    if (
      !localFixtureTarget(
        new URL(process.env.TEST_DATABASE_URL ?? ""),
        true,
        false,
      )
    )
      throw Error();
  } catch {
    throw new AccessError(503, "ACCOUNTING_CLOUD_REVIEW_REQUIRED");
  }
}

export async function accountingRequest(
  headers: Headers,
  path: string[],
  method: string,
  input: unknown,
  query: URLSearchParams,
  db = database(),
  source = identity(),
) {
  requireLocalAccounting();
  if(path[0]==="finance"&&path[1]==="reports")return financeReportingRequest(headers,path,method,query,db,source);
  const c = await contextFor(headers, db, source);
  const s = z
    .object({
      legalEntityId: z.uuid(),
      activityId: z.uuid().nullable().default(null),
    })
    .parse(
      method === "GET"
        ? {
            legalEntityId: query.get("company"),
            activityId: query.get("activity") || null,
          }
        : input,
    );
  const [kind, id, sub] = path;
  const r = resource(c, s);
  authorize(c, "finance.accounts", r);
  if (method === "POST") {
    if (!["intents", "cancel-intent", "collect", "pay"].includes(id))
      authorize(c, "finance.approve", r);
    if (id === "collect") authorize(c, "finance.collect", r);
    if (id === "pay") authorize(c, "finance.pay", r);
    await requireStepUp(headers, source);
  }
  try {
    return await scoped(
      c,
      async (tx) => {
        await tx.$queryRaw`SELECT set_config('app.activity_id',${s.activityId ?? ""},true),set_config('lock_timeout','3s',true),set_config('statement_timeout','10s',true)`;
        await validateScope(tx, c, s);
        if (method === "GET") await requireCompleteEmployeeFinanceScope(tx);
        if (kind !== "finance") throw new AccessError(404, "NOT_FOUND");
        if (method === "GET" && id === "planning" && path.length === 2) {
          // This report combines cash, sales and liabilities. OWN subsets cannot
          // be presented as complete balances. Re-evaluate grants on every read.
          for (const permission of ["reports.finance", "finance.accounts", "finance.approve", "finance.payables", "finance.cash", "finance.bank", "sales.view", "materials.costView"]) {
            authorize(c, permission, r);
            authorize(c, permission, { ...r, createdById: undefined });
          }
          const data = planningQuery.parse({
            asOf: query.get("asOf"), from: query.get("from"), through: query.get("through"),
            direction: query.get("direction") || "ALL", status: query.get("status") || "ALL", after: query.get("after"),
          });
          return financePlanning(tx, data);
        }
        if (method === "GET" && id === "expense-categories" && path.length === 2) {
          authorize(c, "expenseCategories.view", r);
          const rows = await tx.expenseCategory.findMany({
            where: { tenantId: c.tenantId, ...s, active: true, sensitive: false },
            select: { id: true, name: true, parentId: true, systemKey: true },
            orderBy: [{ position: "asc" }, { name: "asc" }],
            take: 501,
          });
          if (rows.length > 500)
            throw new AccessError(422, "CATEGORY_LIMIT_NARROW_SCOPE");
          return rows.filter(
            (row) =>
              !/^(root:(0|3|4)|child:(0|3|4):)/.test(row.systemKey ?? ""),
          );
        }
        if (path.length === 2 && ["expenses", "summary", "office-expenses", "other-expenses", "daily-summary"].includes(id)) {
          authorize(c, "finance.payables", r);
          if (method === "POST" && ["expenses", "office-expenses", "other-expenses"].includes(id)) {
            const data = expenseCreate.parse(input);
            if (data.categoryId) {
              if (id !== "other-expenses")
                throw new AccessError(403, "DYNAMIC_CATEGORY_VIEW_UNSUPPORTED");
              authorize(c, "expenseCategories.view", r);
              const rows = await tx.$queryRaw<
                { id: string; revisionId: string; sensitive: boolean; systemKey: string | null }[]
              >`
                SELECT c.id,c.sensitive,c."systemKey",r.id "revisionId"
                FROM "ExpenseCategory" c
                JOIN "ExpenseCategoryRevision" r
                  ON r."tenantId"=c."tenantId"
                  AND r."legalEntityId"=c."legalEntityId"
                  AND r."activityId" IS NOT DISTINCT FROM c."activityId"
                  AND r."categoryId"=c.id AND r.version=c.version
                WHERE c.id=${data.categoryId}::uuid
                  AND c."tenantId"=${c.tenantId}::uuid
                  AND c."legalEntityId"=${s.legalEntityId}::uuid
                  AND c."activityId" IS NOT DISTINCT FROM ${s.activityId}::uuid
                  AND c.active
                LIMIT 1`;
              const category = rows[0];
              if (!category)
                throw new AccessError(404, "EXPENSE_CATEGORY_NOT_FOUND");
              if (
                category.sensitive ||
                /^(root:(0|3|4)|child:(0|3|4):)/.test(
                  category.systemKey ?? "",
                )
              )
                throw new AccessError(403, "EXPENSE_CATEGORY_UNSUPPORTED");
              return createCategorizedExpense(
                tx,
                data,
                category.id,
                category.revisionId,
              );
            }
            if (!data.category)
              throw new AccessError(422, "EXPENSE_CATEGORY_REQUIRED");
            if (id === "office-expenses" && !["RENT", "ELECTRICITY"].includes(data.category))
              throw new AccessError(403, "OFFICE_CATEGORY_UNSUPPORTED");
            if (
              id === "other-expenses" &&
              !["TRANSPORT", "MAINTENANCE", "CONSUMABLES", "INSTALLATION", "OTHER"].includes(data.category)
            )
              throw new AccessError(403, "OTHER_CATEGORY_UNSUPPORTED");
            return createExpense(tx, data);
          }
          if (method === "GET") {
            const range = financeRange.parse({
              from: query.get("from"),
              through: query.get("through"),
            });
            if (["expenses", "office-expenses", "other-expenses"].includes(id))
              return expenseList(
                tx,
                range.from,
                range.through,
                id === "office-expenses"
                  ? "office"
                  : id === "other-expenses"
                    ? "other"
                    : "all",
              );
            // A scope-wide report must not silently become an OWN-only partial total.
            for (const permission of [
              "reports.finance",
              "finance.accounts",
              "finance.approve",
              "finance.payables",
              "finance.cash",
              "finance.bank",
              "sales.view",
              "materials.costView",
            ]) {
              authorize(c, permission, r);
              authorize(c, permission, { ...r, createdById: undefined });
            }
            if (id === "daily-summary") {
              await requireNonPersonnelScope(tx);
              const summary = await financeSummary(tx, range.from, range.through);
              return { ...(summary as Record<string, unknown>), ...await cashActivity(tx, range.from, range.through) };
            }
            return financeSummary(tx, range.from, range.through);
          }
        }
        if (method === "GET" && id === "history" && path.length === 2) {
          const direction = z.enum(["COLLECT", "PAY"]).parse(query.get("kind"));
          if (direction === "PAY") authorize(c, "finance.payables", r);
          const range = financeRange.parse({ from: query.get("from"), through: query.get("through") });
          return financeHistory(tx, direction, range.from, range.through);
        }
        if (method === "GET" && id === "b-funds" && path.length === 2) {
          const funds = await treasuryRead(tx, "FUNDS", null) as { id: string; kind: string; label: string; balance: string }[];
          // Do not send old unrestricted expense movement details to new screens.
          return funds.map(({ id, kind, label, balance }) => ({ id, kind, label, balance }));
        }
        if (method === "GET" && id === "b-documents" && path.length === 2) {
          const payable = query.get("party") === "SUPPLIER";
          if (payable) { authorize(c, "finance.payables", r); await requireNonPersonnelScope(tx); }
          return treasuryRead(tx, payable ? "PAYABLES" : "RECEIVABLES", null);
        }
        if (method === "GET" && id === "b-statement" && sub && path.length === 3) {
          authorize(c, "finance.payables", r);
          await requireNonPersonnelScope(tx);
          return statement(tx, z.uuid().parse(sub), C.accountingDate.parse(query.get("through")));
        }
        if (
          method === "GET" &&
          path.length <= 3 &&
          ["funds", "documents", "outcome"].includes(id)
        ) {
          if (id === "documents" && query.get("party") === "SUPPLIER")
            authorize(c, "finance.payables", r);
          return treasuryRead(
            tx,
            id === "documents"
              ? query.get("party") === "SUPPLIER"
                ? "PAYABLES"
                : "RECEIVABLES"
              : id.toUpperCase(),
            sub ? z.uuid().parse(sub) : null,
          );
        }
        if (method === "GET" && id === "sales" && sub && path.length === 3) {
          authorize(c, "sales.view", r);
          return saleFinance(
            tx,
            z.uuid().parse(sub),
            C.accountingDate.parse(
              query.get("through") ?? new Date().toISOString().slice(0, 10),
            ),
          );
        }
        if (method === "GET" && id === "accounts" && !sub) {
          const rows = await tx.$queryRaw<
            unknown[]
          >`SELECT id,kind,"customerId","supplierId",currency FROM public."FinanceAccount" WHERE kind IN ('CUSTOMER','SUPPLIER') ORDER BY id LIMIT 201`;
          if (rows.length > 200)
            throw new AccessError(422, "RESULT_LIMIT_NARROW_FILTER");
          return rows;
        }
        if (
          method === "GET" &&
          id &&
          sub === "statement" &&
          path.length === 3
        ) {
          return statement(
            tx,
            z.uuid().parse(id),
            C.accountingDate.parse(
              query.get("through") ?? new Date().toISOString().slice(0, 10),
            ),
          );
        }
        if (method === "POST" && path.length === 2) {
          if (id === "intents")
            return treasuryCommand(tx, "INTENT", T.intentCreate.parse(input));
          if (id === "cancel-intent")
            return treasuryCommand(
              tx,
              "CLOSE",
              z
                .object({
                  legalEntityId: z.uuid(),
                  activityId: z.uuid().nullable(),
                  intentId: z.uuid(),
                })
                .strict()
                .parse(input),
            );
          if (id === "funds")
            return treasuryCommand(tx, "FUND", T.fundCreate.parse(input));
          if (id === "access")
            return treasuryCommand(tx, "ACCESS", T.fundAccess.parse(input));
          const commands: Record<string, string> = {
            "fund-opening": "OPEN",
            debt: "DEBT",
            collect: "COLLECT",
            pay: "PAY",
            settle: "SETTLE",
          };
          if (commands[id])
            return treasuryCommand(
              tx,
              commands[id],
              T.treasuryOperation.parse(input),
            );
          if (id === "accounts")
            return command(tx, "ACCOUNT", C.accountCreate.parse(input));
          if (id === "openings")
            return command(tx, "OPENING", C.openingCreate.parse(input));
          if (id === "reversals")
            return command(tx, "REVERSE", C.reversalCreate.parse(input));
        }
        throw new AccessError(404, "NOT_FOUND");
      },
      db,
      s.legalEntityId,
    );
  } catch (error) {
    if (error instanceof AccessError || error instanceof z.ZodError)
      throw error;
    // Do not return SQL, identifiers, bind values or financial payloads to clients/logs.
    throw new AccessError(409, "FINANCE_COMMAND_REJECTED");
  }
}
