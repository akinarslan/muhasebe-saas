import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { writeFileSync } from "node:fs";
vi.mock("server-only", () => ({}));
vi.mock("../src/components/auth-form", () => ({ SignOut: () => null }));
vi.mock("../src/components/customer-drawer", () => ({
  CustomerDrawer: ({
    open,
    customer,
    onSave,
  }: {
    open: boolean;
    customer?: { name: string };
    onSave: (value: unknown) => Promise<void>;
  }) =>
    open && customer ? (
      <button
        onClick={() => void onSave({ ...customer, name: "Updated synthetic" })}
      >
        Save synthetic customer
      </button>
    ) : null,
}));
import { CloudDesk } from "../src/components/cloud-desk";
import { cloudRequest } from "../src/server/cloud/handler";
import * as authorization from "../src/server/authorization/context";
import { companyId, serverFixture } from "./helpers/workspace-server";
import {
  observeRequests,
  stats,
  type RequestSample,
} from "./helpers/cloud-performance";
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});
const stage = process.env.PUSULA_PHASE2_STAGE ?? "b";

it("measures ten matched UI-to-real-route runs with synthetic auth/Prisma, not network SQL", async () => {
  const samples: Record<string, number>[] = [];
  for (let n = 0; n < 10; n++) {
    const f = serverFixture(20);
    f.grants.push({ ...f.grants[0], permissionId: "customers.edit" });
    f.rows[0].name = "Synthetic A";
    f.rows[2].name = "Synthetic B";
    const requests: RequestSample[] = [];
    const context = vi.spyOn(authorization, "contextFor");
    vi.stubGlobal(
      "fetch",
      observeRequests(async (url, init) => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        if (init?.method === "PATCH") {
          f.rows[0].name = "Updated synthetic";
          return Response.json({ id: f.rows[0].id });
        }
        return cloudRequest(
          new Request(`http://fixture.invalid${url}`),
          f.db,
          f.source,
        );
      }, requests),
    );
    const start = performance.now();
    render(<CloudDesk />);
    await screen.findByText("Synthetic A");
    const openingMs = performance.now() - start,
      openingGET = requests.length;
    const openingContexts = context.mock.calls.length,
      openingMockCalls = f.calls.length;
    const openingBytes = requests.reduce((sum, r) => sum + r.responseBytes, 0);
    const metadataReads = f.calls.filter(
      (c) => c === "companies" || c === "activities",
    ).length;
    expect(openingGET).toBe(stage === "p05" ? 3 : stage === "a" ? 2 : 1);
    expect(openingContexts).toBe(openingGET);
    expect(metadataReads).toBe(2);
    fireEvent.click(screen.getAllByRole("button", { name: /^Detay/ })[0]);
    fireEvent.click(screen.getByText("Save synthetic customer"));
    await screen.findByText("Updated synthetic");
    const refreshGET = requests
      .slice(openingGET)
      .filter((r) => r.method === "GET").length;
    expect(refreshGET).toBe(1);
    const beforeSwitch = requests.length,
      beforeContexts = context.mock.calls.length;
    const switchStart = performance.now();
    fireEvent.change(screen.getByLabelText("Şirket"), {
      target: { value: companyId(2) },
    });
    await screen.findByText("Synthetic B");
    const switchMs = performance.now() - switchStart;
    samples.push({
      openingMs,
      openingGET,
      openingContexts,
      openingContextsWithSSRCallSite: openingContexts + 1,
      openingMockCalls,
      openingBytes,
      metadataReads,
      refreshGET,
      switchMs,
      switchGET: requests.length - beforeSwitch,
      switchContexts: context.mock.calls.length - beforeContexts,
      switchBytes: requests
        .slice(beforeSwitch)
        .reduce((sum, r) => sum + r.responseBytes, 0),
    });
    cleanup();
    vi.restoreAllMocks();
  }
  const statistics = Object.fromEntries(
    Object.keys(samples[0]).map((key) => [
      key,
      stats(samples.map((s) => s[key])),
    ]),
  );
  writeFileSync(
    `reports/PUSULA_PHASE2_${stage.toUpperCase()}_20261126.json`,
    JSON.stringify(
      {
        stage,
        environment:
          "jsdom -> actual cloudRequest/contextFor/scoped/read services; synthetic auth/Prisma with modeled RLS filters; 5ms fetch delay; no live DB or network",
        sql: "not measured; mock-call counts are not actual SQL or live ORM measurements",
        ssr: "unchanged guard call site counted as +1; SSR is not rendered by this test",
        samples,
        statistics,
      },
      null,
      2,
    ),
  );
});
