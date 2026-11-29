// Real SQL acceptance on disposable loopback clusters. No env loader or provider client.
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createServer } from "node:net";
import { spawnSync } from "node:child_process";
import { Client, Pool } from "pg";
import {
  localProcessEnvironment,
  setupLocalR2,
  realR2History,
  localR2Workspace,
  type LocalR2Target,
} from "./local-r2-setup";
import { verifyR2Prisma } from "./verify-r2-prisma";
import { verifyDb02 } from "./verify-db02";
import { verifyPeopleApp } from "./verify-people-app";
import { verifyHrLedger } from "./verify-hr-ledger";
const finance02 = process.argv.includes("--finance02");
const finance02A = process.argv.includes("--finance02-a");
const finance02B1 = process.argv.includes("--finance02-b1");
const hrLedger02 =
  process.argv.includes("--hr-ledger02") || finance02A || finance02B1;
const hrLedger = process.argv.includes("--hr-ledger") || hrLedger02;
const db02 = process.argv.includes("--db02") || hrLedger;

const root = resolve(localR2Workspace(),".data/r2-fixtures"),
  bin = resolve(".data/tools/postgresql18-fixture-server/bin");
type DataSnapshot = Record<string, { count: number; hash: string }>;
type ScenarioEvidence = {
  scenario: string;
  status: string;
  checks: string[];
  error?: string;
  directory: string;
  stopped: boolean;
  preservation?: { before: DataSnapshot; after: DataSnapshot };
  financialPreservation?: { before: DataSnapshot; after: DataSnapshot };
  history?: { name: string; checksum: string }[];
};
const evidence: ScenarioEvidence[] = [];
const sqlHashes = () =>
  Object.fromEntries(
    ["202610210016_goods_receipts", "202610230017_finance"].map((n) => [
      n,
      createHash("sha256")
        .update(readFileSync(`prisma/migrations/${n}/migration.sql`))
        .digest("hex"),
    ]),
  );
const ids = {
  tenant: "00000000-0000-4000-8000-000000000201",
  company: "00000000-0000-4000-8000-000000000202",
  activity: "00000000-0000-4000-8000-000000000203",
  otherCompany: "00000000-0000-4000-8000-000000000204",
  otherTenant: "00000000-0000-4000-8000-000000000205",
  customer: "00000000-0000-4000-8000-000000000206",
  material: "00000000-0000-4000-8000-000000000207",
  variant: "00000000-0000-4000-8000-000000000208",
  supplier: "00000000-0000-4000-8000-000000000209",
  membership: "00000000-0000-4000-8000-000000000210",
  scope: "00000000-0000-4000-8000-000000000211",
};
async function freePort() {
  return new Promise<number>((accept, reject) => {
    const s = createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const a = s.address();
      assert.ok(a && typeof a !== "string");
      s.close(() => accept(a.port));
    });
  });
}
function tool(name: string, args: string[], ignore = false) {
  const r = spawnSync(join(bin, name + ".exe"), args, {
    env: localProcessEnvironment(),
    stdio: ignore ? "ignore" : "pipe",
    encoding: "utf8",
    windowsHide: true,
    timeout: 60000,
  });
  assert.equal(r.status, 0, `${name.toUpperCase()}_FAILED`);
}
async function scope(
  db: Client,
  entity = ids.company,
  activity: string | null = ids.activity,
) {
  await db.query(
    "SELECT set_config('app.tenant_id',$1,true),set_config('app.legal_entity_id',$2,true),set_config('app.activity_id',$3,true),set_config('app.user_id','r2-synthetic-user',true)",
    [ids.tenant, entity, activity ?? ""],
  );
}
async function seedOld(db: Client) {
  await db.query('INSERT INTO "Tenant"(id,name) VALUES($1,$2),($3,$4)', [
    ids.tenant,
    "Synthetic tenant",
    ids.otherTenant,
    "Other synthetic tenant",
  ]);
  await db.query(
    'INSERT INTO "LegalEntity"(id,"tenantId",name) VALUES($1,$2,$3),($4,$2,$5)',
    [
      ids.company,
      ids.tenant,
      "Synthetic company",
      ids.otherCompany,
      "Other company",
    ],
  );
  await db.query(
    'INSERT INTO "Activity"(id,"tenantId","legalEntityId",name) VALUES($1,$2,$3,$4)',
    [ids.activity, ids.tenant, ids.company, "Synthetic activity"],
  );
  await db.query(
    'INSERT INTO "AuthUser"(id,name,email,"updatedAt") VALUES($1,$2,$3,now())',
    ["r2-synthetic-user", "Synthetic", "r2@example.invalid"],
  );
  await db.query(
    'INSERT INTO "Membership"(id,"tenantId","userId") VALUES($1,$2,$3)',
    [ids.membership, ids.tenant, "r2-synthetic-user"],
  );
  await db.query(
    'INSERT INTO "PermissionScope"(id,"tenantId",kind) VALUES($1,$2,$3)',
    [ids.scope, ids.tenant, "TENANT"],
  );
  await db.query(
    'INSERT INTO "RoleAssignment"(id,"tenantId","membershipId","roleId","scopeId") VALUES($1,$2,$3,$4,$5)',
    [randomUUID(), ids.tenant, ids.membership, "MASTER", ids.scope],
  );
  await db.query(
    'INSERT INTO "Customer"(id,"tenantId","legalEntityId","activityId","createdById","sourceId",name) VALUES($1,$2,$3,$4,$5,$6,$7)',
    [
      ids.customer,
      ids.tenant,
      ids.company,
      ids.activity,
      "r2-synthetic-user",
      "synthetic-source",
      "Synthetic customer",
    ],
  );
  await db.query(
    'INSERT INTO "Material"(id,"tenantId","legalEntityId","activityId","createdById",name,unit) VALUES($1,$2,$3,$4,$5,$6,$7)',
    [
      ids.material,
      ids.tenant,
      ids.company,
      ids.activity,
      "r2-synthetic-user",
      "Synthetic material",
      "piece",
    ],
  );
  await db.query(
    'INSERT INTO "MaterialVariant"(id,"tenantId","legalEntityId","materialId",name,"widthCm","usdCost") VALUES($1,$2,$3,$4,$5,100,7.123456)',
    [ids.variant, ids.tenant, ids.company, ids.material, "Synthetic variant"],
  );
  await db.query(
    'INSERT INTO "Supplier"(id,"tenantId","legalEntityId","activityId","createdById","idempotencyKey","payloadHash",name,"defaultCurrency","leadTimeDays") VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,1)',
    [
      ids.supplier,
      ids.tenant,
      ids.company,
      ids.activity,
      "r2-synthetic-user",
      randomUUID(),
      "a".repeat(64),
      "Synthetic supplier",
      "TRY",
    ],
  );
  await db.query(
    'INSERT INTO "PurchaseOrder"(id,"tenantId","legalEntityId","activityId","createdById","idempotencyKey","payloadHash","supplierId","businessNo",revision,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,1,$10)',
    [
      randomUUID(),
      ids.tenant,
      ids.company,
      ids.activity,
      "r2-synthetic-user",
      randomUUID(),
      "b".repeat(64),
      ids.supplier,
      "PO-2026-0001",
      "DRAFT",
    ],
  );
}
const oldTables = [
  "Tenant",
  "LegalEntity",
  "Activity",
  "AuthUser",
  "Membership",
  "Customer",
  "Material",
  "MaterialVariant",
  "Supplier",
  "PurchaseOrder",
  "RoleAssignment",
  "PermissionScope",
];
async function snapshot(db: Client) {
  const out: DataSnapshot = {};
  for (const t of [
    ...oldTables,
    "StockLocation",
    "FinanceJournal",
    "FinancePosting",
  ]) {
    if (
      !(await db.query("SELECT to_regclass($1) present", [`public."${t}"`]))
        .rows[0].present
    )
      continue;
    const row = (
      await db.query(
        `SELECT count(*)::int n,md5(coalesce(string_agg(to_jsonb(x)::text,'' ORDER BY id),'')) d FROM "${t}" x`,
      )
    ).rows[0];
    out[t] = { count: row.n, hash: row.d };
  }
  return out;
}
async function security(
  admin: Client,
  target: LocalR2Target,
  checks: string[],
) {
  await admin.query(
    'GRANT pusula_runtime TO pusula_test_runtime; GRANT USAGE ON SCHEMA public TO pusula_test_runtime; GRANT SELECT,INSERT,UPDATE ON "Tenant","LegalEntity","Activity","Customer","Material","MaterialVariant" TO pusula_test_runtime; GRANT SELECT ON "Membership","RoleAssignment","RolePermission","PermissionScope","UserPermissionOverride","Role","Permission" TO pusula_test_runtime',
  );
  const runtime = new Pool({
    host: "127.0.0.1",
    port: target.port,
    user: "pusula_test_runtime",
    database: target.database,
    max: 1,
  });
  try {
    const scoped = async <T>(
      fn: (c: import("pg").PoolClient) => Promise<T>,
      entity = ids.company,
      activity: string | null = ids.activity,
    ) => {
      const c = await runtime.connect();
      try {
        await c.query("BEGIN");
        await scope(c, entity, activity);
        const result = await fn(c);
        await c.query("COMMIT");
        return result;
      } catch (e) {
        await c.query("ROLLBACK");
        throw e;
      } finally {
        c.release();
      }
    };
    const identity = await runtime.query(
      "SELECT current_user actor,rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user",
    );
    assert.deepEqual(identity.rows, [
      { actor: "pusula_test_runtime", rolsuper: false, rolbypassrls: false },
    ]);
    assert.equal(
      (
        await runtime.query(
          "SELECT count(*)::int n FROM pg_class WHERE relnamespace='public'::regnamespace AND relowner=(SELECT oid FROM pg_roles WHERE rolname=current_user)",
        )
      ).rows[0].n,
      0,
    );
    checks.push("runtime-is-not-table-owner");
    assert.equal(
      (await scoped((c) => c.query('SELECT * FROM "Customer"'))).rowCount,
      1,
    );
    assert.equal(
      (
        await scoped(
          (c) => c.query('SELECT * FROM "Customer"'),
          ids.otherCompany,
        )
      ).rowCount,
      0,
    );
    checks.push("cross-company-read-denied");
    assert.equal(
      (
        await scoped(async (c) => {
          await c.query("SELECT set_config('app.tenant_id',$1,true)", [
            ids.otherTenant,
          ]);
          return c.query('SELECT * FROM "Customer"');
        })
      ).rowCount,
      0,
    );
    checks.push("cross-tenant-read-denied");
    assert.equal((await runtime.query('SELECT * FROM "Customer"')).rowCount, 0);
    checks.push("transaction-local-scope-cleared");
    await assert.rejects(
      () =>
        scoped((c) =>
          c.query('INSERT INTO "Tenant"(id,name) VALUES($1,$2)', [
            randomUUID(),
            "Denied tenant",
          ]),
        ),
      (e: unknown) => (e as { code?: string }).code === "42501",
    );
    checks.push("cross-tenant-insert-denied");
    assert.equal(
      (
        await scoped((c) =>
          c.query('UPDATE "Tenant" SET name=$1 WHERE id=$2', [
            "Denied tenant update",
            ids.otherTenant,
          ]),
        )
      ).rowCount,
      0,
    );
    checks.push("cross-tenant-update-denied");
    assert.equal(
      (
        await scoped(
          (c) =>
            c.query('UPDATE "Customer" SET name=$1 WHERE id=$2', [
              "Denied company",
              ids.customer,
            ]),
          ids.otherCompany,
        )
      ).rowCount,
      0,
    );
    checks.push("cross-company-update-denied");
    await assert.rejects(
      () =>
        scoped(
          (c) =>
            c.query(
              'INSERT INTO "Customer"(id,"tenantId","legalEntityId","activityId","createdById","sourceId",name) VALUES($1,$2,$3,$4,$5,$6,$7)',
              [
                randomUUID(),
                ids.tenant,
                ids.otherCompany,
                ids.activity,
                "r2-synthetic-user",
                randomUUID(),
                "Invalid FK",
              ],
            ),
          ids.otherCompany,
        ),
      (e: unknown) => (e as { code?: string }).code === "23503",
    );
    checks.push("composite-scope-fk-rejected");
    await assert.rejects(() =>
      scoped(async (c) => {
        await c.query("SELECT 1/0");
      }),
    );
    assert.equal((await runtime.query('SELECT * FROM "Customer"')).rowCount, 0);
    checks.push("rollback-and-pooled-scope-cleared");
    const before = (await runtime.query("SELECT pg_backend_pid() pid")).rows[0]
      .pid;
    await scoped((c) => c.query('SELECT * FROM "Customer"'));
    await scoped((c) => c.query('SELECT * FROM "Customer"'), ids.otherCompany);
    assert.equal(
      (await runtime.query("SELECT pg_backend_pid() pid")).rows[0].pid,
      before,
    );
    checks.push("same-pooled-connection-scope-reuse");
    await admin.query(
      'INSERT INTO "UserPermissionOverride"(id,"tenantId","membershipId","permissionId","scopeId",effect) VALUES($1,$2,$3,$4,$5,$6)',
      [
        randomUUID(),
        ids.tenant,
        ids.membership,
        "customers.view",
        ids.scope,
        "DENY",
      ],
    );
    assert.equal(
      (await scoped((c) => c.query('SELECT * FROM "Customer"'))).rowCount,
      0,
    );
    checks.push("explicit-deny-over-master");
    await admin.query(
      'DELETE FROM "UserPermissionOverride" WHERE "membershipId"=$1',
      [ids.membership],
    );
    await admin.query('UPDATE "Membership" SET status=$1 WHERE id=$2', [
      "INACTIVE",
      ids.membership,
    ]);
    assert.equal(
      (await scoped((c) => c.query('SELECT * FROM "Customer"'))).rowCount,
      0,
    );
    checks.push("inactive-membership-and-revocation");
    await admin.query('UPDATE "Membership" SET status=$1 WHERE id=$2', [
      "ACTIVE",
      ids.membership,
    ]);
    const otherActivity = randomUUID();
    await admin.query(
      'INSERT INTO "Activity"(id,"tenantId","legalEntityId",name) VALUES($1,$2,$3,$4)',
      [otherActivity, ids.tenant, ids.company, "Other synthetic activity"],
    );
    await admin.query(
      'INSERT INTO "Customer"(id,"tenantId","legalEntityId","activityId","createdById","sourceId",name) VALUES($1,$2,$3,$4,$5,$6,$7)',
      [
        randomUUID(),
        ids.tenant,
        ids.company,
        otherActivity,
        "r2-synthetic-user",
        randomUUID(),
        "Other activity customer",
      ],
    );
    await admin.query(
      'UPDATE "PermissionScope" SET kind=$1,"legalEntityId"=$2,"activityId"=$3 WHERE id=$4',
      ["ACTIVITY", ids.company, ids.activity, ids.scope],
    );
    const activityRows = await scoped((c) =>
      c.query('SELECT id FROM "Customer"'),
    );
    assert.deepEqual(activityRows.rows, [{ id: ids.customer }]);
    checks.push("activity-permission-isolation");
    await admin.query(
      'UPDATE "PermissionScope" SET kind=$1,"legalEntityId"=NULL,"activityId"=NULL WHERE id=$2',
      ["TENANT", ids.scope],
    );
    const account = (
      await scoped((c) =>
        c.query("SELECT k1_command('ACCOUNT',$1::jsonb) id", [
          JSON.stringify({ kind: "CUSTOMER", partyId: ids.customer }),
        ]),
      )
    ).rows[0].id;
    const journal = (
      await scoped((c) =>
        c.query("SELECT k1_command('OPENING',$1::jsonb) id", [
          JSON.stringify({
            accountId: account,
            idempotencyKey: randomUUID(),
            bookedOn: "2026-11-01",
            currency: "TRY",
            amount: "1234.56",
            reason: "Synthetic acceptance opening",
          }),
        ]),
      )
    ).rows[0].id;
    const balance = (
      await admin.query(
        'SELECT count(*)::int n,sum(debit-credit)::text delta FROM "FinancePosting" WHERE "journalId"=$1',
        [journal],
      )
    ).rows[0];
    assert.equal(balance.n, 2);
    assert.equal(Number(balance.delta), 0);
    checks.push("real-ledger-command-two-balanced-postings");
    await assert.rejects(() =>
      admin.query('UPDATE "FinancePosting" SET debit=0 WHERE "journalId"=$1', [
        journal,
      ]),
    );
    checks.push("finance-posting-immutable");
    await admin.query("BEGIN");
    await assert.rejects(async () => {
      await admin.query(
        'INSERT INTO "FinanceJournal"("tenantId","legalEntityId","activityId","createdById","accountId","sourceKey","requestKey","payloadHash","bookedOn",reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
        [
          ids.tenant,
          ids.company,
          ids.activity,
          "r2-synthetic-user",
          account,
          "SYNTHETIC-UNBALANCED",
          randomUUID(),
          "test",
          "2026-11-01",
          "Synthetic rollback probe",
        ],
      );
      await admin.query("COMMIT");
    }, /FINANCE_UNBALANCED/);
    await admin.query("ROLLBACK");
    checks.push("unbalanced-journal-transaction-rejected");
  } finally {
    await runtime.end();
  }
  const tables = (
    await admin.query(
      "SELECT relname,relrowsecurity,relforcerowsecurity FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r' ORDER BY relname",
    )
  ).rows;
  assert.equal(tables.length, 56);
  assert.equal(
    tables.filter((t) => t.relrowsecurity && t.relforcerowsecurity).length,
    42,
  );
  checks.push("56-tables-42-forced-rls");
}
async function runScenario(scenario: string, start: 15 | 16 | 17 | 18) {
  const directory = join(root, randomUUID()),
    data = join(directory, "data");
  mkdirSync(directory, { recursive: true });
  const port = await freePort(),
    database = db02 ? "pusula_r2_db02" : `pusula_r2_${scenario}`;
  const target = { directory, port, database };
  writeFileSync(
    join(directory, "target.json"),
    JSON.stringify({ ...target, host: "127.0.0.1" }),
  );
  const result: ScenarioEvidence = {
    scenario,
    status: "FAIL",
    checks: [] as string[],
    directory,
    stopped: false,
    error: undefined as string | undefined,
  };
  evidence.push(result);
  let started = false;
  let admin: Client | undefined;
  try {
    tool("initdb", [
      "-D",
      data,
      "-U",
      "fixture_admin",
      "-A",
      "trust",
      "--encoding=UTF8",
      "--no-locale",
    ]);
    writeFileSync(
      join(data, "postgresql.auto.conf"),
      `listen_addresses='127.0.0.1'\nport=${port}\nlog_statement='none'\nlog_min_error_statement='panic'\n`,
    );
    tool(
      "pg_ctl",
      ["-D", data, "-l", join(directory, "postgres.log"), "start", "-w"],
      true,
    );
    started = true;
    admin = new Client({
      host: "127.0.0.1",
      port,
      user: "fixture_admin",
      database: "postgres",
    });
    await admin.connect();
    const id = (
      await admin.query(
        "SELECT host(inet_server_addr()) host,inet_server_port() port,current_setting('data_directory') directory,current_setting('server_version_num')::int version",
      )
    ).rows[0];
    assert.deepEqual(id, {
      host: "127.0.0.1",
      port,
      directory: data.replaceAll("\\", "/"),
      version: 180006,
    });
    await admin.query(
      "CREATE ROLE fixture_migrator LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB CREATEROLE NOINHERIT",
    );
    for (const r of [
      "pusula_runtime",
      "pusula_auth",
      "pusula_test_auth",
      "neon_superuser",
    ])
      await admin.query(
        `CREATE ROLE ${r} NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE`,
      );
    await admin.query(
      "CREATE ROLE pusula_test_runtime LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE",
    );
    await admin.query(`CREATE DATABASE ${database} OWNER fixture_migrator`);
    await admin.end();
    admin = new Client({
      host: "127.0.0.1",
      port,
      user: "fixture_admin",
      database,
    });
    await admin.connect();
    await admin.query(`CREATE SCHEMA r2_fixture_control;
      CREATE FUNCTION r2_fixture_control.data_directory() RETURNS text
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog
      AS 'SELECT current_setting(''data_directory'')';
      REVOKE ALL ON SCHEMA r2_fixture_control FROM PUBLIC;
      REVOKE ALL ON FUNCTION r2_fixture_control.data_directory() FROM PUBLIC;
      GRANT USAGE ON SCHEMA r2_fixture_control TO fixture_migrator;
      GRANT EXECUTE ON FUNCTION r2_fixture_control.data_directory() TO fixture_migrator;`);
    await setupLocalR2(target, start);
    result.checks.push(`real-prisma-to-${start}-minimum-role`);
    await seedOld(admin);
    if (db02) {
      if (start === 17) {
        await admin.query("BEGIN");
        await scope(admin);
        await admin.query("SELECT v43b_command('location',$1::jsonb)", [
          JSON.stringify({
            activityId: ids.activity,
            code: "DB02-PRE18",
            name: "Pre-M018 synthetic stock location",
          }),
        ]);
        const account = (
          await admin.query("SELECT k1_command('ACCOUNT',$1::jsonb) id", [
            JSON.stringify({ kind: "CUSTOMER", partyId: ids.customer }),
          ])
        ).rows[0].id;
        await admin.query("SELECT k1_command('OPENING',$1::jsonb)", [
          JSON.stringify({
            accountId: account,
            idempotencyKey: randomUUID(),
            bookedOn: "2026-11-01",
            currency: "TRY",
            amount: "1234.56",
            reason: "Pre-M018 synthetic opening",
          }),
        ]);
        await admin.query("COMMIT");
      }
      const before = await snapshot(admin);
      await setupLocalR2(target, 18);
      const after = await snapshot(admin);
      assert.deepEqual(after, before);
      result.preservation = { before, after };
      result.checks.push("m018-preserves-all-legacy-rows-and-decimals");
      result.checks.push(...(await verifyDb02(admin, target, ids)));
      result.checks.push(
        ...(await verifyPeopleApp(
          admin,
          target,
          ids,
          scenario === "db02" && process.argv.includes("--browser"),
        )),
      );
      const history = await realR2History(admin);
      assert.equal(history.length, 18);
      await setupLocalR2(target, 18);
      assert.deepEqual(await realR2History(admin), history);
      result.history = history.map((row) => ({
        name: String(row.migration_name),
        checksum: String(row.checksum),
      }));
      result.checks.push("18-prisma-history-idempotent");
      if (hrLedger) {
        const preserve = async () => {
          const values:DataSnapshot={};
          for(const table of ["Employee","EmployeeDepartment","EmployeePrivate","EmployeeSalaryHistory","ExpenseCategory","ExpenseCategoryRevision","ExpenseInvoice","FinanceAccount","FinanceJournal","FinancePosting","FinanceOperation","FinanceFundMovement","FinanceAllocation","FinanceExpense"]){
            const row=(await admin!.query(`SELECT count(*)::int count,md5(coalesce(string_agg((to_jsonb(x)${table==='FinanceAccount'?"-'employeeId'":''})::text,'' ORDER BY id),'')) hash FROM "${table}" x`)).rows[0];values[table]=row;
          }
          return values;
        };
        const prior=await preserve();
        await setupLocalR2(target, 19);
        const upgraded=await preserve();assert.deepEqual(upgraded,prior);
        result.financialPreservation={before:prior,after:upgraded};
        result.checks.push("m019-preserves-fourteen-existing-domain-ledger-tables");
        result.checks.push(...await verifyHrLedger(admin,target,ids,scenario === "db02" && process.argv.includes("--hr-browser")));
        const installed=await realR2History(admin);assert.equal(installed.length,19);
        await setupLocalR2(target,19);assert.deepEqual(await realR2History(admin),installed);
        result.history=installed.map(r=>({name:r.migration_name,checksum:r.checksum}));
        result.checks.push("19-real-prisma-history-and-repeat-setup");
        if(hrLedger02){
          const tables=["Employee","EmployeeSalaryHistory","EmployeeFinanceAccount","EmployeeFinanceEvent","FinanceAccount","FinanceJournal","FinancePosting","FinanceOperation","FinanceFundMovement","FinanceAllocation","FinanceExpense"];
          const snapshot19=async()=>{const rows:DataSnapshot={};for(const table of tables)rows[table]=(await admin!.query(`SELECT count(*)::int count,md5(coalesce(string_agg((to_jsonb(x)${table==='EmployeeFinanceEvent'?"-'earningClass'":''})::text,'' ORDER BY id),'')) hash FROM "${table}" x`)).rows[0];return rows;};
          const before20=await snapshot19();await setupLocalR2(target,20);assert.deepEqual(await snapshot19(),before20);result.checks.push("m020-preserves-eleven-domain-ledger-tables");
          process.env.PUSULA_HR_LEDGER02_FIXTURE='1';
          process.env.PUSULA_HR02_BROWSER_SCENARIO=scenario==='db02'?'on':'off';
          try{result.checks.push(...await verifyHrLedger(admin,target,ids,false));}finally{delete process.env.PUSULA_HR_LEDGER02_FIXTURE;}
          const history20=await realR2History(admin);assert.equal(history20.length,20);await setupLocalR2(target,20);assert.deepEqual(await realR2History(admin),history20);result.checks.push("20-real-prisma-history-idempotent");
          result.history=history20.map(row=>({name:row.migration_name,checksum:row.checksum}));
          if (finance02B1) {
            const preservedTables = [
              "FinanceJournal",
              "FinancePosting",
              "FinanceOperation",
              "FinanceAllocation",
              "FinanceExpense",
            ];
            const preserveLedger = async () => {
              const out: DataSnapshot = {};
              for (const table of preservedTables) {
                const row = (
                  await admin!.query(
                    `SELECT count(*)::int count,md5(coalesce(string_agg(to_jsonb(x)::text,'' ORDER BY id),'')) hash FROM "${table}" x`,
                  )
                ).rows[0];
                out[table] = row;
              }
              const invoiceRows = (
                await admin!.query(
                  'SELECT count(*)::int count,md5(coalesce(string_agg(jsonb_build_array(id,"sourceExpenseId","requestKey","payloadHash")::text,\'\' ORDER BY id),\'\')) hash FROM "ExpenseInvoice"',
                )
              ).rows[0];
              out.ExpenseInvoice = invoiceRows;
              return out;
            };
            const before21 = await preserveLedger();
            await setupLocalR2(target, 21);
            assert.deepEqual(await preserveLedger(), before21);
            const history21 = await realR2History(admin);
            assert.equal(history21.length, 21);
            await setupLocalR2(target, 21);
            assert.deepEqual(await realR2History(admin), history21);
            result.checks.push(
              "m021-additive-upgrade-preserves-canonical-ledger-and-invoice-identities",
              "21-real-prisma-history-and-repeat-setup",
            );
            result.history = history21.map((row) => ({
              name: row.migration_name,
              checksum: row.checksum,
            }));
            result.checks.push(
              ...(await verifyPeopleApp(admin, target, ids, false, true)),
            );
          }
          if(finance02A) {
            const {verifyFinance02A}=await import("./verify-finance02-a");
            result.checks.push(...await verifyFinance02A(admin,target,ids,async()=>{
              await admin!.end();
              tool("pg_ctl",["-D",data,"stop","-m","fast","-w"],true);started=false;
              tool("pg_ctl",["-D",data,"-l",join(directory,"postgres.log"),"start","-w"],true);started=true;
              admin=new Client({host:"127.0.0.1",port,user:"fixture_admin",database});await admin.connect();return admin;
            }));
          }
        }
      }
      result.status = "PASS";
      return;
    }
    if (start >= 16) {
      await admin.query("BEGIN");
      await scope(admin);
      await admin.query("SELECT v43b_command('location',$1::jsonb)", [
        JSON.stringify({
          activityId: ids.activity,
          code: "R2-LOC",
          name: "Synthetic stock location",
        }),
      ]);
      await admin.query("COMMIT");
    }
    const before = await snapshot(admin);
    const grants = (
      await admin.query(
        'SELECT "roleId"||\':\'||"permissionId" item FROM "RolePermission" ORDER BY 1',
      )
    ).rows.map((r) => r.item);
    await setupLocalR2(target, 17);
    const after = await snapshot(admin);
    for (const [table, snapshotValue] of Object.entries(before))
      assert.deepEqual(after[table], snapshotValue);
    result.preservation = { before, after };
    const afterGrants = new Set(
      (
        await admin.query(
          'SELECT "roleId"||\':\'||"permissionId" item FROM "RolePermission"',
        )
      ).rows.map((r) => r.item),
    );
    assert.ok(grants.every((g) => afterGrants.has(g)));
    result.checks.push(
      "synthetic-legacy-records-relations-and-decimals-preserved",
    );
    const history = await realR2History(admin);
    result.history = history.map((row) => ({
      name: String(row.migration_name),
      checksum: String(row.checksum),
    }));
    await setupLocalR2(target, 17);
    assert.deepEqual(await realR2History(admin), history);
    result.checks.push("repeat-setup-idempotent-17-history");
    await security(admin, target, result.checks);
    result.checks.push(...(await verifyR2Prisma(target, ids)));
    if (finance02) {
      const { verifyFinance02 } = await import("./verify-finance02");
      result.checks.push(...await verifyFinance02(admin, target, ids));
    }
    const financialBefore = await snapshot(admin);
    await setupLocalR2(target, 17);
    const financialAfter = await snapshot(admin);
    assert.deepEqual(financialAfter, financialBefore);
    result.financialPreservation = {
      before: financialBefore,
      after: financialAfter,
    };
    result.checks.push("repeat-setup-preserves-real-synthetic-ledger");
    result.status = "PASS";
  } catch (e) {
    result.error = e instanceof Error ? e.message : String(e);
    if (db02 && e instanceof Error)
      console.error(
        e.stack
          ?.split("\n")
          .filter(
            (line) =>
              line.includes("scripts/db/") || line.includes("scripts\\db\\"),
          )
          .join("\n"),
      );
    console.error(
      JSON.stringify({ scenario, status: "FAIL", error: result.error }),
    );
  } finally {
    await admin?.end().catch(() => {});
    if (started) {
      tool("pg_ctl", ["-D", data, "stop", "-m", "fast", "-w"], true);
      result.stopped = true;
    }
    console.log(
      JSON.stringify({
        scenario,
        status: result.status,
        checks: result.checks.length,
        stopped: result.stopped,
      }),
    );
  }
}
async function main() {
  assert.ok(
    process.argv.includes("--approve-local-fixture"),
    "LOCAL_FIXTURE_APPROVAL_REQUIRED",
  );
  mkdirSync(root, { recursive: true });
  if(localR2Workspace()!==process.cwd())process.env.TEMP=process.env.TMP=join(localR2Workspace(),"temp");
  const hashes = sqlHashes();
  for (const [name, phase] of finance02B1 ? ([["db02",17]] as const) : finance02A ? ([["db02fresh",18]] as const) : finance02 ? ([["finance02",17]] as const) : db02
    ? ([
        ["db02", 17],
        ["db02fresh", 18],
      ] as const)
    : ([
        ["fresh", 17],
        ["from15", 15],
        ["from16", 16],
        ["repeat17", 17],
      ] as const))
    if (!process.argv.includes("--hr-smoke") || name === "db02") await runScenario(name, phase);
  assert.deepEqual(sqlHashes(), hashes);
  writeFileSync(
    finance02B1 ? "reports/PUSULA_FINANCE02_B1_POSTGRES_20261129.json" : finance02A ? "reports/PUSULA_FINANCE02_A_POSTGRES_20261128.json" : finance02 ? "reports/PUSULA_FINANCE02_POSTGRES_20261128.json" : hrLedger02 ? "reports/PUSULA_HR_LEDGER02_POSTGRES_20261127.json" : hrLedger ? "reports/PUSULA_HR_LEDGER01_POSTGRES_20261127.json" : db02
      ? "reports/PUSULA_DB02_POSTGRES_20261127.json"
      : process.argv.includes("--hr-ledger02-regression") ? "reports/PUSULA_HR_LEDGER02_LEGACY_POSTGRES_20261127.json" : process.argv.includes("--hr-regression") ? "reports/PUSULA_HR_LEDGER01_LEGACY_POSTGRES_20261127.json" : process.argv.includes("--db02-regression")
        ? "reports/PUSULA_DB01_R2_REGRESSION_20261127.json"
        : "reports/PUSULA_DB01_R2_ACCEPTANCE_20261126.json",
    JSON.stringify({ evidence, hashes, remoteConnections: false }, null, 2),
  );
  if (evidence.some((e) => e.status !== "PASS" || !e.stopped))
    process.exitCode = 1;
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
