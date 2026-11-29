// Disposable fixtures only. Never loads environment files or accepts a provider URL.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { Client } from "pg";
import { roleTemplates, permissions } from "../../src/lib/auth/catalog";
import { localR2Workspace } from "../testing/hr-local-workspace";
export { localR2Workspace } from "../testing/hr-local-workspace";

export type LocalR2Target = {
  directory: string;
  port: number;
  database: string;
};
const root = resolve(localR2Workspace(),".data/r2-fixtures");
const migrationUser = "fixture_migrator";
export const canonicalMigrations = () =>
  readdirSync("prisma/migrations")
    .filter((n) => /^2026/.test(n))
    .sort();
const digest = (name: string) =>
  createHash("sha256")
    .update(readFileSync(join("prisma/migrations", name, "migration.sql")))
    .digest("hex");
export function safeR2Target(target: LocalR2Target) {
  const directory = resolve(target.directory);
  const rel = relative(root, directory);
  assert.ok(
    rel && !rel.startsWith("..") && !isAbsolute(rel),
    "LOCAL_DIRECTORY_REQUIRED",
  );
  assert.equal(realpathSync(directory), directory, "SYMLINK_REJECTED");
  assert.match(target.database, /^pusula_r2_[a-z0-9_]+$/);
  assert.ok(
    Number.isInteger(target.port) && target.port > 1024 && target.port < 65536,
  );
  const marker = JSON.parse(
    readFileSync(join(directory, "target.json"), "utf8"),
  );
  assert.deepEqual(marker, {
    directory,
    port: target.port,
    database: target.database,
    host: "127.0.0.1",
  });
  return directory;
}
export async function realR2History(db: Client) {
  if (
    !(await db.query("SELECT to_regclass('public._prisma_migrations') present"))
      .rows[0].present
  )
    return [];
  const rows = (
    await db.query(
      "SELECT migration_name,checksum,finished_at,rolled_back_at FROM _prisma_migrations ORDER BY migration_name",
    )
  ).rows;
  const names = canonicalMigrations();
  assert.ok(rows.length <= names.length, "UNEXPECTED_HISTORY");
  for (const [i, row] of rows.entries()) {
    assert.equal(row.migration_name, names[i]);
    assert.equal(row.checksum, digest(names[i]));
    assert.ok(row.finished_at, "FAILED_HISTORY_REQUIRES_REVIEW");
    assert.equal(row.rolled_back_at, null);
  }
  return rows;
}
export function localProcessEnvironment() {
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: "test",
    NEXT_TELEMETRY_DISABLED: "1",
  };
  for (const k of [
    "PATH",
    "SystemRoot",
    "WINDIR",
    "COMSPEC",
    "TEMP",
    "TMP",
    "USERPROFILE",
    "APPDATA",
    "LOCALAPPDATA",
    "ProgramFiles",
    "ProgramFiles(x86)",
  ])
    if (process.env[k]) env[k] = process.env[k];
  if(localR2Workspace()!==process.cwd())env.TEMP=env.TMP=join(localR2Workspace(),"temp");
  return env;
}
async function seed(db: Client, full: boolean) {
  await db.query("BEGIN");
  try {
    for (const r of roleTemplates)
      await db.query(
        'INSERT INTO "Role"(id,name) VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name',
        [r.id, r.name],
      );
    if (full) {
      for (const p of permissions)
        await db.query(
          'INSERT INTO "Permission"(id,label,module) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET label=EXCLUDED.label,module=EXCLUDED.module',
          [p.id, p.label, p.module],
        );
      for (const r of roleTemplates)
        for (const p of r.permissions)
          await db.query(
            'INSERT INTO "RolePermission"("roleId","permissionId") VALUES($1,$2) ON CONFLICT DO NOTHING',
            [r.id, p],
          );
    }
    await db.query("COMMIT");
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  }
}
export async function setupLocalR2(
  target: LocalR2Target,
  through: 15 | 16 | 17 | 18 | 19 | 20 | 21 = 17,
) {
  const directory = safeR2Target(target);
  const url = new URL(
    `postgresql://${migrationUser}@127.0.0.1:${target.port}/${target.database}?sslmode=disable`,
  );
  const db = new Client({
    host: "127.0.0.1",
    port: target.port,
    user: migrationUser,
    database: target.database,
    connectionTimeoutMillis: 5000,
  });
  await db.connect();
  try {
    const actualDirectory = (
      await db.query("SELECT r2_fixture_control.data_directory() directory")
    ).rows[0].directory;
    assert.equal(
      resolve(actualDirectory).toLowerCase(),
      resolve(directory, "data").toLowerCase(),
      "WRONG_FIXTURE_CLUSTER",
    );
    const identity = (
      await db.query(
        "SELECT host(inet_server_addr()) host,inet_server_port() port,current_database() db,current_user actor,rolsuper,rolbypassrls,rolcreatedb,rolcreaterole FROM pg_roles WHERE rolname=current_user",
      )
    ).rows[0];
    assert.deepEqual(identity, {
      host: "127.0.0.1",
      port: target.port,
      db: target.database,
      actor: migrationUser,
      rolsuper: false,
      rolbypassrls: false,
      rolcreatedb: false,
      rolcreaterole: true,
    });
    let history = await realR2History(db);
    assert.ok(history.length <= through, "DOWNGRADE_FORBIDDEN");
    const stage = join(directory, "setup");
    mkdirSync(stage, { recursive: true });
    cpSync("prisma/schema.prisma", join(stage, "schema.prisma"));
    const migrations = join(stage, "migrations");
    mkdirSync(migrations, { recursive: true });
    cpSync(
      "prisma/migrations/migration_lock.toml",
      join(migrations, "migration_lock.toml"),
    );
    const names = canonicalMigrations();
    assert.equal(names.length, 21);
    const deploy = (count: number) => {
      for (const n of names.slice(0, count))
        cpSync(join("prisma/migrations", n), join(migrations, n), {
          recursive: true,
        });
      if (count >= 17)
        url.searchParams.set(
          "options",
          "-c pusula.finance_review=APPROVED_017_CANDIDATE"+(count>=18?" -c pusula.people_review=APPROVED_018_LOCAL_CANDIDATE":"")+(count>=19?" -c pusula.hr_ledger_review=APPROVED_019_LOCAL_CANDIDATE":"")+(count>=20?" -c pusula.hr_reporting_review=APPROVED_020_LOCAL_CANDIDATE":"")+(count>=21?" -c pusula.finance02_b1_review=APPROVED_021_LOCAL_CANDIDATE":""),
        );
      const config = join(stage, "prisma.config.ts");
      writeFileSync(
        config,
        `import {defineConfig} from ${JSON.stringify(resolve("node_modules/prisma/config.js").replaceAll("\\", "/"))};\nconst u=new URL(process.env.PUSULA_R2_LOCAL_URL??'');if(u.hostname!=='127.0.0.1'||u.port!==${JSON.stringify(String(target.port))}||u.pathname!==${JSON.stringify("/" + target.database)}||u.username!=='fixture_migrator'||u.password)throw Error('LOCAL_ONLY');export default defineConfig({schema:'schema.prisma',migrations:{path:'migrations'},datasource:{url:u.toString()}});\n`,
      );
      const env = {
        ...localProcessEnvironment(),
        PUSULA_R2_LOCAL_URL: url.toString(),
      };
      const result = spawnSync(
        process.execPath,
        [
          resolve("node_modules/prisma/build/index.js"),
          "migrate",
          "deploy",
          "--config",
          config,
        ],
        {
          cwd: stage,
          env,
          encoding: "utf8",
          windowsHide: true,
          timeout: 180000,
        },
      );
      // No DSN or arbitrary Prisma diagnostics are forwarded to the report.
      if (result.status !== 0) {
        writeFileSync(
          join(directory, "prisma-failure.log"),
          (result.stdout + result.stderr).replace(
            /postgres(?:ql)?:\/\/[^\s'"<>]+/gi,
            "[local connection]",
          ),
        );
        throw Error("LOCAL_PRISMA_DEPLOY_FAILED");
      }
    };
    if (history.length < 10) {
      deploy(10);
      history = await realR2History(db);
    }
    if (history.length < 15) {
      await seed(db, false);
      deploy(15);
      history = await realR2History(db);
    }
    if (through >= 16 && history.length < 16) {
      await seed(db, false);
      deploy(16);
      history = await realR2History(db);
    }
    if (through >= 17) {
      await seed(db, true);
      deploy(17);
      history = await realR2History(db);
    }
    if (through >= 18) {
      deploy(18);
      history = await realR2History(db);
    }
    if (through >= 19) {
      deploy(19);
      history = await realR2History(db);
    }
    if (through >= 20) {
      // Existing NOLOGIN helper owner is only delegated inside this marked loopback fixture.
      const ownerGrant=new Client({host:"127.0.0.1",port:target.port,database:target.database,user:"fixture_admin"});
      await ownerGrant.connect();
      try {
        const actual=(await ownerGrant.query('SELECT r2_fixture_control.data_directory() directory')).rows[0].directory;
        assert.equal(resolve(actual).toLowerCase(),resolve(directory,'data').toLowerCase());
        await ownerGrant.query('GRANT pusula_hr_executor TO fixture_migrator WITH ADMIN TRUE, INHERIT FALSE, SET TRUE');
        deploy(20);
        history = await realR2History(db);
      } finally {
        await ownerGrant.query('REVOKE pusula_hr_executor FROM fixture_migrator');
        await ownerGrant.end();
      }
    }
    if (through >= 21) {
      const ownerGrant = new Client({
        host: "127.0.0.1",
        port: target.port,
        database: target.database,
        user: "fixture_admin",
      });
      await ownerGrant.connect();
      try {
        const actual = (
          await ownerGrant.query(
            "SELECT r2_fixture_control.data_directory() directory",
          )
        ).rows[0].directory;
        assert.equal(
          resolve(actual).toLowerCase(),
          resolve(directory, "data").toLowerCase(),
        );
        await ownerGrant.query(
          "GRANT pusula_people_executor,pusula_finance_executor TO fixture_migrator WITH ADMIN TRUE, INHERIT FALSE, SET TRUE",
        );
        deploy(21);
        history = await realR2History(db);
      } finally {
        await ownerGrant.query(
          "REVOKE pusula_people_executor,pusula_finance_executor FROM fixture_migrator",
        );
        await ownerGrant.end();
      }
    }
    assert.equal(history.length, through);
    return {
      identity,
      history: history.map(({ migration_name, checksum }) => ({
        migration_name,
        checksum,
      })),
    };
  } finally {
    await db.end();
  }
}

// CLI accepts only the generated fixture marker directory, never a DSN.
if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve("scripts/db/local-r2-setup.ts")
) {
  const targetFile = process.argv[2];
  assert.ok(targetFile && existsSync(targetFile), "FIXTURE_MARKER_REQUIRED");
  const marker = JSON.parse(readFileSync(targetFile, "utf8"));
  assert.equal(resolve(dirname(targetFile)), resolve(marker.directory));
  setupLocalR2(marker,process.argv.includes("--finance02-b1")?21:process.argv.includes("--hr-ledger02")?20:process.argv.includes("--hr-ledger")?19:process.argv.includes("--people")?18:17)
    .then((result) =>
      console.log(
        JSON.stringify({ status: "PASS", migrations: result.history.length }),
      ),
    )
    .catch(() => {
      console.error("LOCAL_SETUP_FAILED_REVIEW_REQUIRED");
      process.exitCode = 1;
    });
}
