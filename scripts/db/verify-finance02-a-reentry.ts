import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { Client } from "pg";
import {
  safeR2Target,
  realR2History,
  localProcessEnvironment,
} from "./local-r2-setup";
import { verifyFinance02A } from "./verify-finance02-a";
async function main() {
  assert.ok(process.argv.includes("--approve-local-fixture"));
  const target = JSON.parse(
    readFileSync(".data/finance02-a-fixture.json", "utf8"),
  );
  safeR2Target(target);
  const bin = resolve(".data/tools/postgresql18-fixture-server/bin/pg_ctl.exe"),
    data = join(target.directory, "data");
  const control = (args: string[]) =>
    spawnSync(bin, args, {
      env: localProcessEnvironment(),
      windowsHide: true,
      stdio: "ignore",
      timeout: 60000,
    }).status;
  assert.equal(control(["-D", data, "status"]), 3);
  let started = false,
    db: Client | undefined;
  const connect = async () => {
    const c = new Client({
      host: "127.0.0.1",
      port: target.port,
      user: "fixture_admin",
      database: target.database,
    });
    await c.connect();
    return c;
  };
  const output: {
    status: string;
    stopped: boolean;
    checks: string[];
    error?: string;
    directory: string;
  } = {
    status: "FAIL",
    stopped: false,
    checks: [],
    directory: target.directory,
  };
  try {
    assert.equal(
      control([
        "-D",
        data,
        "-l",
        join(target.directory, "postgres.log"),
        "start",
        "-w",
      ]),
      0,
    );
    started = true;
    db = await connect();
    const history = await realR2History(db);
    assert.equal(history.length, 20);
    for (const row of history)
      assert.equal(
        row.checksum,
        createHash("sha256")
          .update(
            readFileSync(
              `prisma/migrations/${row.migration_name}/migration.sql`,
            ),
          )
          .digest("hex"),
      );
    output.checks.push("current-task-M020-history20-byte-checksums-match");
    output.checks.push(
      ...(await verifyFinance02A(
        db,
        target,
        {
          tenant: "00000000-0000-4000-8000-000000000201",
          company: "00000000-0000-4000-8000-000000000202",
          otherCompany: "00000000-0000-4000-8000-000000000204",
        },
        async () => {
          await db!.end();
          assert.equal(control(["-D", data, "stop", "-m", "fast", "-w"]), 0);
          started = false;
          assert.equal(
            control([
              "-D",
              data,
              "-l",
              join(target.directory, "postgres.log"),
              "start",
              "-w",
            ]),
            0,
          );
          started = true;
          db = await connect();
          return db;
        },
      )),
    );
    output.status = "PASS";
  } catch (e) {
    output.error = e instanceof Error ? e.message : "UNKNOWN";
    console.error(output.error);
    process.exitCode = 1;
  } finally {
    await db?.end().catch(() => {});
    if (started) {
      assert.equal(control(["-D", data, "stop", "-m", "fast", "-w"]), 0);
      output.stopped = true;
    }
    writeFileSync(
      process.argv.includes("--report-probe")
        ? "reports/PUSULA_FINANCE02_A_REPORT_PROBE_REENTRY_20261128.json"
        : "reports/PUSULA_FINANCE02_A_REENTRY_20261128.json",
      JSON.stringify(output, null, 2),
    );
    console.log(
      JSON.stringify({
        status: output.status,
        stopped: output.stopped,
        checks: output.checks.length,
      }),
    );
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
