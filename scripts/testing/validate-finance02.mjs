// Run only in the isolated FINANCE02 worktree; never load environment files.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
const root = process.cwd();
if (!root.endsWith(`${path.sep}.data${path.sep}finance02`))
  throw Error("FINANCE02_WORKTREE_REQUIRED");
if (
  fs
    .readdirSync(root)
    .some((f) => /^\.env(?:\.|$)/.test(f) && f !== ".env.example")
)
  throw Error("ENV_FILE_REJECTED");
const mode = process.argv[2];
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
);
const env = {
  NODE_ENV: mode === "build" ? "production" : "test",
  NEXT_TELEMETRY_DISABLED: "1",
  CIRCLE_NODE_TOTAL: "2",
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
if (mode === "build") env.NODE_OPTIONS += " --max-old-space-size=1536";
const out = path.resolve(".data/finance02-validation");
fs.mkdirSync(out, { recursive: true });
const measurement = () => ({
  at: new Date().toISOString(),
  drives: ["C:/", "D:/"].map((p) => {
    const s = fs.statfsSync(p);
    return { drive: p, free: Number(s.bavail) * Number(s.bsize) };
  }),
  ram: { free: os.freemem(), total: os.totalmem() },
});
const before = measurement();
if (before.drives.some((d) => d.free < 3_000_000_000))
  throw Error("DISK_THRESHOLD");
const selectedTests =
  mode === "test-new"
    ? [
        "finance-planning.test.ts",
        "finance-planning-panel.test.tsx",
        "finance-ui-reads.test.ts",
        "finance-workspace.test.tsx",
      ]
    : tests;
const args = mode.startsWith("test")
  ? [
      "node_modules/vitest/vitest.mjs",
      "run",
      "--maxWorkers=1",
      ...selectedTests.map((f) => `tests/${f}`),
      "--reporter=default",
      "--reporter=json",
      `--outputFile.json=${out}/${mode === "test" ? "tests" : mode}.json`,
    ]
  : mode === "build"
    ? ["node_modules/next/dist/bin/next", "build", "--webpack"]
    : mode === "tsc"
      ? [
          "node_modules/typescript/bin/tsc",
          "--noEmit",
          "--incremental",
          "false",
        ]
      : mode === "lint"
        ? ["node_modules/eslint/bin/eslint.js", "."]
        : mode === "generate"
          ? ["scripts/db/generate-offline.mjs"]
          : mode === "postgres"
            ? [
                "--conditions=react-server",
                "--import",
                "tsx",
                "scripts/db/verify-r2-local.ts",
                "--approve-local-fixture",
                "--finance02",
              ]
            : null;
if (!args) throw Error("MODE_REQUIRED");
const log = fs.createWriteStream(path.join(out, `${mode}.log`));
const child = spawn(process.execPath, args, {
  cwd: root,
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
    path.join(out, `${mode}-result.json`),
    JSON.stringify(
      {
        code,
        signal,
        before,
        after: measurement(),
        environmentFilesLoaded: 0,
        remoteVariablesPassed: 0,
        testFiles: mode === "test" ? tests.length : undefined,
      },
      null,
      2,
    ),
  );
  log.end();
  process.exitCode = code ?? 1;
});
