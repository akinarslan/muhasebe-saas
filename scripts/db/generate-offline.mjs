// Schema-only generation: no env loader, datasource URL or migration invocation.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
const root = process.cwd(),
  stage = path.resolve(".data/db02-validation/generate");
fs.mkdirSync(path.join(stage, "prisma"), { recursive: true });
fs.copyFileSync(
  "prisma/schema.prisma",
  path.join(stage, "prisma/schema.prisma"),
);
fs.writeFileSync(
  path.join(stage, "prisma.config.ts"),
  `import {defineConfig} from ${JSON.stringify(path.resolve("node_modules/prisma/config.js").replaceAll("\\", "/"))};export default defineConfig({schema:'prisma/schema.prisma'});`,
);
const env = { NODE_ENV: "test", NEXT_TELEMETRY_DISABLED: "1" };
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
env.NODE_OPTIONS = `--require="${path.resolve("scripts/testing/local-network-only.cjs").replaceAll("\\", "/")}"`;
const result = spawnSync(
  process.execPath,
  [
    path.resolve("node_modules/prisma/build/index.js"),
    "generate",
    "--config",
    path.join(stage, "prisma.config.ts"),
  ],
  { cwd: stage, env, encoding: "utf8", windowsHide: true, timeout: 120000 },
);
console.log(result.stdout, result.stderr);
if (result.status !== 0) {
  process.exitCode = result.status ?? 1;
} else {
  fs.cpSync(
    path.join(stage, "src/generated/prisma"),
    path.join(root, "src/generated/prisma"),
    { recursive: true },
  );
  console.log("OFFLINE_GENERATE_PASS: no environment files or datasource");
}
