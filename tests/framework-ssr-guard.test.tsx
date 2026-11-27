import React from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
const guard = vi.hoisted(() => ({ context: vi.fn(), redirect: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ redirect: guard.redirect }));
vi.mock("../src/server/authorization/context", () => ({
  contextFor: guard.context,
  AccessError: class extends Error {
    constructor(public status: number, public reason: string) { super(reason); }
  },
}));
vi.mock("../src/components/cloud-desk", () => ({ CloudDesk: () => <div>protected-workspace-fixture</div> }));
vi.mock("../src/components/auth-form", () => ({ SignOut: () => <button>Sign out</button> }));
import Page from "../src/app/app/page";
import { AccessError } from "../src/server/authorization/context";
beforeEach(() => {
  guard.context.mockReset();
  guard.redirect.mockReset().mockImplementation(() => { throw new Error("redirect-fixture"); });
});
it("redirects an unauthenticated SSR request before rendering cloud content", async () => {
  guard.context.mockRejectedValue(new AccessError(401, "SESSION_REQUIRED"));
  await expect(Page()).rejects.toThrow("redirect-fixture");
  expect(guard.redirect).toHaveBeenCalledWith("/login");
});
it("keeps missing MFA outside the workspace", async () => {
  guard.context.mockRejectedValue(new AccessError(403, "MFA_REQUIRED"));
  const html = renderToStaticMarkup(await Page());
  expect(html).toContain("/account/security");
  expect(html).not.toContain("protected-workspace-fixture");
});
it("fails closed on authorization infrastructure errors", async () => {
  guard.context.mockRejectedValue(new Error("synthetic outage"));
  expect(renderToStaticMarkup(await Page())).not.toContain("protected-workspace-fixture");
});
it("rechecks the SSR guard after a previously successful request", async () => {
  guard.context.mockResolvedValueOnce({}).mockRejectedValueOnce(new AccessError(401, "SESSION_REQUIRED"));
  expect(renderToStaticMarkup(await Page())).toContain("protected-workspace-fixture");
  await expect(Page()).rejects.toThrow("redirect-fixture");
  expect(guard.context).toHaveBeenCalledTimes(2);
});
