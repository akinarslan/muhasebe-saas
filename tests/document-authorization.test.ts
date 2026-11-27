import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { readPrintable } from "../src/server/documents/read";
import { serverFixture, companyId } from "./helpers/workspace-server";
import type { Tx } from "../src/server/cloud/business/catalog";
import type { PrismaClient } from "../src/generated/prisma/client";
import { sampleDocument } from "./helpers/test-document";
function fixture(cost = true) {
  const f = serverFixture();
  f.grants.push({ ...f.grants[0], permissionId: "quotes.view" });
  if (cost)
    f.grants.push({ ...f.grants[0], permissionId: "materials.costView" });
  const sample = sampleDocument(),
    id = companyId(50);
  const row = {
    id,
    tenantId: "tenant-a",
    legalEntityId: companyId(),
    activityId: companyId(101),
    createdById: "user-a",
    customerId: "customer",
    createdAt: new Date("2026-11-26T12:00:00Z"),
    revision: 1,
    title: "Frozen quote",
    netTry: sample.document.totals.net,
    vatTry: sample.document.totals.vat,
    totalTry: sample.document.totals.total,
    snapshot: {
      issuer: { name: "Frozen Company" },
      customer: { name: "Frozen Customer", address: "Frozen Address" },
      lines: [
        {
          description: "Frozen item",
          quantity: 2,
          widthCm: 135,
          heightCm: 200,
          netTry: sample.document.totals.net,
          vatTry: sample.document.totals.vat,
          totalTry: sample.document.totals.total,
          snapshot: {
            ...sample.snapshot,
            costScopes: [
              {
                tenantId: "tenant-a",
                legalEntityId: companyId(),
                activityId: companyId(101),
                createdById: "user-a",
              },
            ],
          },
        },
      ],
    },
  };
  const read = vi.fn(async ({ where }: { where: Record<string, unknown> }) =>
    where.id === id &&
    where.tenantId === row.tenantId &&
    where.legalEntityId === row.legalEntityId
      ? row
      : null,
  );
  const original = f.db.$transaction.bind(f.db) as unknown as (
    fn: (tx: Tx) => Promise<unknown>,
  ) => Promise<unknown>;
  const db = {
    ...f.db,
    $transaction: async (fn: (tx: Tx) => Promise<unknown>) =>
      original(async (tx) =>
        fn({ ...tx, cloudQuote: { findFirst: read } } as unknown as Tx),
      ),
  } as unknown as PrismaClient;
  const query = new URLSearchParams({
    company: companyId(),
    activity: companyId(101),
  });
  return { ...f, db, row, id, read, query };
}
it("returns a positive customer DTO from immutable quote snapshots, without internal fields", async () => {
  const f = fixture();
  const result = await readPrintable(
    new Headers(),
    "quotes",
    f.id,
    f.query,
    f.db,
    f.source,
  );
  expect(result.customer.address).toBe("Frozen Address");
  expect(result.company.name).toBe("Frozen Company");
  expect(JSON.stringify(result)).not.toContain("SECRET-COST");
  expect("internal" in result).toBe(false);
  expect(result.totals.paid).toBeNull();
  expect(f.read.mock.calls[0][0].where).toMatchObject({
    tenantId: "tenant-a",
    legalEntityId: companyId(),
    activityId: companyId(101),
  });
});
it("rejects internal cost export without existing cost permission and with explicit DENY", async () => {
  const f = fixture(false);
  f.query.set("audience", "internal");
  await expect(
    readPrintable(new Headers(), "quotes", f.id, f.query, f.db, f.source),
  ).rejects.toMatchObject({ status: 403 });
  const a = fixture();
  a.query.set("audience", "internal");
  a.grants.push({
    ...a.grants[0],
    permissionId: "materials.costView",
    source: "OVERRIDE",
    effect: "DENY",
  });
  await expect(
    readPrintable(new Headers(), "quotes", a.id, a.query, a.db, a.source),
  ).rejects.toMatchObject({ status: 403 });
});
it("also evaluates every material cost scope before internal export", async () => {
  const f = fixture();
  f.query.set("audience", "internal");
  f.row.snapshot.lines[0].snapshot.costScopes[0].legalEntityId = companyId(2);
  f.grants.push({
    ...f.grants[0],
    permissionId: "materials.costView",
    source: "OVERRIDE",
    effect: "DENY",
    scope: {
      ...f.grants[0].scope,
      kind: "LEGAL_ENTITY",
      legalEntityId: companyId(2),
    },
  });
  await expect(
    readPrintable(new Headers(), "quotes", f.id, f.query, f.db, f.source),
  ).rejects.toMatchObject({ status: 403 });
});
it("denies another company and a revoked session before returning a document", async () => {
  const f = fixture();
  f.query.set("company", companyId(2));
  await expect(
    readPrintable(new Headers(), "quotes", f.id, f.query, f.db, f.source),
  ).rejects.toMatchObject({ status: 404 });
  expect(f.read).not.toHaveBeenCalled();
  const a = fixture();
  a.state.session = false;
  await expect(
    readPrintable(new Headers(), "quotes", a.id, a.query, a.db, a.source),
  ).rejects.toMatchObject({ status: 401 });
  expect(a.read).not.toHaveBeenCalled();
});
it("supports authorized internal snapshot output without querying current material or customer prices", async () => {
  const f = fixture();
  f.query.set("audience", "internal");
  const result = await readPrintable(
    new Headers(),
    "quotes",
    f.id,
    f.query,
    f.db,
    f.source,
  );
  expect(result.audience).toBe("internal");
  expect(
    "internal" in result
      ? result.internal.rows.some((r) => r.description.includes("SECRET-COST"))
      : false,
  ).toBe(true);
  expect(f.read).toHaveBeenCalledTimes(1);
});
