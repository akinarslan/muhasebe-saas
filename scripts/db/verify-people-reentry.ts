// Restarts only the accepted, stopped, task-owned local fixture. No env loader.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { Client } from "pg";
import {
  safeR2Target,
  localProcessEnvironment,
  realR2History,
  type LocalR2Target,
} from "./local-r2-setup";

async function main() {
  assert.ok(process.argv.includes("--approve-local-fixture"));
  const evidence = JSON.parse(
    readFileSync("reports/PUSULA_DB02_POSTGRES_20261127.json", "utf8"),
  ).evidence[0] as { directory: string; status: string; stopped: boolean };
  assert.equal(evidence.status, "PASS");
  assert.equal(evidence.stopped, true);
  const target = JSON.parse(
    readFileSync(join(evidence.directory, "target.json"), "utf8"),
  ) as LocalR2Target;
  safeR2Target(target);
  assert.equal(target.database, "pusula_r2_db02");
  const bin = resolve(".data/tools/postgresql18-fixture-server/bin"),
    data = join(target.directory, "data");
  const ctl = (args: string[]) =>
    spawnSync(join(bin, "pg_ctl.exe"), args, {
      env: localProcessEnvironment(),
      windowsHide: true,
      stdio: "ignore",
      timeout: 30000,
    });
  assert.equal(
    ctl(["-D", data, "status"]).status,
    3,
    "ALREADY_RUNNING_FIXTURE_NOT_TOUCHED",
  );
  let started = false;
  let admin: Client | undefined;
  try {
    assert.equal(
      ctl([
        "-D",
        data,
        "-l",
        join(target.directory, "postgres.log"),
        "start",
        "-w",
      ]).status,
      0,
    );
    started = true;
    admin = new Client({
      host: "127.0.0.1",
      port: target.port,
      database: target.database,
      user: "fixture_admin",
      password: "",
      connectionTimeoutMillis: 5000,
    });
    await admin.connect();
    const identity = (
      await admin.query(
        "SELECT host(inet_server_addr()) host,inet_server_port() port,current_database() database,current_user actor,current_setting('data_directory') directory,current_setting('server_version_num') version",
      )
    ).rows[0];
    assert.equal(identity.host, "127.0.0.1");
    assert.equal(identity.port, target.port);
    assert.equal(identity.database, target.database);
    assert.equal(
      resolve(identity.directory).toLowerCase(),
      resolve(data).toLowerCase(),
    );
    assert.equal(identity.version, "180006");
    const tables = [
      "Employee",
      "EmployeeDepartment",
      "EmployeePrivate",
      "EmployeeSalaryHistory",
      "ExpenseCategory",
      "ExpenseCategoryRevision",
      "ExpenseInvoice",
      "PeopleScopeCounter",
      "StockLocation",
      "FinanceJournal",
      "FinancePosting",
      "FinanceExpense",
      "FinanceAllocation",
      "AuditEvent",
    ];
    const snapshot = async () => {
      assert.ok(admin);
      const result: Record<string, { n: number; hash: string }> = {};
      for (const table of tables)
        result[table] = (
          await admin.query(
            `SELECT count(*)::int n,md5(coalesce(string_agg(to_jsonb(x)::text,'' ORDER BY id),'')) hash FROM "${table}" x`,
          )
        ).rows[0];
      return result;
    };
    const before = await snapshot(),
      history = await realR2History(admin);
    const cli = spawnSync(
      process.execPath,
      [
        "--import",
        "tsx",
        resolve("scripts/db/local-r2-setup.ts"),
        join(target.directory, "target.json"),
        "--people",
      ],
      {
        env: localProcessEnvironment(),
        encoding: "utf8",
        windowsHide: true,
        timeout: 180000,
      },
    );
    assert.equal(cli.status, 0, "REAL_SETUP_CLI_FAILED");
    assert.deepEqual(JSON.parse(cli.stdout.trim()), {
      status: "PASS",
      migrations: 18,
    });
    const after = await snapshot();
    assert.deepEqual(after, before);
    assert.deepEqual(await realR2History(admin), history);
    const catalog = (
      await admin.query(
        "SELECT relname name,relrowsecurity rls,relforcerowsecurity forced FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r' ORDER BY relname",
      )
    ).rows;
    const roles = (
      await admin.query(
        "SELECT rolname name,rolsuper superuser,rolbypassrls bypass,rolcanlogin login FROM pg_roles WHERE rolname IN ('pusula_test_runtime','pusula_people_executor') ORDER BY rolname",
      )
    ).rows;
    assert.equal(catalog.length, 64);
    assert.equal(catalog.filter((t) => t.rls && t.forced).length, 50);
    const member = (
      await admin.query(
        "SELECT pg_has_role('pusula_test_runtime','pusula_people_executor','MEMBER') member",
      )
    ).rows[0].member;
    assert.equal(member, false);
    const runtime = new Client({
      host: "127.0.0.1",
      port: target.port,
      database: target.database,
      user: "pusula_test_runtime",
      password: "",
    });
    await runtime.connect();
    let runtimeIdentity: unknown;
    try {
      runtimeIdentity = (
        await runtime.query(
          "SELECT current_user actor,rolsuper superuser,rolbypassrls bypass,(SELECT count(*)::int FROM pg_class WHERE relnamespace='public'::regnamespace AND relowner=(SELECT oid FROM pg_roles WHERE rolname=current_user)) owned FROM pg_roles WHERE rolname=current_user",
        )
      ).rows[0];
      assert.deepEqual(runtimeIdentity, {
        actor: "pusula_test_runtime",
        superuser: false,
        bypass: false,
        owned: 0,
      });
      assert.equal(
        (await runtime.query('SELECT count(*)::int n FROM "Employee"')).rows[0]
          .n,
        0,
      );
    } finally {
      await runtime.end();
    }
    writeFileSync(
      "reports/PUSULA_DB02_REENTRY_20261127.json",
      JSON.stringify(
        {
          status: "PASS",
          cli: true,
          migrations: history.length,
          identity,
          runtimeIdentity,
          before,
          after,
          catalog,
          roles,
          runtimeExecutorMembership: member,
          remoteConnections: false,
        },
        null,
        2,
      ),
    );
    console.log(
      JSON.stringify({
        status: "PASS",
        checks: 5,
        tables: catalog.length,
        forced: 50,
        newAndLegacyTablesPreserved: tables.length,
      }),
    );
  } finally {
    await admin?.end();
    if (started)
      assert.equal(
        ctl(["-D", data, "stop", "-m", "fast", "-w"]).status,
        0,
        "LOCAL_STOP_FAILED",
      );
  }
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : "LOCAL_REENTRY_FAILED");
  process.exitCode = 1;
});
