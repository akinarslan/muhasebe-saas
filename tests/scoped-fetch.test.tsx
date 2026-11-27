import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useScopedFetch } from "../src/components/use-scoped-fetch";
import {
  observeRequests,
  resourceName,
  type RequestSample,
} from "./helpers/cloud-performance";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("aborts read transport on scope change and unmount, but does not abort a write", async () => {
  const fetch = vi.fn(async () => Response.json({ ok: true }));
  vi.stubGlobal("fetch", fetch);
  const { result, rerender, unmount } = renderHook(
    ({ scope }) => useScopedFetch(scope),
    { initialProps: { scope: "a" } },
  );
  await result.current("/synthetic");
  const first = (fetch.mock.calls as unknown as [string, RequestInit][])[0][1]
    .signal;
  expect(first?.aborted).toBe(false);
  rerender({ scope: "b" });
  expect(first?.aborted).toBe(true);
  await result.current("/synthetic", { method: "PATCH", body: "synthetic" });
  expect(
    (fetch.mock.calls as unknown as [string, RequestInit][])[1][1].signal,
  ).toBeUndefined();
  await result.current("/synthetic");
  const last = (fetch.mock.calls as unknown as [string, RequestInit][])[2][1]
    .signal;
  unmount();
  expect(last?.aborted).toBe(true);
});

it("rejects a late ignored-abort response and survives Strict Mode setup cleanup", async () => {
  let resolve: (response: Response) => void = () => {};
  vi.stubGlobal(
    "fetch",
    vi.fn(
      () =>
        new Promise<Response>((r) => {
          resolve = r;
        }),
    ),
  );
  const { result, rerender } = renderHook(
    ({ scope }) => useScopedFetch(scope),
    {
      initialProps: { scope: "a" },
      wrapper: ({ children }) => (
        <React.StrictMode>{children}</React.StrictMode>
      ),
    },
  );
  const pending = result
    .current("/synthetic")
    .catch((error: Error) => error.name);
  rerender({ scope: "b" });
  await act(async () => {
    resolve(Response.json({ secret: "synthetic" }));
  });
  expect(await pending).toBe("AbortError");
});

it("observer preserves payload/status and emits only allowlisted metadata", async () => {
  const samples: RequestSample[] = [];
  const observed = observeRequests(
    async () => Response.json({ private: "synthetic-secret" }, { status: 403 }),
    samples,
  );
  const response = await observed(
    "/api/cloud/workspace/customers/private-id?token=synthetic-secret",
    { method: "GET" },
  );
  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({ private: "synthetic-secret" });
  expect(samples[0].resource).toBe("customers");
  expect(JSON.stringify(samples)).not.toContain("synthetic-secret");
  expect(JSON.stringify(samples)).not.toContain("private-id");
  expect(resourceName("/arbitrary/private-path?cookie=synthetic")).toBe(
    "other",
  );
});
