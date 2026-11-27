import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
const root = process.cwd();
const taskConfig = JSON.parse(
  fs
    .readFileSync(
      path.resolve(".data/hr-ledger01/local-workspace.json"),
      "utf8",
    )
    .replace(/^\uFEFF/, ""),
);
if (
  taskConfig.sourceRoot !== root ||
  taskConfig.purpose !== "HR_LEDGER01_DISPOSABLE_ONLY" ||
  !/^\w:\\PUSULA-Local-Tests\\HR_LEDGER01_[a-zA-Z0-9_]+$/.test(
    taskConfig.directory,
  ) ||
  fs.realpathSync(taskConfig.directory) !== taskConfig.directory ||
  JSON.stringify(
    JSON.parse(
      fs
        .readFileSync(
          path.join(taskConfig.directory, "hr-ledger01-workspace.json"),
          "utf8",
        )
        .replace(/^\uFEFF/, ""),
    ),
  ) !== JSON.stringify(taskConfig)
)
  throw Error("EXPLICIT_HR_WORKSPACE_REQUIRED");
const stage = path.join(taskConfig.directory, process.argv.includes("--hr-ledger02")?"release-hr02":"release"),
  project = path.join(taskConfig.directory,"release/project"),
  mode = process.argv[2];
fs.mkdirSync(stage,{recursive:true});
const tests = [
  "employee-finance-contracts.test.ts",
  "employee-finance-panel.test.tsx",
  "hr-workspace.test.tsx",
  "document-authorization.test.ts",
  "document-system.test.ts",
  "fx-refresh.test.ts",
  "finance-c-fx.test.tsx",
  "finance-ui-reads.test.ts",
  "finance-workspace.test.tsx",
  "framework-ssr-guard.test.tsx",
  "appearance.test.tsx",
  "workspace-bootstrap.test.ts",
  "phase2-performance.test.tsx",
  "password-compatibility.test.ts",
  "purchase-pricing.test.ts",
  "phase1-calculation-regression.test.ts",
  "cloud-desk-performance.test.tsx",
  "scoped-fetch.test.tsx",
  "purchase-desk.test.tsx",
  "authorization.test.ts",
  "cloud-contracts.test.ts",
  "security-state.test.ts",
  "security-ux.test.tsx",
  "pricing.test.ts",
  "pricing-ui.test.tsx",
  "finance.test.ts",
  "receipt-contracts.test.ts",
  "receipt-outcome.test.ts",
  "accounting-tracked-sale.test.ts",
  "accounting-sale-source.test.ts",
  "accounting-expenses.test.ts",
  "accounting-ledger.test.ts",
  "accounting-treasury.test.ts",
  "tcmb.test.ts",
  "rate-route.test.ts",
  "resend.test.ts",
  "resend-privacy.test.ts",
  "database-health.test.ts",
  "database-target.test.ts",
  "local-fixture-target.test.ts",
  "customer-switch.test.ts",
  "suppliers.test.ts",
  "stabilization.test.tsx",
  "interactions.test.tsx",
  "workspace.test.tsx",
  "people-contracts.test.ts",
  "people-panel.test.tsx",
  "people-target.test.ts",
  ...(process.argv.includes('--hr-ledger02')?['personnel-report-calculations.test.ts','personnel-report-exports.test.ts','personnel-report-pdf.test.ts','personnel-reporting-panel.test.tsx','effect-prisma-compatibility.test.ts']:[]),
];
function copyChanged(from, to) {
  const st = fs.lstatSync(from);
  if (
    st.isSymbolicLink() ||
    (fs.existsSync(to) && fs.lstatSync(to).isSymbolicLink())
  )
    throw Error("STAGE_SYMLINK_REJECTED");
  if (st.isDirectory()) {
    fs.mkdirSync(to, { recursive: true });
    for (const name of fs.readdirSync(from))
      copyChanged(path.join(from, name), path.join(to, name));
  } else if (st.isFile()) {
    if (
      !fs.existsSync(to) ||
      !fs.readFileSync(from).equals(fs.readFileSync(to))
    )
      fs.copyFileSync(from, to);
  } else throw Error("STAGE_FILE_TYPE_REJECTED");
}
if (mode === "prepare") {
  fs.mkdirSync(project, { recursive: true });
  if (
    fs.realpathSync(project) !== project ||
    fs.readdirSync(project).some((n) => /^\.env(?:\.|$)/.test(n))
  )
    throw Error("UNSAFE_STAGE_REJECTED");
  for (const dir of ["src", "public"])
    copyChanged(dir, path.join(project, dir));
  for (const f of [
    "package.json",
    "package-lock.json",
    "tsconfig.json",
    "next-env.d.ts",
    "next.config.ts",
    "postcss.config.mjs",
    "vitest.config.mts",
    "eslint.config.mjs",
  ])
    copyChanged(f, path.join(project, f));
  fs.mkdirSync(path.join(project, "tests/helpers"), { recursive: true });
  for (const f of tests)
    copyChanged(path.join(root, "tests", f), path.join(project, "tests", f));
  for (const f of [
    "cloud-performance.ts",
    "workspace-server.ts",
    "test-document.ts",
    "pdf-text.ts",
    ...(process.argv.includes('--hr-ledger02')?['personnel-report.ts']:[]),
  ])
    copyChanged(
      path.join(root, "tests/helpers", f),
      path.join(project, "tests/helpers", f),
    );
  fs.mkdirSync(path.join(project, "scripts/backup"), { recursive: true });
  for (const f of [
    "server-scram-password.ts",
    "server-scram-client.ts",
    "server-scram-reviewer.ts",
  ])
    copyChanged(
      path.join(root, "scripts/backup", f),
      path.join(project, "scripts/backup", f),
    );
  fs.mkdirSync(path.join(project, "reports"), { recursive: true });
  const localDependencies=path.join(taskConfig.directory,"dependencies/node_modules");
  const dependencyTarget=fs.existsSync(localDependencies)?localDependencies:path.join(root,"node_modules");
  if(fs.existsSync(path.join(project,"node_modules")) && fs.lstatSync(path.join(project,"node_modules")).isSymbolicLink() && fs.realpathSync(path.join(project,"node_modules"))===path.join(root,"node_modules") && dependencyTarget===localDependencies)
    fs.unlinkSync(path.join(project,"node_modules")); // unlink this task's junction only; source packages remain intact.
  if (!fs.existsSync(path.join(project, "node_modules")))
    fs.symlinkSync(
      dependencyTarget,
      path.join(project, "node_modules"),
      "junction",
    );
  fs.writeFileSync(
    path.join(stage, "preflight.json"),
    JSON.stringify(
      {
        environmentFilesCopied: 0,
        newDependencies: 0,
        selectedTestFiles: tests.length,
        externalNetwork: "loopback only",
      },
      null,
      2,
    ),
  );
  console.log("SAFE_STAGE_READY");
} else {
  if (!["test", "build", "tsc", "lint"].includes(mode))
    throw Error("MODE_REQUIRED");
  const env = {
    NODE_ENV: mode === "build" ? "production" : "test",
    NEXT_TELEMETRY_DISABLED: "1",
    CIRCLE_NODE_TOTAL: "2", // Next's installed default computes one build worker.
    PUSULA_PERF_STAGE: "b",
    PUSULA_PHASE2_STAGE: "b",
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
    "NUMBER_OF_PROCESSORS",
  ])
    if (process.env[k]) env[k] = process.env[k];
  env.NODE_OPTIONS = `--require="${path.resolve("scripts/testing/local-network-only.cjs").replaceAll("\\", "/")}"`;
  if(mode==="build")env.NODE_OPTIONS+=" --max-old-space-size=1536";
  env.TEMP = env.TMP = path.join(taskConfig.directory, "temp");
  const args =
    mode === "build"
      ? [path.join(project,"node_modules/next/dist/bin/next"), "build", "--webpack"]
      : mode === "tsc"
        ? [
            path.resolve("node_modules/typescript/bin/tsc"),
            "--noEmit",
            "--incremental",
            "false",
          ]
        : mode === "lint"
          ? [path.resolve("node_modules/eslint/bin/eslint.js"), "."]
          : [
              path.join(project,"node_modules/vitest/vitest.mjs"),
              "run",
              "--maxWorkers=1",
              ...tests.map((f) => `tests/${f}`),
              "--reporter=default",
              "--reporter=json",
              `--outputFile.json=${path.join(stage, "tests.json")}`,
            ];
  const log = fs.createWriteStream(path.join(stage, `${mode}.log`));
  const child = spawn(process.execPath, args, {
    cwd: ["tsc", "lint"].includes(mode) ? root : project,
    env,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  for (const stream of [child.stdout, child.stderr])
    stream.on("data", (data) => {
      process.stdout.write(data);
      log.write(data);
    });
  child.on("error", (e) => {
    console.error(e.code);
    process.exitCode = 1;
  });
  child.on("exit", (code, signal) => {
    fs.writeFileSync(
      path.join(stage, `${mode}-result.json`),
      JSON.stringify(
        {
          code,
          signal,
          environmentFilesCopied: 0,
          remoteEnvironmentVariablesPassed: 0,
          externalNetworkBlocked: true,
        },
        null,
        2,
      ),
    );
    log.end();
    process.exitCode = code ?? 1;
  });
}
