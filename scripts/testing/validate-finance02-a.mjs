import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn, execFileSync } from "node:child_process";
const root = process.cwd(),
  stage = path.resolve(".data/finance02-a"),
  mode = process.argv[2];
if (!root.endsWith(`${path.sep}.data${path.sep}finance02`))
  throw Error("FINANCE02_WORKTREE_REQUIRED");
fs.mkdirSync(stage, { recursive: true });
const read = (f) =>
  JSON.parse(fs.readFileSync(f, "utf8").replace(/^\uFEFF/, ""));
const measure = () => ({
  at: new Date().toISOString(),
  drives: ["C:/", "D:/"].map((d) => {
    const s = fs.statfsSync(d);
    return { drive: d, free: Number(s.bavail) * Number(s.bsize) };
  }),
  ram: { free: os.freemem(), total: os.totalmem() },
});
const before = measure();
if (before.drives.some((d) => d.free < 3e9)) throw Error("DISK_THRESHOLD");
const attempt = String(Date.now());
for (const name of [`${mode}.log`, `${mode}-result.json`, `${mode}.json`])
  if (fs.existsSync(path.join(stage, name)))
    fs.copyFileSync(
      path.join(stage, name),
      path.join(stage, `${attempt}-before-${name}`),
    );
if (mode === "prepare") {
  const git = (args, cwd = root) =>
    execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      windowsHide: true,
    }).trimEnd();
  const source = path.resolve("../..");
  const status = git(
    ["status", "--porcelain=v1", "--untracked-files=all"],
    source,
  )
    .split("\n")
    .filter(Boolean);
  const rows = status.map((line) => {
    const name = line.slice(3).replace(/^"|"$/g, "");
    let category =
      /backup|closer|credential|\.github|off-host|maintenance/i.test(name)
        ? "OPERATIONAL_REVIEW_REQUIRED"
        : /^(reports|docs\/design)\//.test(name)
          ? "REPORT_OR_EVIDENCE"
          : /testing|fixture|test/.test(name)
            ? "LOCAL_TEST_REVIEW_REQUIRED"
            : "USER_WORK_REVIEW_REQUIRED";
    if (!/backup|closer|credential|\.env/i.test(name))
      try {
        const remote = execFileSync(
          "git",
          ["show", `07697c87f50abb8f1fcadf6f9e59b8723642b0f3:${name}`],
          {
            cwd: source,
            windowsHide: true,
            stdio: ["ignore", "pipe", "ignore"],
          },
        );
        const local = fs.readFileSync(path.join(source, name));
        if (
          remote.equals(local) ||
          (!name.startsWith("prisma/migrations/") &&
            remote.toString().replaceAll("\r\n", "\n") ===
              local.toString().replaceAll("\r\n", "\n"))
        )
          category = "ALREADY_DELIVERED_TO_MAIN";
      } catch {}
    return { path: name, status: line.slice(0, 2), category };
  });
  if (fs.existsSync(path.join(stage, "source01.json")))
    fs.copyFileSync(
      path.join(stage, "source01.json"),
      path.join(stage, `source01-before-${Date.now()}.json`),
    );
  fs.writeFileSync(
    path.join(stage, "source01.json"),
    JSON.stringify(
      {
        root: source,
        rootHead: git(["rev-parse", "HEAD"], source),
        rootBranch: git(["branch", "--show-current"], source),
        divergence: git(
          [
            "rev-list",
            "--left-right",
            "--count",
            "HEAD...07697c87f50abb8f1fcadf6f9e59b8723642b0f3",
          ],
          source,
        ),
        currentFolder: root,
        currentHead: git(["rev-parse", "HEAD"]),
        rows,
        resources: before,
        rootIndexDiff: git(["diff", "--cached", "--name-only"], source),
      },
      null,
      2,
    ),
  );
  const runtime = path.join(stage, "runtime");
  fs.mkdirSync(runtime, { recursive: true });
  for (const name of ["src", "scripts", "prisma", "public", "node_modules"])
    if (!fs.existsSync(path.join(runtime, name)))
      fs.symlinkSync(
        path.join(root, name),
        path.join(runtime, name),
        "junction",
      );
  for (const name of [
    "package.json",
    "package-lock.json",
    "tsconfig.json",
    "next.config.ts",
    "postcss.config.mjs",
    "vitest.config.mts",
    "eslint.config.mjs",
  ])
    fs.copyFileSync(name, path.join(runtime, name));
  fs.mkdirSync(path.join(runtime, "reports"), { recursive: true });
  fs.mkdirSync(path.join(runtime, ".data"), { recursive: true });
  if (!fs.existsSync(path.join(runtime, ".data/tools")))
    fs.symlinkSync(
      path.join(root, ".data/tools"),
      path.join(runtime, ".data/tools"),
      "junction",
    );
  fs.writeFileSync(
    path.join(runtime, ".data/finance02-a-project.json"),
    JSON.stringify({ sourceRoot: root, purpose: "FINANCE02_A_LOOPBACK_ONLY" }),
  );
  console.log("SOURCE01_CLASSIFIED_AND_ISOLATED_RUNTIME_READY");
  process.exit(0);
}
const previous = fs.readFileSync(
  "scripts/testing/validate-hr-ledger.mjs",
  "utf8",
);
const block = previous.slice(
  previous.indexOf("const tests = ["),
  previous.indexOf("function copyChanged"),
);
const tests = [...block.matchAll(/"([\w-]+\.test\.tsx?)"/g)].map((m) => m[1]);
tests.push(
  "personnel-report-calculations.test.ts",
  "personnel-report-exports.test.ts",
  "personnel-report-pdf.test.ts",
  "personnel-reporting-panel.test.tsx",
  "effect-prisma-compatibility.test.ts",
  "finance-planning.test.ts",
  "finance-planning-panel.test.tsx",
  "finance-reports.test.ts",
  "finance-report-panel.test.tsx",
);
const selected =
  mode === "test-new"
    ? tests.filter((n) =>
        /finance-(reports|report-panel|workspace|ui-reads)/.test(n),
      )
    : tests;
const env = {
  NODE_ENV: mode === "build" ? "production" : "test",
  NEXT_TELEMETRY_DISABLED: "1",
  CIRCLE_NODE_TOTAL: "2",
  PUSULA_PERF_STAGE: "b",
  PUSULA_PHASE2_STAGE: "b",
};
for (const key of [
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
  if (process.env[key]) env[key] = process.env[key];
env.NODE_OPTIONS = `--require="${path.resolve("scripts/testing/local-network-only.cjs").replaceAll("\\", "/")}"`;
if (mode === "build" || mode.startsWith("postgres"))
  env.NODE_OPTIONS += " --max-old-space-size=1536";
const args = mode.startsWith("test")
  ? [
      "node_modules/vitest/vitest.mjs",
      "run",
      "--maxWorkers=1",
      ...selected.map((n) => `tests/${n}`),
      "--reporter=default",
      "--reporter=json",
      `--outputFile.json=${stage}/${mode}.json`,
    ]
  : mode === "tsc"
    ? ["node_modules/typescript/bin/tsc", "--noEmit", "--incremental", "false"]
    : mode === "lint"
      ? ["node_modules/eslint/bin/eslint.js", "."]
      : mode === "build"
        ? ["node_modules/next/dist/bin/next", "build", "--webpack"]
        : mode === "generate"
          ? ["scripts/db/generate-offline.mjs"]
          : mode === "postgres"
            ? [
                "--conditions=react-server",
                "--import",
                "tsx",
                "scripts/db/verify-r2-local.ts",
                "--approve-local-fixture",
                "--finance02-a",
              ]
            : [
                  "postgres-reentry",
                  "postgres-finish",
              "postgres-visual",
              "postgres-final",
                ].includes(mode)
              ? [
                  "--conditions=react-server",
                  "--import",
                  "tsx",
                  "scripts/db/verify-finance02-a-reentry.ts",
                  "--approve-local-fixture",
                  ...(["postgres-finish", "postgres-visual"].includes(mode)
                    ? ["--security-browser-reentry"]
                    : []),
                  ...(mode === "postgres-visual" ? ["--visual-only"] : []),
                  ...(mode === "postgres-final" ? ["--functional-only"] : []),
                ]
              : mode === "postgres-probe"
                ? [
                    "--conditions=react-server",
                    "--import",
                    "tsx",
                    "scripts/db/verify-finance02-a-reentry.ts",
                    "--approve-local-fixture",
                    "--report-probe",
                  ]
                : null;
if (!args) throw Error("MODE_REQUIRED");
const cwd = mode.startsWith("postgres") ? path.join(stage, "runtime") : root;
if (
  mode === "postgres-reentry" &&
  !fs.existsSync(path.join(cwd, ".data/finance02-a-fixture.json"))
) {
  const result = read(
    path.join(cwd, "reports/PUSULA_FINANCE02_A_POSTGRES_20261128.json"),
  );
  const row = result.evidence.find(
    (e) => e.stopped && e.history?.length === 20,
  );
  if (!row) throw Error("CURRENT_TASK_M020_FIXTURE_REQUIRED");
  fs.copyFileSync(
    path.join(row.directory, "target.json"),
    path.join(cwd, ".data/finance02-a-fixture.json"),
  );
}
if (mode.startsWith("postgres")) {
  const sourceReports = path.resolve(cwd, "reports"),
    archive = path.resolve(cwd, `reports-attempt-${attempt}`);
  if (
    !sourceReports.startsWith(stage + path.sep) ||
    !archive.startsWith(stage + path.sep)
  )
    throw Error("UNSAFE_REPORT_ARCHIVE_PATH");
  if (fs.existsSync(sourceReports) && fs.readdirSync(sourceReports).length) {
    fs.renameSync(sourceReports, archive);
    fs.mkdirSync(sourceReports);
  }
}
const log = fs.createWriteStream(path.join(stage, `${mode}.log`));
const performanceArtifacts =
  mode === "test"
    ? ["PUSULA_PHASE1_B_20261126.json", "PUSULA_PHASE2_B_20261126.json"].map(
        (name, index) => {
          const original = path.join(root, "reports", name),
            saved = path.join(stage, `${attempt}-prior-${name}`);
          if (fs.existsSync(original)) fs.copyFileSync(original, saved);
          return {
            original,
            saved,
            output: path.join(
              root,
              "reports",
              `PUSULA_FINANCE02_A_GET_BUDGETS_PHASE${index + 1}_20261128.json`,
            ),
          };
        },
      )
    : [];
const child = spawn(process.execPath, args, {
  cwd,
  env,
  windowsHide: true,
  stdio: ["ignore", "pipe", "pipe"],
});
for (const stream of [child.stdout, child.stderr])
  stream.on("data", (d) => {
    log.write(d);
    process.stdout.write(d);
  });
child.on("error", (e) => {
  console.error(e.code);
  process.exitCode = 1;
});
child.on("exit", (code, signal) => {
  for (const item of performanceArtifacts) {
    if (fs.existsSync(item.original))
      fs.copyFileSync(item.original, item.output);
    if (fs.existsSync(item.saved)) fs.copyFileSync(item.saved, item.original);
  }
  fs.writeFileSync(
    path.join(stage, `${mode}-result.json`),
    JSON.stringify(
      {
        code,
        signal,
        before,
        after: measure(),
        environmentFilesLoaded: 0,
        remoteVariablesPassed: 0,
      },
      null,
      2,
    ),
  );
  log.end();
  process.exitCode = code ?? 1;
});
