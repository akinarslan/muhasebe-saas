import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { basename, join } from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";
import { Client } from "pg";
import { createOTP } from "@better-auth/utils/otp";
import { base32 } from "@better-auth/utils/base32";
import { permissions } from "../../src/lib/auth/catalog";
import Decimal from "decimal.js";
import { checkStatementExport } from "./finance02-a-export-checks";
import {
  realR2History,
  safeR2Target,
  localR2Workspace,
  type LocalR2Target,
} from "./local-r2-setup";
export async function verifyFinance02A(
  admin: Client,
  target: LocalR2Target,
  ids: { tenant: string; company: string; otherCompany: string },
  restartPostgres: () => Promise<Client>,
) {
  safeR2Target(target);
  assert.equal((await realR2History(admin)).length, 20);
  const checks: string[] = [],
    password = randomBytes(32).toString("base64url"),
    secret = randomBytes(48).toString("base64url");
  let completed = false;
  const url = (role: string) =>
    `postgresql://${role}:${password}@127.0.0.1:${target.port}/${target.database}?sslmode=disable`;
  Object.assign(process.env, {
    PUSULA_DB02_FIXTURE: basename(target.directory),
    PUSULA_DB02_WORKSPACE: localR2Workspace(),
    PUSULA_AUTH_E2E: "1",
    PUSULA_HR_LEDGER_FIXTURE: "1",
    PUSULA_HR_LEDGER02_FIXTURE: "1",
    DATABASE_URL: url("pusula_test_runtime"),
    TEST_DATABASE_URL: url("pusula_test_runtime"),
    AUTH_DATABASE_URL: url("pusula_test_auth"),
    AUTH_SECRET: secret,
    BETTER_AUTH_URL: "http://127.0.0.1:3000",
  });
  // Same restricted business role and customer/audit grants as db/setup.ts,
  // auth/setup-authorization.ts and the accepted R2 runtime fixture. No executor
  // membership, owner role or RLS bypass is granted.
  await admin.query(
    'GRANT pusula_runtime TO pusula_test_runtime; GRANT SELECT,INSERT,UPDATE ON "Customer" TO pusula_test_runtime; GRANT SELECT,INSERT ON "AuditEvent" TO pusula_test_runtime',
  );
  const { createAuth, provisionIdentity, authRequest } =
    await import("../../src/server/auth/core");
  const { createDatabase } = await import("../../src/server/db/client");
  const { cloudRequest } = await import("../../src/server/cloud/handler");
  const auth = createAuth(url("pusula_test_auth"), secret, true),
    db = createDatabase(url("pusula_test_runtime"), true);
  const observedDb = db.$extends({
    query: {
      $allOperations: async ({ args, query }) => {
        try {
          return await query(args);
        } catch (error) {
          const e = error as {
            code?: string;
            meta?: {
              driverAdapterError?: {
                cause?: { originalCode?: string; originalMessage?: string };
              };
            };
          };
          const cause = e.meta?.driverAdapterError?.cause;
          writeFileSync(
            join(target.directory, "finance02-a-driver-diagnostic.json"),
            JSON.stringify(
              {
                code: e.code,
                driverCode: cause?.originalCode,
                message: cause?.originalMessage
                  ?.replaceAll(password, "[REDACTED]")
                  .replaceAll(secret, "[REDACTED]")
                  .replace(/postgres(?:ql)?:\/\/[^\s]+/g, "[REDACTED]"),
              },
              null,
              2,
            ),
          );
          throw error;
        }
      },
    },
  });
  const probe = process.argv.includes("--report-probe"),
    resume = process.argv.includes("--security-browser-reentry");
  const probeActivity =
    probe || resume
      ? (
          await admin.query(
            `SELECT a."activityId" FROM "FinanceAccount" a JOIN "FinancePosting" p ON p."accountId"=a.id JOIN "FinanceJournal" j ON j.id=p."journalId" WHERE a.kind='CUSTOMER' AND a."activityId" IS NOT NULL GROUP BY a.id HAVING count(*)>=205 ORDER BY max(j."createdAt") DESC LIMIT 1`,
          )
        ).rows[0]?.activityId
      : null;
  if (probe || resume)
    assert.ok(probeActivity, "CURRENT_TASK_205_REAL_MOVEMENT_FIXTURE_REQUIRED");
  const activity = probeActivity ?? randomUUID(),
    role = `FIN02A_${randomUUID()}`,
    membership = randomUUID(),
    scopeId = randomUUID(),
    email = `finance02a-${randomUUID()}@example.invalid`;
  const s = { legalEntityId: ids.company, activityId: activity };
  let otpSecret = "",
    renewedAt = 0;
  const cookies = new Map<string, string>();
  const headers = () =>
    new Headers({
      origin: "http://127.0.0.1:3000",
      "Content-Type": "application/json",
      cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; "),
    });
  const authCall = async (path: string, body: object) => {
    const r = await authRequest(
      new Request(`http://127.0.0.1:3000/api/auth${path}`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify(body),
      }),
      auth,
    );
    for (const item of r.headers.getSetCookie()) {
      const p = item.split(";")[0],
        i = p.indexOf("=");
      cookies.set(p.slice(0, i), p.slice(i + 1));
    }
    if (path === "/step-up" && r.ok) renewedAt = Date.now();
    return r;
  };
  const ensureStepUp = async () => {
    if (otpSecret && Date.now() - renewedAt > 180000) {
      assert.equal(
        (
          await authCall("/step-up", {
            password,
            code: await createOTP(otpSecret).totp(),
          })
        ).status,
        200,
      );
    }
  };
  const paths = new WeakMap<Response, string>();
  const call = async (
    path: string,
    body?: object,
    extra: Record<string, string> = {},
  ) => {
    if (body || path.startsWith("finance/reports/download"))
      await ensureStepUp();
    return cloudRequest(
      new Request(
        `http://127.0.0.1:3000/api/cloud/${path === "exchange-rate" ? "" : "workspace/"}${path}${path.includes("?") ? "&" : "?"}${new URLSearchParams({ company: ids.company, activity, ...extra })}`,
        {
          method: body ? "POST" : "GET",
          headers: headers(),
          ...(body
            ? {
                body: JSON.stringify(
                  path === "exchange-rate" ? body : { ...s, ...body },
                ),
              }
            : {}),
        },
      ),
      observedDb as typeof db,
      auth,
    ).then((r) => {
      paths.set(r, path.split("?")[0]);
      return r;
    });
  };
  const ok = async (p: Promise<Response>) => {
    const r = await p;
    const data = await r.json();
    assert.ok(
      r.ok,
      `FIN02A_HANDLER_${r.status}_${data.error ?? ""}_${paths.get(r) ?? "auth"}`,
    );
    return data;
  };
  const intent = async (kind: string) =>
    (await ok(call("finance/intents", { kind, clientKey: randomUUID() })))
      .id as string;
  const operation = async (
    kind: string,
    amount: string,
    bookedOn: string,
    extra: object = {},
  ) => ({
    intentId: await intent(kind),
    idempotencyKey: randomUUID(),
    currency: "TRY",
    amount,
    fee: "0.00",
    bookedOn,
    reason: "FIN02-A sentetik ekonomik kabul",
    externalRef: randomUUID(),
    ...extra,
  });
  const record = async (
    kind: string,
    endpoint: string,
    amount: string,
    date: string,
    extra: object = {},
  ) =>
    ok(call(`finance/${endpoint}`, await operation(kind, amount, date, extra)));
  const report = (
    report: string,
    party: string,
    extra: Record<string, string> = {},
  ) =>
    ok(
      call(
        `finance/reports/view?${new URLSearchParams({ report, party, from: "2026-11-01", through: "2026-12-31", ...extra })}`,
      ),
    );
  const journalOf = async (operationId: string) =>
    (
      await admin.query(
        'SELECT "journalId" FROM "FinanceOperation" WHERE id=$1',
        [operationId],
      )
    ).rows[0].journalId as string;
  try {
    if (!probe && !resume)
      await admin.query(
        'INSERT INTO "Activity"(id,"tenantId","legalEntityId",name) VALUES($1,$2,$3,$4)',
        [activity, ids.tenant, ids.company, "FIN02-A cari kabul"],
      );
    const user = await provisionIdentity(() =>
      auth.auth.api.signUpEmail({
        body: { name: "Sentetik finans kullanıcısı", email, password },
      }),
    );
    await admin.query('INSERT INTO "Role"(id,name) VALUES($1,$1)', [role]);
    for (const p of permissions)
      await admin.query(
        'INSERT INTO "RolePermission"("roleId","permissionId") VALUES($1,$2)',
        [role, p.id],
      );
    await admin.query(
      'INSERT INTO "Membership"(id,"tenantId","userId") VALUES($1,$2,$3)',
      [membership, ids.tenant, user.user.id],
    );
    await admin.query(
      'INSERT INTO "PermissionScope"(id,"tenantId",kind) VALUES($1,$2,\'TENANT\')',
      [scopeId, ids.tenant],
    );
    await admin.query(
      'INSERT INTO "RoleAssignment"(id,"tenantId","membershipId","roleId","scopeId") VALUES($1,$2,$3,$4,$5)',
      [randomUUID(), ids.tenant, membership, role, scopeId],
    );
    assert.equal(
      (await authCall("/sign-in/email", { email, password })).status,
      200,
    );
    const enrollment = await ok(authCall("/two-factor/enable", { password }));
    const encoded = new URL(enrollment.totpURI).searchParams.get("secret");
    assert.ok(encoded);
    otpSecret = new TextDecoder().decode(base32.decode(encoded));
    assert.equal(
      (
        await authCall("/two-factor/verify-totp", {
          code: await createOTP(otpSecret).totp(),
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await authCall("/step-up", {
          password,
          code: await createOTP(otpSecret).totp(),
        })
      ).status,
      200,
    );
    checks.push("M020-real-auth-password-TOTP-step-up-no-bypass");
    console.log("FIN02A_AUTH_TOTP_PASS");
    if (probe) {
      const samples = [];
      for (const party of ["CUSTOMER", "SUPPLIER"]) {
        const start = performance.now(),
          obligations = await report("obligations", party);
        assert.ok(obligations.total > 100);
        const account = obligations.accounts[0].id;
        const statement = await report("statement", party, { account }),
          history = await report("history", party, { account });
        assert.ok(statement.total >= 205);
        assert.ok(history.total > 100);
        samples.push({
          party,
          ms: performance.now() - start,
          statementRows: statement.total,
          historyRows: history.total,
        });
      }
      writeFileSync(
        "reports/PUSULA_FINANCE02_A_REPORT_PROBE_20261128.json",
        JSON.stringify(
          { status: "PASS", samples, financialWrites: 0 },
          null,
          2,
        ),
      );
      return [...checks, "M020-existing205-fixture-batched-report-probe-PASS"];
    }
    const existingCustomer = resume
      ? (
          await admin.query(
            `SELECT c.id,c.name FROM "Customer" c JOIN "FinanceAccount" a ON a."customerId"=c.id WHERE a."activityId"=$1 AND a.kind='CUSTOMER' LIMIT 1`,
            [activity],
          )
        ).rows[0]
      : null;
    const customerName =
      existingCustomer?.name ??
      "FIN02-A İstanbul Reklamcı " + activity.slice(0, 8);
    const customer =
      existingCustomer ??
      (await ok(
        call("customers", {
          idempotencyKey: randomUUID(),
          name: customerName,
          segment: "Reklamcı",
          city: "İstanbul",
          district: "Kadıköy",
        }),
      ));
    const existingSupplier = resume
      ? (
          await admin.query(
            `SELECT s.id FROM "Supplier" s JOIN "FinanceAccount" a ON a."supplierId"=s.id WHERE a."activityId"=$1 AND a.kind='SUPPLIER' LIMIT 1`,
            [activity],
          )
        ).rows[0]
      : null;
    const supplier =
      existingSupplier ??
      (await ok(
        call("suppliers", {
          idempotencyKey: randomUUID(),
          name: "FIN02-A Hizmet Tedarikçisi " + activity.slice(0, 8),
          defaultCurrency: "TRY",
          city: "İstanbul",
          district: "Kadıköy",
        }),
      ));
    const product = await ok(
      call("products", {
        idempotencyKey: randomUUID(),
        name: "FIN02-A sentetik hizmet",
        kind: "service",
        unit: "adet",
      }),
    );
    const rate = await ok(
      call("exchange-rate", { usdTry: "40", reason: "FIN02-A sentetik kur" }),
    );
    const cash = (
      await ok(call("finance/funds", { kind: "CASH", label: "FIN02-A Kasa" }))
    ).id as string;
    const bank = (
      await ok(call("finance/funds", { kind: "BANK", label: "FIN02-A Banka" }))
    ).id as string;
    if (!resume)
      await record("OPEN", "fund-opening", "100000", "2026-10-01", {
        fundAccountId: cash,
      });
    if (!resume)
      await record("OPEN", "fund-opening", "100000", "2026-10-01", {
        fundAccountId: bank,
      });
    const sale = async (net: number, vat = 0, date = "2026-11-01") => {
      const sale = await ok(
        call("sales", {
          customerId: customer.id,
          idempotencyKey: randomUUID(),
          sourceRef: `intent:${await intent("SALE")}`,
          date,
          dueDate: "2026-11-15",
          currency: "TRY",
          notes: "FIN02-A gerçek onaylı satış servisi",
          rate: { kind: "manual", id: rate.id },
          plans: [],
          lines: [
            {
              productId: product.id,
              description: "Sentetik hizmet",
              quantity: 1,
              widthCm: 0,
              heightCm: 0,
              discount: 0,
              vat,
              zeroCostConfirmed: true,
              costing: {
                materials: [],
                expenses: [],
                method: "margin",
                targetPercent: 50,
                manualNetUsd: net,
                vat,
              },
            },
          ],
        }),
      );
      const source = await ok(
        call(`finance/sales/${sale.id}?through=2026-12-31`),
      );
      return {
        saleId: sale.id,
        journalId: source.journal.id as string,
        accountId: source.journal.accountId as string,
      };
    };
    const source = await sale(
      resume ? 125 : 2083.3333333333335,
      resume ? 0 : 20,
    );
    const supplierAccount = (
      await ok(
        call("finance/accounts", { kind: "SUPPLIER", partyId: supplier.id }),
      )
    ).id as string;
    let firstId = "";
    if (!resume) {
      const ar = async (through = "2026-12-31") =>
        (
          await report("obligations", "CUSTOMER", {
            through,
            account: source.accountId,
          })
        ).rows.find((r: { id: string }) => r.id === source.journalId);
      assert.equal((await ar()).gross, "100000.00");
      const collect = async (amount: string, date: string) =>
        record("COLLECT", "collect", amount, date, {
          accountId: source.accountId,
          sourceJournalId: source.journalId,
          fundAccountId: cash,
          method: "CASH",
        });
      const first = await collect("30000", "2026-11-10");
      firstId = first.id;
      await collect("20000", "2026-12-05");
      assert.equal((await ar()).outstanding, "50000.00");
      assert.equal((await ar("2026-11-30")).outstanding, "70000.00");
      const debt = await record("DEBT", "debt", "50000", "2026-11-01", {
          accountId: supplierAccount,
          dueOn: "2026-11-15",
        }),
        debtJournal = await journalOf(debt.id);
      const pay = async (amount: string, date: string) =>
        record("PAY", "pay", amount, date, {
          accountId: supplierAccount,
          sourceJournalId: debtJournal,
          fundAccountId: bank,
          method: "BANK",
        });
      await pay("20000", "2026-11-10");
      await pay("30000", "2026-12-05");
      const dec = await report("statement", "CUSTOMER", {
        account: source.accountId,
        from: "2026-12-01",
      });
      assert.equal(dec.opening, "70000.00");
      assert.equal(dec.closing, "50000.00");
      assert.equal(dec.credit, "20000.00");
      const ap = await report("statement", "SUPPLIER", {
        account: supplierAccount,
        from: "2026-12-01",
      });
      assert.equal(ap.opening, "30000.00");
      assert.equal(ap.closing, "0.00");
      const allocated = (
        await admin.query(
          'SELECT "sourceJournalId",sum(amount)::text amount,count(*)::int n FROM "FinanceAllocation" WHERE "sourceJournalId" IN ($1,$2) GROUP BY "sourceJournalId"',
          [source.journalId, debtJournal],
        )
      ).rows;
      for (const id of [source.journalId, debtJournal])
        assert.equal(
          new Decimal(
            allocated.find((a) => a.sourceJournalId === id).amount,
          ).toFixed(2),
          "50000.00",
        );
      const postings = (
        await admin.query(
          'SELECT a.kind,sum(p.debit)::text debit,sum(p.credit)::text credit FROM "FinancePosting" p JOIN "FinanceAccount" a ON a.id=p."accountId" WHERE p."journalId"=$1 GROUP BY a.kind',
          [source.journalId],
        )
      ).rows;
      assert.equal(
        new Decimal(postings.find((p) => p.kind === "CUSTOMER").debit).toFixed(
          2,
        ),
        "100000.00",
      );
      assert.equal(
        new Decimal(postings.find((p) => p.kind === "REVENUE").credit).toFixed(
          2,
        ),
        "83333.33",
      );
      assert.equal(
        new Decimal(postings.find((p) => p.kind === "VAT").credit).toFixed(2),
        "16666.67",
      );
      assert.equal(
        (
          await admin.query(
            'SELECT count(*)::int n FROM "FinanceFundMovement" WHERE "operationId"=$1',
            [debt.id],
          )
        ).rows[0].n,
        0,
      );
      assert.equal(
        (
          await admin.query(
            'SELECT count(*)::int n FROM (SELECT p."journalId" FROM "FinancePosting" p WHERE p."activityId"=$1 GROUP BY p."journalId" HAVING sum(p.debit)<>sum(p.credit)) invalid',
            [activity],
          )
        ).rows[0].n,
        0,
      );
      checks.push(
        "M020-source-tax-revenue-allocation-fund-movement-and-balanced-journal-reconciliation",
      );
      checks.push(
        "M020-approved-sale-100000-two-collections-30000-20000-leaves50000",
        "M020-DEBT50000-PAY20000-PAY30000-leaves0",
        "M020-November-December-historical-AR-AP-open-close",
      );
      const sums = async () =>
        (
          await admin.query(
            'SELECT coalesce(sum(p.debit-p.credit) FILTER(WHERE a.kind=\'REVENUE\'),0)::text revenue,coalesce(sum(p.debit-p.credit) FILTER(WHERE a.kind=\'EXPENSE\'),0)::text expense FROM "FinancePosting" p JOIN "FinanceAccount" a ON a.id=p."accountId" WHERE p."activityId"=$1',
            [activity],
          )
        ).rows[0];
      const before = await sums();
      const payload = await operation("COLLECT", "1.00", "2026-12-06", {
        accountId: source.accountId,
        sourceJournalId: source.journalId,
        fundAccountId: cash,
        method: "CASH",
      });
      const replay = await ok(call("finance/collect", payload));
      assert.equal((await ok(call("finance/collect", payload))).id, replay.id);
      assert.equal(
        (await call("finance/collect", { ...payload, amount: "2.00" })).status,
        409,
      );
      assert.deepEqual(await sums(), before);
      const reverse = (journalId: string, date = "2026-12-07") =>
        ok(
          call("finance/reversals", {
            journalId,
            idempotencyKey: randomUUID(),
            bookedOn: date,
            reason: "FIN02-A kontrollü ters kayıt",
          }),
        );
      await reverse(await journalOf(replay.id));
      assert.equal((await ar()).outstanding, "50000.00");
      for (const [kind, endpoint, amount, extra] of [
        [
          "COLLECT",
          "collect",
          "0",
          {
            accountId: source.accountId,
            sourceJournalId: source.journalId,
            fundAccountId: cash,
            method: "CASH",
          },
        ],
        [
          "COLLECT",
          "collect",
          "50000.01",
          {
            accountId: source.accountId,
            sourceJournalId: source.journalId,
            fundAccountId: cash,
            method: "CASH",
          },
        ],
        [
          "PAY",
          "pay",
          "1",
          {
            accountId: supplierAccount,
            sourceJournalId: debtJournal,
            fundAccountId: bank,
            method: "BANK",
          },
        ],
      ] as const) {
        const response = await call(
          `finance/${endpoint}`,
          await operation(kind, amount, "2026-12-08", extra),
        );
        assert.ok(response.status >= 400);
      }
      const concurrent = await Promise.all([
        operation("COLLECT", "40000", "2026-12-09", {
          accountId: source.accountId,
          sourceJournalId: source.journalId,
          fundAccountId: cash,
          method: "CASH",
        }),
        operation("COLLECT", "40000", "2026-12-09", {
          accountId: source.accountId,
          sourceJournalId: source.journalId,
          fundAccountId: cash,
          method: "CASH",
        }),
      ]);
      const results = await Promise.all(
        concurrent.map((p) => call("finance/collect", p)),
      );
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
      const winner = await results.find((r) => r.ok)!.json();
      await reverse(await journalOf(winner.id), "2026-12-10");
      assert.equal((await ar()).outstanding, "50000.00");
      assert.equal(
        (
          await call("finance/reversals", {
            journalId: source.journalId,
            idempotencyKey: randomUUID(),
            bookedOn: "2026-12-10",
            reason: "Bağımlı kaynak reddi",
          })
        ).status,
        409,
      );
      checks.push(
        "M020-replay-payload-conflict-zero-overpayment-rejected",
        "M020-concurrent-collection-serialized-and-reversed",
        "M020-collection-does-not-book-revenue-or-expense",
        "M020-dependent-sale-reversal-rejected",
      );
      const parallelDebt = await record("DEBT", "debt", "100", "2026-12-08", {
          accountId: supplierAccount,
          dueOn: "2026-12-15",
        }),
        parallelJournal = await journalOf(parallelDebt.id);
      const payInputs = await Promise.all([
        operation("PAY", "80", "2026-12-09", {
          accountId: supplierAccount,
          sourceJournalId: parallelJournal,
          fundAccountId: bank,
          method: "BANK",
        }),
        operation("PAY", "80", "2026-12-09", {
          accountId: supplierAccount,
          sourceJournalId: parallelJournal,
          fundAccountId: bank,
          method: "BANK",
        }),
      ]);
      const payResults = await Promise.all(
        payInputs.map((p) => call("finance/pay", p)),
      );
      assert.deepEqual(payResults.map((r) => r.status).sort(), [200, 409]);
      await reverse(
        await journalOf((await payResults.find((r) => r.ok)!.json()).id),
        "2026-12-10",
      );
      await record("PAY", "pay", "100", "2026-12-11", {
        accountId: supplierAccount,
        sourceJournalId: parallelJournal,
        fundAccountId: bank,
        method: "BANK",
      });
      const journalCount = async () =>
        (
          await admin.query(
            'SELECT count(*)::int n FROM "FinanceJournal" WHERE "activityId"=$1',
            [activity],
          )
        ).rows[0].n;
      const countBefore = await journalCount();
      for (const extra of [
        { amount: "-1.00" },
        { currency: "USD" },
        { fundAccountId: bank, method: "CASH" },
        { accountId: supplierAccount },
        { legalEntityId: ids.otherCompany },
      ]) {
        const invalid = {
          ...(await operation("COLLECT", "1.00", "2026-12-12", {
            accountId: source.accountId,
            sourceJournalId: source.journalId,
            fundAccountId: cash,
            method: "CASH",
          })),
          ...extra,
        };
        assert.ok((await call("finance/collect", invalid)).status >= 400);
      }
      assert.equal(await journalCount(), countBefore);
      checks.push(
        "M020-concurrent-PAY-payment-reversal-and-full-close",
        "M020-negative-wrong-currency-fund-party-company-rejected-no-partial-journal",
      );
      const canceled = await record("DEBT", "debt", "10.10", "2026-12-12", {
        accountId: supplierAccount,
        dueOn: "2026-12-15",
      });
      await reverse(await journalOf(canceled.id), "2026-12-13");
      const canceledReport = await report("obligations", "SUPPLIER", {
        account: supplierAccount,
      });
      assert.equal(canceledReport.filteredTotals[0].canceled, "10.10");
      assert.equal(canceledReport.filteredTotals[0].outstanding, "0.00");
      checks.push("M020-unallocated-source-reversal-and-canceled-source-total");
      console.log("FIN02A_ECONOMIC_SCENARIOS_PASS");
      // Actual canonical commands: each side has over 205 real account movements.
      for (let i = 0; i < 104; i++) {
        const small = await sale(0.025, 0, "2026-11-02");
        await record("COLLECT", "collect", "1.00", "2026-11-03", {
          accountId: small.accountId,
          sourceJournalId: small.journalId,
          fundAccountId: cash,
          method: "CASH",
        });
        const d = await record("DEBT", "debt", "1.00", "2026-11-02", {
          accountId: supplierAccount,
          dueOn: "2026-11-15",
        });
        await record("PAY", "pay", "1.00", "2026-11-03", {
          accountId: supplierAccount,
          sourceJournalId: await journalOf(d.id),
          fundAccountId: bank,
          method: "BANK",
        });
      }
      for (const [party, account] of [
        ["CUSTOMER", source.accountId],
        ["SUPPLIER", supplierAccount],
      ]) {
        const pages = [];
        let expectedOpening = "0.00",
          count = 0;
        for (let page = 0; ; page++) {
          const r = await report("statement", party, {
            account,
            page: String(page),
          });
          assert.equal(r.carried, expectedOpening);
          count += r.rows.length;
          pages.push(...r.rows.map((x: { id: string }) => x.id));
          expectedOpening = r.rows.at(-1)?.balance ?? expectedOpening;
          if (!r.hasMore) {
            assert.equal(expectedOpening, r.closing);
            break;
          }
        }
        assert.ok(count >= 205);
        assert.equal(new Set(pages).size, pages.length);
        for (const reportType of ["obligations", "history"]) {
          const r = await report(reportType, party, { account });
          assert.ok(r.total > 100);
          assert.equal(r.rows.length, 50);
        }
      }
      checks.push(
        "M020-205-plus-real-movements-per-party-page-carry-and-no-duplicates",
        "M020-history-and-obligations-real-server-pagination",
      );
      console.log("FIN02A_205_MOVEMENTS_PAGINATION_PASS");
      const filtered = await report("obligations", "CUSTOMER", {
        segment: "Reklamcı",
        city: "İstanbul",
        district: "Kadıköy",
      });
      assert.ok(filtered.total > 0);
      const empty = await report("obligations", "CUSTOMER", { city: "Ankara" });
      assert.equal(empty.total, 0);
      assert.ok(empty.generalCount > 100);
      checks.push(
        "M020-canonical-customer-segment-location-and-filtered-totals",
      );
      const samples: object[] = [];
      const original = Client.prototype.query;
      let countQueries = 0,
        measuring = false;
      Client.prototype.query = function (
        this: Client,
        ...args: Parameters<Client["query"]>
      ) {
        if (measuring) countQueries++;
        return Reflect.apply(original, this, args);
      } as Client["query"];
      try {
        for (const [name, endpoint] of [
          ["receivables", "view?report=obligations&party=CUSTOMER"],
          ["payables", "view?report=obligations&party=SUPPLIER"],
          [
            "statement",
            `view?report=statement&party=CUSTOMER&account=${source.accountId}`,
          ],
          ["collections", "view?report=history&party=CUSTOMER"],
          ["payments", "view?report=history&party=SUPPLIER"],
          [
            "pdf",
            `download?report=statement&party=CUSTOMER&account=${source.accountId}&format=pdf`,
          ],
          [
            "xlsx",
            `download?report=statement&party=CUSTOMER&account=${source.accountId}&format=xlsx`,
          ],
        ])
          for (let i = 0; i < 10; i++) {
            const start = performance.now(),
              memory = process.memoryUsage();
            countQueries = 0;
            measuring = true;
            const r = await call(
              `finance/reports/${endpoint}&from=2026-11-01&through=2026-12-31`,
            );
            const bytes = await r.arrayBuffer();
            measuring = false;
            assert.equal(r.status, 200);
            samples.push({
              name,
              ms: performance.now() - start,
              driverCalls: countQueries,
              bytes: bytes.byteLength,
              heapDelta: process.memoryUsage().heapUsed - memory.heapUsed,
              rssDelta: process.memoryUsage().rss - memory.rss,
            });
          }
      } finally {
        Client.prototype.query = original;
      }
      writeFileSync(
        "reports/PUSULA_FINANCE02_A_PERFORMANCE_20261128.json",
        JSON.stringify(
          {
            environment: "loopback-synthetic-M020-handler",
            samples,
            internalStoredFunctionSql: "NOT_MEASURED",
            production: false,
          },
          null,
          2,
        ),
      );
      mkdirSync("reports/samples/finance02-a", { recursive: true });
      for (const party of ["CUSTOMER", "SUPPLIER"])
        for (const reportType of ["obligations", "history", "statement"])
          for (const format of ["pdf", "xlsx", "csv"]) {
            const account =
              party === "CUSTOMER" ? source.accountId : supplierAccount;
            const r = await call(
              `finance/reports/download?${new URLSearchParams({ party, report: reportType, account, format, from: "2026-11-01", through: "2026-12-31" })}`,
            );
            assert.equal(r.status, 200);
            assert.match(r.headers.get("Cache-Control") ?? "", /no-store/);
            const bytes = Buffer.from(await r.arrayBuffer());
            assert.ok(bytes.length > 100);
            if (format === "pdf")
              assert.equal(bytes.subarray(0, 4).toString(), "%PDF");
            if (format === "xlsx")
              assert.equal(bytes.subarray(0, 2).toString(), "PK");
            if (reportType === "statement") {
              const [raw] = (
                await admin.query(
                  `SELECT coalesce(sum(p.debit-p.credit) FILTER(WHERE j."bookedOn"<'2026-11-01'),0)::text opening,coalesce(sum(p.debit-p.credit),0)::text closing,coalesce(sum(p.debit) FILTER(WHERE j."bookedOn">='2026-11-01'),0)::text debit,coalesce(sum(p.credit) FILTER(WHERE j."bookedOn">='2026-11-01'),0)::text credit,count(*) FILTER(WHERE j."bookedOn">='2026-11-01')::int total FROM "FinancePosting" p JOIN "FinanceJournal" j ON j.id=p."journalId" WHERE p."accountId"=$1 AND j."bookedOn"<='2026-12-31'`,
                  [account],
                )
              ).rows;
              const expected = {
                ...raw,
                opening: new Decimal(raw.opening)
                  .times(party === "SUPPLIER" ? -1 : 1)
                  .toFixed(2),
                closing: new Decimal(raw.closing)
                  .times(party === "SUPPLIER" ? -1 : 1)
                  .toFixed(2),
                party,
              };
              const dto = await report("statement", party, { account });
              assert.equal(dto.closing, expected.closing);
              assert.equal(dto.total, expected.total);
              await checkStatementExport(format, bytes, expected);
            }
            writeFileSync(
              `reports/samples/finance02-a/${party}-${reportType}.${format}`,
              bytes,
            );
          }
      checks.push(
        "M020-six-report-types-PDF-XLSX-CSV-server-authorized-whole-scope",
        "M020-ten-samples-each-five-reads-and-PDF-XLSX",
      );
      console.log("FIN02A_EXPORT_AND_PERFORMANCE_PASS");
    }
    const exportPath = `finance/reports/download?report=statement&party=CUSTOMER&account=${source.accountId}&from=2026-11-01&through=2026-12-31&format=csv`;
    await admin.query(
      'UPDATE "AuthSession" SET "stepUpAt"=NULL WHERE "userId"=$1',
      [user.user.id],
    );
    renewedAt = Date.now();
    assert.equal((await call(exportPath)).status, 403);
    assert.equal(
      (
        await authCall("/step-up", {
          password,
          code: await createOTP(otpSecret).totp(),
        })
      ).status,
      200,
    );
    checks.push(
      "M020-new-finance-export-step-up-expiry-denied-and-real-TOTP-renewal",
    );
    await admin.query(
      'DELETE FROM "RolePermission" WHERE "roleId"=$1 AND "permissionId"=\'reports.export\'',
      [role],
    );
    assert.equal((await call(exportPath)).status, 403);
    await admin.query(
      'INSERT INTO "RolePermission"("roleId","permissionId") VALUES($1,\'reports.export\')',
      [role],
    );
    const deny = randomUUID();
    await admin.query(
      'INSERT INTO "UserPermissionOverride"(id,"tenantId","membershipId","permissionId",effect,"scopeId") VALUES($1,$2,$3,\'finance.accounts\',\'DENY\',$4)',
      [deny, ids.tenant, membership, scopeId],
    );
    assert.equal((await call(exportPath)).status, 403);
    await admin.query('DELETE FROM "UserPermissionOverride" WHERE id=$1', [
      deny,
    ]);
    await admin.query(
      'UPDATE "PermissionScope" SET kind=\'OWN\',"legalEntityId"=$2 WHERE id=$1',
      [scopeId, ids.company],
    );
    assert.equal((await call(exportPath)).status, 403);
    await admin.query(
      'UPDATE "PermissionScope" SET kind=\'TENANT\',"legalEntityId"=NULL WHERE id=$1',
      [scopeId],
    );
    assert.equal(
      (
        await call(exportPath, undefined, {
          company: ids.otherCompany,
          activity: "",
        })
      ).status,
      404,
    );
    const otherTenantCompany = (
      await admin.query(
        'SELECT id FROM "LegalEntity" WHERE "tenantId"<>$1 LIMIT 1',
        [ids.tenant],
      )
    ).rows[0].id;
    assert.ok(
      [403, 404].includes(
        (
          await call(exportPath, undefined, {
            company: otherTenantCompany,
            activity: "",
          })
        ).status,
      ),
    );
    checks.push(
      "M020-revoke-export-DENY-OWN-partial-total-fail-closed-cross-company",
    );
    const hrActivity = (
      await admin.query(
        'SELECT "activityId" FROM "EmployeeFinanceEvent" WHERE "tenantId"=$1 AND "legalEntityId"=$2 AND "activityId" IS NOT NULL LIMIT 1',
        [ids.tenant, ids.company],
      )
    ).rows[0]?.activityId;
    assert.ok(hrActivity);
    const salaryDeny = randomUUID();
    await admin.query(
      'INSERT INTO "UserPermissionOverride"(id,"tenantId","membershipId","permissionId",effect,"scopeId") VALUES($1,$2,$3,\'payroll.view\',\'DENY\',$4)',
      [salaryDeny, ids.tenant, membership, scopeId],
    );
    for (const endpoint of [
      "view?report=history&party=SUPPLIER",
      "download?report=obligations&party=SUPPLIER&format=csv",
    ])
      assert.equal(
        (
          await call(
            `finance/reports/${endpoint}&from=2026-11-01&through=2026-12-31`,
            undefined,
            { activity: hrActivity },
          )
        ).status,
        403,
      );
    await admin.query('DELETE FROM "UserPermissionOverride" WHERE id=$1', [
      salaryDeny,
    ]);
    const legacy = (
      await admin.query(
        'SELECT "activityId" FROM "FinanceExpense" WHERE "tenantId"=$1 AND "legalEntityId"=$2 AND category=\'STAFF\' AND "activityId" IS NOT NULL LIMIT 1',
        [ids.tenant, ids.company],
      )
    ).rows[0]?.activityId;
    assert.ok(legacy);
    assert.equal(
      (
        await call(
          "finance/reports/view?report=history&party=SUPPLIER&from=2026-11-01&through=2026-12-31",
          undefined,
          { activity: legacy },
        )
      ).status,
      403,
    );
    checks.push(
      "M020-new-general-history-export-HR-sensitive-scope-fail-closed",
    );
    console.log("FIN02A_SECURITY_PASS");
    const uiSource = await sale(125, 0); // 5,000 TRY source for real UI partial collection.
    const uiDebt = await record("DEBT", "debt", "5000", "2026-11-01", {
      accountId: supplierAccount,
      dueOn: "2026-11-15",
    });
    const { verifyFinance02ABrowser } =
      await import("./verify-finance02-a-browser");
    checks.push(
      ...(await verifyFinance02ABrowser(
        admin,
        target,
        { email, password, secret, otpSecret, role },
        {
          ...ids,
          activity,
          customerName,
          customer: customer.id,
          supplier: supplier.id,
          customerAccount: source.accountId,
          supplierAccount,
          cash,
          bank,
          source: uiSource.journalId,
          debt: await journalOf(uiDebt.id),
        },
        async () => {
          await db.$disconnect();
          await auth.db.$disconnect();
          admin = await restartPostgres();
        },
      )),
    );
    checks.push("M020-history-still20-after-economic-and-browser-acceptance");
    assert.equal((await realR2History(admin)).length, 20);
    await db.$disconnect();
    assert.ok((await report("obligations", "CUSTOMER")).total > 100);
    checks.push("M020-new-Prisma-connection-persists-source-and-balances");
    writeFileSync(
      "reports/PUSULA_FINANCE02_A_SERVICE_20261128.json",
      JSON.stringify(
        {
          status: "PASS",
          checks,
          remoteConnections: false,
          firstCollectionJournal: firstId
            ? await journalOf(firstId)
            : undefined,
        },
        null,
        2,
      ),
    );
    completed = true;
    return checks;
  } finally {
    writeFileSync(
      "reports/PUSULA_FINANCE02_A_SERVICE_PROGRESS_20261128.json",
      JSON.stringify(
        { status: completed ? "PASS" : "PARTIAL", probe, checks },
        null,
        2,
      ),
    );
    await db.$disconnect();
    await auth.db.$disconnect();
    delete process.env.PUSULA_HR_LEDGER_FIXTURE;
    delete process.env.PUSULA_HR_LEDGER02_FIXTURE;
  }
}
