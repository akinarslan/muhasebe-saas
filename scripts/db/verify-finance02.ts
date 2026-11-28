import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import type { Client } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma } from "../../src/generated/prisma/client";
import { financePlanning } from "../../src/server/cloud/business/accounting/planning";
import { planningQuery } from "../../src/lib/finance-planning";
import { safeR2Target, type LocalR2Target } from "./local-r2-setup";

export async function verifyFinance02(
  admin: Client,
  target: LocalR2Target,
  ids: {
    tenant: string;
    company: string;
    activity: string;
    supplier: string;
    otherCompany: string;
  },
) {
  safeR2Target(target);
  const db = new PrismaClient({
    adapter: new PrismaPg({
      host: "127.0.0.1",
      port: target.port,
      user: "pusula_test_runtime",
      database: target.database,
      max: 1,
    }),
  });
  const scope = { legalEntityId: ids.company, activityId: ids.activity };
  const run = async <T>(
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
    company = ids.company,
  ) =>
    db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT set_config('app.tenant_id',${ids.tenant},true),set_config('app.legal_entity_id',${company},true),set_config('app.activity_id',${company === ids.company ? ids.activity : ""},true),set_config('app.user_id','r2-synthetic-user',true)`;
      return fn(tx);
    });
  const command = async (cmd: string, p: object) =>
    run(
      async (tx) =>
        (
          await tx.$queryRaw<
            { id: string }[]
          >`SELECT k3_command(${cmd},${JSON.stringify({ ...scope, ...p })}::jsonb) id`
        )[0].id,
    );
  const record = async (
    kind: string,
    amount: string,
    bookedOn: string,
    extra: object,
  ) => {
    const intentId = await command("INTENT", { kind, clientKey: randomUUID() });
    const input = {
      intentId,
      idempotencyKey: randomUUID(),
      currency: "TRY",
      amount,
      fee: "0.00",
      bookedOn,
      reason: "FINANCE02 sentetik kabul",
      externalRef: randomUUID(),
      ...extra,
    };
    const id = await command(kind, input);
    assert.equal(await command(kind, input), id);
    return id;
  };
  const report = async (
    asOf: string,
    extra: object = {},
    company = ids.company,
  ) =>
    run(
      (tx) =>
        financePlanning(
          tx,
          planningQuery.parse({
            asOf,
            from: "2026-11-01",
            through: "2026-12-31",
            ...extra,
          }),
        ),
      company,
    );
  try {
    const account = await run(
      async (tx) =>
        (
          await tx.$queryRaw<
            { id: string }[]
          >`SELECT k1_command('ACCOUNT',${JSON.stringify({ kind: "SUPPLIER", partyId: ids.supplier })}::jsonb) id`
        )[0].id,
    );
    const fund = await command("FUND", {
      kind: "CASH",
      label: "FINANCE02 sentetik kasa",
    });
    await record("OPEN", "100000.00", "2026-11-01", { fundAccountId: fund });
    const debt = await record("DEBT", "50000.00", "2026-11-01", {
      accountId: account,
      dueOn: "2026-11-15",
    });
    const source = (
      await admin.query(
        'SELECT "journalId" FROM "FinanceOperation" WHERE id=$1',
        [debt],
      )
    ).rows[0].journalId as string;
    const atStart = await report("2026-11-01");
    assert.equal(
      Number(atStart.items.find((x) => x.id === source)?.outstanding),
      50000,
    );
    await record("PAY", "20000.00", "2026-11-20", {
      accountId: account,
      fundAccountId: fund,
      sourceJournalId: source,
      method: "CASH",
    });
    const last = await record("PAY", "30000.00", "2026-12-05", {
      accountId: account,
      fundAccountId: fund,
      sourceJournalId: source,
      method: "CASH",
    });
    const november = await report("2026-11-30");
    assert.equal(
      Number(november.items.find((x) => x.id === source)?.outstanding),
      30000,
    );
    assert.equal(
      Number(november.funds.find((x) => x.id === fund)?.closing),
      80000,
    );
    const paid = await report("2026-12-05");
    assert.ok(!paid.items.some((x) => x.id === source));
    assert.equal(Number(paid.funds.find((x) => x.id === fund)?.closing), 50000);
    const lastJournal = (
      await admin.query(
        'SELECT "journalId" FROM "FinanceOperation" WHERE id=$1',
        [last],
      )
    ).rows[0].journalId as string;
    await command("REVERSE", {
      journalId: lastJournal,
      idempotencyKey: randomUUID(),
      bookedOn: "2026-12-06",
      reason: "FINANCE02 sentetik ters kayıt",
    });
    assert.ok(!(await report("2026-12-05")).items.some((x) => x.id === source));
    assert.equal(
      Number(
        (await report("2026-12-06")).items.find((x) => x.id === source)
          ?.outstanding,
      ),
      30000,
    );
    const before = (
      await admin.query('SELECT count(*)::int n FROM "FinanceJournal"')
    ).rows[0].n;
    await report("2026-11-30", { status: "OVERDUE" });
    assert.equal(
      (await admin.query('SELECT count(*)::int n FROM "FinanceJournal"'))
        .rows[0].n,
      before,
    );
    const other = await report("2026-11-30", {}, ids.otherCompany);
    assert.ok(!other.items.some((x) => x.id === source));
    assert.ok(!other.funds.some((x) => x.id === fund));
    for (const f of november.funds)
      assert.equal(
        Number(f.opening) + Number(f.cashIn) - Number(f.cashOut),
        Number(f.closing),
      );
    for (let i = 0; i < 101; i++)
      await record("DEBT", "1.00", "2026-11-01", {
        accountId: account,
        dueOn: "2026-12-30",
      });
    const first = await report("2026-11-30", {
      status: "DATED",
      from: "2026-12-01",
      direction: "OUT",
    });
    assert.equal(first.items.length, 100);
    assert.ok(first.next);
    assert.equal(
      Number(first.totals.find((x) => x.currency === "TRY")?.outgoing),
      101,
    );
    const second = await report("2026-11-30", {
      status: "DATED",
      from: "2026-12-01",
      direction: "OUT",
      after: first.next,
    });
    assert.equal(second.items.length, 1);
    assert.equal(second.next, null);
    assert.ok(!first.items.some((x) => x.id === second.items[0].id));
    const samples = [];
    for (let i = 0; i < 10; i++) {
      let calls = 0;
      const heap = process.memoryUsage(),
        started = performance.now();
      const measured = await run((tx) =>
        financePlanning(
          new Proxy(tx, {
            get(target, key) {
              const value = Reflect.get(target, key);
              if (key === "$queryRaw")
                return (...args: unknown[]) => {
                  calls++;
                  return Reflect.apply(value, target, args);
                };
              return value;
            },
          }),
          planningQuery.parse({
            asOf: "2026-11-30",
            from: "2026-11-01",
            through: "2026-12-31",
          }),
        ),
      );
      samples.push({
        ms: performance.now() - started,
        driverCalls: calls,
        bytes: Buffer.byteLength(JSON.stringify(measured)),
        heapDelta: process.memoryUsage().heapUsed - heap.heapUsed,
        rssDelta: process.memoryUsage().rss - heap.rss,
      });
    }
    writeFileSync(
      "reports/PUSULA_FINANCE02_PERFORMANCE_20261128.json",
      JSON.stringify(
        {
          environment: "local-loopback-synthetic",
          samples,
          storedFunctionInternalSql: "NOT_MEASURED",
          http: "NOT_MEASURED",
          productionLoad: "NOT_RUN",
        },
        null,
        2,
      ),
    );
    return [
      "finance02-real-runtime-asof-debt-50000-partial-20000-full-30000",
      "finance02-future-payment-and-reversal-do-not-change-history",
      "finance02-cash-posting-reconciliation-80000-50000",
      "finance02-command-replay-idempotent",
      "finance02-report-does-not-write-journals",
      "finance02-cross-company-no-rows",
      "finance02-real-keyset-pagination-101-obligations-untruncated-totals",
    ];
  } finally {
    await db.$disconnect();
  }
}
