import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolve } from "node:path";
import { peopleLocalTarget } from "@/server/db/people-local";
const fs = vi.hoisted(() => ({
  lstatSync: vi.fn(() => ({ isSymbolicLink: (): boolean => false })),
  realpathSync: vi.fn((p: string) => p),
  readFileSync: vi.fn(),
}));
vi.mock("node:fs", () => fs);
const id = "00000000-0000-4000-8000-000000000018";
const connection = (
  host = "127.0.0.1",
  port = "54329",
  db = "pusula_r2_db02",
  role = "pusula_test_runtime",
) =>
  new URL(
    `postgresql://${role}:synthetic@${host}:${port}/${db}?sslmode=disable`,
  );
beforeEach(() => {
  vi.stubEnv("PUSULA_DB02_FIXTURE", id);
  vi.stubEnv("PUSULA_DB02_WORKSPACE", "");
  vi.stubEnv("NODE_ENV", "test");
  fs.lstatSync.mockReturnValue({ isSymbolicLink: () => false });
  fs.readFileSync.mockReturnValue(
    JSON.stringify({
      directory: resolve(".data/r2-fixtures", id),
      database: "pusula_r2_db02",
      host: "127.0.0.1",
      port: 54329,
    }),
  );
});
afterEach(() => vi.unstubAllEnvs());
describe("DB02 strict synthetic target", () => {
  it("accepts a matching local nonproduction marker", () =>
    expect(peopleLocalTarget(connection(), true, false)).toBe(true));
  it("rejects remote, wrong port, database and business superuser", () => {
    for (const u of [
      connection("example.invalid"),
      connection("127.0.0.1", "54330"),
      connection("127.0.0.1", "54329", "postgres"),
      connection("127.0.0.1", "54329", "pusula_r2_db02", "fixture_admin"),
    ])
      expect(() => peopleLocalTarget(u, true, false)).toThrow();
  });
  it("rejects production and non-test callers", () => {
    expect(() => peopleLocalTarget(connection(), false, false)).toThrow();
    vi.stubEnv("NODE_ENV", "production");
    expect(() => peopleLocalTarget(connection(), true, false)).toThrow();
  });
  it("rejects symlink or mismatched marker", () => {
    fs.lstatSync.mockReturnValue({ isSymbolicLink: () => true });
    expect(() => peopleLocalTarget(connection(), true, false)).toThrow();
    fs.lstatSync.mockReturnValue({ isSymbolicLink: () => false });
    fs.readFileSync.mockReturnValue("{}");
    expect(() => peopleLocalTarget(connection(), true, false)).toThrow();
  });
  it("never enables itself without explicit opt-in", () => {
    vi.stubEnv("PUSULA_DB02_FIXTURE", "");
    expect(peopleLocalTarget(connection(), true, false)).toBe(false);
  });
});
