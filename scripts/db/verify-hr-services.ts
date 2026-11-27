import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { basename, join } from "node:path";
import { writeFileSync } from "node:fs";
import { Pool, type Client } from "pg";
import { createOTP } from "@better-auth/utils/otp";
import { base32 } from "@better-auth/utils/base32";
import { permissions } from "../../src/lib/auth/catalog";
import {
  employeeFinanceCommand,
  type EmployeeFinanceCommand,
} from "../../src/lib/employee-finance-contracts";
import { localR2Workspace, type LocalR2Target } from "./local-r2-setup";
import { verifyHrBrowser } from "./verify-hr-browser";

export async function verifyHrServices(
  admin: Client,
  target: LocalR2Target,
  ids: { tenant: string; company: string; activity: string },
  browserAcceptance = false,
) {
  const checks: string[] = [];
  // Match setup-authorization.ts: app audit writes need SELECT for INSERT RETURNING.
  // The disposable runtime keeps the existing FORCE RLS and immutable audit trigger.
  await admin.query('GRANT SELECT,INSERT ON "AuditEvent" TO pusula_test_runtime');
  const password = randomBytes(32).toString("base64url"),
    secret = randomBytes(48).toString("base64url");
  const url = (role: string) =>
    `postgresql://${role}:${password}@127.0.0.1:${target.port}/${target.database}?sslmode=disable`;
  Object.assign(process.env, {
    PUSULA_DB02_FIXTURE: basename(target.directory),
    PUSULA_DB02_WORKSPACE: localR2Workspace(),
    PUSULA_AUTH_E2E: "1",
    PUSULA_HR_LEDGER_FIXTURE: "1",
    DATABASE_URL: url("pusula_test_runtime"),
    TEST_DATABASE_URL: url("pusula_test_runtime"),
    AUTH_DATABASE_URL: url("pusula_test_auth"),
    AUTH_SECRET: secret,
    BETTER_AUTH_URL: "http://127.0.0.1:3000",
  });
  const { createAuth, provisionIdentity, authRequest, activeSession } =
    await import("../../src/server/auth/core");
  const { createDatabase } = await import("../../src/server/db/client");
  const { cloudRequest } = await import("../../src/server/cloud/handler");
  const auth = createAuth(url("pusula_test_auth"), secret, true),
    db = createDatabase(url("pusula_test_runtime"), true);
  const pool = new Pool({
    host: "127.0.0.1",
    port: target.port,
    database: target.database,
    user: "pusula_test_runtime",
    max: 3,
  });
  const activity: string = randomUUID(),
    role = `HR019_${randomUUID()}`,
    membership = randomUUID(),
    scopeId = randomUUID();
  await admin.query(
    'INSERT INTO "Activity"(id,"tenantId","legalEntityId",name) VALUES($1,$2,$3,$4)',
    [activity, ids.tenant, ids.company, "HR019 economic fixture"],
  );
  const s = { legalEntityId: ids.company, activityId: activity };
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
    for (const c of r.headers.getSetCookie()) {
      const p = c.split(";")[0],
        i = p.indexOf("=");
      cookies.set(p.slice(0, i), p.slice(i + 1));
    }
    return r;
  };
  const call = async (
    path: string,
    body?: object,
    extra: Record<string, string> = {},
  ) =>
    cloudRequest(
      new Request(
        `http://127.0.0.1:3000/api/cloud/workspace/${path}${path.includes("?") ? "&" : "?"}${new URLSearchParams({ company: ids.company, activity, ...extra })}`,
        {
          method: body ? "POST" : "GET",
          headers: headers(),
          body: body ? JSON.stringify(body) : undefined,
        },
      ),
      db,
      auth,
    );
  const ok = async (r: Promise<Response>) => {
    const response = await r;
    const data = await response.json();
    assert.equal(
      response.status,
      200,
      `HANDLER_${response.status}_${data.error ?? ""}`,
    );
    return data;
  };
  try {
    const email = `hr019-${randomUUID()}@example.invalid`;
    const user = await provisionIdentity(() =>
      auth.auth.api.signUpEmail({
        body: { name: "Synthetic HR operator", email, password },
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
    const enabled = await ok(authCall("/two-factor/enable", { password }));
    const encodedSecret = new URL(enabled.totpURI).searchParams.get("secret");
    assert.ok(encodedSecret);
    const otpSecret = new TextDecoder().decode(base32.decode(encodedSecret));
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
    checks.push("real-better-auth-enrollment-totp-step-up-no-bypass");
    await ok(call("people/categories/seed", s));
    const employee = async (name: string) => {
      const { id } = await ok(
        call("people/employees", {
          ...s,
          requestKey: randomUUID(),
          name,
          phone: "",
          email: "",
          departmentId: null,
          jobTitle: "Synthetic",
          startedOn: "2026-11-01",
          endedOn: null,
          active: true,
        }),
      );
      await ok(
        call(`people/employees/${id}/salary`, {
          ...s,
          requestKey: randomUUID(),
          amount: "40000",
          currency: "TRY",
          validFrom: "2026-11-01",
          validTo: null,
          paymentDay: 5,
          reason: "Synthetic salary",
        }),
      );
      return id as string;
    };
    const emp = await employee("HR Ledger operator employee"),
      other = await employee("HR Ledger second employee");
    const cash = (
      await ok(
        call("finance/funds", {
          ...s,
          kind: "CASH",
          label: "HR019 synthetic cash",
        }),
      )
    ).id as string;
    const bank = (
      await ok(
        call("finance/funds", {
          ...s,
          kind: "BANK",
          label: "HR019 synthetic bank",
        }),
      )
    ).id as string;
    for (const fund of [cash, bank]) {
      const intent = await ok(
        call("finance/intents", {
          ...s,
          kind: "OPEN",
          clientKey: randomUUID(),
        }),
      );
      await ok(
        call("finance/fund-opening", {
          ...s,
          intentId: intent.id,
          idempotencyKey: randomUUID(),
          currency: "TRY",
          amount: "500000",
          fundAccountId: fund,
          bookedOn: "2026-11-01",
          reason: "Synthetic opening",
        }),
      );
    }
    const cat = (
      await ok(
        call("people/categories", {
          ...s,
          requestKey: randomUUID(),
          name: "HR019 fuel",
          parentId: null,
          active: true,
          sensitive: false,
          position: 0,
        }),
      )
    ).id as string;
    const payload = (
      action: EmployeeFinanceCommand["action"],
      amount: string,
      extra: Partial<EmployeeFinanceCommand> = {},
    ) =>
      employeeFinanceCommand.parse({
        ...s,
        action,
        employeeId: emp,
        idempotencyKey: randomUUID(),
        intentKey: randomUUID(),
        bookedOn: "2026-11-02",
        currency: "TRY",
        amount,
        reason: `Synthetic ${action}`,
        confirmed: true,
        ...extra,
      });
    const command = async (
      action: EmployeeFinanceCommand["action"],
      amount: string,
      extra: Partial<EmployeeFinanceCommand> = {},
    ) =>
      (
        await ok(
          call("employee-finance/commands", payload(action, amount, extra)),
        )
      ).id as string;
    const totals = async (id = emp) =>
      ok(call("employee-finance/report", undefined, { employee: id }));
    const checkTotals = async (expected: Record<string, string>, id = emp) => {
      const t = await totals(id);
      const values = { ...t.totals, ...t.cash };
      for (const [k, v] of Object.entries(expected))
        assert.equal(Number(values[k]), Number(v), k);
    };
    const payroll = await command("ACCRUE", "40000", { year: 2026, month: 11 });
    await checkTotals({
      payrollDue: "40000",
      expense: "40000",
      netCashOut: "0",
    });
    checks.push("40000-accrual-expense-liability-no-cash");
    await command("PAY", "15000", { targetId: payroll, fundAccountId: cash });
    await checkTotals({
      payrollDue: "25000",
      expense: "40000",
      netCashOut: "15000",
    });
    checks.push("15000-partial-pay-no-second-expense");
    const advance = await command("ADVANCE", "10000", {
      employeeId: other,
      fundAccountId: bank,
    });
    const salary2 = await command("ACCRUE", "40000", {
      employeeId: other,
      year: 2026,
      month: 11,
    });
    await command("OFFSET", "10000", {
      employeeId: other,
      targetId: salary2,
      secondaryId: advance,
    });
    await command("PAY", "30000", {
      employeeId: other,
      targetId: salary2,
      fundAccountId: bank,
    });
    await checkTotals(
      { payrollDue: "0", advance: "0", expense: "40000", netCashOut: "40000" },
      other,
    );
    checks.push("advance10000-offset-pay30000-canonical40000");
    const work = await command("WORK", "2000", {
      fundAccountId: cash,
      purpose: "Synthetic fuel",
    });
    await checkTotals({ workFund: "2000", expense: "40000" });
    await command("SPEND", "1650", {
      targetId: work,
      categoryId: cat,
    });
    await checkTotals({
      workFund: "350",
      expense: "41650",
      netCashOut: "17000",
    });
    const returned = await command("WORK_RETURN", "350", {
      targetId: work,
      fundAccountId: cash,
    });
    await checkTotals({ workFund: "0", expense: "41650", netCashOut: "16650" });
    checks.push("work2000-spend1650-return350-no-double-cash");
    const reimb = await command("REIMBURSE", "750", { categoryId: cat });
    await checkTotals({
      reimbursement: "750",
      expense: "42400",
      netCashOut: "16650",
    });
    await command("REIMBURSE_PAY", "750", {
      targetId: reimb,
      fundAccountId: bank,
    });
    await checkTotals({
      reimbursement: "0",
      expense: "42400",
      netCashOut: "17400",
    });
    checks.push("own750-reimbursement-no-double-expense");
    const work2 = await command("WORK", "2000", { fundAccountId: bank });
    const over = await command("SPEND", "2300", {
      targetId: work2,
      categoryId: cat,
      allowReimbursement: true,
    });
    await checkTotals({
      workFund: "0",
      reimbursement: "300",
      expense: "44700",
      netCashOut: "19400",
    });
    await command("REIMBURSE_PAY", "300", {
      targetId: over,
      fundAccountId: bank,
    });
    await checkTotals({
      reimbursement: "0",
      expense: "44700",
      netCashOut: "19700",
    });
    checks.push("overspend2300-work2000-reimbursement300-nonnegative");
    await command("BONUS", "3000", { targetId: payroll });
    await command("OVERTIME", "2000", {
      targetId: payroll,
      quantity: "10",
      unitRate: "200",
    });
    await checkTotals({ payrollDue: "30000", expense: "49700" });
    checks.push("bonus3000-overtime2000-separate-unpaid-accrual");
    const repeated = payload("ADVANCE", "100", { fundAccountId: cash });
    const first = await ok(call("employee-finance/commands", repeated));
    const replay = await ok(call("employee-finance/commands", repeated));
    assert.equal(first.id, replay.id);
    assert.equal(
      (await call("employee-finance/commands", { ...repeated, amount: "101" }))
        .status,
      409,
    );
    checks.push("intent-request-replay-and-conflict-no-duplicate");
    const reject = async (
      action: EmployeeFinanceCommand["action"],
      amount: string,
      extra: Partial<EmployeeFinanceCommand>,
    ) =>
      assert.equal(
        (
          await call(
            "employee-finance/commands",
            payload(action, amount, extra),
          )
        ).status,
        409,
      );
    await reject("PAY", "99999", { targetId: payroll, fundAccountId: cash });
    await reject("OFFSET", "1", { targetId: payroll, secondaryId: advance });
    await reject("WORK_RETURN", "1", { targetId: work, fundAccountId: cash });
    await reject("SPEND", "1", { targetId: work, categoryId: cat });
    await reject("REVERSE", "2000", { targetId: work });
    checks.push(
      "overpay-overreturn-cross-employee-overdraw-dependent-reversal-denied",
    );
    const rev = await command("REVERSE", "350", { targetId: returned });
    await checkTotals({ workFund: "350" });
    await command("WORK_RETURN", "350", {
      targetId: work,
      fundAccountId: cash,
    });
    checks.push("compensating-reversal-and-dependency-integrity");
    void rev;
    const concurrent = await Promise.all([
      call(
        "employee-finance/commands",
        payload("PAY", "20000", { targetId: payroll, fundAccountId: cash }),
      ),
      call(
        "employee-finance/commands",
        payload("PAY", "20000", { targetId: payroll, fundAccountId: cash }),
      ),
    ]);
    assert.deepEqual(concurrent.map((x) => x.status).sort(), [200, 409]);
    await checkTotals({ payrollDue: "10000" });
    checks.push("concurrent-pay-cannot-overdraw-liability");
    const runtime = async <T>(
      run: (c: import("pg").PoolClient) => Promise<T>,
      company = ids.company,
      act = activity,
      tenant = ids.tenant,
    ) => {
      const c = await pool.connect();
      try {
        await c.query("BEGIN");
        await c.query(
          "SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id',$2,true),set_config('app.legal_entity_id',$3,true),set_config('app.activity_id',$4,true)",
          [user.user.id, tenant, company, act],
        );
        const r = await run(c);
        await c.query("COMMIT");
        return r;
      } catch (e) {
        await c.query("ROLLBACK");
        throw e;
      } finally {
        c.release();
      }
    };
    for (const table of [
      "EmployeeFinanceEvent",
      "EmployeeFinanceAccount",
      "FinanceJournal",
      "FinancePosting",
    ]) {
      await assert.rejects(() =>
        runtime((c) => c.query(`DELETE FROM "${table}"`)),
      );
      await assert.rejects(() =>
        runtime((c) =>
          c.query(`UPDATE "${table}" SET "createdById"='invalid'`),
        ),
      );
    }
    checks.push("runtime-direct-domain-and-ledger-dml-denied");
    const override = randomUUID();
    await admin.query(
      'INSERT INTO "UserPermissionOverride"(id,"tenantId","membershipId","permissionId",effect,"scopeId") VALUES($1,$2,$3,\'payroll.view\',\'DENY\',$4)',
      [override, ids.tenant, membership, scopeId],
    );
    assert.equal(
      (await call("employee-finance/events", undefined, { domain: "payroll" }))
        .status,
      403,
    );
    assert.equal((await call("finance/b-funds")).status, 403);
    assert.equal(
      (
        await runtime((c) =>
          c.query(
            "SELECT x.id FROM \"EmployeeFinanceEvent\" x WHERE kind='ACCRUE'",
          ),
        )
      ).rowCount,
      0,
    );
    const hidden = await runtime(async (c) =>
      c.query(
        'SELECT p.id FROM "FinancePosting" p JOIN "FinanceJournal" j ON j.id=p."journalId" WHERE j."sourceKey" LIKE \'HR019:%\' AND p."journalId"=$1',
        [
          (
            await admin.query(
              'SELECT "journalId" FROM "EmployeeFinanceEvent" WHERE id=$1',
              [payroll],
            )
          ).rows[0].journalId,
        ],
      ),
    );
    assert.equal(hidden.rowCount, 0);
    checks.push(
      "explicit-deny-hides-salary-api-sql-posting-and-generic-finance",
    );
    await admin.query('DELETE FROM "UserPermissionOverride" WHERE id=$1', [
      override,
    ]);
    const session = await activeSession(headers(), auth);
    assert.ok(session);
    await auth.db.authSession.update({
      where: { id: session.session.id },
      data: { stepUpAt: new Date(0) },
    });
    assert.equal(
      (
        await call(
          "employee-finance/commands",
          payload("ADVANCE", "1", { fundAccountId: cash }),
        )
      ).status,
      403,
    );
    await ok(
      authCall("/step-up", {
        password,
        code: await createOTP(otpSecret).totp(),
      }),
    );
    checks.push("expired-step-up-denied-real-totp-renewal");
    const ledger = await admin.query(
      'SELECT j.id,sum(p.debit-p.credit)::text delta,count(*)::int n,j."postingCount" FROM "FinanceJournal" j JOIN "FinancePosting" p ON p."journalId"=j.id WHERE j."activityId"=$1 GROUP BY j.id HAVING sum(p.debit-p.credit)<>0 OR count(*)<>j."postingCount"',
      [activity],
    );
    assert.equal(ledger.rowCount, 0);
    const movement = await admin.query(
      'SELECT m.id FROM "FinanceFundMovement" m JOIN "FinanceOperation" o ON o.id=m."operationId" WHERE m."activityId"=$1 AND m.amount<>(SELECT sum(p.debit-p.credit) FROM "FinancePosting" p WHERE p."journalId"=o."journalId" AND p."accountId"=m."accountId")',
      [activity],
    );
    assert.equal(movement.rowCount, 0);
    checks.push("all-journal-posting-fund-movements-reconcile");
    const daily = await ok(
      call("finance/daily-summary", undefined, {
        from: "2026-11-01",
        through: "2026-11-30",
      }),
    );
    assert.equal(Number(daily.expensesNet), 89700);
    assert.equal(Number(daily.cashMovement), -79800);
    assert.equal(Number(daily.cashOut) - Number(daily.cashIn), 79800);
    const expenses = await ok(
      call("finance/expenses", undefined, {
        from: "2026-11-01",
        through: "2026-11-30",
      }),
    );
    assert.ok(
      expenses.some(
        (x: { category: string; payment: string }) =>
          x.category === "HR019 fuel" && x.payment === "PERSONNEL",
      ),
    );
    const history = await ok(
      call("finance/history", undefined, {
        kind: "PAY",
        from: "2026-11-01",
        through: "2026-11-30",
      }),
    );
    assert.ok(history.items.some((x: { kind: string }) => x.kind === "HR_PAY"));
    checks.push("actual-daily-finance-expense-and-cash-history-reconcile");
    const correctionEmployee = await employee("HR019 correction acceptance");
    const correctionSalary = await command("ACCRUE", "40000", {
      employeeId: correctionEmployee,
      year: 2026,
      month: 11,
    });
    const adjustment = await command("ADJUST_DOWN", "500", {
      employeeId: correctionEmployee,
      targetId: correctionSalary,
    });
    await checkTotals(
      { payrollDue: "39500", expense: "39500", netCashOut: "0" },
      correctionEmployee,
    );
    await command("REVERSE", "500", {
      employeeId: correctionEmployee,
      targetId: adjustment,
    });
    await checkTotals(
      { payrollDue: "40000", expense: "40000", netCashOut: "0" },
      correctionEmployee,
    );
    checks.push("approved-period-reduction-and-reversal-no-cash");
    const concurrentEmployee = await employee("HR019 concurrency acceptance");
    const race = async (
      left: EmployeeFinanceCommand,
      right: EmployeeFinanceCommand,
    ) => {
      const responses = await Promise.all([
        call("employee-finance/commands", left),
        call("employee-finance/commands", right),
      ]);
      assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
      return (await responses.find((r) => r.status === 200)!.json())
        .id as string;
    };
    const concurrentSalary = await race(
      payload("ACCRUE", "40000", {
        employeeId: concurrentEmployee,
        year: 2026,
        month: 11,
      }),
      payload("ACCRUE", "40000", {
        employeeId: concurrentEmployee,
        year: 2026,
        month: 11,
      }),
    );
    checks.push("concurrent-same-period-only-one-accrual");
    const concurrentAdvance = await command("ADVANCE", "100", {
      employeeId: concurrentEmployee,
      fundAccountId: cash,
    });
    await race(
      payload("OFFSET", "100", {
        employeeId: concurrentEmployee,
        targetId: concurrentSalary,
        secondaryId: concurrentAdvance,
      }),
      payload("OFFSET", "100", {
        employeeId: concurrentEmployee,
        targetId: concurrentSalary,
        secondaryId: concurrentAdvance,
      }),
    );
    checks.push("concurrent-same-advance-only-one-offset");
    const concurrentWork = await command("WORK", "1000", {
      employeeId: concurrentEmployee,
      fundAccountId: cash,
    });
    await race(
      payload("SPEND", "700", {
        employeeId: concurrentEmployee,
        targetId: concurrentWork,
        categoryId: cat,
      }),
      payload("SPEND", "700", {
        employeeId: concurrentEmployee,
        targetId: concurrentWork,
        categoryId: cat,
      }),
    );
    checks.push("concurrent-work-spending-cannot-overdraw");
    const mixedWork = await command("WORK", "1000", {
      employeeId: concurrentEmployee,
      fundAccountId: cash,
    });
    await race(
      payload("SPEND", "700", {
        employeeId: concurrentEmployee,
        targetId: mixedWork,
        categoryId: cat,
      }),
      payload("WORK_RETURN", "700", {
        employeeId: concurrentEmployee,
        targetId: mixedWork,
        fundAccountId: cash,
      }),
    );
    checks.push("concurrent-work-spend-versus-return-cannot-overdraw");
    const concurrentClaim = await command("REIMBURSE", "100", {
      employeeId: concurrentEmployee,
      categoryId: cat,
    });
    const concurrentPaid = await race(
      payload("REIMBURSE_PAY", "100", {
        employeeId: concurrentEmployee,
        targetId: concurrentClaim,
        fundAccountId: cash,
      }),
      payload("REIMBURSE_PAY", "100", {
        employeeId: concurrentEmployee,
        targetId: concurrentClaim,
        fundAccountId: cash,
      }),
    );
    checks.push("concurrent-reimbursement-only-one-payment");
    await command("REVERSE", "100", {
      employeeId: concurrentEmployee,
      targetId: concurrentPaid,
    });
    await command("REVERSE", "100", {
      employeeId: concurrentEmployee,
      targetId: concurrentClaim,
    });
    for (const kind of ["PAY", "ADVANCE", "WORK"] as const) {
      const id = await command(kind, "25", {
        employeeId: concurrentEmployee,
        fundAccountId: cash,
        ...(kind === "PAY" ? { targetId: concurrentSalary } : {}),
      });
      await command("REVERSE", "25", {
        employeeId: concurrentEmployee,
        targetId: id,
      });
    }
    const reversibleWork = await command("WORK", "100", {
      employeeId: concurrentEmployee,
      fundAccountId: cash,
    });
    const reversibleSpend = await command("SPEND", "25", {
      employeeId: concurrentEmployee,
      targetId: reversibleWork,
      categoryId: cat,
    });
    await command("REVERSE", "25", {
      employeeId: concurrentEmployee,
      targetId: reversibleSpend,
    });
    const reversibleReturn = await command("WORK_RETURN", "100", {
      employeeId: concurrentEmployee,
      targetId: reversibleWork,
      fundAccountId: cash,
    });
    await command("REVERSE", "100", {
      employeeId: concurrentEmployee,
      targetId: reversibleReturn,
    });
    await command("REVERSE", "100", {
      employeeId: concurrentEmployee,
      targetId: reversibleWork,
    });
    checks.push(
      "payment-advance-work-spend-return-reimbursement-positive-reversals",
    );
    const openingReport = await ok(
      call("employee-finance/report", undefined, {
        employee: emp,
        from: "2026-11-03",
        through: "2026-11-30",
      }),
    );
    assert.equal(Number(openingReport.totals.openingPayrollDue), 10000);
    assert.equal(Number(openingReport.totals.payrollDue), 10000);
    assert.equal(Number(openingReport.totals.expense), 0);
    const beforeReport = await ok(
      call("employee-finance/report", undefined, {
        employee: emp,
        from: "2026-11-01",
        through: "2026-11-01",
      }),
    );
    assert.equal(Number(beforeReport.totals.payrollDue), 0);
    assert.equal(Number(beforeReport.totals.expense), 0);
    assert.equal(Number(beforeReport.employeeBreakdown[0].payrollDue), 0);
    checks.push("as-of-opening-closing-and-zero-future-postings-report");
    const partialHistory = await ok(
      call("employee-finance/events", undefined, {
        employee: emp,
        domain: "payroll",
        kind: "ACCRUE",
        period: "2026-11",
        status: "partial",
      }),
    );
    assert.equal(partialHistory.items.length, 1);
    assert.equal(partialHistory.items[0].id, payroll);
    const paidHistory = await ok(
      call("employee-finance/events", undefined, {
        employee: emp,
        domain: "payroll",
        kind: "PAY",
        fund: cash,
        status: "closed",
      }),
    );
    assert.ok(paidHistory.items.length >= 2);
    assert.ok(
      paidHistory.items.every(
        (row: { fundAccountId: string }) => row.fundAccountId === cash,
      ),
    );
    checks.push("real-history-kind-period-status-and-fund-filters");
    const expenseBreakdown = await totals();
    assert.equal(Number(expenseBreakdown.totals.salaryExpense), 40000);
    assert.equal(Number(expenseBreakdown.totals.bonusExpense), 3000);
    assert.equal(Number(expenseBreakdown.totals.overtimeExpense), 2000);
    assert.equal(Number(expenseBreakdown.totals.operatingExpense), 4700);
    checks.push("salary-bonus-overtime-operating-expense-ledger-breakdown");
    const deny = async (permission: string, run: () => Promise<void>) => {
      const key = randomUUID();
      await admin.query(
        'INSERT INTO "UserPermissionOverride"(id,"tenantId","membershipId","permissionId",effect,"scopeId") VALUES($1,$2,$3,$4,\'DENY\',$5)',
        [key, ids.tenant, membership, permission, scopeId],
      );
      try {
        await run();
      } finally {
        await admin.query('DELETE FROM "UserPermissionOverride" WHERE id=$1', [
          key,
        ]);
      }
    };
    for (const [action, permission, extra] of [
      ["ACCRUE", "payroll.accrue", { year: 2026, month: 12 }],
      ["PAY", "payroll.pay", { targetId: payroll, fundAccountId: cash }],
      ["ADVANCE", "employeeAdvance.issue", { fundAccountId: cash }],
      [
        "OFFSET",
        "employeeAdvance.offset",
        { targetId: payroll, secondaryId: first.id },
      ],
      ["WORK", "employeeWorkFund.issue", { fundAccountId: cash }],
      [
        "SPEND",
        "employeeWorkFund.expense",
        { targetId: work, categoryId: cat },
      ],
      [
        "WORK_RETURN",
        "employeeWorkFund.return",
        { targetId: work, fundAccountId: cash },
      ],
      ["REIMBURSE", "employeeReimbursement.create", { categoryId: cat }],
      [
        "REIMBURSE_PAY",
        "employeeReimbursement.pay",
        { targetId: reimb, fundAccountId: cash },
      ],
    ] as const) {
      await deny(permission, async () => {
        const p = payload(action, "1", extra);
        assert.equal((await call("employee-finance/commands", p)).status, 403);
        await assert.rejects(
          () =>
            runtime((c) =>
              c.query("SELECT hr019_command($1::jsonb)", [JSON.stringify(p)]),
            ),
          { code: "42501" },
        );
      });
    }
    checks.push("nine-write-permission-denials-real-api-and-sql");
    for (const [domain, permission] of [
      ["advance", "employeeAdvance.view"],
      ["work", "employeeWorkFund.view"],
      ["reimbursement", "employeeReimbursement.view"],
    ])
      await deny(permission, async () => {
        assert.equal(
          (await call("employee-finance/events", undefined, { domain })).status,
          403,
        );
      });
    await deny("employeeFinance.reports.export", async () => {
      assert.equal((await call("employee-finance/export")).status, 403);
    });
    checks.push("independent-domain-read-and-export-denials");
    await deny("payroll.view", async () => {
      const visible = await ok(
        call("employee-finance/events", undefined, {
          domain: "advance",
          employee: other,
        }),
      );
      const issued = visible.items.find(
        (x: { id: string }) => x.id === advance,
      );
      assert.ok(issued);
      assert.equal(Number(issued.balance), 0);
    });
    checks.push("advance-balance-remains-authoritative-without-salary-read");
    const otherTenant = "00000000-0000-4000-8000-000000000205",
      otherCompany = "00000000-0000-4000-8000-000000000204";
    for (const args of [
      [otherCompany, activity, ids.tenant],
      [ids.company, randomUUID(), ids.tenant],
      [ids.company, activity, otherTenant],
    ])
      assert.equal(
        (
          await runtime(
            (c) => c.query('SELECT id FROM "EmployeeFinanceEvent"'),
            ...(args as [string, string, string]),
          )
        ).rowCount,
        0,
      );
    assert.ok(
      [403, 404].includes(
        (
          await call("employee-finance/events", undefined, {
            company: otherCompany,
            domain: "all",
          })
        ).status,
      ),
    );
    checks.push("cross-tenant-company-activity-api-and-sql-isolation");
    await admin.query(
      "UPDATE \"Membership\" SET status='SUSPENDED' WHERE id=$1",
      [membership],
    );
    assert.equal((await call("employee-finance/events")).status, 403);
    await admin.query("UPDATE \"Membership\" SET status='ACTIVE' WHERE id=$1", [
      membership,
    ]);
    checks.push("membership-revocation-immediate-without-shared-cache");
    const clean = await pool.query(
      "SELECT nullif(current_setting('app.user_id',true),'') u,nullif(current_setting('app.activity_id',true),'') a",
    );
    assert.equal(clean.rows[0].u, null);
    assert.equal(clean.rows[0].a, null);
    checks.push("pooled-scope-clean-after-success-and-failure");
    const samples: number[] = [];
    for (let i = 0; i < 10; i++) {
      const start = performance.now();
      await ok(
        call("employee-finance/events", undefined, {
          employee: emp,
          domain: "all",
        }),
      );
      samples.push(performance.now() - start);
    }
    const sorted = [...samples].sort((a, b) => a - b);
    writeFileSync(
      join(target.directory, "hr-service-performance.json"),
      JSON.stringify(
        {
          samplesMs: samples,
          n: 10,
          mean: samples.reduce((a, b) => a + b, 0) / 10,
          median: (sorted[4] + sorted[5]) / 2,
          min: sorted[0],
          max: sorted[9],
          p95: sorted[9],
          sqlCount: "NOT_MEASURED",
          httpHop: false,
          production: false,
        },
        null,
        2,
      ),
    );
    checks.push("ten-real-local-service-samples");
    await db.$disconnect();
    await checkTotals({ payrollDue: "10000" });
    checks.push("new-prisma-connection-preserves-economic-events");
    if (process.env.PUSULA_HR_LEDGER02_FIXTURE === "1") {
      const { verifyHrReporting } = await import("./verify-hr-reporting");
      checks.push(
        ...(await verifyHrReporting({
          admin,
          target,
          db,
          auth,
          tenant: ids.tenant,
          company: ids.company,
          activity,
          userId: user.user.id,
          role,
          membership,
          scopeId,
          cash,
          bank,
          category: cat,
          password,
          secret,
          email,
          otpSecret,
          headers,
          authCall,
          call,
          employee,
          command,
          payload,
          sql: (text, values) =>
            runtime((client) => client.query(text, values)),
        })),
      );
    }
    if (browserAcceptance) {
      const browserEmployee = await employee("HR Chrome synthetic employee");
      checks.push(
        ...(await verifyHrBrowser(
          target,
          { email, password, secret, otpSecret },
          {
            company: ids.company,
            activity,
            employee: browserEmployee,
            cash,
            category: cat,
          },
        )),
      );
    }
    return checks;
  } finally {
    await pool.end();
    await db.$disconnect();
    await auth.db.$disconnect();
    delete process.env.PUSULA_HR_LEDGER_FIXTURE;
  }
}
