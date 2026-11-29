import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
// Unit-only local target model; no target marker, cluster, credential or DB is created.
vi.mock("../src/server/db/local-fixture", () => ({
  localFixtureTarget: () => true,
}));
import type { PrismaClient } from "../src/generated/prisma/client";
import type { Tx } from "../src/server/cloud/business/catalog";
import { accountingRequest } from "../src/server/cloud/business/accounting/accounts";
import { serverFixture, companyId } from "./helpers/workspace-server";
import * as authorization from "../src/server/authorization/context";
let staff = false;
function fixture() {
  const f = serverFixture();
  for (const permissionId of [
    "finance.accounts",
    "finance.approve",
    "finance.payables",
    "finance.cash",
    "finance.bank",
    "reports.finance",
    "sales.view",
    "materials.costView",
  ])
    f.grants.push({ ...f.grants[0], permissionId });
  const original = f.db.$transaction.bind(f.db) as unknown as (
    fn: (tx: Tx) => Promise<unknown>,
  ) => Promise<unknown>;
  const seen: { sql: string; values: unknown[] }[] = [];
  const db = {
    ...f.db,
    $transaction: async (fn: (tx: Tx) => Promise<unknown>) =>
      original(async (tx) => {
        const raw = tx.$queryRaw as (
          strings: TemplateStringsArray,
          ...values: unknown[]
        ) => Promise<unknown>;
        tx.$queryRaw = (async (
          strings: TemplateStringsArray,
          ...values: unknown[]
        ) => {
          const sql = strings.join("?");
          seen.push({ sql, values });
          if (sql.includes("set_config")) return raw(strings, ...values);
          if (sql.includes("category='STAFF'")) return [{ found: staff }];
          if (sql.includes("k4_expense")) return [{ id: companyId() }];
          if (sql.includes("k3_read"))
            return [
              {
                result: [
                  {
                    id: companyId(),
                    kind: "CASH",
                    label: "Cash",
                    balance: "100.00",
                    movements: [{ reason: "hidden payroll" }],
                  },
                ],
              },
            ];
          if (sql.includes('FROM "FinanceOperation" o'))
            return Array.from({ length: 201 }, (_, i) => ({ id: String(i) }));
          return [];
        }) as Tx["$queryRaw"];
        return fn(tx);
      }),
  } as unknown as PrismaClient;
  return { ...f, db, seen };
}
beforeEach(() => {
  staff = false;
  vi.stubEnv(
    "TEST_DATABASE_URL",
    "postgres://unit:synthetic@127.0.0.1:54321/unit",
  );
  vi.spyOn(authorization, "requireStepUp").mockResolvedValue(undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
function read(f: ReturnType<typeof fixture>, id: string, extra = "") {
  return accountingRequest(
    new Headers(),
    ["finance", id],
    "GET",
    undefined,
    new URLSearchParams(
      `company=${companyId()}&from=2026-11-26&through=2026-11-26${extra}`,
    ),
    f.db,
    f.source,
  );
}
it("minimizes the new fund DTO before sending any old movement detail", async () => {
  const f = fixture();
  const result = await read(f, "b-funds");
  expect(JSON.stringify(result)).not.toContain("hidden payroll");
  expect(result).toEqual([
    { id: companyId(), kind: "CASH", label: "Cash", balance: "100.00" },
  ]);
});
it.each(["daily-summary", "b-documents", "history", "planning"])(
  "closes %s when visible personnel records exist",
  async (id) => {
    const f = fixture();
    staff = true;
    await expect(
      read(f, id, id === "planning" ? "&asOf=2026-11-26" : id === "b-documents" ? "&party=SUPPLIER" : "&kind=PAY"),
    ).rejects.toMatchObject({
      status: 403,
      reason: "PERSONNEL_FINANCE_REVIEW_REQUIRED",
    });
    expect(
      f.seen.some((q) => q.sql.includes('FROM "FinanceOperation" o')),
    ).toBe(false);
  },
);
it.each(["reports.finance", "finance.approve", "finance.cash", "finance.bank", "finance.payables"])("denies planning after %s revocation", async permission => {
  const f=fixture();
  f.grants.splice(f.grants.findIndex(g=>g.permissionId===permission),1);
  await expect(read(f,"planning","&asOf=2026-11-26")).rejects.toMatchObject({status:403});
  expect(f.seen.some(q=>q.sql.includes("WITH sources"))).toBe(false);
});
it("rejects STAFF and fake office aliases before the existing mutation", async () => {
  const f = fixture();
  const body = {
    legalEntityId: companyId(),
    intentId: companyId(),
    idempotencyKey: companyId(),
    currency: "TRY",
    category: "STAFF",
    description: "synthetic",
    documentRef: "REF-01",
    bookedOn: "2026-11-26",
    net: "100",
    vat: "0",
    payment: "CASH",
    fundAccountId: companyId(),
  };
  await expect(
    accountingRequest(
      new Headers(),
      ["finance", "office-expenses"],
      "POST",
      body,
      new URLSearchParams(),
      f.db,
      f.source,
    ),
  ).rejects.toMatchObject({
    status: 403,
    reason: "OFFICE_CATEGORY_UNSUPPORTED",
  });
  expect(f.seen.some((q) => q.sql.includes("k4_expense"))).toBe(false);
});
it("keeps office filtering on the server query, not in the client list", async () => {
  const f = fixture();
  await read(f, "office-expenses");
  const q = f.seen.find((q) => q.sql.includes('FROM "FinanceExpense" x'))!;
  expect(q.sql).toContain("x.category IN ('RENT','ELECTRICITY')");
  expect(q.values).toContain(false);
});
it("keeps other-expense filtering server-side and excludes personnel entries", async () => {
  const f = fixture();
  await read(f, "other-expenses");
  const q = f.seen.find((q) =>
    q.sql.includes('FROM "FinanceExpense" x JOIN "FinanceOperation" o'),
  )!;
  expect(q.sql).toContain(
    "x.category NOT IN ('RENT','ELECTRICITY','STAFF')",
  );
  expect(q.values).toContain(false);
  expect(f.seen.some((q) => q.sql.includes('"EmployeeFinanceEvent"'))).toBe(
    false,
  );
});
it("rejects personnel and office categories on the other-expense command", async () => {
  const f = fixture();
  const body = {
    legalEntityId: companyId(),
    intentId: companyId(),
    idempotencyKey: companyId(),
    currency: "TRY",
    category: "STAFF",
    description: "synthetic",
    documentRef: "REF-01",
    bookedOn: "2026-11-26",
    net: "100",
    vat: "0",
    payment: "CASH",
    fundAccountId: companyId(),
  };
  await expect(
    accountingRequest(
      new Headers(),
      ["finance", "other-expenses"],
      "POST",
      body,
      new URLSearchParams(),
      f.db,
      f.source,
    ),
  ).rejects.toMatchObject({
    status: 403,
    reason: "OTHER_CATEGORY_UNSUPPORTED",
  });
  expect(f.seen.some((q) => q.sql.includes("k4_expense"))).toBe(false);
});
it.each(["TRANSPORT", "MAINTENANCE", "CONSUMABLES", "INSTALLATION", "OTHER"])(
  "routes supported %s expenses through the canonical K4 command",
  async (category) => {
    const f = fixture();
    const body = {
      legalEntityId: companyId(),
      intentId: companyId(),
      idempotencyKey: companyId(),
      currency: "TRY",
      category,
      description: "synthetic operating expense",
      documentRef: "REF-01",
      bookedOn: "2026-11-26",
      net: "100",
      vat: "0",
      payment: "CASH",
      fundAccountId: companyId(),
    };
    await expect(
      accountingRequest(
        new Headers(),
        ["finance", "other-expenses"],
        "POST",
        body,
        new URLSearchParams(),
        f.db,
        f.source,
      ),
    ).resolves.toEqual({ id: companyId() });
    expect(f.seen.some((q) => q.sql.includes("k4_expense"))).toBe(true);
  },
);
it("bounds history and passes date/kind values separately from SQL", async () => {
  const f = fixture();
  const result = (await read(f, "history", "&kind=COLLECT")) as {
    items: unknown[];
    limited: boolean;
  };
  expect(result.items).toHaveLength(200);
  expect(result.limited).toBe(true);
  const q = f.seen.find((q) => q.sql.includes('FROM "FinanceOperation" o'))!;
  expect(q.values).toContain("COLLECT");
  expect(q.values).toContain("2026-11-26");
  expect(q.sql).not.toContain("2026-11-26");
});
it("still rejects explicit DENY and revoked membership on the new read paths", async () => {
  const f = fixture();
  f.grants.push({
    ...f.grants[0],
    permissionId: "finance.accounts",
    effect: "DENY",
    source: "OVERRIDE",
  });
  await expect(read(f, "b-funds")).rejects.toMatchObject({ status: 403 });
  f.grants.pop();
  f.state.member = false;
  await expect(read(f, "b-funds")).rejects.toMatchObject({ status: 403 });
});
