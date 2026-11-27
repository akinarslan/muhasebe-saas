import { afterEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { cloudRequest } from "../src/server/cloud/handler";
import * as authorization from "../src/server/authorization/context";
import { serverFixture, companyId } from "./helpers/workspace-server";
afterEach(() => vi.restoreAllMocks());
const request = (path: string) =>
  new Request(`http://fixture.invalid/api/cloud/${path}`);

it("keeps success and revoked-session responses non-cacheable without exposing cookies", async () => {
  const f = serverFixture();
  const first = await cloudRequest(request("workspace/bootstrap"), f.db, f.source);
  expect(first.status).toBe(200);
  f.state.session = false;
  const revoked = await cloudRequest(request("workspace/bootstrap"), f.db, f.source);
  expect(revoked.status).toBe(401);
  for (const response of [first, revoked]) {
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.has("x-middleware-set-cookie")).toBe(false);
    expect(response.headers.has("set-cookie")).toBe(false);
  }
  expect(await revoked.text()).not.toContain("Customer");
});

it("keeps the cloud finance guard closed even with valid synthetic auth", async () => {
  const f = serverFixture();
  const response = await cloudRequest(request(`workspace/finance/summary?company=${companyId()}&from=2026-11-26&through=2026-11-26`), f.db, f.source);
  expect(response.status).toBe(503);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(await response.json()).toMatchObject({ error: "ACCOUNTING_CLOUD_REVIEW_REQUIRED" });
  expect(f.calls).toHaveLength(0);
});

it("never reuses bootstrap authority across tenants or after revocation", async () => {
  const a = serverFixture(1, "tenant-a", "user-a"), b = serverFixture(1, "tenant-b", "user-b");
  a.rows[0].name = "Private A"; b.rows[0].name = "Private B";
  const first = await (await cloudRequest(request("workspace/bootstrap"), a.db, a.source)).json();
  const second = await (await cloudRequest(request("workspace/bootstrap"), b.db, b.source)).json();
  expect(JSON.stringify(first)).not.toContain("Private B");
  expect(JSON.stringify(second)).not.toContain("Private A");
  expect(second.customers.every((r: { tenantId: string }) => r.tenantId === "tenant-b")).toBe(true);
  a.state.member = false;
  expect((await cloudRequest(request("workspace/bootstrap"), a.db, a.source)).status).toBe(403);
});

it.each([0, 1, 20])(
  "P05 reads only the selected company activities with %i companies",
  async (count) => {
    const f = serverFixture(count);
    const context = vi.spyOn(authorization, "contextFor");
    const response = await cloudRequest(request("context"), f.db, f.source);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = await response.json();
    expect(body.companies).toHaveLength(count);
    expect(body.activities).toHaveLength(count ? 1 : 0);
    expect(
      f.calls.filter((c) => c === "companies" || c === "activities"),
    ).toHaveLength(count ? 2 : 1);
    expect(f.activityScopes).toEqual(count ? [companyId()] : []);
    expect(context).toHaveBeenCalledTimes(1);
    if (count > 1) {
      const second = await cloudRequest(
        request(`context?company=${companyId(2)}`),
        f.db,
        f.source,
      );
      expect((await second.json()).activities[0].legalEntityId).toBe(
        companyId(2),
      );
      expect(f.activityScopes).toEqual([companyId(), companyId(2)]);
    }
  },
);

it("rejects inaccessible companies, revoked membership/session and missing MFA without partial metadata", async () => {
  const f = serverFixture(2);
  for (const [path, status] of [
    [`context?company=${companyId(99)}`, 403],
    ["context", 401],
  ] as const) {
    if (status === 401) f.state.session = false;
    const r = await cloudRequest(request(path), f.db, f.source);
    expect(r.status).toBe(status);
    expect((await r.json()).companies).toBeUndefined();
  }
  f.state.session = true;
  f.state.member = false;
  expect((await cloudRequest(request("context"), f.db, f.source)).status).toBe(
    403,
  );
  f.state.member = true;
  f.state.mfa = false;
  expect((await cloudRequest(request("context"), f.db, f.source)).status).toBe(
    403,
  );
});

it("keeps tenant and company metadata isolated even when other-tenant rows exist", async () => {
  const f = serverFixture(2);
  f.companies.push({
    id: companyId(3),
    name: "Foreign tenant",
    tenantId: "tenant-b",
  });
  f.grants[0].scope = {
    kind: "LEGAL_ENTITY",
    tenantId: f.tenant,
    legalEntityId: companyId(2),
    activityId: null,
  };
  const response = await cloudRequest(request("context"), f.db, f.source);
  const body = await response.json();
  expect(body.companies.map((c: { id: string }) => c.id)).toEqual([
    companyId(2),
  ]);
  expect(f.activityScopes).toEqual([companyId(2)]);
  expect(
    (
      await cloudRequest(
        request(`context?company=${companyId(3)}`),
        f.db,
        f.source,
      )
    ).status,
  ).toBe(403);
});

it("A combines the existing capabilities and customer DTO with one fresh context", async () => {
  const f = serverFixture(2);
  const context = vi.spyOn(authorization, "contextFor");
  const cap = await cloudRequest(
    request(`workspace/capabilities?company=${companyId()}`),
    f.db,
    f.source,
  );
  const customers = await cloudRequest(
    request(`workspace/customers?company=${companyId()}`),
    f.db,
    f.source,
  );
  const expected = {
    actions: (await cap.json()).actions,
    customers: await customers.json(),
  };
  context.mockClear();
  const response = await cloudRequest(
    request(`workspace/bootstrap?company=${companyId()}`),
    f.db,
    f.source,
  );
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body).toMatchObject(expected);
  expect(Object.keys(body).sort()).toEqual([
    "actions",
    "activities",
    "companies",
    "customers",
    "selectedCompany",
    "version",
  ]);
  expect(context).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(body)).not.toContain("must-not-leak");
  f.state.session = false;
  expect(
    (
      await cloudRequest(
        request(`workspace/bootstrap?company=${companyId()}`),
        f.db,
        f.source,
      )
    ).status,
  ).toBe(401);
  expect(context).toHaveBeenCalledTimes(2);
});

it("A keeps metadata visibility separate from business permissions and preserves OWN/DENY", async () => {
  const f = serverFixture(1);
  f.grants[0].scope = {
    kind: "OWN",
    tenantId: f.tenant,
    legalEntityId: companyId(),
    activityId: null,
  };
  let response = await cloudRequest(
    request(`workspace/bootstrap?company=${companyId()}`),
    f.db,
    f.source,
  );
  expect((await response.json()).customers).toHaveLength(1);
  f.grants.push({ ...f.grants[0], effect: "DENY", source: "OVERRIDE" });
  response = await cloudRequest(
    request(`workspace/bootstrap?company=${companyId()}`),
    f.db,
    f.source,
  );
  expect((await response.json()).customers).toEqual([]);
  const metadata = await cloudRequest(request("context"), f.db, f.source);
  expect((await metadata.json()).companies).toHaveLength(1);
  expect(
    (
      await cloudRequest(
        request(`workspace/bootstrap?company=${companyId(99)}`),
        f.db,
        f.source,
      )
    ).status,
  ).toBe(403);
});

it.each([0, 1, 20])(
  "B bootstraps a verified default without loading other company activities (%i companies)",
  async (count) => {
    const f = serverFixture(count);
    const context = vi.spyOn(authorization, "contextFor");
    const response = await cloudRequest(
      request("workspace/bootstrap"),
      f.db,
      f.source,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = await response.json();
    expect(body.companies).toHaveLength(count);
    expect(body.selectedCompany).toBe(count ? companyId() : null);
    expect(body.activities).toHaveLength(count ? 1 : 0);
    expect(context).toHaveBeenCalledTimes(1);
    expect(f.source.auth.api.getSession).toHaveBeenCalledTimes(2); // P03 deliberately not applied.
    expect(body).not.toHaveProperty("tenantId");
    expect(body).not.toHaveProperty("membershipId");
    expect(body).not.toHaveProperty("grants");
  },
);

it("B preserves activity, amount and approval restrictions and rejects foreign activity selection", async () => {
  const f = serverFixture(2);
  f.grants[0].scope = {
    kind: "ACTIVITY",
    tenantId: f.tenant,
    legalEntityId: companyId(),
    activityId: companyId(101),
  };
  f.rows[0].activityId = companyId(101);
  const read = (extra: string) =>
    cloudRequest(
      request(`workspace/bootstrap?company=${companyId()}${extra}`),
      f.db,
      f.source,
    );
  expect(
    (await (await read(`&activity=${companyId(101)}`)).json()).customers,
  ).toHaveLength(1);
  expect((await read(`&activity=${companyId(102)}`)).status).toBe(403);
  expect((await (await read("")).json()).customers).toEqual([]);
  for (const rule of [{ amountLimit: "10" }, { requiresApproval: true }]) {
    f.grants[0].scope = {
      kind: "TENANT",
      tenantId: f.tenant,
      legalEntityId: null,
      activityId: null,
      ...rule,
    };
    expect((await (await read("")).json()).customers).toEqual([]);
  }
});

it("B returns no sensitive partial body for failures, forged membership or revoked access", async () => {
  const f = serverFixture(2);
  f.state.customerFailure = true;
  let response = await cloudRequest(
    request("workspace/bootstrap"),
    f.db,
    f.source,
  );
  expect(response.status).toBe(503);
  expect(Object.keys(await response.json()).sort()).toEqual([
    "error",
    "requestId",
  ]);
  f.state.customerFailure = false;
  response = await cloudRequest(
    new Request(
      "http://fixture.invalid/api/cloud/workspace/bootstrap?tenant=foreign&permissions=all",
      { headers: { "x-pusula-membership": companyId(999) } },
    ),
    f.db,
    f.source,
  );
  expect(response.status).toBe(403);
  f.state.member = false;
  expect(
    (await cloudRequest(request("workspace/bootstrap"), f.db, f.source)).status,
  ).toBe(403);
  f.state.member = true;
  f.state.mfa = false;
  expect(
    (await cloudRequest(request("workspace/bootstrap"), f.db, f.source)).status,
  ).toBe(403);
  f.state.mfa = true;
  f.state.session = false;
  expect(
    (await cloudRequest(request("workspace/bootstrap"), f.db, f.source)).status,
  ).toBe(401);
});
