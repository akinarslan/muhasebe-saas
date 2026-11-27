// Development reentry only. Final clean M020 migration acceptance remains separate.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { Client } from "pg";
import {
  safeR2Target,
  localProcessEnvironment,
  localR2Workspace,
  realR2History,
} from "./local-r2-setup";
import { verifyHrServices } from "./verify-hr-services";
async function main() {
  const browserSmoke=process.argv.includes('--hr02-browser-smoke');
  assert.ok(
    process.argv.includes("--approve-local-fixture") &&
      process.argv.includes("--hr-ledger02") && process.argv.includes("--hr02-development-reentry"),
  );
  assert.notEqual(localR2Workspace(), process.cwd());
  process.env.TEMP = process.env.TMP = join(localR2Workspace(), "temp");
  const report = JSON.parse(
    readFileSync("reports/PUSULA_HR_LEDGER02_POSTGRES_20261127.json", "utf8"),
  );
  const accepted = report.evidence.find(
    (row: { status: string; stopped: boolean; history: unknown[] }) =>
      row.stopped,
  );
  assert.ok(accepted, "ACCEPTED_19_FIXTURE_REQUIRED");
  const marker = JSON.parse(
    readFileSync(join(accepted.directory, "target.json"), "utf8"),
  );
  const directory = safeR2Target(marker),
    bin = resolve(".data/tools/postgresql18-fixture-server/bin/pg_ctl.exe");
  const control = (args: string[]) =>
    spawnSync(bin, args, {
      env: localProcessEnvironment(),
      windowsHide: true,
      stdio: "ignore",
      timeout: 60000,
    }).status;
  assert.equal(
    control(["-D", join(directory, "data"), "status"]),
    3,
    "FIXTURE_MUST_BE_STOPPED",
  );
  const output: {
    status: string;
    stopped: boolean;
    checks: string[];
    error?: string;
    directory: string;
  } = { status: "FAIL", stopped: false, checks: [], directory };
  const db = new Client({
    host: "127.0.0.1",
    port: marker.port,
    user: "fixture_admin",
    database: marker.database,
  });
  let started = false;
  try {
    assert.equal(
      control([
        "-D",
        join(directory, "data"),
        "-l",
        join(directory, "postgres.log"),
        "start",
        "-w",
      ]),
      0,
    );
    started = true;
    await db.connect();
    process.env.PUSULA_HR_LEDGER02_FIXTURE="1";
    const history = await realR2History(db);
    assert.equal(history.length, 20);
    for (const row of history) {
      const sha = createHash("sha256")
        .update(
          readFileSync(`prisma/migrations/${row.migration_name}/migration.sql`),
        )
        .digest("hex");
      assert.equal(row.checksum, sha);
    }
    output.checks.push("accepted-canonical-20-history-matches-current-source");
    const suffix = randomUUID();
    for (const file of ["hr-next.log", "hr-service-performance.json"]) {
      const old = join(directory, file);
      if (existsSync(old))
        copyFileSync(old, join(directory, `${file}.before-reentry-${suffix}`));
    }
    output.checks.push(
      ...(await verifyHrServices(
        db,
        marker,
        {
          tenant: "00000000-0000-4000-8000-000000000201",
          company: "00000000-0000-4000-8000-000000000202",
          activity: "00000000-0000-4000-8000-000000000203",
        },
        false,
      )),
    );
    assert.deepEqual(await realR2History(db), history);
    output.checks.push("reentry-preserves-canonical-history-no-migration");
    output.status = browserSmoke ? "SMOKE_PASS" : "PASS";
  } catch (error) {
    output.error = error instanceof Error ? error.message : String(error);
    process.exitCode = 1;
  } finally {
    await db.end().catch(() => {});
    if (started) {
      assert.equal(
        control(["-D", join(directory, "data"), "stop", "-m", "fast", "-w"]),
        0,
      );
      output.stopped = true;
    }
    writeFileSync(
      browserSmoke ? "reports/PUSULA_HR_LEDGER02_BROWSER_SMOKE_20261127.json" : "reports/PUSULA_HR_LEDGER02_DEVELOPMENT_REENTRY_20261127.json",
      JSON.stringify(output, null, 2),
    );
    console.log(
      JSON.stringify({
        status: output.status,
        checks: output.checks.length,
        stopped: output.stopped,
        error: output.error,
      }),
    );
  }
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
