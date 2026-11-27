import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { Pool, type Client } from "pg";
import type { LocalR2Target } from "./local-r2-setup";
import { employeeFinanceCommand } from "../../src/lib/employee-finance-contracts";
import { verifyHrServices } from "./verify-hr-services";
export async function verifyHrLedger(
  admin: Client,
  target: LocalR2Target,
  ids: { tenant: string; company: string; activity: string },
  browser = false,
) {
  const checks: string[] = [];
  const pool = new Pool({
    host: "127.0.0.1",
    port: target.port,
    database: target.database,
    user: "pusula_test_runtime",
    max: 3,
  });
  const scoped = async <T>(run: (c: import("pg").PoolClient) => Promise<T>) => {
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await c.query(
        "SELECT set_config('app.user_id','r2-synthetic-user',true),set_config('app.tenant_id',$1,true),set_config('app.legal_entity_id',$2,true),set_config('app.activity_id',$3,true)",
        [ids.tenant, ids.company, ids.activity],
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
  const scope = { legalEntityId: ids.company, activityId: ids.activity };
  try {
    const employee = (
      await scoped((c) =>
        c.query("SELECT db02_command('employee.create',$1::jsonb) id", [
          JSON.stringify({
            ...scope,
            requestKey: randomUUID(),
            name: "HR019 synthetic",
            phone: "",
            email: "",
            departmentId: null,
            jobTitle: "Test",
            startedOn: "2026-11-01",
            endedOn: null,
            active: true,
          }),
        ]),
      )
    ).rows[0].id as string;
    await scoped((c) =>
      c.query("SELECT db02_command('salary.create',$1::jsonb)", [
        JSON.stringify({
          ...scope,
          employeeId: employee,
          requestKey: randomUUID(),
          amount: "40000",
          currency: "TRY",
          validFrom: "2026-11-01",
          validTo: null,
          paymentDay: 5,
          reason: "Synthetic tariff",
        }),
      ]),
    );
    const payload = employeeFinanceCommand.parse({
      ...scope,
      employeeId: employee,
      action: "ACCRUE",
      idempotencyKey: randomUUID(),
      intentKey: randomUUID(),
      bookedOn: "2026-11-01",
      currency: "TRY",
      amount: "40000",
      year: 2026,
      month: 11,
      reason: "Synthetic accrual",
      confirmed: true,
    });
    const result = await scoped((c) =>
      c.query("SELECT hr019_command($1::jsonb) id", [JSON.stringify(payload)]),
    );
    assert.ok(result.rows[0].id);
    checks.push("real-runtime-accrual-40000");
    const balances = await admin.query(
      'SELECT a.kind,sum(p.debit-p.credit)::text balance FROM "FinancePosting" p JOIN "FinanceAccount" a ON a.id=p."accountId" JOIN "EmployeeFinanceAccount" m ON m."accountId"=a.id WHERE m."employeeId"=$1 GROUP BY a.kind',
      [employee],
    );
    assert.equal(
      balances.rows.find((r) => r.kind === "HR_SALARY_DUE").balance,
      "-40000.00",
    );
    checks.push("canonical-ledger-salary-liability");
    const catalog = (
      await admin.query(
        `SELECT rolname,rolsuper,rolcanlogin,rolbypassrls,rolcreaterole,rolcreatedb FROM pg_roles WHERE rolname IN ('pusula_test_runtime','pusula_hr_executor') ORDER BY rolname`,
      )
    ).rows;
    assert.equal(catalog.length, 2);
    assert.ok(
      catalog.every(
        (role) =>
          !role.rolsuper &&
          !role.rolbypassrls &&
          !role.rolcreaterole &&
          !role.rolcreatedb,
      ),
    );
    assert.equal(
      catalog.find((role) => role.rolname === "pusula_hr_executor").rolcanlogin,
      false,
    );
    const membership = (
      await admin.query(
        "SELECT pg_has_role('pusula_test_runtime','pusula_hr_executor','MEMBER') member",
      )
    ).rows[0];
    assert.equal(membership.member, false);
    const policies = (
      await admin.query(
        `SELECT relname,relrowsecurity,relforcerowsecurity,has_table_privilege('pusula_test_runtime',oid,'INSERT') runtime_insert,has_table_privilege('pusula_test_runtime',oid,'UPDATE') runtime_update,has_table_privilege('pusula_test_runtime',oid,'DELETE') runtime_delete FROM pg_class WHERE relname IN ('EmployeeFinanceAccount','EmployeeFinanceEvent') ORDER BY relname`,
      )
    ).rows;
    assert.equal(policies.length, 2);
    assert.ok(
      policies.every(
        (table) =>
          table.relrowsecurity &&
          table.relforcerowsecurity &&
          !table.runtime_insert &&
          !table.runtime_update &&
          !table.runtime_delete,
      ),
    );
    writeFileSync(
      join(target.directory, "hr-security-catalog.json"),
      JSON.stringify({ catalog, membership, policies }, null, 2),
    );
    checks.push(
      "actual-pg-catalog-force-rls-nologin-no-executor-membership-no-runtime-dml",
    );
    checks.push(...(await verifyHrServices(admin, target, ids, browser)));
    return checks;
  } finally {
    await pool.end();
  }
}
