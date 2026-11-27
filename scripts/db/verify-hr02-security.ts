import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { Pool } from "pg";
import Decimal from "decimal.js";
import { base32 } from "@better-auth/utils/base32";
import { createOTP } from "@better-auth/utils/otp";
import { permissions } from "../../src/lib/auth/catalog";
import { authRequest, provisionIdentity } from "../../src/server/auth/core";
import { cloudRequest } from "../../src/server/cloud/handler";
import type { HrReportingFixture } from "./verify-hr-reporting";

export type HrSecurityProfile = {
  name: string;
  userId: string;
  membership: string;
  role: string;
  scopeId: string;
  email: string;
  otpSecret: string;
  headers: () => Headers;
  call: (
    path: string,
    method?: string,
    body?: object,
    extra?: Record<string, string>,
  ) => Promise<Response>;
  sql: (
    text: string,
    values?: unknown[],
    activity?: string,
    company?: string,
  ) => Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;
  authCall: (path: string, body: object) => Promise<Response>;
};
const permitted = new Set(permissions.map((p) => p.id));
export async function createHrProfile(
  f: HrReportingFixture,
  name: string,
  allowed: string[],
  kind: "TENANT" | "OWN" | "LEGAL_ENTITY" = "TENANT",
  isMaster = false,
) {
  for (const permission of allowed)
    assert.ok(
      permitted.has(permission),
      `UNKNOWN_TEST_PERMISSION_${permission}`,
    );
  const email = `hr02-${randomUUID()}@example.invalid`,
    identity = await provisionIdentity(() =>
      f.auth.auth.api.signUpEmail({
        body: { name: `Sentetik ${name}`, email, password: f.password },
      }),
    );
  const membership = randomUUID(),
    role = `HR02_${randomUUID()}`,
    scopeId = randomUUID();
  const otherCompany = "00000000-0000-4000-8000-000000000204";
  await f.admin.query('INSERT INTO "Role"(id,name) VALUES($1,$2)', [
    role,
    name,
  ]);
  for (const permission of allowed)
    await f.admin.query(
      'INSERT INTO "RolePermission"("roleId","permissionId") VALUES($1,$2)',
      [role, permission],
    );
  await f.admin.query(
    'INSERT INTO "Membership"(id,"tenantId","userId","isMaster") VALUES($1,$2,$3,$4)',
    [membership, f.tenant, identity.user.id, isMaster],
  );
  await f.admin.query(
    'INSERT INTO "PermissionScope"(id,"tenantId",kind,"legalEntityId") VALUES($1,$2,$3,$4)',
    [
      scopeId,
      f.tenant,
      kind,
      kind === "LEGAL_ENTITY"
        ? otherCompany
        : kind === "OWN"
          ? f.company
          : null,
    ],
  );
  await f.admin.query(
    'INSERT INTO "RoleAssignment"(id,"tenantId","membershipId","roleId","scopeId") VALUES($1,$2,$3,$4,$5)',
    [randomUUID(), f.tenant, membership, role, scopeId],
  );
  if (kind === "OWN") {
    const baseScope = randomUUID(),
      baseRole = "HR02_BASE_" + randomUUID();
    await f.admin.query('INSERT INTO "Role"(id,name) VALUES($1,$1)', [
      baseRole,
    ]);
    for (const permission of [
      "finance.accounts",
      "finance.cash",
      "finance.bank",
      "finance.approve",
      "expenseCategories.view",
      "expenseCategories.sensitive.view",
    ])
      await f.admin.query(
        'INSERT INTO "RolePermission"("roleId","permissionId") VALUES($1,$2)',
        [baseRole, permission],
      );
    await f.admin.query(
      `INSERT INTO "PermissionScope"(id,"tenantId",kind) VALUES($1,$2,'TENANT')`,
      [baseScope, f.tenant],
    );
    await f.admin.query(
      'INSERT INTO "RoleAssignment"(id,"tenantId","membershipId","roleId","scopeId") VALUES($1,$2,$3,$4,$5)',
      [randomUUID(), f.tenant, membership, baseRole, baseScope],
    );
  }
  const cookies = new Map<string, string>();
  let otpSecret = "";
  const headers = () =>
    new Headers({
      origin: "http://127.0.0.1:3000",
      "Content-Type": "application/json",
      cookie: [...cookies].map(([key, value]) => `${key}=${value}`).join("; "),
    });
  const authCall = async (path: string, body: object) => {
    let response: Response | undefined;
    for (let attempt = 0; attempt < 4; attempt++) {
      const currentBody =
        "code" in body && otpSecret
          ? { ...body, code: await createOTP(otpSecret).totp() }
          : body;
      response = await authRequest(
        new Request("http://127.0.0.1:3000/api/auth" + path, {
          method: "POST",
          headers: headers(),
          body: JSON.stringify(currentBody),
        }),
        f.auth,
      );
      if (response.status !== 429) break;
      await response.arrayBuffer();
      const seconds = Number(response.headers.get("retry-after"));
      const waitMs =
        Number.isFinite(seconds) && seconds > 0
          ? Math.min(seconds * 1000 + 100, 60000)
          : 60000;
      console.log(
        JSON.stringify({
          profile: name,
          authRateLimit: 429,
          retryWaitMs: waitMs,
        }),
      );
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    assert.ok(response);
    for (const line of response.headers.getSetCookie()) {
      const part = line.split(";")[0],
        split = part.indexOf("=");
      cookies.set(part.slice(0, split), part.slice(split + 1));
    }
    return response;
  };
  assert.equal(
    (await authCall("/sign-in/email", { email, password: f.password })).status,
    200,
  );
  const enabled = await authCall("/two-factor/enable", {
    password: f.password,
  });
  assert.equal(enabled.status, 200);
  const uri = new URL((await enabled.json()).totpURI);
  const encoded = uri.searchParams.get("secret");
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
        password: f.password,
        code: await createOTP(otpSecret).totp(),
      })
    ).status,
    200,
  );
  const call = (
    path: string,
    method = "GET",
    body?: object,
    extra: Record<string, string> = {},
  ) =>
    cloudRequest(
      new Request(
        `http://127.0.0.1:3000/api/cloud/workspace/${path}?${new URLSearchParams({ company: f.company, activity: f.activity, ...extra })}`,
        {
          method,
          headers: headers(),
          ...(body ? { body: JSON.stringify(body) } : {}),
        },
      ),
      f.db,
      f.auth,
    );
  const pool = new Pool({
    host: "127.0.0.1",
    port: f.target.port,
    database: f.target.database,
    user: "pusula_test_runtime",
    password: f.password,
    max: 1,
  });
  const sql = async (
    text: string,
    values: unknown[] = [],
    activity = f.activity,
    company = f.company,
  ) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id',$2,true),set_config('app.legal_entity_id',$3,true),set_config('app.activity_id',$4,true)",
        [identity.user.id, f.tenant, company, activity],
      );
      const result = await client.query(text, values);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  };
  return {
    profile: {
      name,
      userId: identity.user.id,
      membership,
      role,
      scopeId,
      email,
      otpSecret,
      headers,
      call,
      sql,
      authCall,
    } satisfies HrSecurityProfile,
    close: () => pool.end(),
  };
}

export async function verifyHr02Security(
  f: HrReportingFixture,
  employee: string,
) {
  const checks: string[] = [],
    handles: Awaited<ReturnType<typeof createHrProfile>>[] = [],
    matrix: { profile: string; test: string; status: number | string }[] = [];
  const all = permissions.map((p) => p.id),
    q = {
      report: "periods",
      year: "2026",
      month: "11",
      from: "2026-11-01",
      through: "2026-11-30",
      employee,
    };
  const ok = async (response: Response) => {
    const data = await response.json();
    assert.equal(
      response.status,
      200,
      `PROFILE_${response.status}_${data.error ?? ""}`,
    );
    return data;
  };
  const create = async (
    name: string,
    allowed: string[],
    kind: "TENANT" | "OWN" | "LEGAL_ENTITY" = "TENANT",
    master = false,
  ) => {
    const handle = await createHrProfile(f, name, allowed, kind, master);
    handles.push(handle);
    return handle.profile;
  };
  try {
    const master = await create("Master Admin", all, "TENANT", true);
    const accounting = await create("Genel muhasebe", [
      "finance.accounts",
      "finance.payables",
      "finance.approve",
      "finance.pay",
      "finance.cash",
      "finance.bank",
      "users.audit",
    ]);
    const manager = await create("Personel yöneticisi", [
      "employees.view",
      "employees.edit",
      "employees.departments.manage",
    ]);
    const sales = await create("Satış", [
      "customers.view",
      "quotes.view",
      "sales.view",
    ]);
    const production = await create("Üretim", [
      "production.view",
      "stock.view",
    ]);
    const own = await create(
      "OWN",
      all.filter((id) =>
        /^(employees|payroll|employeeAdvance|employeeWorkFund|employeeReimbursement|employeeFinance)\./.test(
          id,
        ),
      ),
      "OWN",
    );
    const noExport = await create(
      "Export yok",
      all.filter((id) => id !== "employeeFinance.reports.export"),
    );
    const denied = await create("Açık DENY", all);
    const inactive = await create("Pasif üyelik", all);
    const otherCompany = await create("Başka firma", all, "LEGAL_ENTITY");
    const denyId = randomUUID();
    await f.admin.query(
      `INSERT INTO "UserPermissionOverride"(id,"tenantId","membershipId","permissionId",effect,"scopeId") VALUES($1,$2,$3,'payroll.view','DENY',$4)`,
      [denyId, f.tenant, denied.membership, denied.scopeId],
    );
    await f.admin.query(
      `UPDATE "Membership" SET status='SUSPENDED' WHERE id=$1`,
      [inactive.membership],
    );
    for (const profile of [
      master,
      accounting,
      manager,
      sales,
      production,
      denied,
      inactive,
      otherCompany,
    ]) {
      const response = await profile.call(
        "employee-finance/periods",
        "GET",
        undefined,
        q,
      );
      const expected = profile === master ? 200 : [403, 404];
      assert.ok(
        typeof expected === "number"
          ? response.status === expected
          : expected.includes(response.status),
        `PROFILE_${profile.name}_${response.status}`,
      );
      matrix.push({
        profile: profile.name,
        test: "salary-period-read",
        status: response.status,
      });
      if (profile !== master) {
        const dto = await response.json();
        assert.ok(!JSON.stringify(dto).includes("15000.00"));
        assert.ok(!JSON.stringify(dto).includes("Çağrı Işık"));
        const physical = await profile.sql(
          "SELECT id FROM \"EmployeeFinanceEvent\" WHERE \"employeeId\"=$1 AND kind IN ('ACCRUE','BONUS','OVERTIME')",
          [employee],
        );
        assert.equal(physical.rowCount, 0);
        matrix.push({
          profile: profile.name,
          test: "physical-salary-event-RLS",
          status: 0,
        });
      }
    }
    const managerDto = await ok(
      await manager.call(`people/employees/${employee}`),
    );
    assert.ok(!("salaries" in managerDto) && !("privateData" in managerDto));
    matrix.push({
      profile: manager.name,
      test: "employee-DTO-no-salary-no-IBAN",
      status: 200,
    });
    assert.equal(
      (await noExport.call("employee-finance/periods", "GET", undefined, q))
        .status,
      200,
    );
    for (const format of ["pdf", "xlsx", "csv"]) {
      assert.equal(
        (
          await noExport.call("employee-finance/download", "GET", undefined, {
            ...q,
            format,
          })
        ).status,
        403,
      );
      matrix.push({
        profile: noExport.name,
        test: `${format}-deny-with-view-allow`,
        status: 403,
      });
    }
    const ownEmployee = (
      await ok(
        await own.call("people/employees", "POST", {
          legalEntityId: f.company,
          activityId: f.activity,
          requestKey: randomUUID(),
          name: "OWN Çağrı Personeli",
          phone: "",
          email: "",
          departmentId: null,
          jobTitle: "Sentetik",
          startedOn: "2026-11-01",
          endedOn: null,
          active: true,
        }),
      )
    ).id as string;
    await ok(
      await own.call(`people/employees/${ownEmployee}/salary`, "POST", {
        legalEntityId: f.company,
        activityId: f.activity,
        requestKey: randomUUID(),
        amount: "40000",
        currency: "TRY",
        validFrom: "2026-11-01",
        validTo: null,
        paymentDay: 30,
        reason: "Sentetik OWN tarife",
      }),
    );
    await ok(
      await own.call(
        "employee-finance/commands",
        "POST",
        f.payload("ACCRUE", "40000", {
          employeeId: ownEmployee,
          year: 2026,
          month: 11,
          bookedOn: "2026-11-25",
        }),
      ),
    );
    const ownReport = await ok(
      await own.call("employee-finance/periods", "GET", undefined, {
        ...q,
        employee: ownEmployee,
      }),
    );
    assert.equal(ownReport.periods[0].base, "40000.00");
    assert.notEqual(ownEmployee, own.userId);
    assert.ok(
      [403, 404].includes(
        (await own.call("employee-finance/periods", "GET", undefined, q))
          .status,
      ),
    );
    const ownList = await ok(
      await own.call("employee-finance/periods", "GET", undefined, {
        ...q,
        employee: "",
      }),
    );
    assert.ok(
      ownList.periods.every(
        (row: { employeeId: string }) => row.employeeId === ownEmployee,
      ),
    );
    assert.equal(
      (
        await own.sql(
          'SELECT id FROM "EmployeeFinanceEvent" WHERE "employeeId"=$1',
          [employee],
        )
      ).rowCount,
      0,
    );
    assert.ok(
      (
        await own.sql(
          'SELECT id FROM "EmployeeFinanceEvent" WHERE "employeeId"=$1',
          [ownEmployee],
        )
      ).rowCount! > 0,
    );
    matrix.push({
      profile: own.name,
      test: "OWN-created-records-not-authuser-personnel-identity",
      status: 200,
    });
    for(const format of ['pdf','xlsx','csv']) {
      assert.equal((await own.call('employee-finance/download','GET',undefined,{...q,employee:ownEmployee,format})).status,200);
      assert.ok([403,404].includes((await own.call('employee-finance/download','GET',undefined,{...q,format})).status));
      matrix.push({profile:own.name,test:`OWN-${format}-own-allow-other-deny`,status:'PASS'});
    }
    checks.push(
      "ten-real-auth-TOTP-profiles-with-OWN-ALLOW-DENY-scope-and-redacted-DTO",
    );
    const masterDeny = randomUUID();
    await f.admin.query(
      `INSERT INTO "UserPermissionOverride"(id,"tenantId","membershipId","permissionId",effect,"scopeId") VALUES($1,$2,$3,'payroll.view','DENY',$4)`,
      [masterDeny, f.tenant, master.membership, master.scopeId],
    );
    try {
      assert.equal(
        (await master.call("employee-finance/periods", "GET", undefined, q))
          .status,
        403,
      );
      assert.equal(
        (
          await master.sql(
            "SELECT id FROM \"EmployeeFinanceEvent\" WHERE \"employeeId\"=$1 AND kind IN ('ACCRUE','BONUS','OVERTIME','PAY')",
            [employee],
          )
        ).rowCount,
        0,
      );
    } finally {
      await f.admin.query('DELETE FROM "UserPermissionOverride" WHERE id=$1', [
        masterDeny,
      ]);
    }
    checks.push("real-master-explicit-DENY-wins-over-ALLOW-in-API-and-RLS");
    const advanceViewDeny=randomUUID();
    await f.admin.query('INSERT INTO "UserPermissionOverride"(id,"tenantId","membershipId","permissionId",effect,"scopeId") VALUES($1,$2,$3,\'employeeAdvance.view\',\'DENY\',$4)',[advanceViewDeny,f.tenant,master.membership,master.scopeId]);
    try {
      assert.equal((await master.call('employee-finance/periods','GET',undefined,q)).status,403);
      const salaryOnly=await ok(await master.call('employee-finance/statement','GET',undefined,{...q,report:'statement',account:'HR_SALARY_DUE'}));
      assert.deepEqual(Object.keys(salaryOnly.statement.closing),['HR_SALARY_DUE']);
      assert.ok(!JSON.stringify(salaryOnly).includes('openAdvance'));
    }finally{await f.admin.query('DELETE FROM "UserPermissionOverride" WHERE id=$1',[advanceViewDeny]);}
    checks.push('combined-preparation-requires-advance-view-salary-only-statement-omits-unknown-classes');
    const isolatedOwnActivity=randomUUID();
    await f.admin.query('INSERT INTO "Activity"(id,"tenantId","legalEntityId",name) VALUES($1,$2,$3,$4)',[isolatedOwnActivity,f.tenant,f.company,'HR02 OWN isolated authorized fund']);
    const ownScope={legalEntityId:f.company,activityId:isolatedOwnActivity},ownExtra={activity:isolatedOwnActivity};
    await ok(await f.call('people/categories/seed',ownScope,ownExtra));
    const isolatedEmployee=(await ok(await own.call('people/employees','POST',{...ownScope,requestKey:randomUUID(),name:'OWN İzole Personel',phone:'',email:'',departmentId:null,jobTitle:'Sentetik',startedOn:'2026-11-01',endedOn:null,active:true},ownExtra))).id as string;
    await ok(await own.call(`people/employees/${isolatedEmployee}/salary`,'POST',{...ownScope,requestKey:randomUUID(),amount:'100',currency:'TRY',validFrom:'2026-11-01',validTo:null,paymentDay:30,reason:'Sentetik OWN tarife'},ownExtra));
    const ownFund=(await ok(await own.call('finance/funds','POST',{...ownScope,kind:'CASH',label:'OWN yetkili izole fon'},ownExtra))).id;
    const ownOpening=(await ok(await own.call('finance/intents','POST',{...ownScope,kind:'OPEN',clientKey:randomUUID()},ownExtra))).id;
    await ok(await own.call('finance/fund-opening','POST',{...ownScope,intentId:ownOpening,idempotencyKey:randomUUID(),currency:'TRY',amount:'100',fundAccountId:ownFund,bookedOn:'2026-11-01',reason:'Sentetik OWN açılış'},ownExtra));
    const ownRoot=(await ok(await own.call('employee-finance/commands','POST',f.payload('ACCRUE','100',{...ownScope,employeeId:isolatedEmployee,year:2026,month:11,bookedOn:'2026-11-25'}),ownExtra))).id;
    await ok(await own.call('employee-finance/commands','POST',f.payload('PAY','10',{...ownScope,employeeId:isolatedEmployee,targetId:ownRoot,fundAccountId:ownFund,bookedOn:'2026-11-26'}),ownExtra));
    assert.equal((await ok(await own.call('employee-finance/periods','GET',undefined,{...q,...ownExtra,employee:isolatedEmployee}))).periods[0].remaining,'90.00');
    checks.push('real-OWN-payment-on-fully-authorized-isolated-fund-remains-available');
    const masterOwnEmployee=(await ok(await master.call('people/employees','POST',{legalEntityId:f.company,activityId:f.activity,requestKey:randomUUID(),name:'Master OWN DENY denetimi',phone:'',email:'',departmentId:null,jobTitle:'Sentetik',startedOn:'2026-11-01',endedOn:null,active:true}))).id as string;
    await ok(await master.call(`people/employees/${masterOwnEmployee}/salary`,'POST',{legalEntityId:f.company,activityId:f.activity,requestKey:randomUUID(),amount:'100',currency:'TRY',validFrom:'2026-11-01',validTo:null,paymentDay:30,reason:'Sentetik Master tarife'}));
    const masterOwnRoot=(await ok(await master.call('employee-finance/commands','POST',f.payload('ACCRUE','100',{employeeId:masterOwnEmployee,year:2026,month:11,bookedOn:'2026-11-25'})))).id;
    await ok(await master.call('employee-finance/commands','POST',f.payload('PAY','1',{employeeId:masterOwnEmployee,targetId:masterOwnRoot,fundAccountId:f.cash,bookedOn:'2026-11-26'})));
    const ownDenyScope=randomUUID(),ownDenyOverride=randomUUID();
    await f.admin.query('INSERT INTO "PermissionScope"(id,"tenantId",kind,"legalEntityId") VALUES($1,$2,\'OWN\',$3)',[ownDenyScope,f.tenant,f.company]);
    await f.admin.query('INSERT INTO "UserPermissionOverride"(id,"tenantId","membershipId","permissionId",effect,"scopeId") VALUES($1,$2,$3,\'payroll.view\',\'DENY\',$4)',[ownDenyOverride,f.tenant,master.membership,ownDenyScope]);
    try {
      assert.equal((await master.sql('SELECT public.hr020_fund_visible($1::uuid) visible',[f.cash])).rows[0].visible,false);
      assert.equal((await master.call('employee-finance/periods','GET',undefined,{...q,employee:masterOwnEmployee})).status,403);
      assert.equal((await master.call('employee-finance/periods','GET',undefined,q)).status,200);
    }finally{await f.admin.query('DELETE FROM "UserPermissionOverride" WHERE id=$1',[ownDenyOverride]);}
    checks.push('global-ALLOW-cannot-bypass-OWN-DENY-in-shared-fund-completeness');
    const { verifyHr02Matrix } = await import("./verify-hr02-matrix");
    checks.push(...(await verifyHr02Matrix(f, master, otherCompany, employee)));
    // Real rate-limit waits can outlast the original actor's five-minute step-up.
    // Renew with password/TOTP before the next authorized economic scenario.
    const renewed = await f.authCall('/step-up', {password:f.password,code:await createOTP(f.otpSecret).totp()});
    assert.equal(renewed.status,200,'LEGACY_SCENARIO_REAL_STEP_UP_RENEWAL');
    checks.push('real-password-TOTP-renewal-after-rate-limited-profile-matrix');
    const legacyActivity = randomUUID();
    await f.admin.query(
      'INSERT INTO "Activity"(id,"tenantId","legalEntityId",name) VALUES($1,$2,$3,$4)',
      [legacyActivity, f.tenant, f.company, "HR02 legacy STAFF isolation"],
    );
    const scope = { legalEntityId: f.company, activityId: legacyActivity },
      extra = { activity: legacyActivity };
    const fund = (
      await ok(
        await f.call(
          "finance/funds",
          { ...scope, kind: "CASH", label: "HR02 legacy isolated cash" },
          extra,
        ),
      )
    ).id as string;
    const open = (
      await ok(
        await f.call(
          "finance/intents",
          { ...scope, kind: "OPEN", clientKey: randomUUID() },
          extra,
        ),
      )
    ).id;
    await ok(
      await f.call(
        "finance/fund-opening",
        {
          ...scope,
          intentId: open,
          idempotencyKey: randomUUID(),
          currency: "TRY",
          amount: "10000",
          fundAccountId: fund,
          bookedOn: "2026-11-01",
          reason: "Sentetik açılış",
        },
        extra,
      ),
    );
    const intent = (
      await ok(
        await f.call(
          "finance/intents",
          { ...scope, kind: "EXPENSE", clientKey: randomUUID() },
          extra,
        ),
      )
    ).id;
    const expense = (
      await ok(
        await f.call(
          "finance/expenses",
          {
            ...scope,
            intentId: intent,
            idempotencyKey: randomUUID(),
            currency: "TRY",
            category: "STAFF",
            description: "HR02 private legacy marker",
            documentRef: `HR02-STAFF-PRIVATE-${legacyActivity}`,
            bookedOn: "2026-11-25",
            net: "2333.37",
            vat: "0",
            payment: "CASH",
            fundAccountId: fund,
          },
          extra,
        ),
      )
    ).id as string;
    const legacyRow = (
      await f.admin.query(
        'SELECT id,"journalId","operationId",net::text,category FROM "FinanceExpense" WHERE "operationId"=$1',
        [expense],
      )
    ).rows[0];
    assert.equal(legacyRow.net, "2333.37");
    assert.equal(legacyRow.category, "STAFF");
    const publicIntent = (
      await ok(
        await f.call(
          "finance/intents",
          {
            ...scope,
            kind: "EXPENSE",
            clientKey: randomUUID(),
          },
          extra,
        ),
      )
    ).id;
    const publicExpense = (
      await ok(
        await f.call(
          "finance/expenses",
          {
            ...scope,
            intentId: publicIntent,
            idempotencyKey: randomUUID(),
            currency: "TRY",
            category: "OTHER",
            description: "HR02 public control",
            documentRef: `HR02-PUBLIC-${legacyActivity}`,
            bookedOn: "2026-11-26",
            net: "117.19",
            vat: "0",
            payment: "CASH",
            fundAccountId: fund,
          },
          extra,
        ),
      )
    ).id;
    assert.equal(
      (
        await accounting.sql(
          'SELECT id FROM "FinanceExpense" WHERE "operationId"=$1',
          [publicExpense],
          legacyActivity,
        )
      ).rowCount,
      1,
    );
    // A shared fund containing private payroll cannot become a balance oracle through writes.
    let firstProbe:{status:number;error:string}|undefined;
    for (const amount of ["1", "999999"]) {
      const responseIntent = await accounting.call(
        "finance/intents",
        "POST",
        {
          ...scope,
          kind: "EXPENSE",
          clientKey: randomUUID(),
        },
        extra,
      );
      const restrictedIntent = (await ok(responseIntent)).id;
      const response = await accounting.call(
        "finance/expenses",
        "POST",
        {
          ...scope,
          intentId: restrictedIntent,
          idempotencyKey: randomUUID(),
          currency: "TRY",
          category: "OTHER",
          description: "HR02 rejected oracle probe",
          documentRef: "HR02-ORACLE-PROBE",
          bookedOn: "2026-11-27",
          net: amount,
          vat: "0",
          payment: "CASH",
          fundAccountId: fund,
        },
        extra,
      );
      assert.ok(
        [403, 409].includes(response.status),
        `FUND_ORACLE_${response.status}`,
      );
      const probe={status:response.status,error:(await response.json()).error as string};
      if(firstProbe)assert.deepEqual(probe,firstProbe);else firstProbe=probe;
      matrix.push({
        profile: accounting.name,
        test: `hidden-fund-write-${amount}`,
        status: response.status,
      });
    }
    const canonicalBalance = new Decimal("10000")
      .minus("2333.37")
      .minus("117.19");
    const authorizedFunds=await ok(await noExport.call('finance/funds','GET',undefined,extra));
    const fundRows=Array.isArray(authorizedFunds)?authorizedFunds:authorizedFunds.items;
    assert.equal(fundRows.find((row:{id:string})=>row.id===fund).balance,canonicalBalance.toFixed(2));
    const excessiveIntent = (
      await ok(
        await f.call(
          "finance/intents",
          {
            ...scope,
            kind: "EXPENSE",
            clientKey: randomUUID(),
          },
          extra,
        ),
      )
    ).id;
    const excessive = await f.call(
      "finance/expenses",
      {
        ...scope,
        intentId: excessiveIntent,
        idempotencyKey: randomUUID(),
        currency: "TRY",
        category: "OTHER",
        description: "HR02 canonical insufficient funds",
        documentRef: "HR02-INSUFFICIENT-FUNDS",
        bookedOn: "2026-11-27",
        net: canonicalBalance.plus(1).toFixed(2),
        vat: "0",
        payment: "CASH",
        fundAccountId: fund,
      },
      extra,
    );
    assert.ok(
      [403, 409].includes(excessive.status),
      `CANONICAL_FUND_${excessive.status}`,
    );
    assert.equal(
      (
        await f.admin.query(
          'SELECT count(*)::int n FROM "FinanceExpense" WHERE description IN ($1,$2)',
          ["HR02 rejected oracle probe", "HR02 canonical insufficient funds"],
        )
      ).rows[0].n,
      0,
    );
    checks.push(
      "private-fund-write-oracle-denied-and-full-canonical-cash-overdraft-atomic",
    );
    const supplier=(await ok(await f.call('suppliers',{...scope,idempotencyKey:randomUUID(),name:'HR02 STAFF cari kabul',defaultCurrency:'TRY'},extra))).id;
    const creditIntent=(await ok(await f.call('finance/intents',{...scope,kind:'EXPENSE',clientKey:randomUUID()},extra))).id;
    const creditExpense=(await ok(await f.call('finance/expenses',{...scope,intentId:creditIntent,idempotencyKey:randomUUID(),currency:'TRY',category:'STAFF',description:'HR02 private CREDIT marker',documentRef:'HR02-STAFF-CREDIT',bookedOn:'2026-11-25',dueOn:'2026-11-30',net:'50',vat:'0',payment:'CREDIT',supplierId:supplier},extra))).id;
    const creditRow=(await f.admin.query('SELECT x."journalId",j."accountId" FROM "FinanceExpense" x JOIN "FinanceJournal" j ON j.id=x."journalId" WHERE x."operationId"=$1',[creditExpense])).rows[0];
    const paymentIntent=(await ok(await f.call('finance/intents',{...scope,kind:'PAY',clientKey:randomUUID()},extra))).id;
    const staffPayment=(await ok(await f.call('finance/pay',{...scope,intentId:paymentIntent,idempotencyKey:randomUUID(),currency:'TRY',amount:'25',accountId:creditRow.accountId,fundAccountId:fund,sourceJournalId:creditRow.journalId,method:'CASH',bookedOn:'2026-11-26',reason:'HR02 STAFF cari kısmi ödeme'},extra))).id;
    assert.equal((await f.admin.query('SELECT count(*)::int n FROM "FinanceAllocation" WHERE "sourceJournalId"=$1',[creditRow.journalId])).rows[0].n,1);
    // Supplier statements present outstanding credit as a positive payable.
    const canonicalPayable=(await f.admin.query('SELECT sum(credit-debit)::text amount FROM "FinancePosting" WHERE "accountId"=$1',[creditRow.accountId])).rows[0].amount;
    assert.equal(new Decimal(canonicalPayable).toFixed(2),'25.00');
    for(const actor of [accounting,noExport]){
      const permittedLegacy=actor===noExport;
      const allocation=await actor.sql('SELECT id FROM "FinanceAllocation" WHERE "sourceJournalId"=$1',[creditRow.journalId],legacyActivity);
      assert.equal(allocation.rowCount,permittedLegacy?1:0);
      const payment=await actor.sql('SELECT id FROM "FinanceOperation" WHERE id=$1',[staffPayment],legacyActivity);
      assert.equal(payment.rowCount,permittedLegacy?1:0);
      const response=await actor.call(`finance/${creditRow.accountId}/statement`,'GET',undefined,{...extra,through:'2026-11-30'});
      assert.equal(response.status,permittedLegacy?200:403);
      if(permittedLegacy)assert.equal((await response.json()).balance,'25.00');
    }
    checks.push('real-legacy-STAFF-credit-payment-allocation-and-party-statement-sensitive-chain');
    for (const profile of [
      accounting,
      manager,
      sales,
      production,
      own,
      noExport,
    ]) {
      const canLegacy = profile === noExport;
      const raw = await profile.sql(
        'SELECT id FROM "FinanceExpense" WHERE "operationId"=$1',
        [expense],
        legacyActivity,
      );
      assert.equal(raw.rowCount, canLegacy ? 1 : 0);
      const postings = await profile.sql(
        'SELECT id FROM "FinancePosting" WHERE "journalId"=$1',
        [legacyRow.journalId],
        legacyActivity,
      );
      assert.equal(postings.rowCount, canLegacy ? 3 : 0);
      for (const [table, field, value] of [
        ["FinanceJournal", "id", legacyRow.journalId],
        ["FinanceOperation", "id", expense],
        ["FinanceAllocation", "sourceJournalId", legacyRow.journalId],
        ["FinanceFundMovement", "operationId", expense],
      ]) {
        const physical = await profile.sql(
          `SELECT id FROM "${table}" WHERE "${field}"=$1`,
          [value],
          legacyActivity,
        );
        if (!canLegacy)
          assert.equal(
            physical.rowCount,
            0,
            `LEGACY_PHYSICAL_${profile.name}_${table}`,
          );
        matrix.push({
          profile: profile.name,
          test: `legacy-physical-${table}`,
          status: physical.rowCount ?? 0,
        });
      }
      if (!canLegacy) {
        for(const endpoint of ['bootstrap','people/employees']){
          const response=await profile.call(endpoint,'GET',undefined,{activity:legacyActivity,q:'HR02 private legacy marker'});
          assert.ok([200,403,404].includes(response.status));
          const text=await response.text();assert.ok(!text.includes('2333.37')&&!text.includes('HR02 private legacy marker'));
          matrix.push({profile:profile.name,test:`legacy-${endpoint}-no-private-data`,status:response.status});
        }
        const audit = await profile.sql(
          "SELECT id FROM \"AuditEvent\" WHERE action LIKE 'finance.%' AND summary::text LIKE $1",
          ["%HR02-STAFF-PRIVATE%"],
          legacyActivity,
        );
        assert.equal(audit.rowCount, 0);
      }
      if (!canLegacy) {
        for (const endpoint of [
          "summary",
          "daily-summary",
          "funds",
          "cash-activity",
          "history",
          "expenses",
          "office-expenses",
        ])
          for (const range of [
            { from: "2026-11-01", through: "2026-11-24" },
            { from: "2026-11-25", through: "2026-11-30" },
          ]) {
            const response = await profile.call(
              "finance/" + endpoint,
              "GET",
              undefined,
              { activity: legacyActivity, ...range },
            );
            assert.ok(
              [403, 404].includes(response.status),
              `LEGACY_${profile.name}_${endpoint}_${response.status}`,
            );
            const body = await response.text();
            assert.ok(
              !body.includes("2333.37") &&
                !body.includes("HR02 private legacy marker"),
            );
            matrix.push({
              profile: profile.name,
              test: `legacy-${endpoint}-${range.through}`,
              status: response.status,
            });
          }
      }
    }
    const legacyAfter = (
      await f.admin.query(
        'SELECT id,"journalId","operationId",net::text,category FROM "FinanceExpense" WHERE "operationId"=$1',
        [expense],
      )
    ).rows[0];
    assert.deepEqual(legacyAfter, legacyRow);
    checks.push(
      "legacy-STAFF-preserved-but-hidden-from-expense-journal-posting-operation-fund-and-filter-differences",
    );
    const original = await noExport.call(
      "employee-finance/periods",
      "GET",
      undefined,
      q,
    );
    assert.equal(original.status, 200);
    await f.admin.query(
      'DELETE FROM "RolePermission" WHERE "roleId"=$1 AND "permissionId"=$2',
      [noExport.role, "payroll.view"],
    );
    assert.equal(
      (await noExport.call("employee-finance/periods", "GET", undefined, q))
        .status,
      403,
    );
    assert.equal(
      (
        await noExport.sql(
          "SELECT id FROM \"EmployeeFinanceEvent\" WHERE \"employeeId\"=$1 AND kind IN ('ACCRUE','BONUS','OVERTIME','PAY')",
          [employee],
        )
      ).rowCount,
      0,
    );
    await f.admin.query(
      'INSERT INTO "RolePermission"("roleId","permissionId") VALUES($1,$2)',
      [noExport.role, "payroll.view"],
    );
    assert.equal((await noExport.authCall("/sign-out", {})).status, 200);
    assert.equal(
      (await noExport.call("employee-finance/periods", "GET", undefined, q))
        .status,
      401,
    );
    checks.push("real-revoke-and-signout-reject-previous-report-session");
    writeFileSync(
      join(f.target.directory, "hr02-security-profiles.json"),
      JSON.stringify(
        {
          checks,
          matrix,
          profiles: handles.map((h) => ({
            name: h.profile.name,
            userId: h.profile.userId,
            membership: h.profile.membership,
            role: h.profile.role,
          })),
          ownSemantics: "Employee.createdById, never Employee.id = AuthUser.id",
          legacyFinancialRowsUnchanged: true,
        },
        null,
        2,
      ),
    );
    return {
      checks,
      profiles: {
        master,
        accounting,
        manager,
        sales,
        production,
        own,
        noExport,
        denied,
        inactive,
        otherCompany,
      },
      ownEmployee,
      legacy: {
        activity: legacyActivity,
        expense,
        journal: legacyRow.journalId,
      },
    };
  } finally {
    for (const handle of handles) await handle.close();
  }
}
