import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";

// Opt-in test-only marker. No remote target, production process or role escalation.
export function peopleLocalTarget(url: URL, test: boolean, direct: boolean) {
  const id = process.env.PUSULA_DB02_FIXTURE;
  if (!id) return false;
  const reject = () => {
    throw new Error("DB02 local fixture rejected.");
  };
  if (
    !test ||
    process.env.NODE_ENV === "production" ||
    !/^[a-f0-9-]{36}$/.test(id)
  )
    return reject();
  const root = resolve(
    process.env.PUSULA_DB02_WORKSPACE ?? process.cwd(),
    ".data/r2-fixtures",
    id,
  );
  try {
    if (
      lstatSync(root).isSymbolicLink() ||
      realpathSync(root) !== root ||
      lstatSync(join(root, "target.json")).isSymbolicLink()
    )
      return reject();
    const m: unknown = JSON.parse(
      readFileSync(join(root, "target.json"), "utf8"),
    );
    if (
      !m ||
      typeof m !== "object" ||
      !("directory" in m) ||
      !("database" in m) ||
      !("host" in m) ||
      !("port" in m)
    )
      return reject();
    if (
      m.directory !== root ||
      m.database !== "pusula_r2_db02" ||
      m.host !== "127.0.0.1" ||
      typeof m.port !== "number" ||
      !Number.isInteger(m.port) ||
      m.port < 1024 ||
      m.port > 65535
    )
      return reject();
    if (
      !["postgres:", "postgresql:"].includes(url.protocol) ||
      url.hostname !== m.host ||
      url.pathname !== "/pusula_r2_db02" ||
      url.port !== String(m.port) ||
      !url.password ||
      url.hash ||
      [...url.searchParams.keys()].some((k) => k !== "sslmode") ||
      url.searchParams.get("sslmode") !== "disable" ||
      !(
        direct ? ["fixture_admin"] : ["pusula_test_runtime", "pusula_test_auth"]
      ).includes(url.username)
    )
      return reject();
    if (lstatSync(join(root, "data")).isSymbolicLink()) return reject();
  } catch {
    return reject();
  }
  return true;
}
export function peopleLocalEnabled() {
  try {
    return peopleLocalTarget(
      new URL(process.env.DATABASE_URL ?? ""),
      process.env.PUSULA_AUTH_E2E === "1",
      false,
    );
  } catch {
    return false;
  }
}
