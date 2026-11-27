import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { HrReportingFixture } from "./verify-hr-reporting";
import type { HrSecurityProfile } from "./verify-hr02-security";
import {
  employeeFinancePermissions,
  type EmployeeFinanceCommand,
} from "../../src/lib/employee-finance-contracts";

export async function verifyHr02Matrix(
  f: HrReportingFixture,
  actor: HrSecurityProfile,
  outside: HrSecurityProfile,
  employee: string,
) {
  const rows: object[] = [];
  const root = (
    await f.admin.query(
      'SELECT id FROM "EmployeeFinanceEvent" WHERE "employeeId"=$1 AND kind=\'ACCRUE\' LIMIT 1',
      [employee],
    )
  ).rows[0].id as string;
  const query = {
    report: "periods",
    employee,
    year: "2026",
    month: "11",
    from: "2026-11-01",
    through: "2026-11-30",
  };
  const specs: {
    name: string;
    permission: string;
    path: string;
    method?: string;
    body?: object;
    query?: Record<string, string>;
    stepUp: boolean;
    action?: EmployeeFinanceCommand["action"];
  }[] = [];
  const editRow = (
    await f.admin.query(
      'SELECT version,name,coalesce(phone,\'\') phone,coalesce(email,\'\') email,"departmentId","jobTitle","startedOn"::text,"endedOn"::text,active FROM "Employee" WHERE id=$1',
      [employee],
    )
  ).rows[0];
  const { version, ...employeeData } = editRow;
  specs.push({
    name: "person-edit",
    permission: "employees.edit",
    path: `people/employees/${employee}`,
    method: "POST",
    body: {
      version,
      data: {
        ...employeeData,
        legalEntityId: f.company,
        activityId: f.activity,
        requestKey: randomUUID(),
      },
    },
    stepUp: false,
  });
  for (const action of [
    "ACCRUE",
    "PAY",
    "ADJUST_DOWN",
    "ADVANCE",
    "OFFSET",
    "ADVANCE_RETURN",
    "WORK",
    "SPEND",
    "WORK_RETURN",
    "REIMBURSE",
    "REIMBURSE_PAY",
    "BONUS",
    "OVERTIME",
    "REVERSE",
  ] as const) {
    specs.push({
      name: action,
      permission:
        action === "REVERSE"
          ? "payroll.reverse"
          : employeeFinancePermissions[action],
      path: "employee-finance/commands",
      method: "POST",
      body: f.payload(action, "1", {
        employeeId: employee,
        targetId: root,
        secondaryId: root,
        fundAccountId: f.cash,
        categoryId: f.category,
        year: 2026,
        month: 11,
        bookedOn: "2026-11-27",
      }),
      stepUp: true,
      action,
    });
  }
  specs.push(
    {
      name: "person-view",
      permission: "employees.view",
      path: `people/employees/${employee}`,
      stepUp: false,
    },
    {
      name: "salary-history",
      permission: "employees.salary.view",
      path: `people/employees/${employee}/salary`,
      stepUp: false,
    },
    {
      name: "statement",
      permission: "employeeFinance.history.view",
      path: "employee-finance/statement",
      query: { ...query, report: "statement" },
      stepUp: false,
    },
    {
      name: "report",
      permission: "employeeFinance.reports.view",
      path: "employee-finance/periods",
      query,
      stepUp: false,
    },
  );
  for (const format of ["csv", "pdf", "xlsx"])
    specs.push({
      name: format,
      permission: "employeeFinance.reports.export",
      path: "employee-finance/download",
      query: { ...query, format },
      stepUp: true,
    });
  for (const spec of specs) {
    const request = (profile: HrSecurityProfile) =>
      profile.call(spec.path, spec.method ?? "GET", spec.body, spec.query);
    // Positive economic execution is independently asserted in A–G / the existing command suite.
    if (spec.action)
      assert.ok(
        (
          await f.admin.query(
            'SELECT 1 FROM "EmployeeFinanceEvent" WHERE kind=$1 AND "activityId"=$2 LIMIT 1',
            [spec.action, f.activity],
          )
        ).rowCount,
        `MISSING_ALLOW_ECONOMIC_${spec.action}`,
      );
    else
      assert.equal(
        (await request(actor)).status,
        200,
        `MATRIX_ALLOW_${spec.name}`,
      );
    const deniedId = randomUUID();
    await f.admin.query(
      'INSERT INTO "UserPermissionOverride"(id,"tenantId","membershipId","permissionId",effect,"scopeId") VALUES($1,$2,$3,$4,\'DENY\',$5)',
      [deniedId, f.tenant, actor.membership, spec.permission, actor.scopeId],
    );
    try {
      const denial = await request(actor);
      if (spec.name === "salary-history") {
        assert.equal(denial.status, 200);
        assert.ok(!("salaries" in (await denial.json())));
      } else
        assert.ok(
          [403, 404].includes(denial.status),
          `MATRIX_DENY_${spec.name}_${denial.status}`,
        );
      const raw = await actor.sql(
        "SELECT public.pusula_can($1,$2::uuid,$3::uuid,$4::uuid,$5) allowed",
        [spec.permission, f.tenant, f.company, f.activity, f.userId],
      );
      assert.equal(raw.rows[0].allowed, false);
      if(spec.action)await assert.rejects(actor.sql('SELECT public.hr020_command($1::jsonb)',[JSON.stringify(spec.body)]),(error:unknown)=>!!error&&typeof error==='object'&&'code' in error&&error.code==='42501',`PHYSICAL_COMMAND_DENY_${spec.name}`);
    } finally {
      await f.admin.query('DELETE FROM "UserPermissionOverride" WHERE id=$1', [
        deniedId,
      ]);
    }
    assert.ok(
      [403, 404].includes((await request(outside)).status),
      `MATRIX_SCOPE_${spec.name}`,
    );
    await f.admin.query(
      'DELETE FROM "RolePermission" WHERE "roleId"=$1 AND "permissionId"=$2',
      [actor.role, spec.permission],
    );
    try {
      const revoked = await request(actor);
      if (spec.name === "salary-history") {
        assert.equal(revoked.status, 200);
        assert.ok(!("salaries" in (await revoked.json())));
      } else
        assert.ok(
          [403, 404].includes(revoked.status),
          `MATRIX_REVOKE_${spec.name}`,
        );
    } finally {
      await f.admin.query(
        'INSERT INTO "RolePermission"("roleId","permissionId") VALUES($1,$2)',
        [actor.role, spec.permission],
      );
    }
    if (spec.stepUp) {
      const stored = (
        await f.admin.query(
          'SELECT id,"stepUpAt" FROM "AuthSession" WHERE "userId"=$1',
          [actor.userId],
        )
      ).rows;
      await f.admin.query(
        'UPDATE "AuthSession" SET "stepUpAt"=NULL WHERE "userId"=$1',
        [actor.userId],
      );
      try {
        const response = await request(actor);
        assert.equal(response.status, 403);
        assert.equal((await response.json()).error, "STEP_UP_REQUIRED");
      } finally {
        for (const row of stored)
          await f.admin.query(
            'UPDATE "AuthSession" SET "stepUpAt"=$1 WHERE id=$2',
            [row.stepUpAt, row.id],
          );
      }
    }
    const mfaRows=(await f.admin.query('SELECT id,"mfaVerifiedAt" FROM "AuthSession" WHERE "userId"=$1',[actor.userId])).rows;
    await f.admin.query('UPDATE "AuthSession" SET "mfaVerifiedAt"=NULL WHERE "userId"=$1',[actor.userId]);
    try {const response=await request(actor);assert.equal(response.status,403);assert.equal((await response.json()).error,'MFA_REQUIRED');}
    finally {for(const row of mfaRows)await f.admin.query('UPDATE "AuthSession" SET "mfaVerifiedAt"=$1 WHERE id=$2',[row.mfaVerifiedAt,row.id]);}
    rows.push({
      operation: spec.name,
      permission: spec.permission,
      allow: spec.action ? "canonical successful command observed" : "HTTP 200",
      deny: "PASS",
      postgresPermissionDeny: "PASS",
      scope: "PASS",
      revoke: "PASS",
      masterMfaRequired:'PASS',
      stepUp: spec.stepUp
        ? "PASS"
        : "read does not require fresh step-up; profile uses real MFA",
    });
  }
  writeFileSync(
    join(f.target.directory, "hr02-operation-matrix.json"),
    JSON.stringify(
      {
        status: "PASS",
        rows,
        sqlBoundary:
          "PostgreSQL permission/RLS checked separately; HTTP session and MFA are server responsibilities. No SQL MFA claim.",
      },
      null,
      2,
    ),
  );
  return ["operation-matrix-ALLOW-DENY-scope-revoke-and-required-step-up"];
}
