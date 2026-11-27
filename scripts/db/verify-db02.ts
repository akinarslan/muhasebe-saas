import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { Client, Pool, type PoolClient } from "pg";
import { type LocalR2Target } from "./local-r2-setup";
type Ids = {
  tenant: string;
  company: string;
  activity: string;
  otherCompany: string;
  otherTenant: string;
  membership: string;
  scope: string;
};
export async function verifyDb02(
  admin: Client,
  target: LocalR2Target,
  ids: Ids,
) {
  const checks: string[] = [];
  await admin.query(
    'GRANT pusula_runtime TO pusula_test_runtime; GRANT USAGE ON SCHEMA public TO pusula_test_runtime; GRANT SELECT ON "Membership","RoleAssignment","RolePermission","PermissionScope","UserPermissionOverride","Role","Permission","LegalEntity","Activity" TO pusula_test_runtime',
  );
  const pool = new Pool({
    host: "127.0.0.1",
    port: target.port,
    database: target.database,
    user: "pusula_test_runtime",
    max: 3,
  });
  const scope = async <T>(
    run: (c: PoolClient) => Promise<T>,
    company = ids.company,
    activity: string | null = ids.activity,
  ) => {
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await c.query(
        "SELECT set_config('app.user_id','r2-synthetic-user',true),set_config('app.tenant_id',$1,true),set_config('app.legal_entity_id',$2,true),set_config('app.activity_id',$3,true)",
        [ids.tenant, company, activity ?? ""],
      );
      const v = await run(c);
      await c.query("COMMIT");
      return v;
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
  };
  const s = { legalEntityId: ids.company, activityId: ids.activity };
  const command = async (
    op: string,
    p: object,
    company = ids.company,
    activity: string | null = ids.activity,
  ) =>
    scope(
      async (c) =>
        (
          await c.query("SELECT db02_command($1,$2::jsonb) id", [
            op,
            JSON.stringify(p),
          ])
        ).rows[0].id as string,
      company,
      activity,
    );
  const employee = (name = "Synthetic employee") => ({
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
  });
  try {
    const baselinePostingCount = (
      await admin.query('SELECT count(*)::int n FROM "FinancePosting"')
    ).rows[0].n as number;
    const runtimeIdentity = (
      await pool.query(
        "SELECT current_user actor,rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user",
      )
    ).rows[0];
    assert.deepEqual(runtimeIdentity, {
      actor: "pusula_test_runtime",
      rolsuper: false,
      rolbypassrls: false,
    });
    checks.push("nonowner-nonsuper-nobypass-runtime");
    const input = employee(),
      id = await command("employee.create", input);
    assert.equal(await command("employee.create", input), id);
    checks.push("employee-create-replay-no-duplicate");
    await assert.rejects(() =>
      command("employee.create", { ...input, name: "Different" }),
    );
    checks.push("idempotency-payload-conflict");
    const concurrent = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        command("employee.create", employee(`Concurrent ${i}`)),
      ),
    );
    assert.equal(new Set(concurrent).size, 8);
    const numbers = await scope((c) =>
      c.query('SELECT number FROM "Employee" ORDER BY number'),
    );
    assert.equal(new Set(numbers.rows.map((r) => r.number)).size, 9);
    checks.push("8-concurrent-server-numbering-no-collision");
    await command("employee.edit", {
      ...input,
      id,
      name: "Updated synthetic",
      version: 1,
    });
    await assert.rejects(() =>
      command("employee.edit", { ...input, id, version: 1 }),
    );
    checks.push("employee-edit-optimistic-version");
    await command("employee.status", { ...s, id, version: 2, active: false });
    await command("employee.status", { ...s, id, version: 3, active: true });
    checks.push("soft-deactivate-reactivate");
    const dep = await command(
      "department.save",
      {
        legalEntityId: ids.company,
        activityId: null,
        requestKey: randomUUID(),
        name: "Synthetic department",
        active: true,
        position: 0,
      },
      ids.company,
      null,
    );
    await command("employee.edit", {
      ...input,
      id,
      version: 4,
      departmentId: dep,
    });
    checks.push("company-department-assignment");
    await assert.rejects(() =>
      command("employee.create", { ...employee(), departmentId: randomUUID() }),
    );
    checks.push("department-fk-rollback");
    const foreignDepartment = await command(
      "department.save",
      {
        legalEntityId: ids.otherCompany,
        activityId: null,
        requestKey: randomUUID(),
        name: "Other company department",
        active: true,
        position: 0,
      },
      ids.otherCompany,
      null,
    );
    await assert.rejects(() =>
      command("employee.edit", {
        ...input,
        id,
        version: 5,
        departmentId: foreignDepartment,
      }),
    );
    checks.push("cross-company-department-composite-fk-rejected");
    await assert.rejects(
      () =>
        admin.query(
          'INSERT INTO "Employee"("tenantId","legalEntityId","activityId","createdById",number,name,"departmentId","startedOn","requestKey","payloadHash") VALUES($1,$2,$3,$4,999999,$5,$6,$7,$8,$9)',
          [
            ids.tenant,
            ids.company,
            ids.activity,
            "r2-synthetic-user",
            "Physical FK negative",
            foreignDepartment,
            "2026-11-01",
            randomUUID(),
            "f".repeat(64),
          ],
        ),
      { code: "23503" },
    );
    checks.push("physical-cross-company-fk-23503");
    await command(
      "department.save",
      {
        ...s,
        activityId: null,
        id: dep,
        version: 1,
        requestKey: randomUUID(),
        name: "Synthetic department",
        position: 0,
        active: false,
      },
      ids.company,
      null,
    );
    await assert.rejects(() =>
      command("employee.create", { ...employee(), departmentId: dep }),
    );
    await command(
      "department.save",
      {
        ...s,
        activityId: null,
        id: dep,
        version: 2,
        requestKey: randomUUID(),
        name: "Synthetic department",
        position: 0,
        active: true,
      },
      ids.company,
      null,
    );
    checks.push("inactive-department-assignment-denied-and-reactivated");
    await command("private.save", {
      ...s,
      employeeId: id,
      iban: "TR000000000000000000000001",
      notes: "Synthetic private",
    });
    const salary = {
      ...s,
      employeeId: id,
      amount: "40000.00",
      currency: "TRY",
      validFrom: "2026-11-01",
      validTo: null,
      paymentDay: 5,
      reason: "Synthetic start",
      requestKey: randomUUID(),
    };
    await command("salary.create", salary);
    await command("salary.create", {
      ...salary,
      amount: "45000.00",
      validFrom: "2027-01-01",
      requestKey: randomUUID(),
    });
    const history = await scope((c) =>
      c.query(
        'SELECT amount::text,"validFrom"::text,"validTo"::text FROM "EmployeeSalaryHistory" ORDER BY "validFrom"',
      ),
    );
    assert.deepEqual(history.rows, [
      { amount: "40000.00", validFrom: "2026-11-01", validTo: "2026-12-31" },
      { amount: "45000.00", validFrom: "2027-01-01", validTo: null },
    ]);
    checks.push("40000-november-45000-january-history-preserved");
    await assert.rejects(() =>
      command("salary.create", {
        ...salary,
        validFrom: "2026-12-01",
        validTo: "2026-12-15",
        requestKey: randomUUID(),
      }),
    );
    checks.push("salary-overlap-rejected");
    await assert.rejects(() =>
      command("salary.create", {
        ...salary,
        requestKey: randomUUID(),
        validFrom: "2027-02-01",
        paymentDay: 0,
      }),
    );
    assert.equal(
      (
        await scope((c) =>
          c.query(
            'SELECT "validTo" FROM "EmployeeSalaryHistory" WHERE "employeeId"=$1 AND amount=45000',
            [id],
          ),
        )
      ).rows[0].validTo,
      null,
    );
    checks.push("failed-salary-command-rolls-back-period-close");
    const competing = await Promise.allSettled([
      command("salary.create", {
        ...salary,
        requestKey: randomUUID(),
        amount: "50000.00",
        validFrom: "2027-04-01",
        validTo: "2027-06-30",
      }),
      command("salary.create", {
        ...salary,
        requestKey: randomUUID(),
        amount: "51000.00",
        validFrom: "2027-05-01",
        validTo: "2027-07-31",
      }),
    ]);
    assert.equal(competing.filter((v) => v.status === "fulfilled").length, 1);
    checks.push("concurrent-overlapping-salary-one-winner");
    await assert.rejects(() =>
      admin.query(
        'UPDATE "EmployeeSalaryHistory" SET amount=1 WHERE "employeeId"=$1',
        [id],
      ),
    );
    checks.push("salary-economic-history-immutable-even-admin");
    for (const table of [
      "Employee",
      "EmployeePrivate",
      "EmployeeSalaryHistory",
      "ExpenseCategory",
      "ExpenseInvoice",
    ]) {
      await assert.rejects(() =>
        scope((c) => c.query(`UPDATE "${table}" SET "createdById"='other'`)),
      );
    }
    checks.push("runtime-direct-dml-denied");
    await admin.query(
      'INSERT INTO "UserPermissionOverride"(id,"tenantId","membershipId","permissionId","scopeId",effect) VALUES($1,$2,$3,$4,$5,\'DENY\'),($6,$2,$3,$7,$5,\'DENY\')',
      [
        randomUUID(),
        ids.tenant,
        ids.membership,
        "employees.salary.view",
        ids.scope,
        randomUUID(),
        "employees.sensitive.view",
      ],
    );
    assert.equal(
      (await scope((c) => c.query('SELECT * FROM "EmployeeSalaryHistory"')))
        .rowCount,
      0,
    );
    assert.equal(
      (await scope((c) => c.query('SELECT * FROM "EmployeePrivate"'))).rowCount,
      0,
    );
    assert.equal(
      (await scope((c) => c.query('SELECT * FROM "Employee"'))).rowCount,
      9,
    );
    checks.push("salary-iban-deny-general-personnel-still-visible");
    await admin.query(
      'DELETE FROM "UserPermissionOverride" WHERE "membershipId"=$1',
      [ids.membership],
    );
    assert.equal(
      (
        await scope(
          (c) => c.query('SELECT * FROM "Employee"'),
          ids.otherCompany,
          null,
        )
      ).rowCount,
      0,
    );
    checks.push("cross-company-read-empty");
    await assert.rejects(() =>
      command("employee.create", {
        ...employee(),
        legalEntityId: ids.otherCompany,
      }),
    );
    checks.push("cross-company-insert-denied");
    await assert.rejects(() =>
      command(
        "employee.status",
        {
          ...s,
          legalEntityId: ids.otherCompany,
          id,
          version: 5,
          active: false,
        },
        ids.otherCompany,
        null,
      ),
    );
    checks.push("cross-company-update-denied");
    assert.equal(
      (
        await scope(async (c) => {
          await c.query("SELECT set_config('app.tenant_id',$1,true)", [
            ids.otherTenant,
          ]);
          return c.query('SELECT * FROM "Employee"');
        })
      ).rowCount,
      0,
    );
    for (const [op, payload] of [
      ["employee.create", employee()],
      ["employee.status", { ...s, id, version: 5, active: false }],
    ] as const)
      await assert.rejects(() =>
        scope(async (c) => {
          await c.query("SELECT set_config('app.tenant_id',$1,true)", [
            ids.otherTenant,
          ]);
          return c.query("SELECT db02_command($1,$2::jsonb)", [
            op,
            JSON.stringify(payload),
          ]);
        }),
      );
    checks.push("cross-tenant-select-insert-update-rejected");
    const root = {
      ...s,
      name: "Synthetic root",
      parentId: null,
      sensitive: false,
      active: true,
      position: 0,
      requestKey: randomUUID(),
    };
    const rootId = await command("category.save", root);
    const childId = await command("category.save", {
      ...root,
      name: "Synthetic child",
      parentId: rootId,
      requestKey: randomUUID(),
    });
    await assert.rejects(() =>
      command("category.save", {
        ...root,
        id: rootId,
        parentId: childId,
        version: 1,
      }),
    );
    checks.push("category-cycle-rejected");
    await assert.rejects(() =>
      command("category.save", {
        ...root,
        requestKey: randomUUID(),
        name: " SYNTHETIC ROOT ",
      }),
    );
    checks.push("category-normalized-duplicate-rejected");
    const secondRoot = await command("category.save", {
      ...root,
      name: "Concurrent second root",
      requestKey: randomUUID(),
    });
    const moves = await Promise.allSettled([
      command("category.save", {
        ...root,
        id: rootId,
        parentId: secondRoot,
        version: 1,
      }),
      command("category.save", {
        ...root,
        id: secondRoot,
        name: "Concurrent second root",
        parentId: rootId,
        version: 1,
      }),
    ]);
    assert.equal(moves.filter((v) => v.status === "fulfilled").length, 1);
    checks.push("concurrent-category-moves-cannot-create-cycle");
    await command("category.save", {
      ...root,
      id: childId,
      name: "Sensitive renamed",
      parentId: rootId,
      sensitive: true,
      version: 1,
    });
    await command("category.save", {
      ...root,
      id: childId,
      name: "Still sensitive",
      sensitive: false,
      version: 2,
    });
    assert.equal(
      (
        await scope((c) =>
          c.query('SELECT sensitive FROM "ExpenseCategory" WHERE id=$1', [
            childId,
          ]),
        )
      ).rows[0].sensitive,
      true,
    );
    checks.push("rename-move-cannot-downgrade-sensitivity");
    const invoice = {
      ...s,
      categoryId: rootId,
      requestKey: randomUUID(),
      provider: "Synthetic utility",
      subscriberNo: "test",
      installationNo: "test",
      invoiceNumber: "SYN-001",
      serviceYear: 2026,
      serviceMonth: 11,
      issuedOn: "2026-11-01",
      bookedOn: "2026-11-01",
      dueOn: "2026-11-30",
      net: "6100.00",
      vat: "0.00",
      gross: "6100.00",
      currency: "TRY",
      documentRef: "",
      description: "Synthetic",
      sourceExpenseId: null,
    };
    const invoiceId = await command("invoice.create", invoice);
    assert.equal(await command("invoice.create", invoice), invoiceId);
    checks.push("invoice-persistent-metadata-and-replay");
    await assert.rejects(() =>
      command("invoice.create", { ...invoice, requestKey: randomUUID() }),
    );
    checks.push("same-company-provider-invoice-duplicate-denied");
    await assert.rejects(() =>
      command("invoice.create", {
        ...invoice,
        requestKey: randomUUID(),
        invoiceNumber: "SYN-002",
        gross: "1",
      }),
    );
    checks.push("decimal-gross-constraint-atomic-reject");
    const no = (
      await admin.query('SELECT count(*)::int n FROM "FinancePosting"')
    ).rows[0].n;
    assert.equal(no, baselinePostingCount);
    checks.push("hr-category-invoice-create-no-ledger-posting");
    // Existing K3/K4 commands remain the only financial authority.
    const treasury = async (op: string, p: object) =>
      scope(
        async (c) =>
          (
            await c.query("SELECT k3_command($1,$2::jsonb) id", [
              op,
              JSON.stringify(p),
            ])
          ).rows[0].id as string,
      );
    const intent = async (kind: string) =>
      treasury("INTENT", { kind, clientKey: randomUUID() });
    const fund = await treasury("FUND", {
      kind: "CASH",
      label: "DB02 synthetic cash",
    });
    await treasury("ACCESS", {
      fundAccountId: fund,
      userId: "r2-synthetic-user",
      grant: true,
    });
    await treasury("OPEN", {
      intentId: await intent("OPEN"),
      idempotencyKey: randomUUID(),
      currency: "TRY",
      amount: "10000.00",
      fee: "0",
      bookedOn: "2026-11-01",
      reason: "Synthetic opening",
      fundAccountId: fund,
    });
    const supplier = (
      await admin.query(
        'SELECT id FROM "Supplier" WHERE "tenantId"=$1 LIMIT 1',
        [ids.tenant],
      )
    ).rows[0].id as string;
    const operation = await scope(
      async (c) =>
        (
          await c.query("SELECT k4_expense($1::jsonb) id", [
            JSON.stringify({
              ...s,
              intentId: await intent("EXPENSE"),
              idempotencyKey: randomUUID(),
              currency: "TRY",
              category: "ELECTRICITY",
              description: "Synthetic November electricity",
              documentRef: "DB02-ELECTRICITY",
              bookedOn: "2026-11-01",
              dueOn: "2026-11-30",
              net: "6100.00",
              vat: "0.00",
              supplierId: supplier,
              payment: "CREDIT",
              fundAccountId: null,
            }),
          ])
        ).rows[0].id as string,
    );
    const expense = (
      await admin.query(
        'SELECT x.id,x."journalId",o."accountId" FROM "FinanceExpense" x JOIN "FinanceOperation" o ON o.id=x."operationId" WHERE o.id=$1',
        [operation],
      )
    ).rows[0];
    const linkedId = await command("invoice.create", {
      ...invoice,
      requestKey: randomUUID(),
      invoiceNumber: "DB02-LINKED",
      sourceExpenseId: expense.id,
    });
    assert.ok(linkedId);
    await treasury("PAY", {
      intentId: await intent("PAY"),
      idempotencyKey: randomUUID(),
      currency: "TRY",
      amount: "4000.00",
      fee: "0",
      bookedOn: "2026-12-01",
      reason: "Synthetic partial electricity payment",
      fundAccountId: fund,
      accountId: expense.accountId,
      sourceJournalId: expense.journalId,
      method: "CASH",
    });
    const remaining = await scope((c) =>
      c.query("SELECT k3_due($1)::text remaining", [expense.journalId]),
    );
    assert.equal(remaining.rows[0].remaining, "2100.00");
    assert.equal(
      (
        await admin.query(
          'SELECT sum(amount)::text paid FROM "FinanceAllocation" WHERE "sourceJournalId"=$1',
          [expense.journalId],
        )
      ).rows[0].paid,
      "4000.00",
    );
    checks.push("existing-ledger-6100-november-4000-december-2100-remaining");
    const periods = (
      await admin.query(`SELECT
      (SELECT coalesce(sum(p.debit-p.credit),0)::text FROM "FinancePosting" p JOIN "FinanceAccount" a ON a.id=p."accountId" JOIN "FinanceJournal" j ON j.id=p."journalId" WHERE a.kind='EXPENSE' AND j."bookedOn" BETWEEN '2026-11-01' AND '2026-11-30') november,
      (SELECT coalesce(sum(p.debit-p.credit),0)::text FROM "FinancePosting" p JOIN "FinanceAccount" a ON a.id=p."accountId" JOIN "FinanceJournal" j ON j.id=p."journalId" WHERE a.kind='EXPENSE' AND j."bookedOn" BETWEEN '2026-12-01' AND '2026-12-31') december,
      (SELECT sum(m.amount)::text FROM "FinanceFundMovement" m JOIN "FinanceOperation" o ON o.id=m."operationId" WHERE o.kind='PAY' AND o."bookedOn" BETWEEN '2026-12-01' AND '2026-12-31') cash,
      (SELECT count(*)::int FROM "FinanceExpense") expenses`)
    ).rows[0];
    assert.deepEqual(periods, {
      november: "6100.00",
      december: "0",
      cash: "-4000.00",
      expenses: 1,
    });
    checks.push("november-expense-december-cash-no-second-expense");
    const tables = (
      await admin.query(
        "SELECT count(*)::int total,count(*) FILTER(WHERE relrowsecurity AND relforcerowsecurity)::int forced FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r'",
      )
    ).rows[0];
    assert.deepEqual(tables, { total: 64, forced: 50 });
    checks.push("64-tables-50-forced-rls-real-catalog");
    assert.equal((await pool.query('SELECT * FROM "Employee"')).rowCount, 0);
    await assert.rejects(() => scope((c) => c.query("SELECT 1/0")));
    assert.equal(
      (await pool.query('SELECT * FROM "EmployeePrivate"')).rowCount,
      0,
    );
    checks.push("pool-commit-rollback-scope-cleared");
    await admin.query(
      "UPDATE \"Membership\" SET status='INACTIVE' WHERE id=$1",
      [ids.membership],
    );
    assert.equal(
      (await scope((c) => c.query('SELECT * FROM "Employee"'))).rowCount,
      0,
    );
    await assert.rejects(() => command("employee.create", employee()));
    await admin.query("UPDATE \"Membership\" SET status='ACTIVE' WHERE id=$1", [
      ids.membership,
    ]);
    checks.push("inactive-membership-read-write-revoked");
    const alternateActivity = randomUUID();
    await admin.query(
      'INSERT INTO "Activity"(id,"tenantId","legalEntityId",name) VALUES($1,$2,$3,$4)',
      [alternateActivity, ids.tenant, ids.company, "Other DB02 activity"],
    );
    const alternateEmployee = await command(
      "employee.create",
      { ...employee("Other activity employee"), activityId: alternateActivity },
      ids.company,
      alternateActivity,
    );
    const alternateCategory = await command(
      "category.save",
      {
        ...root,
        requestKey: randomUUID(),
        activityId: alternateActivity,
        name: "Other activity root",
      },
      ids.company,
      alternateActivity,
    );
    await assert.rejects(() =>
      command("category.save", {
        ...root,
        requestKey: randomUUID(),
        parentId: alternateCategory,
        name: "Invalid cross-activity child",
      }),
    );
    checks.push("cross-activity-parent-category-rejected");
    await admin.query(
      'UPDATE "PermissionScope" SET kind=\'ACTIVITY\',"legalEntityId"=$1,"activityId"=$2 WHERE id=$3',
      [ids.company, ids.activity, ids.scope],
    );
    assert.equal(
      (
        await scope((c) =>
          c.query('SELECT id FROM "Employee" WHERE id=$1', [alternateEmployee]),
        )
      ).rowCount,
      0,
    );
    assert.ok(
      (await scope((c) => c.query('SELECT id FROM "EmployeeDepartment"')))
        .rowCount !== 0,
    );
    assert.equal(
      (
        await scope(
          (c) => c.query('SELECT id FROM "EmployeePrivate"'),
          ids.company,
          alternateActivity,
        )
      ).rowCount,
      0,
    );
    await assert.rejects(() =>
      command(
        "employee.create",
        { ...employee(), activityId: alternateActivity },
        ids.company,
        alternateActivity,
      ),
    );
    checks.push("activity-grant-department-metadata-and-private-isolation");
    await admin.query(
      'UPDATE "PermissionScope" SET kind=\'TENANT\',"legalEntityId"=NULL,"activityId"=NULL WHERE id=$1',
      [ids.scope],
    );
    const plans = await scope((c) =>
      c.query(
        'EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) SELECT id,number,name FROM "Employee" WHERE "tenantId"=$1 AND "legalEntityId"=$2 AND active ORDER BY number LIMIT 26',
        [ids.tenant, ids.company],
      ),
    );
    assert.ok(plans.rows[0]);
    checks.push("real-local-employee-explain-analyze");
    const categoryPlan = await scope((c) =>
      c.query(
        'EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) SELECT id,name FROM "ExpenseCategory" WHERE "tenantId"=$1 AND "legalEntityId"=$2 ORDER BY position LIMIT 251',
        [ids.tenant, ids.company],
      ),
    );
    const invoicePlan = await scope((c) =>
      c.query(
        'EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) SELECT id,gross FROM "ExpenseInvoice" WHERE "tenantId"=$1 AND "legalEntityId"=$2 AND "serviceYear"=2026 AND "serviceMonth"=11 ORDER BY "dueOn",id LIMIT 26',
        [ids.tenant, ids.company],
      ),
    );
    writeFileSync(
      join(target.directory, "query-plans.json"),
      JSON.stringify(
        {
          employee: plans.rows[0],
          categories: categoryPlan.rows[0],
          invoices: invoicePlan.rows[0],
          syntheticData: true,
        },
        null,
        2,
      ),
    );
    checks.push("three-real-local-explain-plans-persisted");
  } finally {
    await pool.end();
  }
  return checks;
}
